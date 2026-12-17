```markdown
# Intv Attendance App

Aplikasi presensi WFH & monitoring karyawan multi-shift (NestJS + MySQL + React).
Fase 0 (DB, auth/RBAC, master data), Fase 1 (portal HRD: roster + monitoring view-only), Fase 2 (portal karyawan: presensi WFH + riwayat), plus utilitas audit (geofence, integritas perangkat, kesegaran request, skema WFO/WFA/WFH) selesai.

## Quick Start (Docker)

```bash
docker compose up -d --build
```

- Frontend: http://localhost:8080
- API: http://localhost:3000/api
- Swagger: http://localhost:3000/docs
- Health: http://localhost:3000/api/health

DB dibuat otomatis (`DB_SYNC=true`) dan di-seed idempotent saat start. Container: `intv_attendance_db`, `intv_attendance_backend`, `intv_attendance_frontend`. Volume: `db_data`, `backend_uploads`. Zona waktu backend `Asia/Jakarta` (WIB).

## Akun Demo (password semua: `Password123!`)

**Tester utama (wajib ada):**

| Email | Role | Kode | Dept | Skema | Catatan |
| --- | --- | --- | --- | --- | --- |
| catherine@hr.co.id | HR_ADMIN | HR-002 | HR | WFO | Login default form → `/monitoring` |

**Cadangan karyawan:**

| Email | Role | Kode | Dept | Skema | Skenario |
| --- | --- | --- | --- | --- | --- |
| employee@example.com | EMPLOYEE | EMP-001 | HR | WFH | Presensi WFH penuh + multi-shift |
| siti@example.com | EMPLOYEE | EMP-003 | OPS | WFA | Shift cross-day `MALAM-22` |
| budi@example.com | EMPLOYEE | EMP-002 | ENG | WFO | Cuti terjadwal + guard WFO |
| andi@example.com | EMPLOYEE | EMP-004 | OPS | WFO | Guard WFO (punch ditolak 400) |
| gwenyth@hr.co.id | EMPLOYEE | EMP-005 | HR | WFO | Placeholder WFO |
| hr@example.com | HR_ADMIN | HR-001 | HR | WFA | HRD cadangan |

Aturan: HRD → Catherine (utama) / hr@example.com (cadangan). Karyawan presensi → employee@example.com (utama) / siti@example.com (cross-day). Karyawan WFO → gwenyth/budi/andi.

HR_ADMIN diarahkan ke `/monitoring`, EMPLOYEE ke `/attendance`. Route HRD pakai guard role (EMPLOYEE dapat `/403`).

Reset total: `docker compose down -v && docker compose up -d --build`.

## Setup (Docker → Migrate → Seeding)

**1. Env**
```bash
cp .env.example .env
```
Wajib terisi: `MYSQL_ROOT_PASSWORD`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `DB_PORT`, `PORT`, `FRONTEND_PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `VITE_API_BASE_URL`, `DB_SYNC`.

**2. Jalankan stack**
```bash
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```
Backend menunggu `db` healthy (`service_healthy`) sebelum start.

**3. Migrasi**
- Dev (default): `DB_SYNC=true` → TypeORM `synchronize` otomatis. Tidak perlu langkah manual.
- Produksi: set `DB_SYNC=false`, lalu:
```bash
docker compose exec backend npm run migration:run
docker compose exec backend npm run migration:revert   # rollback
```

**4. Seeding**
- Default: seed idempotent otomatis saat backend start (tidak butuh langkah manual).
- Untuk mematikan: tambahkan `SEED_ON_STARTUP: "false"` di env `backend` pada `docker-compose.yml` (belum ada di compose saat ini), lalu restart. Setelah itu seeding manual:
```bash
docker compose exec backend npm run seed
```
Seed berisi: departemen HR/ENG/OPS, shift REG-08 / SPLIT-1 / SPLIT-2 / MALAM-22, roster 7 hari, akun demo, dan presensi contoh bila `attendances` kosong.

**5. Verifikasi**
```bash
curl http://localhost:3000/api/health
# buka http://localhost:8080 → login catherine@hr.co.id
```

**6. Reset**
```bash
docker compose down -v && docker compose up -d --build
```
(menghapus volume `db_data` + `backend_uploads`)

## Data Seed

