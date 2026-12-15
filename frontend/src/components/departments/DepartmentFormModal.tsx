import { FormEvent, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage } from '../../lib/api';
import { Department, DepartmentPayload } from '../../types/department.types';
import { Modal } from '../common/Modal';

interface DepartmentFormModalProps {
  department: Department | null;
  onClose: () => void;
  onSaved: () => void;
}

export function DepartmentFormModal({
  department,
  onClose,
  onSaved,
}: DepartmentFormModalProps) {
  const [code, setCode] = useState(department?.code ?? '');
  const [name, setName] = useState(department?.name ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [isActive, setIsActive] = useState(department?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');

    const payload: DepartmentPayload = {
      code: code.trim(),
      name: name.trim(),
      description: description.trim() || null,
      isActive,
    };

    try {
      if (department) {
        await api.patch(`${API_ENDPOINTS.DEPARTMENTS}/${department.id}`, payload);
      } else {
        await api.post(API_ENDPOINTS.DEPARTMENTS, payload);
      }
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={department ? 'Ubah Departemen' : 'Tambah Departemen'}
      onClose={onClose}
    >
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
            maxLength={120}
            required
          />
        </label>
        <label className="field field-full">
          <span>Deskripsi</span>
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={255}
          />
        </label>
        <label className="field field-inline">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          <span>Aktif</span>
        </label>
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
