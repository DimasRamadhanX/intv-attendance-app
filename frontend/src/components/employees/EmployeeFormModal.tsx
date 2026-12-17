import { FormEvent, useState } from 'react';
import { USER_ROLES, UserRole } from '../../constants/roles';
import { API_ENDPOINTS } from '../../constants/routes';
import {
  WORK_ARRANGEMENTS,
  WORK_ARRANGEMENT_OPTIONS,
  WorkArrangement,
} from '../../constants/work-arrangement';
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
  const [workArrangement, setWorkArrangement] = useState<WorkArrangement>(
    employee?.workArrangement ?? WORK_ARRANGEMENTS.WFH,
  );
  const [latitude, setLatitude] = useState(
    employee?.latitude !== null && employee?.latitude !== undefined
      ? String(employee.latitude)
      : '',
  );
  const [longitude, setLongitude] = useState(
    employee?.longitude !== null && employee?.longitude !== undefined
      ? String(employee.longitude)
      : '',
  );
  const [locating, setLocating] = useState(false);
  const [isActive, setIsActive] = useState(employee?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedLatitude = latitude.trim() === '' ? null : Number(latitude);
  const parsedLongitude = longitude.trim() === '' ? null : Number(longitude);
  const hasValidLocation =
    parsedLatitude !== null &&
    parsedLongitude !== null &&
    Number.isFinite(parsedLatitude) &&
    Number.isFinite(parsedLongitude) &&
    Math.abs(parsedLatitude) <= 90 &&
    Math.abs(parsedLongitude) <= 180;
  const mapEmbedUrl = hasValidLocation
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
        [
          (parsedLongitude as number) - 0.005,
          (parsedLatitude as number) - 0.005,
          (parsedLongitude as number) + 0.005,
          (parsedLatitude as number) + 0.005,
        ].join(','),
      )}&layer=mapnik&marker=${parsedLatitude}%2C${parsedLongitude}`
    : '';
  const osmUrl = hasValidLocation
    ? `https://www.openstreetmap.org/?mlat=${parsedLatitude}&mlon=${parsedLongitude}#map=16/${parsedLatitude}/${parsedLongitude}`
    : '';

  const handleUseCurrentLocation = () => {
    if (!('geolocation' in navigator)) {
      setError('Browser tidak mendukung pengambilan lokasi.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setError('Gagal mengambil lokasi saat ini. Periksa izin lokasi browser.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleClearLocation = () => {
    setLatitude('');
    setLongitude('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    const hasLatitude = latitude.trim() !== '';
    const hasLongitude = longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
      setError('Isi latitude dan longitude bersamaan.');
      return;
    }
    if ((hasLatitude || hasLongitude) && !hasValidLocation) {
      setError('Koordinat lokasi tidak valid.');
      return;
    }

    setSaving(true);
    const departmentValue = departmentId ? Number(departmentId) : null;
    const locationPayload = hasValidLocation
      ? { latitude: Number(latitude), longitude: Number(longitude) }
      : { latitude: null, longitude: null };

    try {
      if (employee) {
        const payload: UpdateEmployeePayload = {
          employeeCode: employeeCode.trim(),
          fullName: fullName.trim(),
          departmentId: departmentValue,
          position: position.trim() || null,
          hireDate: hireDate || null,
          workArrangement,
          role,
          isActive,
          ...locationPayload,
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
          workArrangement,
          ...locationPayload,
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
          <span>Skema Kerja</span>
          <select
            value={workArrangement}
            onChange={(event) =>
              setWorkArrangement(event.target.value as WorkArrangement)
            }
          >
            {WORK_ARRANGEMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="field-full location-section">
          <div className="location-header">
            <span>Lokasi (GIS Point)</span>
            <div className="location-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleUseCurrentLocation}
                disabled={locating}
              >
                {locating ? 'Mengambil lokasi...' : 'Gunakan lokasi saat ini'}
              </button>
              {(latitude || longitude) && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleClearLocation}
                >
                  Hapus lokasi
                </button>
              )}
            </div>
          </div>
          <div className="location-inputs">
            <label className="field">
              <span>Latitude</span>
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                value={latitude}
                onChange={(event) => setLatitude(event.target.value)}
                placeholder="-6.208800"
              />
            </label>
            <label className="field">
              <span>Longitude</span>
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                value={longitude}
                onChange={(event) => setLongitude(event.target.value)}
                placeholder="106.845600"
              />
            </label>
          </div>
          {hasValidLocation ? (
            <>
              <iframe
                className="map-preview"
                title="Pratinjau lokasi pada peta"
                src={mapEmbedUrl}
                loading="lazy"
              />
              <a
                className="map-link"
                href={osmUrl}
                target="_blank"
                rel="noreferrer"
              >
                Buka di OpenStreetMap
              </a>
            </>
          ) : (
            <p className="field-hint">
              Isi latitude dan longitude, atau gunakan lokasi saat ini untuk
              menampilkan titik pada peta.
            </p>
          )}
        </div>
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

