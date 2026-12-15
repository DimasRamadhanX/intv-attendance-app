import { useCallback, useEffect, useMemo, useState } from 'react';
import { BulkScheduleModal } from '../components/schedules/BulkScheduleModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import {
  buildDateRange,
  dateInputFromToday,
  formatDayLabel,
} from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import { Department } from '../types/department.types';
import { Employee } from '../types/employee.types';
import { EmployeeSchedule } from '../types/schedule.types';

interface ScheduleMatrixRow {
  employee: Employee;
  byDate: Map<string, EmployeeSchedule[]>;
}

function buildMatrix(schedules: EmployeeSchedule[]): ScheduleMatrixRow[] {
  const rows = new Map<number, ScheduleMatrixRow>();
  for (const schedule of schedules) {
    let row = rows.get(schedule.employeeId);
    if (!row) {
      row = { employee: schedule.employee, byDate: new Map() };
      rows.set(schedule.employeeId, row);
    }
    const entries = row.byDate.get(schedule.workDate) ?? [];
    entries.push(schedule);
    row.byDate.set(schedule.workDate, entries);
  }
  return Array.from(rows.values()).sort((a, b) =>
    a.employee.fullName.localeCompare(b.employee.fullName),
  );
}

export function SchedulesPage() {
  const [schedules, setSchedules] = useState<EmployeeSchedule[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [startDate, setStartDate] = useState(dateInputFromToday(0));
  const [endDate, setEndDate] = useState(dateInputFromToday(6));
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showBulk, setShowBulk] = useState(false);

  const dates = useMemo(
    () => buildDateRange(startDate, endDate),
    [startDate, endDate],
  );
  const rows = useMemo(() => buildMatrix(schedules), [schedules]);

  const loadSchedules = useCallback(async () => {
    if (!startDate || !endDate) {
      return;
    }
    try {
      setLoading(true);
      const params: Record<string, string | number> = { startDate, endDate };
      if (departmentFilter) {
        params.departmentId = departmentFilter;
      }
      const response = await api.get<ApiEnvelope<EmployeeSchedule[]>>(
        API_ENDPOINTS.SCHEDULES,
        { params },
      );
      setSchedules(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, departmentFilter]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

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

  const handleBulkSaved = (message: string) => {
    setShowBulk(false);
    setNotice(message);
    loadSchedules();
  };

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Jadwal Kerja</h1>
          <p>Matriks roster harian, mendukung multi-shift dan hari libur.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowBulk(true)}
        >
          Generate Jadwal
        </button>
      </header>

      <div className="filters">
        <input
          type="date"
          aria-label="Tanggal mulai"
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
        />
        <input
          type="date"
          aria-label="Tanggal selesai"
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
        />
        <select
          value={departmentFilter}
          onChange={(event) => setDepartmentFilter(event.target.value)}
        >
          <option value="">Semua departemen</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="form-error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      <div className="card table-wrapper">
        <table className="table matrix">
          <thead>
            <tr>
              <th className="sticky-col">Karyawan</th>
              {dates.map((date) => (
                <th key={date} className="matrix-date tabular">
                  {formatDayLabel(date)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={dates.length + 1} className="muted">
                  Memuat jadwal...
                </td>
              </tr>
            ) : dates.length === 0 ? (
              <tr>
                <td colSpan={1} className="muted">
                  Rentang tanggal tidak valid.
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={dates.length + 1} className="muted">
                  Belum ada jadwal pada rentang ini.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.employee.id}>
                  <td className="sticky-col">
                    <strong>{row.employee.fullName}</strong>
                    <span className="muted tabular">
                      {row.employee.employeeCode}
                    </span>
                  </td>
                  {dates.map((date) => {
                    const entries = row.byDate.get(date) ?? [];
                    return (
                      <td key={date} className="matrix-cell">
                        {entries.length === 0 ? (
                          <span className="muted">-</span>
                        ) : (
                          entries.map((entry) => (
                            <span
                              key={entry.id}
                              className={`shift-chip ${entry.isOffDay ? 'shift-chip-off' : ''}`}
                            >
                              {entry.isOffDay ? 'OFF' : (entry.shift?.code ?? '-')}
                            </span>
                          ))
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showBulk && (
        <BulkScheduleModal
          onClose={() => setShowBulk(false)}
          onSaved={handleBulkSaved}
        />
      )}
    </section>
  );
}
