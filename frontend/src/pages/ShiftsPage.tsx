import { useCallback, useEffect, useState } from 'react';
import { ShiftFormModal } from '../components/shifts/ShiftFormModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import { formatTime } from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import { Shift } from '../types/shift.types';

export function ShiftsPage() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Shift | null>(null);
  const [showForm, setShowForm] = useState(false);

  const loadShifts = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get<ApiEnvelope<Shift[]>>(API_ENDPOINTS.SHIFTS);
      setShifts(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShifts();
  }, [loadShifts]);

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (shift: Shift) => {
    setEditing(shift);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const handleSaved = () => {
    closeForm();
    loadShifts();
  };

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Template Shift</h1>
          <p>Jam kerja, toleransi telat, dan penanda shift lintas hari.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          Tambah Shift
        </button>
      </header>

      {error && <p className="form-error">{error}</p>}

      <div className="card table-wrapper">
        <table className="table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Nama</th>
              <th>Jam</th>
              <th>Cross-day</th>
              <th className="num">Istirahat</th>
              <th className="num">Toleransi</th>
              <th className="num">Jam Kerja</th>
              <th>Status</th>
              <th className="col-action">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="muted">
                  Memuat data...
                </td>
              </tr>
            ) : shifts.length === 0 ? (
              <tr>
                <td colSpan={9} className="muted">
                  Belum ada template shift.
                </td>
              </tr>
            ) : (
              shifts.map((shift) => (
                <tr key={shift.id}>
                  <td className="tabular">{shift.code}</td>
                  <td>{shift.name}</td>
                  <td className="tabular">
                    {formatTime(shift.startTime)}-{formatTime(shift.endTime)}
                    {shift.isCrossDay ? ' +1d' : ''}
                  </td>
                  <td>{shift.isCrossDay ? 'Ya' : 'Tidak'}</td>
                  <td className="num tabular">{shift.breakMinutes}m</td>
                  <td className="num tabular">{shift.graceLateMinutes}m</td>
                  <td className="num tabular">{shift.workMinutes}m</td>
                  <td>
                    <span
                      className={`badge ${shift.isActive ? 'badge-present' : 'badge-off'}`}
                    >
                      {shift.isActive ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td className="col-action">
                    <button
                      type="button"
                      className="btn btn-link"
                      onClick={() => openEdit(shift)}
                    >
                      Ubah
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <ShiftFormModal
          shift={editing}
          onClose={closeForm}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}
