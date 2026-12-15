import { FormEvent, useEffect, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { dateInputFromToday } from '../../lib/format';
import { api, getErrorMessage } from '../../lib/api';
import { ApiEnvelope } from '../../types/api.types';
import {
  BulkSchedulePayload,
  BulkScheduleResult,
} from '../../types/schedule.types';
import { Employee, EmployeeListResponse } from '../../types/employee.types';
import { Shift } from '../../types/shift.types';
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
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [employeeIds, setEmployeeIds] = useState<number[]>([]);
  const [shiftIds, setShiftIds] = useState<number[]>([]);
  const [isOffDay, setIsOffDay] = useState(false);
  const [startDate, setStartDate] = useState(dateInputFromToday(0));
  const [endDate, setEndDate] = useState(dateInputFromToday(6));
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const [employeeResponse, shiftResponse] = await Promise.all([
          api.get<ApiEnvelope<EmployeeListResponse>>(API_ENDPOINTS.EMPLOYEES, {
            params: { limit: 100, isActive: 'true' },
          }),
          api.get<ApiEnvelope<Shift[]>>(API_ENDPOINTS.SHIFTS),
        ]);
        setEmployees(employeeResponse.data.data.items);
        setShifts(shiftResponse.data.data.filter((shift) => shift.isActive));
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    };
    loadOptions();
  }, []);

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
    <Modal title="Generate Jadwal" onClose={onClose} size="lg">
      <form className="form-grid" onSubmit={handleSubmit}>
        {error && <p className="form-error field-full">{error}</p>}

        {loading ? (
          <p className="field-full muted">Memuat data karyawan & shift...</p>
        ) : (
          <>
            <div className="field field-full">
              <span>Karyawan</span>
              <div className="check-list">
                {employees.map((employee) => (
                  <label key={employee.id} className="field-inline">
                    <input
                      type="checkbox"
                      checked={employeeIds.includes(employee.id)}
                      onChange={() =>
                        setEmployeeIds((prev) => toggleId(prev, employee.id))
                      }
                    />
                    <span>
                      {employee.employeeCode} - {employee.fullName}
                    </span>
                  </label>
                ))}
              </div>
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
                <div className="check-list">
                  {shifts.map((shift) => (
                    <label key={shift.id} className="field-inline">
                      <input
                        type="checkbox"
                        checked={shiftIds.includes(shift.id)}
                        onChange={() =>
                          setShiftIds((prev) => toggleId(prev, shift.id))
                        }
                      />
                      <span>
                        {shift.code} - {shift.name}
                      </span>
                    </label>
                  ))}
                </div>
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
          </>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Batal
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || loading}
          >
            {saving ? 'Memproses...' : 'Generate'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
