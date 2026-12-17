import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { PunchType } from '../../../common/constants/attendance.constant';
import { AttendanceAuditService } from './attendance-audit.service';
import {
  AuditContext,
  FailureReason,
  FailureStatus,
  PunchDecision,
  PunchFailure,
  PunchInput,
  PunchResponseData,
  StoredLog,
} from '../types/attendance-punch.types';
import { PunchAction } from '../dto/punch-attendance.dto';
import { AttendanceLog } from '../entities/attendance-log.entity';

/**
 * Akses tulis/baca `attendance_logs`: pencarian idempotency key, replay
 * snapshot, dan append log sukses/gagal. Tidak pernah menyentuh tabel
 * `attendances`.
 */
@Injectable()
export class AttendanceLogService {
  constructor(private readonly auditService: AttendanceAuditService) {}

  async findLogByIdempotencyKey(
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

  resolveIdempotentReplay(log: StoredLog): PunchDecision {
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

  async appendFailureLog(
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
      ...this.auditService.auditColumns(audit),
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
        audit: this.auditService.serializeAudit(audit),
        ...(extra ?? {}),
      },
    });
    await manager.save(AttendanceLog, log);
  }

  async appendSuccessLog(
    manager: EntityManager,
    input: PunchInput,
    audit: AuditContext,
    now: Date,
    details: {
      action: PunchAction;
      scheduleId: number;
      attendanceId: number;
      snapshot: PunchResponseData;
    },
  ): Promise<AttendanceLog> {
    const log = manager.create(AttendanceLog, {
      employeeId: input.employeeId,
      punchedAt: now,
      punchType: details.action === 'IN' ? PunchType.IN : PunchType.OUT,
      source: input.source,
      photoUrl: input.photoUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      ...this.auditService.auditColumns(audit),
      rawPayload: {
        result: 'SUCCESS',
        idempotencyKey: input.idempotencyKey,
        actor: { ...input.actor },
        action: details.action,
        scheduleId: details.scheduleId,
        attendanceId: details.attendanceId,
        audit: this.auditService.serializeAudit(audit),
        response: details.snapshot,
      },
    });
    return manager.save(AttendanceLog, log);
  }
}
