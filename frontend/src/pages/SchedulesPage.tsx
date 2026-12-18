import { useCallback, useEffect, useMemo, useState } from 'react';
import { BulkScheduleModal } from '../components/schedules/BulkScheduleModal';
import { ScheduleCellModal } from '../components/schedules/ScheduleCellModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import {
  buildDateRange,
  dateInputFromToday,
  formatDate,
  formatDayLabel,
} from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import { Department } from '../types/department.types';
import { Employee, EmployeeListResponse } from '../types/employee.types';
import { EmployeeSchedule } from '../types/schedule.types';
import { Shift } from '../types/shift.types';

interface ScheduleMatrixRow {
  employee: Employee;
  byDate: Map<string, EmployeeSchedule[]>;
}

interface CellEditorState {
  employee: Employee;
  workDate: string;
  entries: EmployeeSchedule[];
}

const EMPLOYEE_FETCH_LIMIT = 100;

async function fetchActiveEmployees(
  departmentFilter: string,
): Promise<Employee[]> {
  const all: Employee[] = [];
  let page = 1;
  while (true) {
    const params: Record<string, string | number> = {
      page,
      limit: EMPLOYEE_FETCH_LIMIT,
      isActive: 'true',
    };
    if (departmentFilter) {
      params.departmentId = departmentFilter;
    }
    const response = await api.get<ApiEnvelope<EmployeeListResponse>>(
      API_ENDPOINTS.EMPLOYEES,
      { params },
    );
    const { items, total } = response.data.data;
    all.push(...items);
    if (
      items.length === 0 ||
      items.length < EMPLOYEE_FETCH_LIMIT ||
      all.length >= total
    ) {
      break;
    }
    page += 1;
  }
  return all;
}

function buildMatrix(
  schedules: EmployeeSchedule[],
  employees: Employee[],
): ScheduleMatrixRow[] {
  const rows = new Map<number, ScheduleMatrixRow>();
  for (const employee of employees) {
    rows.set(employee.id, { employee, byDate: new Map() });
  }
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
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftsLoading, setShiftsLoading] = useState(true);
  const [startDate, setStartDate] = useState(dateInputFromToday(0));
  const [endDate, setEndDate] = useState(dateInputFromToday(6));
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [editingCell, setEditingCell] = useState<CellEditorState | null>(null);

  const dates = useMemo(
    () => buildDateRange(startDate, endDate),
    [startDate, endDate],
  );
  const rows = useMemo(
    () => buildMatrix(schedules, employees),
    [schedules, employees],
  );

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
      const [scheduleResponse, activeEmployees] = await Promise.all([
        api.get<ApiEnvelope<EmployeeSchedule[]>>(API_ENDPOINTS.SCHEDULES, {
          params,
        }),
        fetchActiveEmployees(departmentFilter),
      ]);
      setSchedules(scheduleResponse.data.data);
      setEmployees(activeEmployees);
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

  useEffect(() => {
    let cancelled = false;
    const loadShifts = async () => {
      setShiftsLoading(true);
      try {
        const response = await api.get<ApiEnvelope<Shift[]>>(
          API_ENDPOINTS.SHIFTS,
        );
        if (!cancelled) {
          setShifts(response.data.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setShiftsLoading(false);
        }
      }
    };
    loadShifts();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBulkSaved = (message: string) => {
    setShowBulk(false);
    setNotice(message);
    loadSchedules();
  };

  const handleCellChanged = (message: string) => {
    setEditingCell(null);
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
                <td colSpan={dates.length + 1} className="muted">
                  Rentang tanggal tidak valid.
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={dates.length + 1} className="muted">
                  Belum ada karyawan aktif atau jadwal pada rentang ini.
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
                    const hasConflict =
                      entries.some((entry) => entry.isOffDay) &&
                      entries.some((entry) => !entry.isOffDay);
                    return (
                      <td key={date} className="matrix-cell">
                        <button
                          type="button"
                          className={`matrix-cell-button${
                            entries.length === 0 ? ' is-empty' : ''
                          }${hasConflict ? ' is-conflict' : ''}`}
                          onClick={() =>
                            setEditingCell({
                              employee: row.employee,
                              workDate: date,
                              entries,
                            })
                          }
                          aria-label={`Edit jadwal ${row.employee.fullName} ${formatDate(
                            date,
                          )}`}
                          title={
                            hasConflict
                              ? 'Jadwal OFF dan shift tumpang tindih. Klik untuk merapikan.'
                              : 'Klik untuk edit jadwal'
                          }
                        >
                          {entries.length === 0 ? (
                            <span className="matrix-cell-empty" aria-hidden="true">
                              +
                            </span>
                          ) : (
                            entries.map((entry) => (
                              <span
                                key={entry.id}
                                className={`shift-chip ${
                                  entry.isOffDay ? 'shift-chip-off' : ''
                                }`}
                              >
                                {entry.isOffDay
                                  ? 'OFF'
                                  : (entry.shift?.code ?? '-')}
                              </span>
                            ))
                          )}
                        </button>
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

      {editingCell && (
        <ScheduleCellModal
          employee={editingCell.employee}
          workDate={editingCell.workDate}
          entries={editingCell.entries}
          shifts={shifts}
          shiftsLoading={shiftsLoading}
          onClose={() => setEditingCell(null)}
          onSaved={handleCellChanged}
        />
      )}
    </section>
  );
}
