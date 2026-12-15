import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AttendanceDetailModal } from '../components/monitoring/AttendanceDetailModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import {
  dateInputFromToday,
  formatDate,
  formatTime,
  formatTimeOfDate,
} from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import {
  AttendanceRecord,
  AttendanceStatus,
  MonitoringResponse,
} from '../types/attendance.types';
import { Department } from '../types/department.types';
import { Employee } from '../types/employee.types';

const PAGE_SIZE = 10;

const STATUS_OPTIONS: AttendanceStatus[] = [
  'PRESENT',
  'LATE',
  'ABSENT',
  'LEAVE',
  'SICK',
  'HOLIDAY',
  'OFF',
];

interface AttendanceGroup {
  key: string;
  employee: Employee;
  attendanceDate: string;
  records: AttendanceRecord[];
}

function groupRecords(records: AttendanceRecord[]): AttendanceGroup[] {
  const groups: AttendanceGroup[] = [];
  const index = new Map<string, AttendanceGroup>();
  for (const record of records) {
    const key = `${record.employee.id}|${record.attendanceDate}`;
    let group = index.get(key);
    if (!group) {
      group = {
        key,
        employee: record.employee,
        attendanceDate: record.attendanceDate,
        records: [],
      };
      index.set(key, group);
      groups.push(group);
    }
    group.records.push(record);
  }
  return groups;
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

export function MonitoringPage() {
  const [data, setData] = useState<MonitoringResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [startDate, setStartDate] = useState(dateInputFromToday(-6));
  const [endDate, setEndDate] = useState(dateInputFromToday(0));
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<AttendanceRecord | null>(null);

  const groups = useMemo(() => groupRecords(data.items), [data.items]);

  const loadAttendances = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string | number> = {
        page,
        limit: PAGE_SIZE,
      };
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (departmentFilter) params.departmentId = departmentFilter;
      if (statusFilter) params.status = statusFilter;
      if (search) params.search = search;

      const response = await api.get<ApiEnvelope<MonitoringResponse>>(
        API_ENDPOINTS.MONITORING_ATTENDANCES,
        { params },
      );
      setData(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, startDate, endDate, departmentFilter, statusFilter, search]);

  useEffect(() => {
    loadAttendances();
  }, [loadAttendances]);

  useEffect(() => {
    const loadDepartments = async () => {
      try {
        const response = await api.get<ApiEnvelope<Department[]>>(
          API_ENDPOINTS.DEPARTMENTS,
        );
        setDepartments(response.data.data);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    };
    loadDepartments();
  }, []);

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Monitoring Presensi</h1>
          <p>Rekap kehadiran seluruh karyawan (view-only).</p>
        </div>
      </header>

      <form className="filters" onSubmit={handleSearch}>
        <input
          type="date"
          aria-label="Tanggal awal"
          value={startDate}
          onChange={(event) => {
            setStartDate(event.target.value);
            setPage(1);
          }}
        />
        <input
          type="date"
          aria-label="Tanggal akhir"
          value={endDate}
          onChange={(event) => {
            setEndDate(event.target.value);
            setPage(1);
          }}
        />
        <select
          value={departmentFilter}
          onChange={(event) => {
            setDepartmentFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua departemen</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua status</option>
          {STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        <input
          placeholder="Cari nama atau NIP"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Terapkan
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}

      <div className="card table-wrapper">
        <table className="table">
          <thead>
            <tr>
              <th>Karyawan</th>
              <th>Departemen</th>
              <th>Tanggal</th>
              <th>Shift</th>
              <th>Clock-In</th>
              <th>Clock-Out</th>
              <th>Status</th>
              <th className="col-action">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="muted">
                  Memuat data...
                </td>
              </tr>
            ) : groups.length === 0 ? (
              <tr>
                <td colSpan={8} className="muted">
                  Belum ada data presensi pada filter ini.
                </td>
              </tr>
            ) : (
              groups.map((group) =>
                group.records.map((record, index) => (
                  <tr key={record.id}>
                    {index === 0 && (
                      <>
                        <td rowSpan={group.records.length}>
                          <strong>{group.employee.fullName}</strong>
                          <span className="muted tabular">
                            {group.employee.employeeCode}
                          </span>
                        </td>
                        <td rowSpan={group.records.length}>
                          {group.employee.department?.name ?? '-'}
                        </td>
                        <td rowSpan={group.records.length} className="tabular">
                          {formatDate(group.attendanceDate)}
                        </td>
                      </>
                    )}
                    <td className="tabular">
                      {record.schedule?.shift ? (
                        <>
                          <strong>{record.schedule.shift.code}</strong>
                          <span className="muted">
                            {formatTime(record.schedule.shift.startTime)}-
                            {formatTime(record.schedule.shift.endTime)}
                          </span>
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="tabular">
                      {formatTimeOfDate(record.clockIn)}
                    </td>
                    <td className="tabular">
                      {formatTimeOfDate(record.clockOut)}
                      {isClockOutNextDay(record.attendanceDate, record.clockOut)
                        ? ' +1d'
                        : ''}
                    </td>
                    <td>
                      <span
                        className={`badge badge-${record.status.toLowerCase()}`}
                      >
                        {record.status}
                        {record.status === 'LATE' && record.lateMinutes > 0
                          ? ` +${record.lateMinutes}m`
                          : ''}
                      </span>
                    </td>
                    <td className="col-action">
                      <button
                        type="button"
                        className="btn btn-link"
                        onClick={() => setSelected(record)}
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                )),
              )
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <span className="muted">
          Halaman {page} dari {totalPages} &middot; total {data.total} baris
        </span>
        <div>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page <= 1}
            onClick={() => setPage((prev) => prev - 1)}
          >
            Sebelumnya
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page >= totalPages}
            onClick={() => setPage((prev) => prev + 1)}
          >
            Berikutnya
          </button>
        </div>
      </div>

      {selected && (
        <AttendanceDetailModal
          record={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}