- Departemen: HR, ENG, OPS.
- Shift: `REG-08` (08–17), `SPLIT-1` (08–12), `SPLIT-2` (17–21), `MALAM-22` (22–06, cross-day).
- Roster 7 hari (hari ini ± 3): reguler Sen–Sab, Minggu OFF; demo multi-shift (`employee@example.com`), cross-day (`siti@example.com`), cuti (`budi@example.com`).
- Presensi demo (bila kosong): PRESENT, LATE (+12m), cross-day (+1d), ABSENT + `attendance_logs` + 1 foto `uploads/seed-wfh-proof.jpg` (tersimpan di volume `backend_uploads`).
- Lokasi karyawan: kolom MySQL `employees.location` (`POINT SRID 4326`). API pakai `latitude`/`longitude`. Catherine (-6.2088, 106.8456), Gwenyth (-6.2115, 106.8472).
- `work_arrangement` (`ENUM('WFO','WFA','WFH')`, default `WFH`): tampil di halaman Karyawan, `my-today`, modal Monitoring, dan di-snapshot ke `attendance_logs.work_arrangement` tiap tap.
- Karyawan WFO belum bisa presensi mandiri: halaman `/attendance` hanya caption *"WFO attendance belum ada, sedang dalam perbaikan, hanya bisa WFH saja."*; `POST /api/attendance/punch` → `400 WORK_ARRANGEMENT_UNAVAILABLE`. WFH/WFA tetap jalan.

## API Ringkas

| Endpoint | Akses |
| --- | --- |
| `GET/POST/PATCH /api/departments` | HR_ADMIN |
| `GET/POST/PATCH /api/employees` (pagination, filter `workArrangement`, `latitude`/`longitude`) | HR_ADMIN |
| `GET/POST/PATCH /api/shifts` | HR_ADMIN (GET juga EMPLOYEE) |
| `GET /api/schedules`, `POST /api/schedules/bulk` | HR_ADMIN |
| `GET /api/monitoring/attendances`, `/:employeeId/logs?date=` | HR_ADMIN (view-only) |
| `GET /api/attendance/my-today` | EMPLOYEE |
| `POST /api/attendance/punch` | EMPLOYEE |
| `GET /api/attendance/my-history` | EMPLOYEE |
| `GET /api/health` | publik |

**Punch payload**: multipart `photo` (wajib), `scheduleId?`, `action?`, `latitude?`/`longitude?`, `accuracy?`, `clientTimestampMs?`, `isNativeGeolocation?`, `reportedPlatform?`; header `Idempotency-Key` + `X-Device-Fingerprint`.

## Catatan Penting

- Presensi read-only (tidak ada endpoint ubah/hapus).
- Guard WFO hanya untuk punch self-service (`source=WEB_WFH`). Kegagalan tetap diaudit (`FAILED`, `WORK_ARRANGEMENT_UNAVAILABLE`).
- **Guard sesi (semua source):**
  - `409 PARALLEL_SESSION_ACTIVE` — Clock-In ditolak selama ada sesi lain terbuka. Clock-Out sesi terbuka tetap boleh.
  - `400 SESSION_EXPIRED` — Clock-In/Out ditolak bila jam server lewat `end_time` (cross-day berakhir +1d). HRD belum punya override.
  - Keduanya hanya menambah `attendance_logs` `FAILED` tanpa mengubah `attendances`.
  - `my-today` kirim `punchBlock: { reason, message, relatedScheduleId?, relatedShiftCode? } | null` per sesi → frontend nonaktifkan tombol + banner warning.
- **Smart punch**: `PRESENT`/`LATE` + `late_minutes` dari `start_time + grace_late_minutes`; `actual_work_minutes` dihitung saat Clock-Out. Multi-shift → baris `attendances` baru per `schedule_id`. Cross-day carry-over tampil dan Clock-Out ikut `attendance_date` tanggal mulai shift.
- **Idempotency**: klien kirim `Idempotency-Key`; replay key sama mengembalikan snapshot lama (`idempotent: true`). Punch diserialisasi via row lock + unique `schedule_id`; race → `409` + log `FAILED` (`RACE_CONFLICT`/`SESSION_COMPLETED`).
- **Audit non-blocking** (`AttendanceUtilityService`): geofence 100 m, akurasi GPS maks 250 m, jendela replay 60 detik. `clientTimestampMs` selisih > 60 detik dari server → `400 EXPIRED_REQUEST`.
- **Kolom audit di `attendance_logs`**: `work_arrangement`, `gps_accuracy_m`, `geofence_status`, `geofence_distance_m`, `audit_status`, `audit_flags` (JSON), `device_fingerprint`. Flags: `DEVICE_SHARED_ACROSS_ACCOUNTS`, `MODIFIED_GEOLOCATION_API`, `USER_AGENT_MISMATCH`, status geofence non-VALID.
- **Frontend**: `frontend/src/lib/device.ts` (fingerprint persisten, platform, heuristik native geo). `PunchModal` kirim `accuracy`, `clientTimestampMs` (terkoreksi offset), `isNativeGeolocation`, `reportedPlatform`, header `X-Device-Fingerprint`. Tabel pakai `DataTable.tsx` + `Pagination.tsx`.
- Zona waktu container: `Asia/Jakarta` (WIB). Semua waktu pakai jam server.
- `DB_SYNC=true` hanya untuk dev. Produksi pakai migration.
- Schema berubah: restart backend untuk sync, atau `down -v` untuk data demo bersih.

