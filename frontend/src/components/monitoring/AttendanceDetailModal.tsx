import { useEffect, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage, resolveAssetUrl } from '../../lib/api';
import {
  formatDate,
  formatDateTime,
  formatTime,
  formatTimeOfDate,
} from '../../lib/format';
import { ApiEnvelope } from '../../types/api.types';
import {
  AttendanceLogsResponse,
  AttendanceRecord,
  AuditStatus,
} from '../../types/attendance.types';
import { Modal } from '../common/Modal';

function auditBadgeClass(status: AuditStatus | null): string {
  if (!status) {
    return 'badge badge-off';
  }
  if (status === 'VALID') {
    return 'badge badge-present';
  }
  if (
    status === 'FLAGGED' ||
    status === 'OUT_OF_RADIUS' ||
    status === 'LOW_GPS_ACCURACY'
  ) {
    return 'badge badge-late';
  }
  return 'badge badge-off';
}

function formatMeters(value: number | null): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '-';
  }
  return `${Math.round(Number(value))} m`;
}

interface AttendanceDetailModalProps {
  record: AttendanceRecord;
  onClose: () => void;
}

export function AttendanceDetailModal({
  record,
  onClose,
}: AttendanceDetailModalProps) {
  const [logs, setLogs] = useState<AttendanceLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadLogs = async () => {
      try {
        const response = await api.get<ApiEnvelope<AttendanceLogsResponse>>(
          API_ENDPOINTS.monitoringLogs(record.employee.id),
          { params: { date: record.attendanceDate } },
        );
        setLogs(response.data.data);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    };
    loadLogs();
  }, [record.employee.id, record.attendanceDate]);

  const shift = record.schedule?.shift ?? null;
  const clockInPhoto = resolveAssetUrl(record.clockInPhotoUrl);
  const clockOutPhoto = resolveAssetUrl(record.clockOutPhotoUrl);

  return (
    <Modal title="Detail Presensi" onClose={onClose} size="lg">
      <div className="detail-grid">
        <div>
          <span className="detail-label">Karyawan</span>
          <strong>{record.employee.fullName}</strong>
          <span className="muted">{record.employee.employeeCode}</span>
        </div>
        <div>
          <span className="detail-label">Departemen</span>
          <strong>{record.employee.department?.name ?? '-'}</strong>
        </div>
        <div>
          <span className="detail-label">Skema Kerja</span>
          <strong>
            <span
              className={`badge badge-${(
                record.employee.workArrangement ?? 'WFH'
              ).toLowerCase()}`}
            >
              {record.employee.workArrangement ?? '-'}
            </span>
          </strong>
        </div>
        <div>
          <span className="detail-label">Tanggal</span>
          <strong className="tabular">{formatDate(record.attendanceDate)}</strong>
        </div>
        <div>
          <span className="detail-label">Shift</span>
          <strong>
            {shift
              ? `${shift.code} (${formatTime(shift.startTime)}-${formatTime(shift.endTime)}${shift.isCrossDay ? ' +1d' : ''})`
              : '-'}
          </strong>
        </div>
        <div>
          <span className="detail-label">Clock-In</span>
          <strong className="tabular">
            {formatTimeOfDate(record.clockIn ? String(record.clockIn) : null)}
          </strong>
        </div>
        <div>
          <span className="detail-label">Clock-Out</span>
          <strong className="tabular">
            {formatTimeOfDate(record.clockOut ? String(record.clockOut) : null)}
          </strong>
        </div>
      </div>

      <div className="photo-grid">
        <figure className="photo-box">
          <figcaption>Foto Clock-In</figcaption>
          {clockInPhoto ? (
            <img src={clockInPhoto} alt="Foto clock-in" />
          ) : (
            <p className="muted">Tidak ada foto</p>
          )}
        </figure>
        <figure className="photo-box">
          <figcaption>Foto Clock-Out</figcaption>
          {clockOutPhoto ? (
            <img src={clockOutPhoto} alt="Foto clock-out" />
          ) : (
            <p className="muted">Tidak ada foto</p>
          )}
        </figure>
      </div>

      <h3 className="section-title">Raw Log Tap</h3>
      {loading && <p className="muted">Memuat log...</p>}
      {error && <p className="form-error">{error}</p>}
      {!loading && !error && logs && (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Tipe</th>
                <th>Sumber</th>
                <th>Foto</th>
                <th>Audit</th>
              </tr>
            </thead>
            <tbody>
              {logs.logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Tidak ada log tap pada tanggal ini.
                  </td>
                </tr>
              ) : (
                logs.logs.map((log) => {
                  const photo = resolveAssetUrl(log.photoUrl);
                  const flags = log.auditFlags ?? [];
                  return (
                    <tr key={log.id}>
                      <td className="tabular">{formatDateTime(log.punchedAt)}</td>
                      <td>{log.punchType}</td>
                      <td>{log.source}</td>
                      <td>
                        {photo ? (
                          <a href={photo} target="_blank" rel="noreferrer">
                            Lihat foto
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        {log.auditStatus ? (
                          <>
                            <span className={auditBadgeClass(log.auditStatus)}>
                              {log.auditStatus}
                            </span>
                            {log.geofenceStatus &&
                              log.geofenceStatus !== log.auditStatus && (
                                <span className="muted">
                                  {' '}
                                  · {log.geofenceStatus}
                                </span>
                              )}
                            <div className="muted" style={{ fontSize: 12 }}>
                              {log.geofenceDistanceM !== null && (
                                <>Jarak {formatMeters(log.geofenceDistanceM)}</>
                              )}
                              {log.gpsAccuracyM !== null && (
                                <>
                                  {log.geofenceDistanceM !== null ? ' · ' : ''}
                                  Akurasi ±{Math.round(Number(log.gpsAccuracyM))} m
                                </>
                              )}
                              {log.workArrangement && (
                                <> · {log.workArrangement}</>
                              )}
                            </div>
                            {flags.length > 0 && (
                              <div className="muted" style={{ fontSize: 12 }}>
                                Flag: {flags.join(', ')}
                              </div>
                            )}
                            {log.deviceFingerprint && (
                              <div className="muted" style={{ fontSize: 12 }}>
                                Perangkat: {log.deviceFingerprint.slice(0, 18)}…
                              </div>
                            )}
                          </>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
