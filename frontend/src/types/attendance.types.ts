import { Employee } from './employee.types';
import { Shift } from './shift.types';

export type AttendanceStatus =
  | 'PRESENT'
  | 'LATE'
  | 'ABSENT'
  | 'LEAVE'
  | 'SICK'
  | 'HOLIDAY'
  | 'OFF';

export interface AttendanceSchedule {
  id: number;
  workDate: string;
  isOffDay: boolean;
  shift: Shift | null;
}

export interface AttendanceRecord {
  id: number;
  attendanceDate: string;
  clockIn: string | null;
  clockOut: string | null;
  clockInPhotoUrl: string | null;
  clockOutPhotoUrl: string | null;
  status: AttendanceStatus;
  lateMinutes: number;
  actualWorkMinutes: number;
  isLocked: boolean;
  employee: Employee;
  schedule: AttendanceSchedule | null;
}

export interface AttendanceLog {
  id: number;
  punchedAt: string;
  punchType: 'IN' | 'OUT' | 'AUTO';
  source: string;
  photoUrl: string;
  latitude: number | null;
  longitude: number | null;
  rawPayload: Record<string, unknown> | null;
}

export interface MonitoringResponse {
  items: AttendanceRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface AttendanceLogsResponse {
  employee: Employee;
  date: string | null;
  logs: AttendanceLog[];
}

