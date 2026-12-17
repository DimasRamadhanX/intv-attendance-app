import { WorkArrangement } from '../constants/work-arrangement';
import { Employee } from './employee.types';
import { Shift } from './shift.types';

export type GeofenceStatus =
  | 'VALID'
  | 'OUT_OF_RADIUS'
  | 'LOW_GPS_ACCURACY'
  | 'NO_REGISTERED_POINT';

export type AuditStatus = 'VALID' | 'FLAGGED' | GeofenceStatus;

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
  workArrangement: WorkArrangement | null;
  gpsAccuracyM: number | null;
  geofenceStatus: GeofenceStatus | null;
  geofenceDistanceM: number | null;
  auditStatus: AuditStatus | null;
  auditFlags: string[] | null;
  deviceFingerprint: string | null;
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

export type PunchAction = 'IN' | 'OUT';

export type PunchBlockReason =
  | 'PARALLEL_SESSION_ACTIVE'
  | 'SESSION_EXPIRED';

export interface SessionPunchBlock {
  reason: PunchBlockReason;
  message: string;
  relatedScheduleId?: number;
  relatedShiftCode?: string | null;
}

export interface TodaySessionAttendance {
  id: number;
  scheduleId: number | null;
  attendanceDate: string;
  clockIn: string | null;
  clockOut: string | null;
  clockInPhotoUrl: string | null;
  clockOutPhotoUrl: string | null;
  status: AttendanceStatus;
  lateMinutes: number;
  actualWorkMinutes: number;
  isLocked: boolean;
}

export interface TodaySession {
  scheduleId: number;
  workDate: string;
  isCarryOver: boolean;
  isOffDay: boolean;
  notes: string | null;
  shift: Shift | null;
  attendance: TodaySessionAttendance | null;
  nextAction: PunchAction | null;
  punchBlock?: SessionPunchBlock | null;
}

export interface MyTodayEmployee {
  id: number;
  employeeCode: string;
  fullName: string;
  position: string | null;
  workArrangement: WorkArrangement;
  email: string | null;
  department: { id: number; code: string; name: string } | null;
}

export interface MyTodayResponse {
  serverTime: string;
  date: string;
  employee: MyTodayEmployee;
  sessions: TodaySession[];
}

export interface MyHistoryResponse {
  items: AttendanceRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface PunchResponse {
  action: PunchAction;
  idempotent: boolean;
  scheduleId: number;
  attendanceId: number;
  attendance: AttendanceRecord;
  logId: number;
  serverTime: string;
}

