import { formatDate, formatTime, formatTimeOfDate } from '../../lib/format';
import { TodaySession } from '../../types/attendance.types';

interface TodaySessionsProps {
  sessions: TodaySession[];
  onPunch: (session: TodaySession) => void;
  disabled?: boolean;
}

export function TodaySessions({
  sessions,
  onPunch,
  disabled = false,
}: TodaySessionsProps) {
  if (sessions.length === 0) {
    return <p className="muted">Tidak ada jadwal shift untuk hari ini.</p>;
  }

  return (
    <div className="session-grid">
      {sessions.map((session) => {
        const shift = session.shift;
        const attendance = session.attendance;
        const isOffDay = session.isOffDay || !shift;
        const block = session.punchBlock ?? null;

        return (
          <article
            key={session.scheduleId}
            className={`session-card${
              session.isCarryOver ? ' session-card-carry' : ''
            }${isOffDay ? ' session-card-off' : ''}`}
          >
            <div className="session-main">
              <div className="session-title-row">
                <h3>{shift ? `${shift.code} · ${shift.name}` : 'Hari Libur'}</h3>
                {session.isCarryOver && (
                  <span className="badge badge-late">Lanjutan shift kemarin</span>
                )}
                {session.isOffDay && (
                  <span className="badge badge-off">OFF</span>
                )}
                {attendance?.isLocked && (
                  <span className="badge badge-off">TERKUNCI</span>
                )}
              </div>

              {shift && (
                <p className="session-time tabular">
                  {formatTime(shift.startTime)}&ndash;{formatTime(shift.endTime)}
                  {shift.isCrossDay ? ' +1d' : ''}
                  <span className="muted">
                    {' '}
                    &middot; toleransi telat {shift.graceLateMinutes} menit
                  </span>
                </p>
              )}

              <p className="muted">
                Tanggal kerja: {formatDate(session.workDate)}
                {session.notes ? ` · ${session.notes}` : ''}
              </p>

              {!isOffDay && (
                <dl className="session-attendance">
                  <div>
                    <dt>Clock-In</dt>
                    <dd className="tabular">
                      {formatTimeOfDate(attendance?.clockIn ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt>Clock-Out</dt>
                    <dd className="tabular">
                      {formatTimeOfDate(attendance?.clockOut ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>
                      {attendance ? (
                        <span
                          className={`badge badge-${attendance.status.toLowerCase()}`}
                        >
                          {attendance.status}
                          {attendance.status === 'LATE' &&
                          attendance.lateMinutes > 0
                            ? ` +${attendance.lateMinutes}m`
                            : ''}
                        </span>
                      ) : (
                        <span className="badge badge-off">BELUM ABSEN</span>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
            </div>

            {!isOffDay && (
              <div className="session-actions">
                {session.nextAction ? (
                  <div className="session-action-stack">
                    {block && (
                      <p className="session-block-warning" role="status">
                        {block.message}
                      </p>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onPunch(session)}
                      disabled={disabled || Boolean(block)}
                      title={block?.message}
                    >
                      {session.nextAction === 'IN' ? 'Clock-In' : 'Clock-Out'}
                    </button>
                  </div>
                ) : (
                  <span className="muted session-complete">
                    {attendance?.isLocked ? 'Terkunci' : 'Sesi selesai'}
                  </span>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
