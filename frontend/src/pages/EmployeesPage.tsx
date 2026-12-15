import { FormEvent, useCallback, useEffect, useState } from 'react';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import { ApiEnvelope } from '../types/api.types';
import { Department } from '../types/department.types';
import { Employee, EmployeeListResponse } from '../types/employee.types';

const PAGE_SIZE = 10;

export function EmployeesPage() {
  const [data, setData] = useState<EmployeeListResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Employee | null>(null);
  const [showForm, setShowForm] = useState(false);

  const loadEmployees = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string | number> = {
        page,
        limit: PAGE_SIZE,
      };
      if (search) params.search = search;
      if (departmentFilter) params.departmentId = departmentFilter;
      if (statusFilter) params.isActive = statusFilter;

      const response = await api.get<ApiEnvelope<EmployeeListResponse>>(
        API_ENDPOINTS.EMPLOYEES,
        { params },
      );
      setData(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, departmentFilter, statusFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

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

  const toggleActive = async (employee: Employee) => {
    try {
      await api.patch(`${API_ENDPOINTS.EMPLOYEES}/${employee.id}`, {
        isActive: !employee.isActive,
      });
      setNotice(
        employee.isActive
          ? `${employee.fullName} dinonaktifkan.`
          : `${employee.fullName} diaktifkan kembali.`,
      );
      loadEmployees();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (employee: Employee) => {
    setEditing(employee);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const handleSaved = () => {
    closeForm();
    loadEmployees();
  };

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Karyawan</h1>
          <p>Kelola master data karyawan dan status akunnya.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          Tambah Karyawan
        </button>
      </header>

      <form className="filters" onSubmit={handleSearch}>
        <input
          placeholder="Cari nama, NIP, atau email"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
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
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        <button type="submit" className="btn btn-primary">
          Cari
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      <div className="card table-wrapper">
        <table className="table">
          <thead>
            <tr>
              <th>NIP</th>
              <th>Nama</th>
              <th>Email</th>
              <th>Departemen</th>
              <th>Jabatan</th>
              <th>Lokasi</th>
              <th>Role</th>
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
            ) : data.items.length === 0 ? (
              <tr>
                <td colSpan={9} className="muted">
                  Data karyawan tidak ditemukan.
                </td>
              </tr>
            ) : (
              data.items.map((employee) => (
                <tr key={employee.id}>
                  <td className="tabular">{employee.employeeCode}</td>
                  <td>{employee.fullName}</td>
                  <td>{employee.user?.email ?? '-'}</td>
                  <td>{employee.department?.name ?? '-'}</td>
                  <td>{employee.position ?? '-'}</td>
                  <td className="tabular">
                    {employee.latitude !== null &&
                    employee.latitude !== undefined &&
                    employee.longitude !== null &&
                    employee.longitude !== undefined ? (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${employee.latitude}&mlon=${employee.longitude}#map=16/${employee.latitude}/${employee.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        title="Buka lokasi di OpenStreetMap"
                      >
                        {employee.latitude.toFixed(6)},{' '}
                        {employee.longitude.toFixed(6)}
                      </a>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td>{employee.user?.role ?? '-'}</td>
                  <td>
                    <span
                      className={`badge ${employee.isActive ? 'badge-present' : 'badge-off'}`}
                    >
                      {employee.isActive ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td className="col-action">
                    <button
                      type="button"
                      className="btn btn-link"
                      onClick={() => openEdit(employee)}
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      className="btn btn-link"
                      onClick={() => toggleActive(employee)}
                    >
                      {employee.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <span className="muted">
          Halaman {page} dari {totalPages} &middot; total {data.total} karyawan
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

      {showForm && (
        <EmployeeFormModal
          employee={editing}
          departments={departments}
          onClose={closeForm}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}


