import axios from 'axios';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { API_ENDPOINTS } from '../../constants/routes';
import { api, getErrorMessage } from '../../lib/api';
import {
  getDeviceFingerprint,
  getReportedPlatform,
  isNativeGeolocationApi,
} from '../../lib/device';
import { formatTime } from '../../lib/format';
import { createIdempotencyKey } from '../../lib/idempotency';
import { ApiEnvelope } from '../../types/api.types';
import {
  PunchAction,
  PunchResponse,
  TodaySession,
} from '../../types/attendance.types';
import { Modal } from '../common/Modal';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

interface PunchModalProps {
  session: TodaySession;
  action: PunchAction;
  serverOffsetMs?: number | null;
  onClose: () => void;
  onSuccess: (result: PunchResponse) => void;
  onConflict: () => void;
}

export function PunchModal({
  session,
  action,
  serverOffsetMs,
  onClose,
  onSuccess,
  onConflict,
}: PunchModalProps) {
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [accuracy, setAccuracy] = useState('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Kunci dipertahankan saat retry jaringan; dibuat ulang setelah respons definitif.
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!photoFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const shift = session.shift;
  const actionLabel = action === 'IN' ? 'Clock-In' : 'Clock-Out';

  const handleFileChange = (file: File | null) => {
    setError('');
    if (!file) {
      setPhotoFile(null);
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setPhotoFile(null);
      setError('Format file harus berupa JPG, JPEG, PNG, atau WEBP.');
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setPhotoFile(null);
      setError('Ukuran file maksimal 5 MB.');
      return;
    }
    setPhotoFile(file);
  };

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
        setAccuracy(
          Number.isFinite(position.coords.accuracy)
            ? String(Math.round(position.coords.accuracy))
            : '',
        );
        setLocating(false);
      },
      () => {
        setError('Gagal mengambil lokasi saat ini. Periksa izin lokasi browser.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleClose = () => {
    if (!submittingRef.current) {
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError('');
    if (!photoFile) {
      setError('Foto bukti WFH wajib diunggah.');
      return;
    }
    const hasLatitude = latitude.trim() !== '';
    const hasLongitude = longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
      setError('Lokasi tidak lengkap. Ambil ulang lokasi saat ini.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    const formData = new FormData();
    formData.append('photo', photoFile);
    formData.append('scheduleId', String(session.scheduleId));
    formData.append('action', action);
    formData.append('idempotencyKey', idempotencyKeyRef.current);
    formData.append(
      'clientTimestampMs',
      String(Date.now() + (serverOffsetMs ?? 0)),
    );
    formData.append('reportedPlatform', getReportedPlatform());
    if ('geolocation' in navigator) {
      formData.append('isNativeGeolocation', String(isNativeGeolocationApi()));
    }
    if (hasLatitude && hasLongitude) {
      formData.append('latitude', latitude.trim());
      formData.append('longitude', longitude.trim());
      if (accuracy.trim() !== '') {
        formData.append('accuracy', accuracy.trim());
      }
    }

    try {
      const response = await api.post<ApiEnvelope<PunchResponse>>(
        API_ENDPOINTS.ATTENDANCE_PUNCH,
        formData,
        {
          timeout: 30_000,
          headers: {
            'Idempotency-Key': idempotencyKeyRef.current,
            'X-Device-Fingerprint': getDeviceFingerprint(),
          },
        },
      );
      onSuccess(response.data.data);
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status && status >= 400 && status < 500) {
        idempotencyKeyRef.current = createIdempotencyKey();
      }
      setError(
        status === 413
          ? 'Ukuran file melebihi batas maksimal 5 MB.'
          : getErrorMessage(err),
      );
      if (status === 409) {
        onConflict();
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`${actionLabel}${shift ? ` — ${shift.code}` : ''}`}
      onClose={handleClose}
      size="md"
    >
      <form className="punch-form" onSubmit={handleSubmit}>
        {error && <p className="form-error">{error}</p>}

        <div className="punch-summary">
          <strong>{shift ? `${shift.code} · ${shift.name}` : 'Sesi Shift'}</strong>
          <span className="muted tabular">
            {shift
              ? `${formatTime(shift.startTime)}–${formatTime(shift.endTime)}${
                  shift.isCrossDay ? ' +1d' : ''
                }`
              : '-'}
          </span>
        </div>

        <label className="field">
          <span>Foto Bukti WFH</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
            disabled={submitting}
            required
          />
          <span className="muted">
            JPG/JPEG/PNG/WEBP, maks. 5 MB. Waktu absensi memakai jam server.
          </span>
        </label>

        {previewUrl && (
          <img
            className="punch-preview"
            src={previewUrl}
            alt="Pratinjau foto bukti WFH"
          />
        )}

        <div className="punch-location">
          <div className="punch-location-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleUseCurrentLocation}
              disabled={locating || submitting}
            >
              {locating ? 'Mengambil lokasi...' : 'Gunakan lokasi saat ini'}
            </button>
            {(latitude || longitude) && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setLatitude('');
                  setLongitude('');
                  setAccuracy('');
                }}
                disabled={submitting}
              >
                Hapus lokasi
              </button>
            )}
          </div>
          <span className="muted">
            {latitude && longitude
              ? `Lokasi terlampir: ${latitude}, ${longitude}${
                  accuracy ? ` (±${accuracy} m)` : ''
                }`
              : 'Lokasi opsional; foto bukti tetap wajib.'}
          </span>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleClose}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Mengunggah...' : `Kirim ${actionLabel}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
