import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { AttendanceDetailModal } from '../components/monitoring/AttendanceDetailModal';
import { API_ENDPOINTS } from '../constants/routes';
import { api, getErrorMessage } from '../lib/api';
import {
  currentWeekRange,
  formatDate,
  formatTime,
  formatTimeOfDate,
} from '../lib/format';
import { ApiEnvelope } from '../types/api.types';
import {
  AttendanceRecord,
  AttendanceStatus,
  MonitoringResponse,
} from '../types/attendance.types';
import { Department } from '../types/department.types';
import { Employee } from '../types/employee.types';

const DEFAULT_LIMIT = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50];

const STATUS_OPTIONS: AttendanceStatus[] = [
  'PRESENT',
  'LATE',
  'ABSENT',
  'LEAVE',
  'SICK',
  'HOLIDAY',
  'OFF',
];

interface AttendanceGroup {
  key: string;
  employee: Employee;
  attendanceDate: string;
  records: AttendanceRecord[];
}

interface MonitoringRow {
  record: AttendanceRecord;
  groupSize: number;
  isFirstInGroup: boolean;
}

function groupRecords(records: AttendanceRecord[]): AttendanceGroup[] {
  const groups: AttendanceGroup[] = [];
  const index = new Map<string, AttendanceGroup>();
  for (const record of records) {
    const key = `${record.employee.id}|${record.attendanceDate}`;
    let group = index.get(key);
    if (!group) {
      group = {
        key,
        employee: record.employee,
        attendanceDate: record.attendanceDate,
        records: [],
      };
      index.set(key, group);
      groups.push(group);
    }
    group.records.push(record);
  }
  return groups;
}

function isClockOutNextDay(
  attendanceDate: string,
  clockOut: string | null,
): boolean {
  if (!clockOut) {
    return false;
  }
  const date = new Date(clockOut);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}` > attendanceDate;
}

export function MonitoringPage() {
  const [data, setData] = useState<MonitoringResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: DEFAULT_LIMIT,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [startDate, setStartDate] = useState(() => currentWeekRange().start);
  const [endDate, setEndDate] = useState(() => currentWeekRange().end);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<AttendanceRecord | null>(null);

  const groups = useMemo(() => groupRecords(data.items), [data.items]);

  const rows = useMemo<MonitoringRow[]>(() => {
    const result: MonitoringRow[] = [];
    for (const group of groups) {
      group.records.forEach((record, index) => {
        result.push({
          record,
          groupSize: group.records.length,
          isFirstInGroup: index === 0,
        });
      });
    }
    return result;
  }, [groups]);

  const loadAttendances = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string | number> = {
        page,
        limit,
      };
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (departmentFilter) params.departmentId = departmentFilter;
      if (statusFilter) params.status = statusFilter;
      if (search) params.search = search;

      const response = await api.get<ApiEnvelope<MonitoringResponse>>(
        API_ENDPOINTS.MONITORING_ATTENDANCES,
        { params },
      );
      setData(response.data.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, limit, startDate, endDate, departmentFilter, statusFilter, search]);

  useEffect(() => {
    loadAttendances();
  }, [loadAttendances]);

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

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    setPage(1);
  };

  const groupCellProps = (row: MonitoringRow) =>
    row.isFirstInGroup ? { rowSpan: row.groupSize } : undefined;

  const columns: DataTableColumn<MonitoringRow>[] = [
    {
      key: 'employee',
      header: 'Karyawan',
      skipCell: (row) => !row.isFirstInGroup,
      cellProps: groupCellProps,
      render: ({ record }) => (
        <>
          <strong>{record.employee.fullName}</strong>
          <span className="muted tabular">{record.employee.employeeCode}</span>
        </>
      ),
    },
    {
      key: 'department',
      header: 'Departemen',
      skipCell: (row) => !row.isFirstInGroup,
      cellProps: groupCellProps,
      render: ({ record }) => record.employee.department?.name ?? '-',
    },
    {
      key: 'date',
      header: 'Tanggal',
      className: 'tabular',
      skipCell: (row) => !row.isFirstInGroup,
      cellProps: groupCellProps,
      render: ({ record }) => formatDate(record.attendanceDate),
    },
    {
      key: 'shift',
      header: 'Shift',
      className: 'tabular',
      render: ({ record }) =>
        record.schedule?.shift ? (
          <>
            <strong>{record.schedule.shift.code}</strong>
            <span className="muted">
              {formatTime(record.schedule.shift.startTime)}-
              {formatTime(record.schedule.shift.endTime)}
            </span>
          </>
        ) : (
          '-'
        ),
    },
    {
      key: 'clockIn',
      header: 'Clock-In',
      className: 'tabular',
      render: ({ record }) => formatTimeOfDate(record.clockIn),
    },
    {
      key: 'clockOut',
      header: 'Clock-Out',
      className: 'tabular',
      render: ({ record }) =>
        `${formatTimeOfDate(record.clockOut)}${
          isClockOutNextDay(record.attendanceDate, record.clockOut) ? ' +1d' : ''
        }`,
    },
    {
      key: 'status',
      header: 'Status',
      render: ({ record }) => (
        <span className={`badge badge-${record.status.toLowerCase()}`}>
          {record.status}
          {record.status === 'LATE' && record.lateMinutes > 0
            ? ` +${record.lateMinutes}m`
            : ''}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      headerClassName: 'col-action',
      className: 'col-action',
      render: ({ record }) => (
        <button
          type="button"
          className="btn btn-link"
          onClick={() => setSelected(record)}
        >
          Detail
        </button>
      ),
    },
  ];

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>Monitoring Presensi</h1>
          <p>Rekap kehadiran seluruh karyawan (view-only).</p>
        </div>
      </header>

      <form className="filters" onSubmit={handleSearch}>
        <input
          type="date"
          aria-label="Tanggal awal"
          value={startDate}
          onChange={(event) => {
            setStartDate(event.target.value);
            setPage(1);
          }}
        />
        <input
          type="date"
          aria-label="Tanggal akhir"
          value={endDate}
          onChange={(event) => {
            setEndDate(event.target.value);
            setPage(1);
          }}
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
          {STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        <input
          placeholder="Cari nama atau NIP"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Terapkan
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.record.id}
        loading={loading}
        loadingText="Memuat data..."
        emptyText="Belum ada data presensi pada filter ini."
        pagination={{
          page,
          limit,
          total: data.total,
          onPageChange: setPage,
          itemLabel: 'baris',
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          onLimitChange: handleLimitChange,
        }}
      />

      {selected && (
        <AttendanceDetailModal
          record={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}


