import { Injectable } from '@nestjs/common';
import { shiftWindow, ShiftWindowShift } from '../../../common/utils/attendance.util';
import {
  haversineMeters,
  MysqlPointRaw,
  parseMysqlPoint,
} from '../../../common/utils/geo.util';

export type GeofenceStatus =
  | 'VALID'
  | 'OUT_OF_RADIUS'
  | 'LOW_GPS_ACCURACY'
  | 'NO_REGISTERED_POINT';

export type AuditStatus = 'VALID' | 'FLAGGED' | GeofenceStatus;

export type FreshnessReason = 'EXPIRED_REQUEST';

export interface FreshnessAnalysis {
  isAllowed: boolean;
  reason?: FreshnessReason;
}

export type PunchBlockReason =
  | 'PARALLEL_SESSION_ACTIVE'
  | 'SESSION_EXPIRED';

export interface PunchBlock {
  reason: PunchBlockReason;
  message: string;
  relatedScheduleId?: number;
  relatedShiftCode?: string | null;
}

export interface SessionGuardShift extends ShiftWindowShift {
  code?: string | null;
}

export interface SessionGuardParticipant {
  scheduleId: number;
  shiftCode?: string | null;
  hasOpenAttendance: boolean;
}

export type GuardAction = 'IN' | 'OUT';

export interface GeofenceAnalysis {
  status: GeofenceStatus;
  distanceMeters: number | null;
}

export interface DeviceAnalysis {
  isSuspicious: boolean;
  flags: string[];
}

export interface AuditSummary {
  geofence: GeofenceAnalysis;
  device: DeviceAnalysis;
  auditFlags: string[];
  auditStatus: AuditStatus;
}

const PLATFORM_UA_TOKENS: Record<string, string[]> = {
  win32: ['windows'],
  win64: ['windows'],
  windows: ['windows'],
  macintel: ['macintosh', 'mac os'],
  macppc: ['macintosh', 'mac os'],
  mac: ['macintosh', 'mac os'],
  linux: ['linux'],
  'linux x86_64': ['linux'],
  'linux armv8l': ['linux'],
  android: ['android'],
  iphone: ['iphone'],
  ipad: ['ipad'],
};

/**
 * Layanan domain absensi yang stateless (tanpa I/O): kesegaran permintaan,
 * guard sesi (paralel multi-sesi & jendela shift kedaluwarsa), geofencing
 * terhadap titik karyawan, dan audit integritas perangkat.
 */
@Injectable()
export class AttendanceUtilityService {
  private readonly DEFAULT_RADIUS_METERS = 100;
  private readonly MAX_GPS_ACCURACY_METERS = 250;
  private readonly REPLAY_WINDOW_SECONDS = 60;

  analyzeRequestFreshness(params: {
    clientTimestampMs?: number;
    serverTimestampMs?: number;
  }): FreshnessAnalysis {
    if (params.clientTimestampMs !== undefined) {
      const now = params.serverTimestampMs ?? Date.now();
      const diffSeconds = Math.abs(now - params.clientTimestampMs) / 1000;
      if (diffSeconds > this.REPLAY_WINDOW_SECONDS) {
        return { isAllowed: false, reason: 'EXPIRED_REQUEST' };
      }
    }
    return { isAllowed: true };
  }

  /**
   * Guard jendela shift: Clock-In maupun Clock-Out ditolak setelah jam akhir
   * shift (termasuk shift cross-day yang berakhir +1 hari). Koreksi record
   * yang sudah lewat jendela menjadi kewenangan HRD.
   */
  analyzePunchWindow(params: {
    scheduleId: number;
    action: GuardAction;
    workDate: string;
    shift: SessionGuardShift;
    now: Date;
  }): PunchBlock | null {
    const window = shiftWindow(params.workDate, params.shift);
    if (params.now <= window.end) {
      return null;
    }
    const code = params.shift.code?.trim() || `jadwal #${params.scheduleId}`;
    const endLabel = `${params.shift.endTime.slice(0, 5)}${
      params.shift.isCrossDay ? ' +1d' : ''
    } WIB`;
    const actionLabel = params.action === 'IN' ? 'Clock-In' : 'Clock-Out';
    return {
      reason: 'SESSION_EXPIRED',
      message: `Sesi ${code} sudah melewati jam akhir shift (${endLabel}). ${actionLabel} ditolak; hubungi HRD untuk koreksi.`,
      relatedScheduleId: params.scheduleId,
      relatedShiftCode: params.shift.code ?? null,
    };
  }

