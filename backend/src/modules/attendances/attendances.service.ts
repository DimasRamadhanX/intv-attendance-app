import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  AttendanceStatus,
  PunchType,
} from '../../common/constants/attendance.constant';
import { UserRole } from '../../common/constants/roles.constant';
import { WorkArrangement } from '../../common/constants/work-arrangement.constant';
import {
  addDays,
  computeActualWorkMinutes,
  computeLateMinutes,
  parseDateOnly,
  shiftWindow,
  toDateOnly,
} from '../../common/utils/attendance.util';
import {
  isValidLatitude,
  isValidLongitude,
} from '../../common/utils/geo.util';
import { ProcessedImageResult } from '../../common/utils/multer.config';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeeSchedule } from '../schedules/entities/employee-schedule.entity';
import {
  AttendanceUtilityService,
  AuditStatus,
  GeofenceStatus,
} from './attendance-utility.service';
import { PunchAction, PunchAttendanceDto } from './dto/punch-attendance.dto';
import { QueryMyHistoryDto } from './dto/query-my-history.dto';
import { AttendanceLog } from './entities/attendance-log.entity';
import { Attendance } from './entities/attendance.entity';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;
const SOURCE_WEB_WFH = 'WEB_WFH';

type FailureStatus = 'bad_request' | 'conflict';

type FailureReason =
  | 'RACE_CONFLICT'
  | 'SESSION_COMPLETED'
  | 'SESSION_LOCKED'
  | 'NO_ACTIVE_SESSION'
  | 'SCHEDULE_NOT_PUNCHABLE'
  | 'EXPIRED_REQUEST'
  | 'WORK_ARRANGEMENT_UNAVAILABLE';

interface PunchFailure {
  status: FailureStatus;
  reason: FailureReason;
  message: string;
}

export interface PunchActor {
  userId: number;
  role: UserRole;
}

/**
 * Input core punch yang tidak terikat JWT. Saat ini dipakai controller
 * EMPLOYEE (`WEB_WFH`); endpoint HRD manual di masa depan cukup memanggil
 * `punchForEmployee` dengan `employeeId` target dan `source: 'HRD_MANUAL'`.
 */
export interface PunchInput {
  employeeId: number;
  actor: PunchActor;
  source: string;
  scheduleId?: number;
  actionHint?: PunchAction;
  idempotencyKey: string;
  photoUrl: string;
  latitude: number | null;
  longitude: number | null;
  accuracy?: number;
  clientTimestampMs?: number;
  isNativeGeolocation?: boolean;
  reportedPlatform?: string;
  deviceFingerprint?: string;
  userAgent?: string;
  now?: Date;
}

interface AuditEmployeeSnapshot {
  workArrangement: string | null;
  homeLongitude: number | string | null;
  homeLatitude: number | string | null;
}

interface AuditContext {
  workArrangement: string | null;
  gpsAccuracyM: number | null;
  geofenceStatus: GeofenceStatus;
  geofenceDistanceM: number | null;
  auditStatus: AuditStatus;
  auditFlags: string[];
  deviceFingerprint: string | null;
  meta: {
    clientTimestampMs: number | null;
    reportedPlatform: string | null;
    isNativeGeolocation: boolean | null;
    userAgent: string | null;
    deviceFingerprint: string | null;
  };
}

export interface PunchResponseData {
  action: PunchAction;
  idempotent: boolean;
  scheduleId: number;
  attendanceId: number;
  attendance: Attendance;
  logId: number;
  serverTime: string;
}

interface SessionContext {
  schedule: EmployeeSchedule;
  attendance: Attendance | null;
  isCarryOver: boolean;
  nextAction: PunchAction | null;
}

interface StoredLog {
  id: number;
  rawPayload: Record<string, unknown> | null;
}

type PunchDecision =
  | { ok: true; response: PunchResponseData }
  | { ok: false; failure: PunchFailure };

