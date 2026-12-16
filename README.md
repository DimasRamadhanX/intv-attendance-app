# Intv Attendance App

Aplikasi presensi WFH & monitoring karyawan multi-shift (NestJS + MySQL + React).
Status: Fase 0 (fondasi DB, auth/RBAC, master data) dan Fase 1 (portal HRD: roster + monitoring view-only) selesai.

## Cold start (Docker)

```bash
docker compose up -d --build
```

- Frontend: http://localhost:8080
- API: http://localhost:3000/api
- Swagger: http://localhost:3000/docs

Database otomatis dibuat (`DB_SYNC=true`) dan di-seed idempotent saat start (bisa dimatikan dengan `SEED_ON_STARTUP=false`).

### Akun demo (password semua: `Password123!`)

| Email | Role | Kode | Departemen |
| --- | --- | --- | --- |
| catherine@hr.co.id | HR_ADMIN (HRD) | HR-002 | HR |
| gwenyth@hr.co.id | EMPLOYEE | EMP-005 | HR |
| hr@example.com | HR_ADMIN | HR-001 | HR |
| employee@example.com | EMPLOYEE | EMP-001 | HR |
| budi@example.com | EMPLOYEE | EMP-002 | ENG |
| siti@example.com | EMPLOYEE | EMP-003 | OPS |
| andi@example.com | EMPLOYEE | EMP-004 | OPS |

Login default di form: `catherine@hr.co.id` (HRD). Setelah login, HR_ADMIN diarahkan ke `/monitoring` dan EMPLOYEE ke `/attendance`; route HRD memakai guard role (EMPLOYEE yang membuka halaman HRD mendapat `/403`).

### Data seed
- Departemen: `HR`, `ENG`, `OPS`.
- Shift: `REG-08` (08:00–17:00), `SPLIT-1` (08:00–12:00), `SPLIT-2` (17:00–21:00), `MALAM-22` (22:00–06:00, cross-day).
- Roster 7 hari (hari ini ± 3): reguler Senin–Sabtu, Minggu OFF, demo multi-shift (`employee@example.com`), demo cross-day (`siti@example.com`), demo cuti terjadwal (`budi@example.com`).
- Demo presensi (bila tabel `attendances` kosong): PRESENT, LATE (+12m), cross-day (+1d), ABSENT beserta `attendance_logs` dan 1 foto contoh `uploads/seed-wfh-proof.jpg`.
- Profil karyawan menyimpan lokasi titik GIS pada kolom MySQL `employees.location` (`POINT SRID 4326`, latitude–longitude). API memakai `latitude`/`longitude`; form karyawan punya input koordinat, tombol "Gunakan lokasi saat ini" (geolocation browser), dan pratinjau peta OpenStreetMap. Catherine (`-6.2088, 106.8456`) dan Gwenyth (`-6.2115, 106.8472`) sudah diberi lokasi contoh.

Reset total data: `docker compose down -v && docker compose up -d --build`.

## Fase 0 & 1 API (ringkas)

| Endpoint | Akses |
| --- | --- |
| `GET/POST/PATCH /api/departments` | `HR_ADMIN` |
| `GET /api/employees` (pagination/search/filter, termasuk `latitude`/`longitude`), `POST`, `PATCH /:id` (mendukung `latitude`/`longitude`) | `HR_ADMIN` |
| `GET /api/shifts`, `POST`, `PATCH /:id` (GET juga untuk `EMPLOYEE`) | `HR_ADMIN` / login |
| `GET /api/schedules?startDate&endDate&departmentId`, `POST /api/schedules/bulk` | `HR_ADMIN` |
| `GET /api/monitoring/attendances` (view-only, filter), `GET /api/monitoring/attendances/:employeeId/logs?date=` | `HR_ADMIN` |
| `GET /api/health` | publik (cek koneksi DB) |

Catatan:
- Tidak ada endpoint ubah/hapus pada data presensi (`/api/monitoring/*` view-only).
- `DB_SYNC=true` hanya untuk dev/cold start; produksi gunakan migration.
- Zona waktu container diset `Asia/Jakarta` (WIB).
- Tabel frontend memakai komponen reusable `frontend/src/components/common/DataTable.tsx` + `Pagination.tsx` (pagination server-side via `page`/`limit`, opsi 10/25/50 baris) — dipakai halaman Karyawan & Monitoring.

## Dev lokal

```bash
# backend
cd backend && npm install && npm run start:dev

# frontend
cd frontend && npm install && npm run dev
```

Backend membaca `backend/.env` (DB di `localhost:3306`). Frontend membaca `frontend/.env` (`VITE_API_BASE_URL=http://localhost:3000/api`).


