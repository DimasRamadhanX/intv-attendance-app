import { UserRole } from '../../../common/constants/roles.constant';
import { EmployeeSchedule } from '../../schedules/entities/employee-schedule.entity';
import { AuditStatus, GeofenceStatus } from '../services/attendance-utility.service';
import { PunchAction } from '../dto/punch-attendance.dto';
import { Attendance } from '../entities/attendance.entity';

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;
export const SOURCE_WEB_WFH = 'WEB_WFH';

export type FailureStatus = 'bad_request' | 'conflict';

export type FailureReason =
  | 'RACE_CONFLICT'
  | 'SESSION_COMPLETED'
  | 'SESSION_LOCKED'
  | 'NO_ACTIVE_SESSION'
  | 'SCHEDULE_NOT_PUNCHABLE'
  | 'EXPIRED_REQUEST'
  | 'WORK_ARRANGEMENT_UNAVAILABLE'
  | 'PARALLEL_SESSION_ACTIVE'
  | 'SESSION_EXPIRED';

export interface PunchFailure {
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

export interface AuditEmployeeSnapshot {
  workArrangement: string | null;
  homeLongitude: number | string | null;
  homeLatitude: number | string | null;
}

export interface AuditContext {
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

export interface SessionContext {
  schedule: EmployeeSchedule;
  attendance: Attendance | null;
  isCarryOver: boolean;
  nextAction: PunchAction | null;
}

export interface StoredLog {
  id: number;
  rawPayload: Record<string, unknown> | null;
}

export type PunchDecision =
  | { ok: true; response: PunchResponseData }
  | { ok: false; failure: PunchFailure };

export type SelectionResult =
  | { session: SessionContext }
  | { failure: PunchFailure };
