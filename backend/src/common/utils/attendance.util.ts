import { Shift } from '../../modules/shifts/entities/shift.entity';

export interface ShiftWindow {
  start: Date;
  end: Date;
}

/** Format tanggal lokal server (YYYY-MM-DD) tanpa konversi UTC. */
export function toDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function atTime(dateOnly: string, time: string): Date {
  return new Date(`${dateOnly}T${time.slice(0, 8)}`);
}

export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
}

/** Subset kolom shift yang dibutuhkan perhitungan jendela waktu. */
export type ShiftWindowShift = Pick<
  Shift,
  'startTime' | 'endTime' | 'isCrossDay'
>;

/** Jendela shift pada tanggal mulai; shift cross-day berakhir keesokan harinya. */
export function shiftWindow(
  workDate: string,
  shift: ShiftWindowShift,
): ShiftWindow {
  const start = atTime(workDate, shift.startTime);
  const endDate = shift.isCrossDay ? toDateOnly(addDays(parseDateOnly(workDate), 1)) : workDate;
  const end = atTime(endDate, shift.endTime);
  if (end < start) {
    end.setDate(end.getDate() + 1);
  }
  return { start, end };
}

/** BR-04: telat dihitung setelah start_time + grace_late_minutes. */
export function computeLateMinutes(
  workDate: string,
  shift: Shift,
  punchedAt: Date,
): number {
  const { start } = shiftWindow(workDate, shift);
  return Math.max(0, minutesBetween(start, punchedAt) - shift.graceLateMinutes);
}

export function computeActualWorkMinutes(
  clockIn: Date,
  clockOut: Date,
  breakMinutes: number,
): number {
  return Math.max(0, minutesBetween(clockIn, clockOut) - breakMinutes);
}
