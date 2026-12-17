import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  addDays,
  parseDateOnly,
  toDateOnly,
} from '../../../common/utils/attendance.util';
import {
  AuditContext,
  AuditEmployeeSnapshot,
  PunchInput,
} from '../types/attendance-punch.types';
import { AttendanceUtilityService } from './attendance-utility.service';

/**
 * Penyusun konteks audit punch (geofence, perangkat, fingerprint) dan
 * pemetaannya ke kolom `attendance_logs`. Murni membaca data pendukung.
 */
@Injectable()
export class AttendanceAuditService {
  constructor(private readonly attendanceUtility: AttendanceUtilityService) {}

  async buildAuditContext(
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

  async isDeviceUsedByOtherUserToday(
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

  auditColumns(audit: AuditContext) {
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

  serializeAudit(audit: AuditContext): Record<string, unknown> {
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
}