## Troubleshooting

| Gejala | Solusi |
| --- | --- |
| Port bentrok | ubah `FRONTEND_PORT`/`PORT`/`DB_PORT` di `.env` |
| Backend gagal connect DB | di Docker host = `db:3306`; dev lokal `DB_HOST=localhost` |
| Backend restart loop menunggu DB | cek `docker compose logs db`; healthcheck butuh `MYSQL_ROOT_PASSWORD` benar |
| Data demo tidak muncul | pastikan seed tidak dimatikan; atau reset `down -v` |
| Kolom/enum baru tidak ada | jalankan `migration:run` atau set `DB_SYNC=true` |
| Foto gagal dimuat | pastikan same-origin via Vite/nginx; backend set CORP cross-origin untuk `/uploads/*` |
| Upload hilang setelah rebuild | foto ada di volume `backend_uploads`; jangan `down -v` kecuali reset |
| `409 PARALLEL_SESSION_ACTIVE` | Clock-Out sesi terbuka dulu |
| `400 SESSION_EXPIRED` | hubungi HRD (belum ada override) |
| `400 WORK_ARRANGEMENT_UNAVAILABLE` | pakai akun WFH/WFA, atau ubah skema via HRD |
| EMPLOYEE buka `/monitoring` → `/403` | pakai akun HR_ADMIN |

## Dev Lokal

```bash
# backend
cd backend && npm install && npm run start:dev

# frontend
cd frontend && npm install && npm run dev
```

## Environment

Semua config di `.env` root (contoh: `.env.example`). Tidak ada `backend/.env` atau `frontend/.env`.

| Kunci | Dipakai di compose | Keterangan |
| --- | --- | --- |
| `MYSQL_ROOT_PASSWORD` | db | root MySQL |
| `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` | db, backend | kredensial app |
| `DB_PORT` | db (host port) | di jaringan internal backend tetap `db:3306` |
| `DB_SYNC` | backend (default `true`) | `false` untuk produksi + migration |
| `PORT` | backend (default 3000) | port host |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | backend | auth |
| `FRONTEND_PORT` | frontend (default 8080) | port host |
| `VITE_API_BASE_URL` | frontend build-arg | default `/api` (same-origin) |
| `SEED_ON_STARTUP` | **belum di-wire** | tambahkan ke env `backend` bila ingin mematikan seed |
| `MAX_UPLOAD_MB` | **belum di-wire** | tambahkan ke env `backend` bila perlu override |

- Backend baca root `.env` via `ConfigModule` (`envFilePath: ['.env', '../.env']`). Di Docker variabel disuntik `docker-compose.yml`.
- Vite baca root `.env` via `envDir` di `frontend/vite.config.ts`; build Docker pakai build-arg `VITE_API_BASE_URL`.
- API & gambar pakai URL relatif same-origin (`/api`, `/uploads`) → diproksikan Vite dev server / nginx container. Backend set `Cross-Origin-Resource-Policy: cross-origin` untuk `/uploads/*`.
```

**Perubahan vs versi sebelumnya (sesuai compose Anda):**
- Hapus klaim `SEED_ON_STARTUP=false` bisa langsung dipakai — sekarang ditandai **belum di-wire** di compose; ada instruksi cara menambahkannya.
- Tambah info container name + volume (`db_data`, `backend_uploads`) dan catatan upload hilang bila `down -v`.
- Environment table diubah jadi kolom "dipakai di compose" + tandai `SEED_ON_STARTUP` & `MAX_UPLOAD_MB` belum di-wire.
- Troubleshooting tambah baris healthcheck DB dan upload volume.
- Setup langkah 1 sebut daftar key wajib `.env` sesuai compose.