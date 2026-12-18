import { FormEvent, useMemo, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage } from '../../lib/api';
import { formatDate, formatTime } from '../../lib/format';
import { ApiEnvelope } from '../../types/api.types';
import { Employee } from '../../types/employee.types';
import {
  DeleteScheduleCellResult,
  EmployeeSchedule,
  SaveScheduleCellPayload,
  ScheduleCellResult,
} from '../../types/schedule.types';
import { Shift } from '../../types/shift.types';
import { Modal } from '../common/Modal';
import { ShiftPicker } from './ShiftPicker';

interface ScheduleCellModalProps {
  employee: Employee;
  workDate: string;
  entries: EmployeeSchedule[];
  shifts: Shift[];
  shiftsLoading: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function entryTimestamp(entry: EmployeeSchedule): number {
  const raw = entry.updatedAt ?? entry.createdAt;
  if (!raw) {
    return 0;
  }
  const value = Date.parse(raw);
  return Number.isNaN(value) ? 0 : value;
}

function sortNewestFirst(entries: EmployeeSchedule[]): EmployeeSchedule[] {
  return [...entries].sort(
    (a, b) => entryTimestamp(b) - entryTimestamp(a) || b.id - a.id,
  );
}

function resolveInitial(entries: EmployeeSchedule[]): {
  isOffDay: boolean;
  shiftIds: number[];
  notes: string;
} {
  if (entries.length === 0) {
    return { isOffDay: false, shiftIds: [], notes: '' };
  }
  const newest = sortNewestFirst(entries)[0];
  if (newest.isOffDay) {
    return { isOffDay: true, shiftIds: [], notes: newest.notes ?? '' };
  }
  return {
    isOffDay: false,
    shiftIds: Array.from(
      new Set(
        entries
          .filter((entry) => !entry.isOffDay && entry.shiftId !== null)
          .map((entry) => entry.shiftId as number),
      ),
    ),
    notes: newest.notes ?? '',
  };
}

function describeEntry(entry: EmployeeSchedule): string {
  if (entry.isOffDay) {
    return 'Hari libur (OFF)';
  }
  if (!entry.shift) {
    return 'Shift tidak ditemukan';
  }
  const crossDay = entry.shift.isCrossDay ? ', +1 hari' : '';
  return `${entry.shift.name} · (${formatTime(entry.shift.startTime)} - ${formatTime(
    entry.shift.endTime,
  )}${crossDay})`;
}

export function ScheduleCellModal({
  employee,
  workDate,
  entries,
  shifts,
  shiftsLoading,
  onClose,
  onSaved,
}: ScheduleCellModalProps) {
  const sortedEntries = useMemo(() => sortNewestFirst(entries), [entries]);
  const initial = useMemo(() => resolveInitial(entries), [entries]);
  const [isOffDay, setIsOffDay] = useState(initial.isOffDay);
  const [shiftIds, setShiftIds] = useState<number[]>(initial.shiftIds);
  const [notes, setNotes] = useState(initial.notes);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [error, setError] = useState('');
  const busy = saving || deleting;
  const hasConflict =
    entries.some((entry) => entry.isOffDay) &&
    entries.some((entry) => !entry.isOffDay);

  const handleDeleteEntry = async (entry: EmployeeSchedule) => {
    setDeleting(true);
    setError('');
    try {
      await api.delete<ApiEnvelope<{ id: number; deleted: boolean }>>(
        API_ENDPOINTS.scheduleById(entry.id),
      );
      const label = entry.isOffDay ? 'OFF' : (entry.shift?.code ?? 'shift');
      onSaved(
        `Jadwal ${label} untuk ${employee.fullName} tanggal ${formatDate(
          workDate,
        )} dihapus.`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setDeleting(false);
    }
  };

  const handleDeleteCell = async () => {
    setDeleting(true);
    setError('');
    try {
      const response = await api.delete<ApiEnvelope<DeleteScheduleCellResult>>(
        API_ENDPOINTS.SCHEDULES_CELL,
        { params: { employeeId: employee.id, workDate } },
      );
      onSaved(
        `Semua jadwal ${employee.fullName} tanggal ${formatDate(
          workDate,
        )} dihapus (${response.data.data.deleted} baris).`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setDeleting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOffDay && shiftIds.length === 0) {
      setError('Pilih minimal satu shift atau tandai sebagai hari libur (OFF).');
      return;
    }
    setSaving(true);
    setError('');

    const trimmedNotes = notes.trim();
    const payload: SaveScheduleCellPayload = {
      employeeId: employee.id,
      workDate,
      isOffDay,
      shiftIds: isOffDay ? [] : shiftIds,
      notes: trimmedNotes.length > 0 ? trimmedNotes : null,
    };

    try {
      const response = await api.put<ApiEnvelope<ScheduleCellResult>>(
        API_ENDPOINTS.SCHEDULES_CELL,
        payload,
      );
      const result = response.data.data;
      const summary: string[] = [];
      if (result.created > 0) summary.push(`${result.created} dibuat`);
      if (result.updated > 0) summary.push(`${result.updated} diperbarui`);
      if (result.overwritten > 0) summary.push(`${result.overwritten} ditimpa`);
      if (result.deleted > 0) summary.push(`${result.deleted} dihapus`);
      onSaved(
        `Jadwal ${employee.fullName} tanggal ${formatDate(workDate)} disimpan${
          summary.length > 0 ? ` (${summary.join(', ')})` : ''
        }.`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit Jadwal" onClose={onClose} size="md">
      <form className="schedule-cell-form" onSubmit={handleSubmit}>
        <div className="schedule-modal-info">
          <strong>{employee.fullName}</strong>
          <span className="muted tabular">
            {employee.employeeCode} · {formatDate(workDate)}
          </span>
        </div>

        {error && <p className="form-error">{error}</p>}
        {hasConflict && (
          <p className="notice notice-warning">
            Jadwal OFF dan shift tumpang tindih pada hari ini. Pilihan awal
            mengikuti data terbaru; menyimpan akan menimpa data lama.
          </p>
        )}

        {sortedEntries.length > 0 && (
          <div className="schedule-current">
            <span className="schedule-section-label">Jadwal saat ini</span>
            <div className="schedule-entry-list">
              {sortedEntries.map((entry) => (
                <div key={entry.id} className="schedule-entry">
                  <span
                    className={`shift-chip ${
                      entry.isOffDay ? 'shift-chip-off' : ''
                    }`}
                  >
                    {entry.isOffDay ? 'OFF' : (entry.shift?.code ?? '-')}
                  </span>
                  <span className="schedule-entry-meta">
                    {describeEntry(entry)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-link"
                    disabled={busy}
                    onClick={() => handleDeleteEntry(entry)}
                  >
                    Hapus
                  </button>
                  {entry.notes && (
                    <span className="muted schedule-entry-notes">
                      Catatan: {entry.notes}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="schedule-mode">
          <label className="field-inline">
            <input
              type="radio"
              name="schedule-cell-mode"
              checked={!isOffDay}
              disabled={busy}
              onChange={() => setIsOffDay(false)}
            />
            <span>Hari Kerja</span>
          </label>
          <label className="field-inline">
            <input
              type="radio"
              name="schedule-cell-mode"
              checked={isOffDay}
              disabled={busy}
              onChange={() => setIsOffDay(true)}
            />
            <span>OFF (Hari Libur)</span>
          </label>
        </div>

        {!isOffDay && (
          <div className="field">
            <span>Shift (bisa pilih lebih dari satu)</span>
            <ShiftPicker
              shifts={shifts}
              selectedIds={shiftIds}
              onChange={setShiftIds}
              loading={shiftsLoading}
              emptyText="Belum ada shift aktif."
              disabled={busy}
            />
            <span className="muted">
              Shift yang tidak dicentang akan dihapus saat disimpan.
            </span>
          </div>
        )}

        <label className="field">
          <span>Catatan</span>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={255}
            disabled={busy}
            placeholder="Opsional"
          />
        </label>

        {confirmingClear && (
          <div className="schedule-confirm">
            <span>Hapus semua jadwal pada tanggal ini?</span>
            <div className="schedule-confirm-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setConfirmingClear(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={handleDeleteCell}
              >
                {deleting ? 'Menghapus...' : 'Ya, hapus'}
              </button>
            </div>
          </div>
        )}

        <div className="form-actions schedule-modal-actions">
          {entries.length > 0 && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy || confirmingClear}
              onClick={() => setConfirmingClear(true)}
            >
              Hapus Semua
            </button>
          )}
          <span className="schedule-actions-spacer" />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={busy}
          >
            Batal
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || shiftsLoading}
          >
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
