import { FormEvent, useEffect, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { dateInputFromToday, formatTime } from '../../lib/format';
import { api, getErrorMessage } from '../../lib/api';
import { ApiEnvelope } from '../../types/api.types';
import {
  BulkSchedulePayload,
  BulkScheduleResult,
} from '../../types/schedule.types';
import { Employee, EmployeeListResponse } from '../../types/employee.types';
import { Shift } from '../../types/shift.types';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { Modal } from '../common/Modal';

const WEEKDAYS = [
  { value: 1, label: 'Sen' },
  { value: 2, label: 'Sel' },
  { value: 3, label: 'Rab' },
  { value: 4, label: 'Kam' },
  { value: 5, label: 'Jum' },
  { value: 6, label: 'Sab' },
  { value: 0, label: 'Min' },
];

const DEFAULT_EMPLOYEE_LIMIT = 5;
const EMPLOYEE_PAGE_SIZE_OPTIONS = [5, 10, 25];

interface BulkScheduleModalProps {
  onClose: () => void;
  onSaved: (message: string) => void;
}

function toggleId(list: number[], id: number): number[] {
  return list.includes(id)
    ? list.filter((item) => item !== id)
    : [...list, id];
}

export function BulkScheduleModal({ onClose, onSaved }: BulkScheduleModalProps) {
  const [employees, setEmployees] = useState<EmployeeListResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: DEFAULT_EMPLOYEE_LIMIT,
  });
  const [employeePage, setEmployeePage] = useState(1);
  const [employeeLimit, setEmployeeLimit] = useState(DEFAULT_EMPLOYEE_LIMIT);
  const [employeeSearchInput, setEmployeeSearchInput] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [employeeLoading, setEmployeeLoading] = useState(true);
  const [employeeError, setEmployeeError] = useState('');
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftsLoading, setShiftsLoading] = useState(true);
  const [employeeIds, setEmployeeIds] = useState<number[]>([]);
  const [shiftIds, setShiftIds] = useState<number[]>([]);
  const [isOffDay, setIsOffDay] = useState(false);
  const [startDate, setStartDate] = useState(dateInputFromToday(0));
  const [endDate, setEndDate] = useState(dateInputFromToday(6));
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setEmployeeSearch(employeeSearchInput.trim());
      setEmployeePage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [employeeSearchInput]);

  useEffect(() => {
    let cancelled = false;
    const loadEmployees = async () => {
      setEmployeeLoading(true);
      try {
        const params: Record<string, string | number> = {
          page: employeePage,
          limit: employeeLimit,
          isActive: 'true',
        };
        if (employeeSearch) {
          params.search = employeeSearch;
        }
        const response = await api.get<ApiEnvelope<EmployeeListResponse>>(
          API_ENDPOINTS.EMPLOYEES,
          { params },
        );
        if (!cancelled) {
          setEmployees(response.data.data);
          setEmployeeError('');
        }
      } catch (err) {
        if (!cancelled) {
          setEmployeeError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setEmployeeLoading(false);
        }
      }
    };
    loadEmployees();
    return () => {
      cancelled = true;
    };
  }, [employeePage, employeeLimit, employeeSearch]);

  useEffect(() => {
    let cancelled = false;
    const loadShifts = async () => {
      setShiftsLoading(true);
      try {
        const response = await api.get<ApiEnvelope<Shift[]>>(
          API_ENDPOINTS.SHIFTS,
        );
        if (!cancelled) {
          setShifts(response.data.data.filter((shift) => shift.isActive));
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

  const applyEmployeeSearch = () => {
    setEmployeeSearch(employeeSearchInput.trim());
    setEmployeePage(1);
  };

  const handleEmployeeLimitChange = (nextLimit: number) => {
    setEmployeeLimit(nextLimit);
    setEmployeePage(1);
  };

  const visibleEmployeeIds = employees.items.map((employee) => employee.id);
  const allVisibleSelected =
    visibleEmployeeIds.length > 0 &&
    visibleEmployeeIds.every((id) => employeeIds.includes(id));

  const toggleVisibleEmployees = () => {
    setEmployeeIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !visibleEmployeeIds.includes(id))
        : Array.from(new Set([...prev, ...visibleEmployeeIds])),
    );
  };

  const employeeColumns: DataTableColumn<Employee>[] = [
    {
      key: 'select',
      header: (
        <input
          type="checkbox"
          aria-label="Pilih semua karyawan di halaman ini"
          checked={allVisibleSelected}
          disabled={employeeLoading || employees.items.length === 0}
          onChange={toggleVisibleEmployees}
        />
      ),
      headerClassName: 'col-select',
      className: 'col-select',
      render: (employee) => (
        <input
          type="checkbox"
          aria-label={`Pilih ${employee.fullName}`}
          checked={employeeIds.includes(employee.id)}
          onChange={() => setEmployeeIds((prev) => toggleId(prev, employee.id))}
        />
      ),
    },
    {
      key: 'employeeCode',
      header: 'NIP',
      className: 'tabular',
      render: (employee) => employee.employeeCode,
    },
    {
      key: 'fullName',
      header: 'Nama',
      render: (employee) => (
        <>
          <strong>{employee.fullName}</strong>
          {employee.position && (
            <span className="muted">{employee.position}</span>
          )}
        </>
      ),
    },
    {
      key: 'department',
      header: 'Departemen',
      render: (employee) => employee.department?.name ?? '-',
    },
  ];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');

    const payload: BulkSchedulePayload = {
      employeeIds,
      shiftIds: isOffDay ? [] : shiftIds,
      startDate,
      endDate,
      daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : undefined,
      isOffDay,
      notes: notes.trim() || null,
    };

    try {
      const response = await api.post<ApiEnvelope<BulkScheduleResult>>(
        API_ENDPOINTS.SCHEDULES_BULK,
        payload,
      );
      const { created, skipped } = response.data.data;
      onSaved(`Jadwal dibuat: ${created} baris, dilewati: ${skipped} baris.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Generate Jadwal" onClose={onClose} size="xl">
      <form className="form-grid" onSubmit={handleSubmit}>
        {error && <p className="form-error field-full">{error}</p>}
        {employeeError && (
          <p className="form-error field-full">{employeeError}</p>
        )}

        <div className="field field-full">
          <span>Karyawan</span>
          <div className="employee-picker">
            <div className="employee-picker-toolbar">
              <input
                type="search"
                placeholder="Cari nama, NIP, atau email"
                aria-label="Cari karyawan"
                value={employeeSearchInput}
                onChange={(event) => setEmployeeSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    applyEmployeeSearch();
                  }
                }}
              />
              <div className="employee-picker-selection">
                <span className="badge badge-present">
                  {employeeIds.length} dipilih
                </span>
                {employeeIds.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-link"
                    onClick={() => setEmployeeIds([])}
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>
            <DataTable
              columns={employeeColumns}
              rows={employees.items}
              rowKey={(employee) => employee.id}
              loading={employeeLoading}
              loadingText="Memuat karyawan..."
              emptyText="Karyawan tidak ditemukan."
              wrapperClassName="table-wrapper sub-table-wrapper"
              tableClassName="table sub-table"
              pagination={{
                page: employeePage,
                limit: employeeLimit,
                total: employees.total,
                onPageChange: setEmployeePage,
                itemLabel: 'karyawan',
                pageSizeOptions: EMPLOYEE_PAGE_SIZE_OPTIONS,
                onLimitChange: handleEmployeeLimitChange,
              }}
            />
          </div>
          <span className="muted">
            Pilihan karyawan tetap tersimpan saat berpindah halaman atau
            pencarian.
          </span>
        </div>

        <label className="field field-inline field-full">
          <input
            type="checkbox"
            checked={isOffDay}
            onChange={(event) => setIsOffDay(event.target.checked)}
          />
          <span>Tandai sebagai hari libur (OFF)</span>
        </label>

        {!isOffDay && (
          <div className="field field-full">
            <span>Shift (bisa pilih lebih dari satu)</span>
            {shiftsLoading ? (
              <p className="muted">Memuat shift...</p>
            ) : shifts.length === 0 ? (
              <p className="muted">Belum ada shift aktif.</p>
            ) : (
              <div className="pick-list">
                {shifts.map((shift) => {
                  const selected = shiftIds.includes(shift.id);
                  return (
                    <label
                      key={shift.id}
                      className={`pick-option${selected ? ' is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          setShiftIds((prev) => toggleId(prev, shift.id))
                        }
                      />
                      <span className="pick-option-body">
                        <span className="pick-option-title">{shift.name}</span>
                        <span className="pick-option-meta tabular">
                          {`${shift.code} · (${formatTime(
                            shift.startTime,
                          )} - ${formatTime(shift.endTime)}${
                            shift.isCrossDay ? ', +1 hari' : ''
                          })`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <span className="muted">
              Referensi jam shift ditampilkan di setiap pilihan.
            </span>
          </div>
        )}

        <label className="field">
          <span>Tanggal Mulai</span>
          <input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Tanggal Selesai</span>
          <input
            type="date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
            required
          />
        </label>

        <div className="field field-full">
          <span>Hari Efektif (kosongkan untuk semua hari)</span>
          <div className="check-row">
            {WEEKDAYS.map((day) => (
              <label key={day.value} className="field-inline">
                <input
                  type="checkbox"
                  checked={daysOfWeek.includes(day.value)}
                  onChange={() =>
                    setDaysOfWeek((prev) => toggleId(prev, day.value))
                  }
                />
                <span>{day.label}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="field field-full">
          <span>Catatan</span>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={255}
          />
        </label>

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Batal
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || shiftsLoading}
          >
            {saving ? 'Memproses...' : 'Generate'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