type SelectionResult =
  | { session: SessionContext }
  | { failure: PunchFailure };

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(AttendanceLog)
    private readonly attendanceLogRepository: Repository<AttendanceLog>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    private readonly dataSource: DataSource,
    private readonly attendanceUtility: AttendanceUtilityService,
  ) {}

  async getMyToday(userId: number) {
    const employee = await this.resolveActiveEmployee(userId);
    const now = new Date();
    const sessions = await this.loadSessionContexts(
      this.dataSource.manager,
      employee.id,
      now,
      false,
    );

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
      deviceFingerprint: this.normalizeFingerprint(headers?.deviceFingerprint),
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
   *    dilayani portal presensi → 400 `WORK_ARRANGEMENT_UNAVAILABLE` + log gagal
   *    (jalur `HRD_MANUAL` di masa depan tetap terbuka).
   * 5. Guard kesegaran `clientTimestampMs` (maks. 60 detik selisih).
   * 6. Baca ulang jadwal + attendances terbaru (row lock).
   * 7. Tentukan sesi & aksi, mutasi attendances, append log sukses.
   * 8. Konflik/race: hanya append log gagal (attendances tidak diubah),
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

        const replay = await this.findLogByIdempotencyKey(
          manager,
          input.employeeId,
          input.idempotencyKey,
        );
        if (replay) {
          return this.resolveIdempotentReplay(replay);
        }

        const audit = await this.buildAuditContext(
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
          await this.appendFailureLog(manager, input, audit, now, failure);
          return { ok: false, failure };
        }

        const freshness = this.attendanceUtility.analyzeIdempotency({
          hasClockedInToday: false,
          isDuplicateIdempotencyKey: false,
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
          await this.appendFailureLog(manager, input, audit, now, failure);
          return { ok: false, failure };
        }

        const sessions = await this.loadSessionContexts(
          manager,
          input.employeeId,
          now,
          true,
        );
        const selection = this.selectSession(sessions, {
          scheduleId: input.scheduleId,
          actionHint: input.actionHint,
          now,
        });
        if ('failure' in selection) {
          await this.appendFailureLog(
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
      await this.appendFailureLog(manager, input, audit, now, failure);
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
          await this.appendFailureLog(manager, input, audit, now, failure);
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
        await this.appendFailureLog(manager, input, audit, now, failure, {
          errorCode: 'ER_DUP_ENTRY',
        });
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

    const log = manager.create(AttendanceLog, {
      employeeId: input.employeeId,
      punchedAt: now,
      punchType: action === 'IN' ? PunchType.IN : PunchType.OUT,
      source: input.source,
      photoUrl: input.photoUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      ...this.auditColumns(audit),
      rawPayload: {
        result: 'SUCCESS',
        idempotencyKey: input.idempotencyKey,
        actor: { ...input.actor },
        action,
        scheduleId: session.schedule.id,
        attendanceId: attendance.id,
        audit: this.serializeAudit(audit),
        response: serializedSnapshot,
      },
    });
    const savedLog = await manager.save(AttendanceLog, log);

    return {
      ok: true,
      response: { ...snapshot, logId: savedLog.id },
    };
  }

  private selectSession(
    sessions: SessionContext[],
    options: { scheduleId?: number; actionHint?: PunchAction; now: Date },
  ): SelectionResult {
    const { scheduleId, actionHint, now } = options;

    if (scheduleId !== undefined) {
      const session = sessions.find((item) => item.schedule.id === scheduleId);
      if (!session) {
        return {
          failure: {
            status: 'bad_request',
            reason: 'SCHEDULE_NOT_PUNCHABLE',
            message: 'Sesi jadwal tidak ditemukan untuk hari ini',
          },
        };
      }
      if (session.schedule.isOffDay || !session.schedule.shift) {
        return {
          failure: {
            status: 'bad_request',
            reason: 'SCHEDULE_NOT_PUNCHABLE',
            message: 'Sesi jadwal ini adalah hari libur',
          },
        };
      }
      if (session.attendance?.isLocked) {
        return {
          failure: {
            status: 'conflict',
            reason: 'SESSION_LOCKED',
            message: 'Presensi sesi ini sudah dikunci',
          },
        };
      }
      if (session.nextAction === null) {
        return {
          failure: {
            status: 'conflict',
            reason: 'SESSION_COMPLETED',
            message: 'Sesi jadwal ini sudah selesai dipresensi',
          },
        };
      }
      if (actionHint && session.nextAction !== actionHint) {
        return {
          failure: {
            status: 'conflict',
            reason: 'RACE_CONFLICT',
            message:
              actionHint === 'IN'
                ? 'Presensi masuk sesi ini sudah tercatat oleh proses lain. Muat ulang data.'
                : 'Presensi pulang sesi ini sudah tercatat oleh proses lain. Muat ulang data.',
          },
        };
      }
      return { session };
    }

    const actionable = sessions.filter(
      (item) =>
        item.nextAction !== null &&
        (!actionHint || item.nextAction === actionHint),
    );

    if (actionable.length > 0) {
      return { session: this.pickByPriority(actionable, now) };
    }

    if (actionHint && sessions.some((item) => item.nextAction !== null)) {
      return {
        failure: {
          status: 'conflict',
          reason: 'RACE_CONFLICT',
          message:
            'Status presensi sesi ini baru saja berubah. Muat ulang data.',
        },
      };
    }

    if (sessions.some((item) => item.attendance?.isLocked)) {
      return {
        failure: {
          status: 'conflict',
          reason: 'SESSION_LOCKED',
          message: 'Presensi sesi ini sudah dikunci',
        },
      };
    }

    const workSessions = sessions.filter(
      (item) => !item.schedule.isOffDay && Boolean(item.schedule.shift),
    );
    if (workSessions.length > 0) {
      return {
        failure: {
          status: 'conflict',
          reason: 'SESSION_COMPLETED',
          message: 'Semua sesi jadwal hari ini sudah selesai dipresensi',
        },
      };
    }

    return {
      failure: {
        status: 'bad_request',
        reason: 'NO_ACTIVE_SESSION',
        message: 'Tidak ada sesi jadwal aktif untuk dipresensi saat ini',
      },
    };
  }

  private pickByPriority(
    actionable: SessionContext[],
    now: Date,
  ): SessionContext {
    const pendingOut = actionable
      .filter((item) => item.nextAction === 'OUT')
      .sort((a, b) => {
        const aIn = a.attendance?.clockIn?.getTime() ?? 0;
        const bIn = b.attendance?.clockIn?.getTime() ?? 0;
        if (aIn !== bIn) {
          return aIn - bIn;
        }
        return a.schedule.id - b.schedule.id;
      });
    if (pendingOut.length > 0) {
      return pendingOut[0];
    }

    const pendingIn = actionable.filter((item) => item.nextAction === 'IN');
    const inWindow = pendingIn.filter((item) => {
      const shift = item.schedule.shift;
      if (!shift) {
        return false;
      }
      const window = shiftWindow(item.schedule.workDate, shift);
      return now >= window.start && now <= window.end;
    });
    const pool = inWindow.length > 0 ? inWindow : pendingIn;
    return pool
      .slice()
      .sort((a, b) => {
        const aDistance = distanceToStart(a, now);
        const bDistance = distanceToStart(b, now);
        if (aDistance !== bDistance) {
          return aDistance - bDistance;
        }
        const aStart = a.schedule.shift?.startTime ?? '';
        const bStart = b.schedule.shift?.startTime ?? '';
        if (aStart !== bStart) {
          return aStart < bStart ? -1 : 1;
        }
        return a.schedule.id - b.schedule.id;
      })[0];
  }

  private async loadSessionContexts(
    manager: EntityManager,
    employeeId: number,
    now: Date,
    lock: boolean,
  ): Promise<SessionContext[]> {
    const today = toDateOnly(now);
    const yesterday = toDateOnly(addDays(parseDateOnly(today), -1));

    const schedules = await manager.getRepository(EmployeeSchedule).find({
      where: { employeeId, workDate: In([today, yesterday]) },
      relations: { shift: true },
    });

    const scheduleIds = schedules.map((schedule) => schedule.id);
    const attendanceBySchedule = new Map<number, Attendance>();
    if (scheduleIds.length > 0) {
      if (lock) {
        const placeholders = scheduleIds.map(() => '?').join(', ');
        await manager.query(
          `SELECT id FROM attendances WHERE schedule_id IN (${placeholders}) FOR UPDATE`,
          scheduleIds,
        );
      }
      const attendances = await manager.getRepository(Attendance).find({
        where: { scheduleId: In(scheduleIds) },
      });
      for (const attendance of attendances) {
        if (attendance.scheduleId !== null) {
          attendanceBySchedule.set(attendance.scheduleId, attendance);
        }
      }
    }

    const sessions: SessionContext[] = [];
    for (const schedule of schedules) {
      const attendance = attendanceBySchedule.get(schedule.id) ?? null;
      const isToday = schedule.workDate === today;
      if (!isToday) {
        const shift = schedule.shift;
        if (!shift || !shift.isCrossDay) {
          continue;
        }
        const window = shiftWindow(schedule.workDate, shift);
        const hasOpenAttendance = Boolean(
          attendance && attendance.clockIn && !attendance.clockOut,
        );
        if (!hasOpenAttendance && now > window.end) {
          continue;
        }
      }
      sessions.push({
        schedule,
        attendance,
        isCarryOver: !isToday,
        nextAction: computeNextAction(schedule, attendance),
      });
    }

    sessions.sort(compareSessions);
    return sessions;
  }

  private async findLogByIdempotencyKey(
    manager: EntityManager,
    employeeId: number,
    idempotencyKey: string,
  ): Promise<StoredLog | null> {
    const rows = await manager.query<
      Array<{ id: number; raw_payload: unknown }>
    >(
      `SELECT id, raw_payload FROM attendance_logs
       WHERE employee_id = ?
         AND JSON_UNQUOTE(JSON_EXTRACT(raw_payload, '$.idempotencyKey')) = ?
       ORDER BY id ASC
       LIMIT 1`,
      [employeeId, idempotencyKey],
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      return null;
    }
    const row = rows[0];
    let rawPayload: Record<string, unknown> | null = null;
    if (typeof row.raw_payload === 'string') {
      try {
        rawPayload = JSON.parse(row.raw_payload) as Record<string, unknown>;
      } catch {
        rawPayload = null;
      }
    } else if (row.raw_payload && typeof row.raw_payload === 'object') {
      rawPayload = row.raw_payload as Record<string, unknown>;
    }
    return { id: Number(row.id), rawPayload };
  }

  private resolveIdempotentReplay(log: StoredLog): PunchDecision {
    const payload = log.rawPayload ?? {};
    const snapshot = payload.response;
    if (
      payload.result === 'SUCCESS' &&
      snapshot &&
      typeof snapshot === 'object'
    ) {
      const response = snapshot as unknown as PunchResponseData;
      return {
        ok: true,
        response: { ...response, idempotent: true, logId: log.id },
      };
    }
    const status: FailureStatus =
      payload.status === 'conflict' ? 'conflict' : 'bad_request';
    const reason = (
      typeof payload.reason === 'string' ? payload.reason : 'RACE_CONFLICT'
    ) as FailureReason;
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : 'Permintaan presensi sebelumnya gagal diproses';
    return { ok: false, failure: { status, reason, message } };
  }

  private async appendFailureLog(
    manager: EntityManager,
    input: PunchInput,
    audit: AuditContext,
    now: Date,
    failure: PunchFailure,
    extra?: Record<string, unknown>,
  ): Promise<void> {
    const log = manager.create(AttendanceLog, {
      employeeId: input.employeeId,
      punchedAt: now,
      punchType: PunchType.AUTO,
      source: input.source,
      photoUrl: input.photoUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      ...this.auditColumns(audit),
      rawPayload: {
        result: 'FAILED',
        status: failure.status,
        reason: failure.reason,
        message: failure.message,
        idempotencyKey: input.idempotencyKey,
        actor: { ...input.actor },
        requestedScheduleId: input.scheduleId ?? null,
        requestedAction: input.actionHint ?? null,
        attemptedAt: now.toISOString(),
        audit: this.serializeAudit(audit),
        ...(extra ?? {}),
      },
    });
    await manager.save(AttendanceLog, log);
  }

  private async buildAuditContext(
    manager: EntityManager,
    input: PunchInput,
    employee: AuditEmployeeSnapshot,
    now: Date,
  ): Promise<AuditContext> {
    const hasHomePoint =
      employee.homeLongitude !== null &&
      employee.homeLongitude !== undefined &&
      employee.homeLatitude !== null &&
      employee.homeLatitude !== undefined;
    const geofence = this.attendanceUtility.analyzeGeofencing({
      latitude: input.latitude ?? undefined,
      longitude: input.longitude ?? undefined,
      accuracy: input.accuracy,
      employeeHomePoint: hasHomePoint
        ? {
            x: Number(employee.homeLongitude),
            y: Number(employee.homeLatitude),
          }
        : null,
    });
    const isDeviceUsedByOtherUserToday =
      await this.isDeviceUsedByOtherUserToday(manager, input, now);
    const device = this.attendanceUtility.analyzeWebDevice({
      headerUserAgent: input.userAgent,
      reportedPlatform: input.reportedPlatform,
      isNativeGeolocation: input.isNativeGeolocation,
      isDeviceUsedByOtherUserToday,
    });
    const summary = this.attendanceUtility.summarizeAudit(geofence, device);
    const deviceFingerprint = input.deviceFingerprint ?? null;

    return {
      workArrangement: employee.workArrangement,
      gpsAccuracyM: input.accuracy ?? null,
      geofenceStatus: geofence.status,
      geofenceDistanceM: geofence.distanceMeters,
      auditStatus: summary.auditStatus,
      auditFlags: summary.auditFlags,
      deviceFingerprint,
      meta: {
        clientTimestampMs: input.clientTimestampMs ?? null,
        reportedPlatform: input.reportedPlatform ?? null,
        isNativeGeolocation: input.isNativeGeolocation ?? null,
        userAgent: input.userAgent ?? null,
        deviceFingerprint,
      },
    };
  }

  private async isDeviceUsedByOtherUserToday(
    manager: EntityManager,
    input: PunchInput,
    now: Date,
  ): Promise<boolean> {
    if (!input.deviceFingerprint) {
      return false;
    }
    const dayStart = parseDateOnly(toDateOnly(now));
    const dayEnd = addDays(dayStart, 1);
    const rows = await manager.query<Array<{ id: number }>>(
      `SELECT id FROM attendance_logs
       WHERE device_fingerprint = ?
         AND employee_id <> ?
         AND punched_at >= ?
         AND punched_at < ?
       LIMIT 1`,
      [input.deviceFingerprint, input.employeeId, dayStart, dayEnd],
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  private auditColumns(audit: AuditContext) {
    return {
      workArrangement: audit.workArrangement,
      gpsAccuracyM: audit.gpsAccuracyM,
      geofenceStatus: audit.geofenceStatus,
      geofenceDistanceM: audit.geofenceDistanceM,
      auditStatus: audit.auditStatus,
      auditFlags: audit.auditFlags,
      deviceFingerprint: audit.deviceFingerprint,
    };
  }

  private serializeAudit(audit: AuditContext): Record<string, unknown> {
    return {
      ...audit.meta,
      workArrangement: audit.workArrangement,
      gpsAccuracyM: audit.gpsAccuracyM,
      geofenceStatus: audit.geofenceStatus,
      geofenceDistanceM: audit.geofenceDistanceM,
      auditStatus: audit.auditStatus,
      auditFlags: audit.auditFlags,
    };
  }

  private normalizeFingerprint(value?: string): string | undefined {
    const trimmed = value?.trim();
    if (!trimmed) {
      return undefined;
    }
    return trimmed.slice(0, 100);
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

function computeNextAction(
  schedule: EmployeeSchedule,
  attendance: Attendance | null,
): PunchAction | null {
  if (schedule.isOffDay || !schedule.shift) {
    return null;
  }
  if (attendance?.isLocked) {
    return null;
  }
  if (!attendance || !attendance.clockIn) {
    return 'IN';
  }
  if (!attendance.clockOut) {
    return 'OUT';
  }
  return null;
}

function compareSessions(a: SessionContext, b: SessionContext): number {
  if (a.isCarryOver !== b.isCarryOver) {
    return a.isCarryOver ? -1 : 1;
  }
  const aShift = a.schedule.shift;
  const bShift = b.schedule.shift;
  if (!aShift && bShift) {
    return 1;
  }
  if (aShift && !bShift) {
    return -1;
  }
  if (aShift && bShift && aShift.startTime !== bShift.startTime) {
    return aShift.startTime < bShift.startTime ? -1 : 1;
  }
  return a.schedule.id - b.schedule.id;
}

function distanceToStart(session: SessionContext, now: Date): number {
  const shift = session.schedule.shift;
  if (!shift) {
    return Number.MAX_SAFE_INTEGER;
  }
  const window = shiftWindow(session.schedule.workDate, shift);
  return Math.abs(window.start.getTime() - now.getTime());
}

function isDuplicateEntryError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as {
    code?: string;
    driverError?: { code?: string };
    message?: string;
  };
  if (
    candidate.code === 'ER_DUP_ENTRY' ||
    candidate.driverError?.code === 'ER_DUP_ENTRY'
  ) {
    return true;
  }
  return (
    typeof candidate.message === 'string' &&
    candidate.message.includes('Duplicate entry')
  );
}
