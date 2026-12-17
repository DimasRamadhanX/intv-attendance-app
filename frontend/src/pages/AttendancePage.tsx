import { useCallback, useEffect, useMemo, useState } from 'react';
import { PunchModal } from '../components/attendance/PunchModal';
import { TodaySessions } from '../components/attendance/TodaySessions';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { API_ENDPOINTS } from '../constants/routes';
import {
  WORK_ARRANGEMENT_UNAVAILABLE_MESSAGE,
  WorkArrangement,
} from '../constants/work-arrangement';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage, resolveAssetUrl } from '../lib/api';
import { formatDate, formatTime, formatTimeOfDate } from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import {
  AttendanceRecord,
  MyHistoryResponse,
  MyTodayResponse,
  PunchAction,
  PunchResponse,
  TodaySession,
} from '../types/attendance.types';

const DEFAULT_LIMIT = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50];
const AUTO_REFRESH_MS = 60_000;

const WIB_TIME_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const WIB_DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function formatWibTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return WIB_TIME_FORMAT.format(date).replace(/\./g, ':');
}

function formatWibDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return WIB_DATE_FORMAT.format(date);
}

function isClockOutNextDay(
  attendanceDate: string,
  clockOut: string | null,
): boolean {
  if (!clockOut) {
    return false;
  }
  const date = new Date(clockOut);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}` > attendanceDate;
}

interface PunchTarget {
  session: TodaySession;
  action: PunchAction;
}

export function AttendancePage() {
  const { user } = useAuth();
  const [today, setToday] = useState<MyTodayResponse | null>(null);
  const [loadingToday, setLoadingToday] = useState(true);
  const [todayError, setTodayError] = useState('');
  const [serverOffsetMs, setServerOffsetMs] = useState<number | null>(null);
  const [clockTick, setClockTick] = useState(0);
  const [history, setHistory] = useState<MyHistoryResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: DEFAULT_LIMIT,
  });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [punchTarget, setPunchTarget] = useState<PunchTarget | null>(null);
  const [notice, setNotice] = useState('');

  // Setelah `my-today` termuat pakai nilai tersier (paling segar); sebelum itu
  // pakai payload auth agar karyawan WFO tidak sempat melihat UI presensi.
  const workArrangement: WorkArrangement | null = today
    ? today.employee.workArrangement
    : (user?.workArrangement ?? null);
  const isWorkArrangementBlocked = workArrangement === 'WFO';

  const applyToday = useCallback((data: MyTodayResponse) => {
    setToday(data);
    const serverMs = new Date(data.serverTime).getTime();
    if (!Number.isNaN(serverMs)) {
      setServerOffsetMs(serverMs - Date.now());
    }
    setTodayError('');
  }, []);

  const loadToday = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoadingToday(true);
      }
      try {
        const response = await api.get<ApiEnvelope<MyTodayResponse>>(
          API_ENDPOINTS.ATTENDANCE_MY_TODAY,
        );
        applyToday(response.data.data);
      } catch (err) {
        setTodayError(getErrorMessage(err));
      } finally {
        if (!silent) {
          setLoadingToday(false);
        }
      }
    },
    [applyToday],
  );

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const response = await api.get<ApiEnvelope<MyHistoryResponse>>(
        API_ENDPOINTS.ATTENDANCE_MY_HISTORY,
        { params: { page, limit } },
      );
      setHistory(response.data.data);
      setHistoryError('');
    } catch (err) {
      setHistoryError(getErrorMessage(err));
    } finally {
      setLoadingHistory(false);
    }
  }, [page, limit]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  useEffect(() => {
    if (isWorkArrangementBlocked) {
      return;
    }
    loadHistory();
  }, [loadHistory, historyRefreshKey, isWorkArrangementBlocked]);

  useEffect(() => {
    if (isWorkArrangementBlocked) {
      setPunchTarget(null);
      setNotice('');
    }
  }, [isWorkArrangementBlocked]);

  useEffect(() => {
    const timer = setInterval(() => setClockTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadToday(true);
      }
    }, AUTO_REFRESH_MS);
    const handleFocus = () => loadToday(true);
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadToday]);

  const serverNow = useMemo(() => {
    if (serverOffsetMs === null) {
      return null;
    }
    return new Date(Date.now() + serverOffsetMs);
  }, [serverOffsetMs, clockTick]);

  // Peringatan guard sesi dari server (mis. sesi lain masih terbuka / shift
  // sudah lewat jam akhir) — ditampilkan sebagai breadcrumb warning di atas
  // daftar jadwal dan tombol punch sesi terkait ikut dinonaktifkan.
  const sessionWarnings = useMemo(() => {
    const messages: string[] = [];
    for (const session of today?.sessions ?? []) {
      const message = session.punchBlock?.message;
      if (message && !messages.includes(message)) {
        messages.push(message);
      }
    }
    return messages;
  }, [today]);

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    setPage(1);
  };

  const handleRefresh = () => {
    setNotice('');
    loadToday();
    setHistoryRefreshKey((key) => key + 1);
  };

  const handleOpenPunch = async (session: TodaySession) => {
    const expectedAction = session.nextAction;
    if (!expectedAction || session.punchBlock) {
      return;
    }
    setNotice('');
    try {
      // Ambil data terbaru dulu agar tidak membuka modal untuk state yang sudah basi.
      const response = await api.get<ApiEnvelope<MyTodayResponse>>(
        API_ENDPOINTS.ATTENDANCE_MY_TODAY,
      );
      applyToday(response.data.data);
      const freshSession = response.data.data.sessions.find(
        (item) => item.scheduleId === session.scheduleId,
      );
      if (!freshSession || !freshSession.nextAction) {
        setNotice('Status sesi ini sudah berubah. Data terbaru telah dimuat ulang.');
        return;
      }
      if (freshSession.punchBlock) {
        // Guard sesi aktif (mis. sesi lain belum Clock-Out / shift kedaluwarsa);
        // banner warning sudah tampil dari data terbaru.
        return;
      }
      setPunchTarget({ session: freshSession, action: freshSession.nextAction });
    } catch {
      if (!session.punchBlock) {
        setPunchTarget({ session, action: expectedAction });
      }
    }
  };

  const handlePunchSuccess = (result: PunchResponse) => {
    setPunchTarget(null);
    const label = result.action === 'IN' ? 'Clock-In' : 'Clock-Out';
    setNotice(
      `${label} berhasil dicatat pada ${formatWibTime(result.serverTime)} WIB${
        result.idempotent
          ? ' (mengembalikan hasil permintaan sebelumnya, tidak tercatat ganda)'
          : ''
      }.`,
    );
    setPage(1);
    setHistoryRefreshKey((key) => key + 1);
    loadToday(true);
  };

  const handlePunchConflict = () => {
    setNotice(
      'Permintaan presensi ditolak karena state terbaru sudah berubah (mis. sesi lain masih terbuka atau baru diproses). Data terbaru sedang dimuat ulang.',
    );
    loadToday(true);
    setHistoryRefreshKey((key) => key + 1);
  };

  const columns: DataTableColumn<AttendanceRecord>[] = [
    {
      key: 'date',
      header: 'Tanggal',
      className: 'tabular',
      render: (record) => formatDate(record.attendanceDate),
    },
    {
      key: 'shift',
      header: 'Shift',
      className: 'tabular',
      render: (record) =>
        record.schedule?.shift ? (
          <>
            <strong>{record.schedule.shift.code}</strong>
            <span className="muted">
              {formatTime(record.schedule.shift.startTime)}-
              {formatTime(record.schedule.shift.endTime)}
              {record.schedule.shift.isCrossDay ? ' +1d' : ''}
            </span>
          </>
        ) : (
          '-'
        ),
    },
    {
      key: 'clockIn',
      header: 'Clock-In',
      className: 'tabular',
      render: (record) => formatTimeOfDate(record.clockIn),
    },
    {
      key: 'clockOut',
      header: 'Clock-Out',
      className: 'tabular',
      render: (record) =>
        `${formatTimeOfDate(record.clockOut)}${
          isClockOutNextDay(record.attendanceDate, record.clockOut) ? ' +1d' : ''
        }`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (record) => (
        <span className={`badge badge-${record.status.toLowerCase()}`}>
          {record.status}
          {record.status === 'LATE' && record.lateMinutes > 0
            ? ` +${record.lateMinutes}m`
            : ''}
        </span>
      ),
    },
    {
      key: 'photos',
      header: 'Bukti Foto',
      render: (record) => {
        const clockInPhoto = resolveAssetUrl(record.clockInPhotoUrl);
        const clockOutPhoto = resolveAssetUrl(record.clockOutPhotoUrl);
        if (!clockInPhoto && !clockOutPhoto) {
          return '-';
        }
        return (
          <>
            {clockInPhoto && (
              <a href={clockInPhoto} target="_blank" rel="noreferrer">
                Clock-In
              </a>
            )}
            {clockInPhoto && clockOutPhoto && ' · '}
            {clockOutPhoto && (
              <a href={clockOutPhoto} target="_blank" rel="noreferrer">
                Clock-Out
              </a>
            )}
          </>
        );
      },
    },
  ];

  const employeeLabel = today
    ? `${today.employee.fullName} · ${today.employee.employeeCode}${
        today.employee.department ? ` · ${today.employee.department.name}` : ''
      }`
    : user?.employeeName || user?.email || 'Portal karyawan';

  if (isWorkArrangementBlocked) {
    return (
      <section className="page employee-portal">
        <div className="card attendance-unavailable">
          <span className="badge badge-wfo">WFO</span>
          <p className="attendance-unavailable-caption">
            {WORK_ARRANGEMENT_UNAVAILABLE_MESSAGE}
          </p>
          <p className="muted attendance-unavailable-employee">
            {employeeLabel}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="page employee-portal">
      <header className="page-header">
        <div>
          <h1>
            Presensi WFH
            {workArrangement && (
              <span
                className={`badge badge-${workArrangement.toLowerCase()}`}
                style={{ marginLeft: 8, verticalAlign: 'middle' }}
              >
                {workArrangement}
              </span>
            )}
          </h1>
          <p>{employeeLabel}</p>
        </div>
        <div className="server-clock">
          <span className="muted">Waktu server</span>
          <strong className="tabular">
            {serverNow
              ? `${formatWibDate(serverNow.toISOString())} ${formatWibTime(
                  serverNow.toISOString(),
                )} WIB`
              : '-'}
          </strong>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleRefresh}
            disabled={loadingToday}
          >
            {loadingToday ? 'Memuat...' : 'Muat ulang'}
          </button>
        </div>
      </header>

      {notice && <p className="notice">{notice}</p>}
      {todayError && <p className="form-error">{todayError}</p>}

      <div className="card employee-section">
        <div className="employee-section-head">
          <h2 className="section-title">Jadwal Hari Ini</h2>
          {today && (
            <span className="muted tabular">
              {formatDate(today.date)} · {today.sessions.length} sesi
            </span>
          )}
        </div>
        {today && sessionWarnings.length > 0 && (
          <div className="notice notice-warning" role="status">
            {sessionWarnings.map((message) => (
              <p key={message} className="notice-line">
                {message}
              </p>
            ))}
          </div>
        )}
        {loadingToday && !today ? (
          <p className="muted">Memuat jadwal...</p>
        ) : today ? (
          <TodaySessions sessions={today.sessions} onPunch={handleOpenPunch} />
        ) : (
          <p className="muted">Belum ada data jadwal.</p>
        )}
      </div>

      <div className="employee-section-head">
        <h2 className="section-title">Riwayat Absensi Pribadi</h2>
      </div>
      {historyError && <p className="form-error">{historyError}</p>}

      <DataTable
        columns={columns}
        rows={history.items}
        rowKey={(record) => record.id}
        loading={loadingHistory}
        loadingText="Memuat riwayat..."
        emptyText="Belum ada riwayat absensi."
        pagination={{
          page,
          limit,
          total: history.total,
          onPageChange: setPage,
          itemLabel: 'baris',
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          onLimitChange: handleLimitChange,
        }}
      />

      {punchTarget && (
        <PunchModal
          session={punchTarget.session}
          action={punchTarget.action}
          serverOffsetMs={serverOffsetMs}
          onClose={() => setPunchTarget(null)}
          onSuccess={handlePunchSuccess}
          onConflict={handlePunchConflict}
        />
      )}
    </section>
  );
}

