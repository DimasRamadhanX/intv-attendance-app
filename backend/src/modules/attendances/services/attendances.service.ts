import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AttendanceStatus } from '../../../common/constants/attendance.constant';
import { UserRole } from '../../../common/constants/roles.constant';
import { WorkArrangement } from '../../../common/constants/work-arrangement.constant';
import {
  computeActualWorkMinutes,
  computeLateMinutes,
  toDateOnly,
} from '../../../common/utils/attendance.util';
import {
  isValidLatitude,
  isValidLongitude,
} from '../../../common/utils/geo.util';
import { ProcessedImageResult } from '../../../common/utils/multer.config';
import { Employee } from '../../employees/entities/employee.entity';
import { AttendanceAuditService } from './attendance-audit.service';
import { AttendanceLogService } from './attendance-log.service';
import {
  AuditContext,
  IDEMPOTENCY_KEY_PATTERN,
  PunchDecision,
  PunchFailure,
  PunchInput,
  PunchResponseData,
  SOURCE_WEB_WFH,
  SessionContext,
} from '../types/attendance-punch.types';
import {
  isDuplicateEntryError,
  normalizeFingerprint,
} from '../utils/attendance-punch.util';
import { AttendanceSessionService } from './attendance-session.service';
import { AttendanceUtilityService } from './attendance-utility.service';
import { PunchAction, PunchAttendanceDto } from '../dto/punch-attendance.dto';
import { QueryMyHistoryDto } from '../dto/query-my-history.dto';
import { Attendance } from '../entities/attendance.entity';

/**
 * Orkestrator portal presensi karyawan: endpoint `my-today` / `my-history`
 * dan core `punchForEmployee`. Domain sesi & guard ada di
 * `AttendanceSessionService` + `AttendanceUtilityService`, audit di
 * `AttendanceAuditService`, persistensi log di `AttendanceLogService`.
 */
