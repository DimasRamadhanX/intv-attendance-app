Bagian Quick Start, Setup, `.env`, dan reset sudah digabung jadi satu alur tanpa pengulangan, tapi semua info penting (status compose, volume, migrasi, akun, aturan guard, dan troubleshooting) tetap utuh:

```markdown
# Intv Attendance App

Aplikasi presensi WFH & monitoring karyawan multi-shift (NestJS + MySQL + React).
Fase 0–2 selesai (DB/auth/RBAC, portal HRD, portal karyawan WFH) + utilitas audit (`geofence`, integritas perangkat, replay window, skema `WFO`/`WFA`/`WFH`).

## 1. Jalankan dengan Docker

```bash
cp .env.example .env       # pastikan semua key wajib di tabel Environment terisi
docker compose up -d --build

```

* **Frontend:** http://localhost:8080
* **API:** http://localhost:3000/api
* **Swagger:** http://localhost:3000/docs
* **Health:** http://localhost:3000/api/health

Backend otomatis menunggu `db` berstatus `service_healthy` sebelum start.

* **Container:** `intv_attendance_db`, `intv_attendance_backend`, `intv_attendance_frontend`
* **Volume:** `db_data`, `backend_uploads`
* **Zona waktu:** `Asia/Jakarta` (WIB)

**Perintah cepat:**

```bash
docker compose ps                                      # cek status
docker compose logs -f backend                         # pantau log backend
curl http://localhost:3000/api/health                  # verifikasi API
docker compose down -v && docker compose up -d --build # reset total (hapus DB + file upload)

```

## 2. Migrasi & Seeding

* **Dev (`DB_SYNC=true`, default):** skema TypeORM sync otomatis dan seed idempotent langsung jalan saat start.
* **Produksi (`DB_SYNC=false`):** jalankan migrasi manual:
```bash
docker compose exec backend npm run migration:run
docker compose exec backend npm run migration:revert # rollback

```


* **Matikan auto-seed:** `SEED_ON_STARTUP` belum ada di `docker-compose.yml`. Tambahkan `SEED_ON_STARTUP: "false"` di env `backend`, restart, lalu seed manual bila perlu:
```bash
docker compose exec backend npm run seed

