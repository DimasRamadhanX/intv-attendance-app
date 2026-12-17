import { Injectable } from '@nestjs/common';
import {
  haversineMeters,
  MysqlPointRaw,
  parseMysqlPoint,
} from '../../common/utils/geo.util';

export type GeofenceStatus =
  | 'VALID'
  | 'OUT_OF_RADIUS'
  | 'LOW_GPS_ACCURACY'
  | 'NO_REGISTERED_POINT';

export type AuditStatus = 'VALID' | 'FLAGGED' | GeofenceStatus;

export type IdempotencyReason =
  | 'DUPLICATE_REQUEST'
  | 'ALREADY_CLOCKED_IN'
  | 'EXPIRED_REQUEST';

export interface IdempotencyAnalysis {
  isAllowed: boolean;
  reason?: IdempotencyReason;
}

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
 * Layanan domain absensi yang stateless (tanpa I/O): validasi idempotensi
 * waktu, geofencing terhadap titik karyawan, dan audit integritas perangkat.
 */
@Injectable()
export class AttendanceUtilityService {
  private readonly DEFAULT_RADIUS_METERS = 100;
  private readonly MAX_GPS_ACCURACY_METERS = 250;
  private readonly REPLAY_WINDOW_SECONDS = 60;

  analyzeIdempotency(params: {
    hasClockedInToday: boolean;
    isDuplicateIdempotencyKey: boolean;
    clientTimestampMs?: number;
    serverTimestampMs?: number;
  }): IdempotencyAnalysis {
    if (params.isDuplicateIdempotencyKey) {
      return { isAllowed: false, reason: 'DUPLICATE_REQUEST' };
    }
    if (params.hasClockedInToday) {
      return { isAllowed: false, reason: 'ALREADY_CLOCKED_IN' };
    }
    if (params.clientTimestampMs !== undefined) {
      const now = params.serverTimestampMs ?? Date.now();
      const diffSeconds = Math.abs(now - params.clientTimestampMs) / 1000;
      if (diffSeconds > this.REPLAY_WINDOW_SECONDS) {
        return { isAllowed: false, reason: 'EXPIRED_REQUEST' };
      }
    }
    return { isAllowed: true };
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