@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    private readonly dataSource: DataSource,
    private readonly attendanceUtility: AttendanceUtilityService,
    private readonly sessionService: AttendanceSessionService,
    private readonly auditService: AttendanceAuditService,
    private readonly logService: AttendanceLogService,
  ) {}

  async getMyToday(userId: number) {
    const employee = await this.resolveActiveEmployee(userId);
    const now = new Date();
    const sessions = await this.sessionService.loadSessionContexts(
      this.dataSource.manager,
      employee.id,
      now,
      false,
    );
    const blocks = this.sessionService.buildSessionBlocks(sessions, now);

    return {
      serverTime: now.toISOString(),
      date: toDateOnly(now),
      employee: {
        id: employee.id,
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        position: employee.position,
        workArrangement: employee.workArrangement,
        email: employee.user?.email ?? null,
        department: employee.department
          ? {
              id: employee.department.id,
              code: employee.department.code,
              name: employee.department.name,
            }
          : null,
      },
      sessions: sessions.map((session) => ({
        scheduleId: session.schedule.id,
        workDate: session.schedule.workDate,
        isCarryOver: session.isCarryOver,
        isOffDay: session.schedule.isOffDay,
        notes: session.schedule.notes,
        shift: session.schedule.shift ?? null,
        attendance: session.attendance,
        nextAction: session.nextAction,
        punchBlock: blocks.get(session.schedule.id) ?? null,
      })),
    };
  }

  async getMyHistory(userId: number, query: QueryMyHistoryDto) {
    const employee = await this.resolveActiveEmployee(userId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const [items, total] = await this.attendanceRepository
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .leftJoinAndSelect('attendance.schedule', 'schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .where('attendance.employeeId = :employeeId', { employeeId: employee.id })
      .orderBy('attendance.attendanceDate', 'DESC')
      .addOrderBy('shift.startTime', 'ASC')
      .addOrderBy('attendance.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit };
  }

  async punchAsEmployee(
    userId: number,
    dto: PunchAttendanceDto,
    photo: ProcessedImageResult,
    headerKey?: string,
    headers?: { userAgent?: string; deviceFingerprint?: string },
  ): Promise<PunchResponseData> {
    const employee = await this.resolveActiveEmployee(userId);
    const idempotencyKey = this.resolveIdempotencyKey(
      dto.idempotencyKey,
      headerKey,
    );
    const { latitude, longitude } = this.resolveCoordinates(
      dto.latitude,
      dto.longitude,
    );

    return this.punchForEmployee({
      employeeId: employee.id,
      actor: { userId, role: UserRole.EMPLOYEE },
      source: SOURCE_WEB_WFH,
      scheduleId: dto.scheduleId,
      actionHint: dto.action,
      idempotencyKey,
      photoUrl: photo.urlPath,
      latitude,
      longitude,
      accuracy: dto.accuracy,
      clientTimestampMs: dto.clientTimestampMs,
      isNativeGeolocation: dto.isNativeGeolocation,
      reportedPlatform: dto.reportedPlatform?.trim() || undefined,
      deviceFingerprint: normalizeFingerprint(headers?.deviceFingerprint),
      userAgent: headers?.userAgent?.trim() || undefined,
    });
  }

  /**
   * Core punch yang aman terhadap klik ganda, replay idempotent, dan race
   * dengan proses lain (mis. HRD manual punch di masa depan).
   *
   * Urutan di dalam satu transaksi:
   * 1. Lock baris employees (serialisasi semua punch per karyawan) sekaligus
   *    ambil titik rumah (ST_Latitude/Longitude) & skema kerja.
   * 2. Cek idempotency key di attendance_logs; jika ketemu kembalikan hasil lama
   *    (dilakukan sebelum cek kesegaran agar retry tetap mengembalikan snapshot).
   * 3. Hitung audit geofence + perangkat (non-blocking, dicatat ke kolom log).
   * 4. Guard skema kerja self-service (`WEB_WFH`): karyawan `WFO` belum
   *    dilayani portal presensi → 400 `WORK_ARRANGEMENT_UNAVAILABLE` + log gagal.
   * 5. Guard kesegaran `clientTimestampMs` (maks. 60 detik selisih).
   * 6. Baca ulang jadwal + attendances terbaru (row lock), lalu pilih sesi
   *    beserta guard-nya: jendela shift kedaluwarsa (`SESSION_EXPIRED`, 400)
   *    dan paralel multi-sesi (`PARALLEL_SESSION_ACTIVE`, 409).
   * 7. Mutasi attendances, append log sukses.
   * 8. Konflik/race/guard: hanya append log gagal (attendances tidak diubah),
   *    transaksi tetap commit, lalu lempar 409/400 setelah transaksi selesai.
   */
  async punchForEmployee(input: PunchInput): Promise<PunchResponseData> {
    const now = input.now ?? new Date();

    const decision = await this.dataSource.transaction<PunchDecision>(
      async (manager) => {
        const lockedEmployees = await manager.query<
          Array<{
            id: number;
            work_arrangement: string | null;
            home_longitude: number | string | null;
            home_latitude: number | string | null;
          }>
        >(
          `SELECT id, work_arrangement,
                  ST_Longitude(location) AS home_longitude,
                  ST_Latitude(location) AS home_latitude
           FROM employees WHERE id = ? FOR UPDATE`,
          [input.employeeId],
        );
        if (!Array.isArray(lockedEmployees) || lockedEmployees.length === 0) {
          return {
            ok: false,
            failure: {
              status: 'bad_request',
              reason: 'NO_ACTIVE_SESSION',
              message: 'Data karyawan tidak ditemukan',
            },
          };
        }
        const lockedEmployee = lockedEmployees[0];

        const replay = await this.logService.findLogByIdempotencyKey(
          manager,
          input.employeeId,
          input.idempotencyKey,
        );
        if (replay) {
          return this.logService.resolveIdempotentReplay(replay);
        }

        const audit = await this.auditService.buildAuditContext(
          manager,
          input,
          {
            workArrangement: lockedEmployee.work_arrangement ?? null,
            homeLongitude: lockedEmployee.home_longitude,
            homeLatitude: lockedEmployee.home_latitude,
          },
          now,
        );

        if (
          input.source === SOURCE_WEB_WFH &&
          lockedEmployee.work_arrangement === WorkArrangement.WFO
        ) {
          const failure: PunchFailure = {
            status: 'bad_request',
            reason: 'WORK_ARRANGEMENT_UNAVAILABLE',
            message:
              'WFO attendance belum ada, sedang dalam perbaikan. Hanya presensi WFH yang tersedia saat ini.',
          };
          await this.logService.appendFailureLog(
            manager,
            input,
            audit,
            now,
            failure,
          );
          return { ok: false, failure };
        }

        const freshness = this.attendanceUtility.analyzeRequestFreshness({
          clientTimestampMs: input.clientTimestampMs,
          serverTimestampMs: now.getTime(),
        });
        if (!freshness.isAllowed) {
          const failure: PunchFailure = {
            status: 'bad_request',
            reason: 'EXPIRED_REQUEST',
            message:
              'Waktu perangkat tidak sinkron dengan server. Sinkronkan waktu perangkat lalu coba lagi.',
          };
          await this.logService.appendFailureLog(
            manager,
            input,
            audit,
            now,
            failure,
          );
          return { ok: false, failure };
        }

        const sessions = await this.sessionService.loadSessionContexts(
          manager,
          input.employeeId,
          now,
          true,
        );
        const selection = this.sessionService.selectSession(sessions, {
          scheduleId: input.scheduleId,
          actionHint: input.actionHint,
          now,
        });
        if ('failure' in selection) {
          await this.logService.appendFailureLog(
            manager,
            input,
            audit,
            now,
            selection.failure,
          );
          return { ok: false, failure: selection.failure };
        }

        return this.applyPunch(
          manager,
          input,
          audit,
          selection.session,
          now,
        );
      },
    );

    if (!decision.ok) {
      if (decision.failure.status === 'conflict') {
        throw new ConflictException(decision.failure.message);
      }
      throw new BadRequestException(decision.failure.message);
    }

    return decision.response;
  }

  private async applyPunch(
    manager: EntityManager,
    input: PunchInput,
    audit: AuditContext,
    session: SessionContext,
    now: Date,
  ): Promise<PunchDecision> {
    const action = session.nextAction as PunchAction;
    const shift = session.schedule.shift;
    if (!shift) {
      const failure: PunchFailure = {
        status: 'bad_request',
        reason: 'SCHEDULE_NOT_PUNCHABLE',
        message: 'Sesi jadwal tidak memiliki shift',
      };
      await this.logService.appendFailureLog(
        manager,
        input,
        audit,
        now,
        failure,
      );
      return { ok: false, failure };
    }

    let savedAttendance: Attendance | null = null;
    try {
      if (action === 'IN') {
        const lateMinutes = computeLateMinutes(
          session.schedule.workDate,
          shift,
          now,
        );
        const status =
          lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
        if (session.attendance) {
          session.attendance.clockIn = now;
          session.attendance.clockInPhotoUrl = input.photoUrl;
          session.attendance.status = status;
          session.attendance.lateMinutes = lateMinutes;
          session.attendance.actualWorkMinutes = 0;
          savedAttendance = await manager.save(Attendance, session.attendance);
        } else {
          const created = manager.create(Attendance, {
            employeeId: input.employeeId,
            scheduleId: session.schedule.id,
            attendanceDate: session.schedule.workDate,
            clockIn: now,
            clockOut: null,
            clockInPhotoUrl: input.photoUrl,
            clockOutPhotoUrl: null,
            status,
            lateMinutes,
            actualWorkMinutes: 0,
            isLocked: false,
          });
          savedAttendance = await manager.save(Attendance, created);
        }
      } else {
        if (!session.attendance || !session.attendance.clockIn) {
          const failure: PunchFailure = {
            status: 'conflict',
            reason: 'RACE_CONFLICT',
            message:
              'Data presensi masuk sesi ini tidak ditemukan. Muat ulang data.',
          };
          await this.logService.appendFailureLog(
            manager,
            input,
            audit,
            now,
            failure,
          );
          return { ok: false, failure };
        }
        session.attendance.clockOut = now;
        session.attendance.clockOutPhotoUrl = input.photoUrl;
        session.attendance.actualWorkMinutes = computeActualWorkMinutes(
          session.attendance.clockIn,
          now,
          shift.breakMinutes,
        );
        savedAttendance = await manager.save(Attendance, session.attendance);
      }
    } catch (error) {
      if (isDuplicateEntryError(error)) {
        const failure: PunchFailure = {
          status: 'conflict',
          reason: 'RACE_CONFLICT',
          message:
            'Sesi jadwal ini baru saja diproses oleh permintaan lain. Muat ulang data.',
        };
        await this.logService.appendFailureLog(
          manager,
          input,
          audit,
          now,
          failure,
          { errorCode: 'ER_DUP_ENTRY' },
        );
        return { ok: false, failure };
      }
      throw error;
    }

    const fullAttendance = await this.loadAttendanceWithRelations(
      manager,
      savedAttendance.id,
    );
    const attendance = fullAttendance ?? savedAttendance;
    const serverTime = now.toISOString();
    const snapshot: PunchResponseData = {
      action,
      idempotent: false,
      scheduleId: session.schedule.id,
      attendanceId: attendance.id,
      attendance,
      logId: 0,
      serverTime,
    };
    const serializedSnapshot = JSON.parse(
      JSON.stringify(snapshot),
    ) as PunchResponseData;

    const savedLog = await this.logService.appendSuccessLog(
      manager,
      input,
      audit,
      now,
      {
        action,
        scheduleId: session.schedule.id,
        attendanceId: attendance.id,
        snapshot: serializedSnapshot,
      },
    );

    return {
      ok: true,
      response: { ...snapshot, logId: savedLog.id },
    };
  }

  private async loadAttendanceWithRelations(
    manager: EntityManager,
    attendanceId: number,
  ): Promise<Attendance | null> {
    return manager
      .getRepository(Attendance)
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .leftJoinAndSelect('attendance.schedule', 'schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .where('attendance.id = :attendanceId', { attendanceId })
      .getOne();
  }

  private async resolveActiveEmployee(userId: number): Promise<Employee> {
    const employee = await this.employeeRepository.findOne({
      where: { userId },
      relations: { user: true, department: true },
    });
    if (!employee) {
      throw new ForbiddenException(
        'Akun ini tidak terhubung dengan data karyawan',
      );
    }
    if (!employee.isActive || employee.user?.isActive === false) {
      throw new ForbiddenException('Akun karyawan tidak aktif');
    }
    return employee;
  }

  private resolveIdempotencyKey(bodyKey?: string, headerKey?: string): string {
    const body = bodyKey?.trim() ?? '';
    const header = headerKey?.trim() ?? '';
    if (body && header && body !== header) {
      throw new BadRequestException(
        'Idempotency-Key pada header dan form tidak sama',
      );
    }
    const key = header || body || randomUUID();
    if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
      throw new BadRequestException(
        'Idempotency-Key tidak valid (maks. 100 karakter alfanumerik . _ : -)',
      );
    }
    return key;
  }

  private resolveCoordinates(
    latitude?: number,
    longitude?: number,
  ): { latitude: number | null; longitude: number | null } {
    const hasLatitude = latitude !== undefined;
    const hasLongitude = longitude !== undefined;
    if (!hasLatitude && !hasLongitude) {
      return { latitude: null, longitude: null };
    }
    if (hasLatitude !== hasLongitude) {
      throw new BadRequestException(
        'Latitude dan longitude harus diisi bersamaan',
      );
    }
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !isValidLatitude(latitude) ||
      !isValidLongitude(longitude)
    ) {
      throw new BadRequestException('Koordinat lokasi tidak valid');
    }
    return {
      latitude: Number(latitude.toFixed(7)),
      longitude: Number(longitude.toFixed(7)),
    };
  }
}
