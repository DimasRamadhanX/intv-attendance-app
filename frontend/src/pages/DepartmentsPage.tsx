import { useCallback, useEffect, useState } from 'react';
import { DepartmentFormModal } from '../components/departments/DepartmentFormModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import { ApiEnvelope } from '../types/api.types';
import { Department } from '../types/department.types';

export function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Department | null>(null);
  const [showForm, setShowForm] = useState(false);

  const loadDepartments = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get<ApiEnvelope<Department[]>>(
        API_ENDPOINTS.DEPARTMENTS,
      );
      setDepartments(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (department: Department) => {
    setEditing(department);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const handleSaved = () => {
    closeForm();
    loadDepartments();
  };

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Departemen</h1>
          <p>Master data departemen perusahaan.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          Tambah Departemen
        </button>
      </header>

      {error && <p className="form-error">{error}</p>}

      <div className="card table-wrapper">
        <table className="table">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Nama</th>
              <th>Deskripsi</th>
              <th>Status</th>
              <th className="col-action">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="muted">
                  Memuat data...
                </td>
              </tr>
            ) : departments.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  Belum ada departemen.
                </td>
              </tr>
            ) : (
              departments.map((department) => (
                <tr key={department.id}>
                  <td className="tabular">{department.code}</td>
                  <td>{department.name}</td>
                  <td>{department.description || '-'}</td>
                  <td>
                    <span
                      className={`badge ${department.isActive ? 'badge-present' : 'badge-off'}`}
                    >
                      {department.isActive ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td className="col-action">
                    <button
                      type="button"
                      className="btn btn-link"
                      onClick={() => openEdit(department)}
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
        <DepartmentFormModal
          department={editing}
          onClose={closeForm}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}
