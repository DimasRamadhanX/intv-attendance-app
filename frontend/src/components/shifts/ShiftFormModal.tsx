import { FormEvent, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage } from '../../lib/api';
import { Shift, ShiftPayload } from '../../types/shift.types';
import { Modal } from '../common/Modal';

interface ShiftFormModalProps {
  shift: Shift | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ShiftFormModal({ shift, onClose, onSaved }: ShiftFormModalProps) {
  const [code, setCode] = useState(shift?.code ?? '');
  const [name, setName] = useState(shift?.name ?? '');
  const [startTime, setStartTime] = useState(shift?.startTime.slice(0, 5) ?? '08:00');
  const [endTime, setEndTime] = useState(shift?.endTime.slice(0, 5) ?? '17:00');
  const [isCrossDay, setIsCrossDay] = useState(shift?.isCrossDay ?? false);
  const [breakMinutes, setBreakMinutes] = useState(
    String(shift?.breakMinutes ?? 60),
  );
  const [graceLateMinutes, setGraceLateMinutes] = useState(
    String(shift?.graceLateMinutes ?? 15),
  );
  const [workMinutes, setWorkMinutes] = useState(
    String(shift?.workMinutes ?? 480),
  );
  const [isActive, setIsActive] = useState(shift?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');

    const payload: ShiftPayload = {
      code: code.trim(),
      name: name.trim(),
      startTime,
      endTime,
      isCrossDay,
      breakMinutes: Number(breakMinutes),
      graceLateMinutes: Number(graceLateMinutes),
      workMinutes: Number(workMinutes),
      isActive,
    };

    try {
      if (shift) {
        await api.patch(`${API_ENDPOINTS.SHIFTS}/${shift.id}`, payload);
      } else {
        await api.post(API_ENDPOINTS.SHIFTS, payload);
      }
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={shift ? 'Ubah Shift' : 'Tambah Shift'} onClose={onClose} size="lg">
      <form className="form-grid" onSubmit={handleSubmit}>
        {error && <p className="form-error field-full">{error}</p>}
        <label className="field">
          <span>Kode</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={30}
            required
          />
        </label>
        <label className="field">
          <span>Nama</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
          />
        </label>
        <label className="field">
          <span>Jam Mulai</span>
          <input
            type="time"
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Jam Selesai</span>
          <input
            type="time"
            value={endTime}
            onChange={(event) => setEndTime(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Istirahat (menit)</span>
          <input
            type="number"
            min={0}
            max={720}
            value={breakMinutes}
            onChange={(event) => setBreakMinutes(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Toleransi Telat (menit)</span>
          <input
            type="number"
            min={0}
            max={240}
            value={graceLateMinutes}
            onChange={(event) => setGraceLateMinutes(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Jam Kerja (menit)</span>
          <input
            type="number"
            min={0}
            max={1440}
            value={workMinutes}
            onChange={(event) => setWorkMinutes(event.target.value)}
            required
          />
        </label>
        <div className="field field-checks">
          <label className="field-inline">
            <input
              type="checkbox"
              checked={isCrossDay}
              onChange={(event) => setIsCrossDay(event.target.checked)}
            />
            <span>Cross-day (melewati 00:00)</span>
          </label>
          <label className="field-inline">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            <span>Aktif</span>
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Batal
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
