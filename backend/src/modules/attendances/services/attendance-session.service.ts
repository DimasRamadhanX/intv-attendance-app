import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import {
  addDays,
  parseDateOnly,
  ShiftWindow,
  shiftWindow,
  toDateOnly,
} from '../../../common/utils/attendance.util';
import { EmployeeSchedule } from '../../schedules/entities/employee-schedule.entity';
import {
  PunchFailure,
  SelectionResult,
  SessionContext,
} from '../types/attendance-punch.types';
import {
  compareSessions,
  computeNextAction,
  distanceToStart,
} from '../utils/attendance-punch.util';
import {
  AttendanceUtilityService,
  PunchBlock,
  SessionGuardParticipant,
} from './attendance-utility.service';
import { PunchAction } from '../dto/punch-attendance.dto';
import { Attendance } from '../entities/attendance.entity';

/**
 * Domain pembacaan sesi jadwal + pemilihan sesi punch. Semua guard state
 * (libur, terkunci, selesai, race actionHint) dan guard waktu/paralel
 * dievaluasi di sini; mutasi data tetap di `AttendanceService`.
 */
@Injectable()
export class AttendanceSessionService {
  constructor(private readonly attendanceUtility: AttendanceUtilityService) {}

  async loadSessionContexts(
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
        const hasOpenAttendance = isOpenAttendance(attendance);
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

  /**
   * Memilih sesi target untuk punch. Setelah lolos guard state, sesi
   * dievaluasi terhadap guard jendela shift (Clock-In/Clock-Out ditolak bila
   * shift sudah berakhir) dan guard paralel multi-sesi (Clock-In ditolak bila
   * sesi lain masih terbuka).
   */
  selectSession(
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
      return this.guardSession(session, sessions, now);
    }

    const actionable = sessions.filter(
      (item) =>
        item.nextAction !== null &&
        (!actionHint || item.nextAction === actionHint),
    );

    if (actionable.length > 0) {
      return this.guardSession(
        this.pickByPriority(actionable, now),
        sessions,
        now,
      );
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

  /**
   * Peta `scheduleId -> PunchBlock | null` untuk memperkaya `my-today`,
   * memakai guard yang sama dengan jalur punch sehingga UI bisa menonaktifkan
   * tombol dan menampilkan peringatan sebelum karyawan menekan punch.
   */
  buildSessionBlocks(
    sessions: SessionContext[],
    now: Date,
  ): Map<number, PunchBlock | null> {
    const blocks = new Map<number, PunchBlock | null>();
    for (const session of sessions) {
      blocks.set(
        session.schedule.id,
        this.resolveBlock(session, sessions, session.nextAction, now),
      );
    }
    return blocks;
  }

  private guardSession(
    session: SessionContext,
    sessions: SessionContext[],
    now: Date,
  ): SelectionResult {
    const block = this.resolveBlock(session, sessions, session.nextAction, now);
    if (!block) {
      return { session };
    }
    return { failure: this.toBlockFailure(block) };
  }

  private resolveBlock(
    session: SessionContext,
    sessions: SessionContext[],
    action: PunchAction | null,
    now: Date,
  ): PunchBlock | null {
    if (!action) {
      return null;
    }
    return this.attendanceUtility.analyzeSessionBlock({
      targetScheduleId: session.schedule.id,
      action,
      workDate: session.schedule.workDate,
      shift: session.schedule.shift ?? null,
      sessions: this.toGuardParticipants(sessions),
      now,
    });
  }

  private toGuardParticipants(
    sessions: SessionContext[],
  ): SessionGuardParticipant[] {
    return sessions.map((item) => ({
      scheduleId: item.schedule.id,
      shiftCode: item.schedule.shift?.code ?? null,
      hasOpenAttendance: isOpenAttendance(item.attendance),
    }));
  }

  private toBlockFailure(block: PunchBlock): PunchFailure {
    return {
      status:
        block.reason === 'PARALLEL_SESSION_ACTIVE' ? 'conflict' : 'bad_request',
      reason: block.reason,
      message: block.message,
    };
  }

  /**
   * Prioritas auto-pick: sesi terbuka yang belum kedaluwarsa (tertua dulu),
   * lalu Clock-In pada sesi yang sedang in-window, lalu sesi yang belum
   * kedaluwarsa (paling dekat jam mulai), terakhir fallback apa adanya agar
   * guard tetap memberi alasan `SESSION_EXPIRED`.
   */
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
      const open = pendingOut.filter((item) => !isWindowExpired(item, now));
      return open.length > 0 ? open[0] : pendingOut[0];
    }

    const pendingIn = actionable.filter((item) => item.nextAction === 'IN');
    const inWindow = pendingIn.filter((item) => isWithinWindow(item, now));
    if (inWindow.length > 0) {
      return sortByDistance(inWindow, now)[0];
    }
    const upcoming = pendingIn.filter((item) => !isWindowExpired(item, now));
    if (upcoming.length > 0) {
      return sortByDistance(upcoming, now)[0];
    }
    return sortByDistance(pendingIn, now)[0];
  }
}

function isOpenAttendance(attendance: Attendance | null): boolean {
  return Boolean(attendance && attendance.clockIn && !attendance.clockOut);
}

function sessionWindow(session: SessionContext): ShiftWindow | null {
  const shift = session.schedule.shift;
  if (!shift) {
    return null;
  }
  return shiftWindow(session.schedule.workDate, shift);
}

function isWindowExpired(session: SessionContext, now: Date): boolean {
  const window = sessionWindow(session);
  return window !== null && now > window.end;
}

function isWithinWindow(session: SessionContext, now: Date): boolean {
  const window = sessionWindow(session);
  return window !== null && now >= window.start && now <= window.end;
}

function sortByDistance(
  sessions: SessionContext[],
  now: Date,
): SessionContext[] {
  return sessions.slice().sort((a, b) => {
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
  });
}