  /**
   * Guard paralel multi-sesi: Clock-In sesi lain ditolak selama masih ada
   * sesi yang belum Clock-Out. Clock-Out sesi terbuka tetap diizinkan agar
   * sesi bisa ditutup.
   */
  analyzeParallelMultiAttendance(params: {
    targetScheduleId: number;
    action: GuardAction;
    sessions: SessionGuardParticipant[];
  }): PunchBlock | null {
    if (params.action !== 'IN') {
      return null;
    }
    const blocking = params.sessions.find(
      (item) =>
        item.scheduleId !== params.targetScheduleId && item.hasOpenAttendance,
    );
    if (!blocking) {
      return null;
    }
    const code = blocking.shiftCode?.trim() || `jadwal #${blocking.scheduleId}`;
    return {
      reason: 'PARALLEL_SESSION_ACTIVE',
      message: `Sesi ${code} masih terbuka (belum Clock-Out). Silakan Clock-Out terlebih dahulu sebelum Clock-In sesi lain.`,
      relatedScheduleId: blocking.scheduleId,
      relatedShiftCode: blocking.shiftCode ?? null,
    };
  }

  /**
   * Komposisi guard untuk satu sesi target: jendela shift dievaluasi lebih
   * dulu (terminal, butuh HRD), lalu paralel multi-sesi (bisa diselesaikan
   * karyawan dengan Clock-Out sesi lain).
   */
  analyzeSessionBlock(params: {
    targetScheduleId: number;
    action: GuardAction;
    workDate: string;
    shift: SessionGuardShift | null;
    sessions: SessionGuardParticipant[];
    now: Date;
  }): PunchBlock | null {
    if (params.shift) {
      const windowBlock = this.analyzePunchWindow({
        scheduleId: params.targetScheduleId,
        action: params.action,
        workDate: params.workDate,
        shift: params.shift,
        now: params.now,
      });
      if (windowBlock) {
        return windowBlock;
      }
    }
    return this.analyzeParallelMultiAttendance({
      targetScheduleId: params.targetScheduleId,
      action: params.action,
      sessions: params.sessions,
    });
  }

  analyzeGeofencing(params: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    employeeHomePoint: MysqlPointRaw;
    radiusMeters?: number;
  }): GeofenceAnalysis {
    const home = parseMysqlPoint(params.employeeHomePoint);
    if (
      !home ||
      params.latitude === undefined ||
      params.longitude === undefined
    ) {
      return { status: 'NO_REGISTERED_POINT', distanceMeters: null };
    }

    if (
      params.accuracy !== undefined &&
      (params.accuracy <= 0 || params.accuracy > this.MAX_GPS_ACCURACY_METERS)
    ) {
      return { status: 'LOW_GPS_ACCURACY', distanceMeters: null };
    }

    const radius = params.radiusMeters ?? this.DEFAULT_RADIUS_METERS;
    const distanceMeters = Math.round(
      haversineMeters(
        { latitude: params.latitude, longitude: params.longitude },
        home,
      ),
    );

    return {
      status: distanceMeters <= radius ? 'VALID' : 'OUT_OF_RADIUS',
      distanceMeters,
    };
  }

  analyzeWebDevice(params: {
    headerUserAgent?: string;
    reportedPlatform?: string;
    isNativeGeolocation?: boolean;
    isDeviceUsedByOtherUserToday: boolean;
  }): DeviceAnalysis {
    const flags: string[] = [];

    if (params.isDeviceUsedByOtherUserToday) {
      flags.push('DEVICE_SHARED_ACROSS_ACCOUNTS');
    }
    if (params.isNativeGeolocation === false) {
      flags.push('MODIFIED_GEOLOCATION_API');
    }
    if (
      params.headerUserAgent &&
      params.reportedPlatform &&
      !this.platformMatchesUserAgent(
        params.headerUserAgent,
        params.reportedPlatform,
      )
    ) {
      flags.push('USER_AGENT_MISMATCH');
    }

    return { isSuspicious: flags.length > 0, flags };
  }

  summarizeAudit(
    geofence: GeofenceAnalysis,
    device: DeviceAnalysis,
  ): AuditSummary {
    const auditFlags = [
      ...device.flags,
      ...(geofence.status !== 'VALID' ? [geofence.status] : []),
    ];
    const auditStatus: AuditStatus = device.isSuspicious
      ? 'FLAGGED'
      : geofence.status;
    return { geofence, device, auditFlags, auditStatus };
  }

  private platformMatchesUserAgent(
    headerUserAgent: string,
    reportedPlatform: string,
  ): boolean {
    const userAgent = headerUserAgent.toLowerCase();
    const platform = reportedPlatform.trim().toLowerCase();
    if (!userAgent || !platform) {
      return true;
    }
    const tokens = PLATFORM_UA_TOKENS[platform];
    if (tokens) {
      return tokens.some((token) => userAgent.includes(token));
    }
    return userAgent.includes(platform);
  }
}
