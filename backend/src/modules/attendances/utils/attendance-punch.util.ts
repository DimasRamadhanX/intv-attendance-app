import { shiftWindow } from '../../../common/utils/attendance.util';
import { EmployeeSchedule } from '../../schedules/entities/employee-schedule.entity';
import { SessionContext } from '../types/attendance-punch.types';
import { PunchAction } from '../dto/punch-attendance.dto';
import { Attendance } from '../entities/attendance.entity';

/** Aksi presensi berikutnya untuk sebuah sesi jadwal (null = selesai/libur). */
export function computeNextAction(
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

/** Urutan tampil sesi: carry-over dulu, lalu jam mulai shift, lalu id. */
export function compareSessions(a: SessionContext, b: SessionContext): number {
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

/** Jarak absolut (ms) dari `now` ke jam mulai shift; dipakai prioritas auto-pick. */
export function distanceToStart(session: SessionContext, now: Date): number {
  const shift = session.schedule.shift;
  if (!shift) {
    return Number.MAX_SAFE_INTEGER;
  }
  const window = shiftWindow(session.schedule.workDate, shift);
  return Math.abs(window.start.getTime() - now.getTime());
}

/** Normalisasi header `X-Device-Fingerprint` (trim + maks. 100 karakter). */
export function normalizeFingerprint(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, 100);
}

/** Deteksi pelanggaran unique `schedule_id` (ER_DUP_ENTRY) dari driver MySQL. */
export function isDuplicateEntryError(error: unknown): boolean {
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
