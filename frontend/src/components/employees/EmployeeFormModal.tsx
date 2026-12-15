import { FormEvent, useState } from 'react';
import { USER_ROLES, UserRole } from '../../constants/roles';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage } from '../../lib/api';
import { Department } from '../../types/department.types';
import {
  CreateEmployeePayload,
  Employee,
  UpdateEmployeePayload,
} from '../../types/employee.types';
import { Modal } from '../common/Modal';

interface EmployeeFormModalProps {
  employee: Employee | null;
  departments: Department[];
  onClose: () => void;
  onSaved: () => void;
}

export function EmployeeFormModal({
  employee,
  departments,
  onClose,
  onSaved,
}: EmployeeFormModalProps) {
  const [email, setEmail] = useState(employee?.user?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(
    employee?.user?.role ?? USER_ROLES.EMPLOYEE,
  );
  const [employeeCode, setEmployeeCode] = useState(employee?.employeeCode ?? '');
  const [fullName, setFullName] = useState(employee?.fullName ?? '');
  const [departmentId, setDepartmentId] = useState(
    employee?.departmentId ? String(employee.departmentId) : '',
  );
  const [position, setPosition] = useState(employee?.position ?? '');
  const [hireDate, setHireDate] = useState(employee?.hireDate ?? '');
  const [isActive, setIsActive] = useState(employee?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');

    const departmentValue = departmentId ? Number(departmentId) : null;

    try {
      if (employee) {
        const payload: UpdateEmployeePayload = {
          employeeCode: employeeCode.trim(),
          fullName: fullName.trim(),
          departmentId: departmentValue,
          position: position.trim() || null,
          hireDate: hireDate || null,
          role,
          isActive,
        };
        await api.patch(`${API_ENDPOINTS.EMPLOYEES}/${employee.id}`, payload);
      } else {
        const payload: CreateEmployeePayload = {
          email: email.trim(),
          password,
          role,
          employeeCode: employeeCode.trim(),
          fullName: fullName.trim(),
          departmentId: departmentValue,
          position: position.trim() || null,
          hireDate: hireDate || null,
        };
        await api.post(API_ENDPOINTS.EMPLOYEES, payload);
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
      title={employee ? 'Ubah Karyawan' : 'Tambah Karyawan'}
      onClose={onClose}
      size="lg"
    >
      <form className="form-grid" onSubmit={handleSubmit}>
        {error && <p className="form-error field-full">{error}</p>}
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={Boolean(employee)}
            required
          />
        </label>
        {!employee && (
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
        )}
        <label className="field">
          <span>NIP / Kode Karyawan</span>
          <input
            value={employeeCode}
            onChange={(event) => setEmployeeCode(event.target.value)}
            maxLength={50}
            required
          />
        </label>
        <label className="field">
          <span>Nama Lengkap</span>
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            maxLength={150}
            required
          />
        </label>
        <label className="field">
          <span>Departemen</span>
          <select
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
          >
            <option value="">- Tanpa departemen -</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Jabatan</span>
          <input
            value={position}
            onChange={(event) => setPosition(event.target.value)}
            maxLength={100}
          />
        </label>
        <label className="field">
          <span>Tanggal Bergabung</span>
          <input
            type="date"
            value={hireDate}
            onChange={(event) => setHireDate(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Role</span>
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
          >
            <option value={USER_ROLES.EMPLOYEE}>EMPLOYEE</option>
            <option value={USER_ROLES.HR_ADMIN}>HR_ADMIN</option>
          </select>
        </label>
        {employee && (
          <label className="field field-inline">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            <span>Akun aktif</span>
          </label>
        )}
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

