import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { EmployeeFormModal } from '../components/employees/EmployeeFormModal';
import { API_ENDPOINTS } from '../constants/routes';
import { WORK_ARRANGEMENT_OPTIONS } from '../constants/work-arrangement';
import { api, getErrorMessage } from '../lib/api';
import { ApiEnvelope } from '../types/api.types';
import { Department } from '../types/department.types';
import { Employee, EmployeeListResponse } from '../types/employee.types';

const DEFAULT_LIMIT = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50];

export function EmployeesPage() {
  const [data, setData] = useState<EmployeeListResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: DEFAULT_LIMIT,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [workArrangementFilter, setWorkArrangementFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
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
        limit,
      };
      if (search) params.search = search;
      if (departmentFilter) params.departmentId = departmentFilter;
      if (workArrangementFilter) params.workArrangement = workArrangementFilter;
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
  }, [page, limit, search, departmentFilter, workArrangementFilter, statusFilter]);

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

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    setPage(1);
  };

  const columns: DataTableColumn<Employee>[] = [
    {
      key: 'employeeCode',
      header: 'NIP',
      className: 'tabular',
      render: (employee) => employee.employeeCode,
    },
    {
      key: 'fullName',
      header: 'Nama',
      render: (employee) => employee.fullName,
    },
    {
      key: 'email',
      header: 'Email',
      render: (employee) => employee.user?.email ?? '-',
    },
    {
      key: 'department',
      header: 'Departemen',
      render: (employee) => employee.department?.name ?? '-',
    },
    {
      key: 'position',
      header: 'Jabatan',
      render: (employee) => employee.position ?? '-',
    },
    {
      key: 'workArrangement',
      header: 'Skema Kerja',
      render: (employee) => (
        <span
          className={`badge badge-${(employee.workArrangement ?? 'WFH').toLowerCase()}`}
        >
          {employee.workArrangement ?? '-'}
        </span>
      ),
    },
    {
      key: 'location',
      header: 'Lokasi',
      className: 'tabular',
      render: (employee) =>
        employee.latitude !== null &&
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
        ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (employee) => employee.user?.role ?? '-',
    },
    {
      key: 'status',
      header: 'Status',
      render: (employee) => (
        <span
          className={`badge ${employee.isActive ? 'badge-present' : 'badge-off'}`}
        >
          {employee.isActive ? 'AKTIF' : 'NONAKTIF'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      headerClassName: 'col-action',
      className: 'col-action',
      render: (employee) => (
        <>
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
        </>
      ),
    },
  ];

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
          value={workArrangementFilter}
          onChange={(event) => {
            setWorkArrangementFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua skema kerja</option>
          {WORK_ARRANGEMENT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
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

      <DataTable
        columns={columns}
        rows={data.items}
        rowKey={(employee) => employee.id}
        loading={loading}
        loadingText="Memuat data..."
        emptyText="Data karyawan tidak ditemukan."
        pagination={{
          page,
          limit,
          total: data.total,
          onPageChange: setPage,
          itemLabel: 'karyawan',
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          onLimitChange: handleLimitChange,
        }}
      />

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