```



Isi seed: Dept (`HR`, `ENG`, `OPS`), Shift (`REG-08` 08–17, `SPLIT-1` 08–12, `SPLIT-2` 17–21, `MALAM-22` 22–06 cross-day), roster 7 hari (hari ini ± 3; Sen–Sab reguler, Minggu OFF), akun demo, plus data presensi contoh & `uploads/seed-wfh-proof.jpg` (di volume `backend_uploads`) bila tabel `attendances` kosong.

## 3. Akun Demo

Password semua akun: **`Password123!`**

| Email | Role | Kode | Dept | Skema | Catatan |
| --- | --- | --- | --- | --- | --- |
| `catherine@hr.co.id` | `HR_ADMIN` | HR-002 | HR | WFO | **Tester utama HRD** → `/monitoring` |
| `employee@example.com` | `EMPLOYEE` | EMP-001 | HR | WFH | **Tester utama presensi** (WFH + multi-shift) |
| `siti@example.com` | `EMPLOYEE` | EMP-003 | OPS | WFA | Shift cross-day `MALAM-22` |
| `budi@example.com` | `EMPLOYEE` | EMP-002 | ENG | WFO | Cuti terjadwal + guard WFO |
| `andi@example.com` | `EMPLOYEE` | EMP-004 | OPS | WFO | Guard WFO (punch ditolak `400`) |
| `gwenyth@hr.co.id` | `EMPLOYEE` | EMP-005 | HR | WFO | Placeholder WFO |
| `hr@example.com` | `HR_ADMIN` | HR-001 | HR | WFA | HRD cadangan |

Redirect & guard: `HR_ADMIN` → `/monitoring`, `EMPLOYEE` → `/attendance` (buka route HRD → `/403`).

## 4. Environment

Semua konfigurasi di `.env` root (tidak ada `backend/.env` atau `frontend/.env`). Backend memuat via `ConfigModule`, Vite via `envDir`, dan Docker menyuntikkannya lewat compose.

| Kunci | Status di Compose | Keterangan |
| --- | --- | --- |
| `MYSQL_ROOT_PASSWORD` | db (wajib) | Password root MySQL |
| `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` | db, backend (wajib) | Kredensial DB aplikasi |
| `DB_PORT` | db (wajib) | Port host (internal Docker tetap `db:3306`) |
| `DB_SYNC` | backend (wajib) | Default `true` (dev); set `false` di produksi |
| `PORT` | backend (wajib) | Port host backend (default `3000`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | backend (wajib) | Konfigurasi JWT |
| `FRONTEND_PORT` | frontend (wajib) | Port host frontend (default `8080`) |
| `VITE_API_BASE_URL` | frontend build-arg (wajib) | Default `/api` (same-origin) |
| `SEED_ON_STARTUP` | **belum di-wire** | Tambahkan ke env `backend` untuk mematikan seed |
| `MAX_UPLOAD_MB` | **belum di-wire** | Tambahkan ke env `backend` bila perlu override |

API & gambar memakai URL relatif same-origin (`/api`, `/uploads`) lewat proxy Vite/nginx. Backend memasang header `Cross-Origin-Resource-Policy: cross-origin` untuk `/uploads/*`.

## 5. Endpoint Utama

| Endpoint | Akses |
| --- | --- |
| `GET/POST/PATCH /api/departments` | `HR_ADMIN` |
| `GET/POST/PATCH /api/employees` (pagination, filter `workArrangement`, `latitude`/`longitude`) | `HR_ADMIN` |
| `GET/POST/PATCH /api/shifts` | `HR_ADMIN` (`GET` juga `EMPLOYEE`) |
| `GET /api/schedules`, `POST /api/schedules/bulk` | `HR_ADMIN` |
| `GET /api/monitoring/attendances`, `/:employeeId/logs?date=` | `HR_ADMIN` (view-only) |
| `GET /api/attendance/my-today`, `GET /api/attendance/my-history` | `EMPLOYEE` |
| `POST /api/attendance/punch` | `EMPLOYEE` |
| `GET /api/health` | publik |

**Payload `POST /api/attendance/punch`** (multipart): `photo` (wajib), `scheduleId?`, `action?`, `latitude?`/`longitude?`, `accuracy?`, `clientTimestampMs?`, `isNativeGeolocation?`, `reportedPlatform?` · **Header:** `Idempotency-Key`, `X-Device-Fingerprint`.

## 6. Aturan & Catatan Teknis

* **Read-only & waktu server:** tidak ada endpoint edit/hapus presensi; semua waktu ikut jam server (WIB).
* **Guard WFO (`source=WEB_WFH`):** `work_arrangement` (`WFO`/`WFA`/`WFH`, default `WFH`) di-snapshot ke `attendance_logs`. Karyawan WFO hanya melihat caption *"WFO attendance belum ada, sedang dalam perbaikan, hanya bisa WFH saja."* dan punch ditolak `400 WORK_ARRANGEMENT_UNAVAILABLE` (dicatat `FAILED`).
* **Guard sesi (semua source):**
* `409 PARALLEL_SESSION_ACTIVE`: Clock-In ditolak saat ada sesi terbuka (Clock-Out sesi terbuka tetap bisa).
* `400 SESSION_EXPIRED`: lewat `end_time` (cross-day berakhir `+1d`), belum ada override HRD.
* Keduanya hanya menambah log `FAILED` dan dikirim via `punchBlock` di `my-today` agar tombol frontend nonaktif.


* **Smart punch & idempotency:** hitung `PRESENT`/`LATE` + `late_minutes` dari `start_time + grace_late_minutes`, `actual_work_minutes` saat Clock-Out, multi-shift baris baru per `schedule_id`, cross-day carry-over ikut tanggal mulai. Replay `Idempotency-Key` kembalikan snapshot lama (`idempotent: true`); race diserialisasi via row lock + unique `schedule_id` (`409` → `RACE_CONFLICT`/`SESSION_COMPLETED`).
* **Audit non-blocking (`AttendanceUtilityService`):** geofence 100 m (kolom `employees.location` `POINT SRID 4326`; Catherine `-6.2088, 106.8456`, Gwenyth `-6.2115, 106.8472`), akurasi GPS maks 250 m, replay window 60 detik (selisih > 60 detik → `400 EXPIRED_REQUEST`). Kolom/flag di `attendance_logs`: `gps_accuracy_m`, `geofence_status`, `geofence_distance_m`, `audit_status`, `audit_flags` (`DEVICE_SHARED_ACROSS_ACCOUNTS`, `MODIFIED_GEOLOCATION_API`, `USER_AGENT_MISMATCH`, geofence non-`VALID`), `device_fingerprint`.
* **Frontend:** `frontend/src/lib/device.ts` (fingerprint persisten, platform, heuristik native geo), `PunchModal` (kirim metadata perangkat & offset waktu), tabel `DataTable.tsx` + `Pagination.tsx`.

## 7. Dev Lokal (tanpa Docker)

```bash
cd backend && npm install && npm run start:dev   # pakai DB_HOST=localhost
cd frontend && npm install && npm run dev

```

## 8. Troubleshooting

| Masalah | Solusi |
| --- | --- |
| Port bentrok | Ubah `FRONTEND_PORT` / `PORT` / `DB_PORT` di `.env` |
| Backend gagal konek DB | Docker: `db:3306`; lokal: `DB_HOST=localhost` |
| Backend restart loop menunggu DB | Cek `docker compose logs db`; pastikan `MYSQL_ROOT_PASSWORD` benar |
| Data demo kosong / schema belum update | Pastikan seed aktif & `DB_SYNC=true`, jalankan `migration:run`, atau reset `down -v` |
| Foto gagal tampil | Cek proxy same-origin (`/uploads/*`) & header CORP cross-origin |
| File upload hilang | Disimpan di volume `backend_uploads` — hindari `down -v` kecuali ingin reset |
| `409 PARALLEL_SESSION_ACTIVE` | Clock-Out sesi yang masih terbuka dulu |
| `400 SESSION_EXPIRED` | Hubungi HRD (belum ada override) |
| `400 WORK_ARRANGEMENT_UNAVAILABLE` | Pakai akun WFH/WFA atau ubah skema lewat HRD |
| Employee buka `/monitoring` → `/403` | Login dengan akun `HR_ADMIN` |

```

```