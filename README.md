# Intv Attendance App

Aplikasi presensi WFH & monitoring karyawan multi-shift (NestJS + MySQL + React).
Status: Fase 0 (fondasi DB, auth/RBAC, master data), Fase 1 (portal HRD: roster + monitoring view-only), Fase 2 (portal karyawan: presensi WFH smart clock-in/clock-out + riwayat pribadi), dan utilitas audit absensi (geofence, integritas perangkat, kesegaran permintaan, skema kerja WFO/WFA/WFH) selesai.

## Cold start (Docker)

```bash
docker compose up -d --build
```

- Frontend: http://localhost:8080
- API: http://localhost:3000/api
- Swagger: http://localhost:3000/docs

Database otomatis dibuat (`DB_SYNC=true`) dan di-seed idempotent saat start (bisa dimatikan dengan `SEED_ON_STARTUP=false`).

### Akun demo (password semua: `Password123!`)

| Email | Role | Kode | Departemen | Skema Kerja |
| --- | --- | --- | --- | --- |
| catherine@hr.co.id | HR_ADMIN (HRD) | HR-002 | HR | WFO |
| gwenyth@hr.co.id | EMPLOYEE | EMP-005 | HR | WFO |
| hr@example.com | HR_ADMIN | HR-001 | HR | WFA |
| employee@example.com | EMPLOYEE | EMP-001 | HR | WFH |
| budi@example.com | EMPLOYEE | EMP-002 | ENG | WFO |
| siti@example.com | EMPLOYEE | EMP-003 | OPS | WFA |
| andi@example.com | EMPLOYEE | EMP-004 | OPS | WFO |

Login default di form: `catherine@hr.co.id` (HRD). Setelah login, HR_ADMIN diarahkan ke `/monitoring` dan EMPLOYEE ke `/attendance`; route HRD memakai guard role (EMPLOYEE yang membuka halaman HRD mendapat `/403`). Untuk demo portal karyawan (presensi) gunakan `employee@example.com` (atau `siti@example.com`); `gwenyth@hr.co.id` (WFO) dipakai untuk demo halaman placeholder WFO.

### Data seed
- Departemen: `HR`, `ENG`, `OPS`.
- Shift: `REG-08` (08:00–17:00), `SPLIT-1` (08:00–12:00), `SPLIT-2` (17:00–21:00), `MALAM-22` (22:00–06:00, cross-day).
- Roster 7 hari (hari ini ± 3): reguler Senin–Sabtu, Minggu OFF, demo multi-shift (`employee@example.com`), demo cross-day (`siti@example.com`), demo cuti terjadwal (`budi@example.com`).
- Demo presensi (bila tabel `attendances` kosong): PRESENT, LATE (+12m), cross-day (+1d), ABSENT beserta `attendance_logs` dan 1 foto contoh `uploads/seed-wfh-proof.jpg`.
- Profil karyawan menyimpan lokasi titik GIS pada kolom MySQL `employees.location` (`POINT SRID 4326`, latitude–longitude). API memakai `latitude`/`longitude`; form karyawan punya input koordinat, tombol "Gunakan lokasi saat ini" (geolocation browser), dan pratinjau peta OpenStreetMap. Catherine (`-6.2088, 106.8456`) dan Gwenyth (`-6.2115, 106.8472`) sudah diberi lokasi contoh.
- Profil karyawan juga menyimpan `work_arrangement` (`ENUM('WFO','WFA','WFH')`, default `WFH`; lihat tabel akun demo). Nilai ini ditampilkan di halaman Karyawan (kolom + filter), `GET /api/attendance/my-today`, modal detail Monitoring, dan disalin sebagai snapshot ke `attendance_logs.work_arrangement` setiap tap. Sejak placeholder WFO aktif, skema kerja `WFO` belum dapat memakai portal presensi mandiri: halaman `/attendance` hanya menampilkan caption *"WFO attendance belum ada, sedang dalam perbaikan, hanya bisa WFH saja."* dan `POST /api/attendance/punch` menolak dengan `400` (`raw_payload.reason=WORK_ARRANGEMENT_UNAVAILABLE`, `attendances` tidak berubah). `WFH`/`WFA` tetap dapat melakukan presensi; aturan geofence tetap informatif.

Reset total data: `docker compose down -v && docker compose up -d --build`.

## Fase 0, 1 & 2 API (ringkas)

| Endpoint | Akses |
| --- | --- |
| `GET/POST/PATCH /api/departments` | `HR_ADMIN` |
| `GET /api/employees` (pagination/search/filter, termasuk `latitude`/`longitude` & filter `workArrangement`), `POST`, `PATCH /:id` (mendukung `latitude`/`longitude` & `workArrangement`) | `HR_ADMIN` |
| `GET /api/shifts`, `POST`, `PATCH /:id` (GET juga untuk `EMPLOYEE`) | `HR_ADMIN` / login |
| `GET /api/schedules?startDate&endDate&departmentId`, `POST /api/schedules/bulk` | `HR_ADMIN` |
| `GET /api/monitoring/attendances` (view-only, filter), `GET /api/monitoring/attendances/:employeeId/logs?date=` | `HR_ADMIN` |
| `GET /api/attendance/my-today` (sesi hari ini + carry-over cross-day + `nextAction` `IN`/`OUT` + `punchBlock` guard sesi) | `EMPLOYEE` |
| `POST /api/attendance/punch` (multipart `photo` wajib, `scheduleId?`, `action?`, `latitude?`/`longitude?`, `accuracy?`, `clientTimestampMs?`, `isNativeGeolocation?`, `reportedPlatform?`, header `Idempotency-Key` & `X-Device-Fingerprint`) | `EMPLOYEE` |
| `GET /api/attendance/my-history?page&limit` (riwayat pribadi, pagination) | `EMPLOYEE` |
| `GET /api/health` | publik (cek koneksi DB) |

Catatan:
- Tidak ada endpoint ubah/hapus pada data presensi (`/api/monitoring/*` view-only).
- Guard skema kerja hanya berlaku untuk punch self-service karyawan (`source=WEB_WFH`) dan hanya untuk `WFO`; core `punchForEmployee` dengan `source=HRD_MANUAL` di masa depan tetap dapat memanggil tanpa guard ini. Kegagalan guard tetap diaudit sebagai log `FAILED` (`WORK_ARRANGEMENT_UNAVAILABLE`).
- **Guard sesi punch (berlaku untuk semua source punch)**: (a) **paralel multi-sesi** — `Clock-In` ditolak `409 PARALLEL_SESSION_ACTIVE` selama ada sesi lain yang sudah Clock-In tetapi belum Clock-Out (pesan meminta karyawan Clock-Out sesi tersebut lebih dulu); Clock-Out sesi terbuka tetap diizinkan. (b) **jendela shift kedaluwarsa** — `Clock-In` maupun `Clock-Out` ditolak `400 SESSION_EXPIRED` bila jam server sudah melewati jam akhir shift (`end_time`; shift cross-day berakhir `+1d`), dengan arahan menghubungi HRD. Portal HRD masih view-only sehingga belum ada override/koreksi manual: bila karyawan lupa Clock-Out sampai lewat jendela, record tetap terbuka dan Clock-In sesi lain ikut terblokir guard paralel. Kedua penolakan hanya menambah `attendance_logs` `FAILED` (`reason` di atas) tanpa mengubah `attendances`. `GET /api/attendance/my-today` menyertakan `punchBlock: { reason, message, relatedScheduleId?, relatedShiftCode? } | null` per sesi (memakai guard yang sama) sehingga frontend menonaktifkan tombol punch sesi terkait, menampilkan banner warning `.notice-warning` di atas daftar jadwal plus teks peringatan di kartu sesi, dan menolak membuka modal punch untuk sesi ber-`punchBlock`.
- `DB_SYNC=true` hanya untuk dev/cold start; produksi gunakan migration.
- Zona waktu container diset `Asia/Jakarta` (WIB); semua waktu absensi memakai jam server.
- Tabel frontend memakai komponen reusable `frontend/src/components/common/DataTable.tsx` + `Pagination.tsx` (pagination server-side via `page`/`limit`, opsi 10/25/50 baris) — dipakai halaman Karyawan, Monitoring, dan Riwayat Absensi karyawan.
- **Portal karyawan (`/attendance`)**: jadwal hari ini, tombol smart `Clock-In`/`Clock-Out` dengan modal foto bukti WFH (JPG/JPEG/PNG/WEBP, maks. 5 MB, sanitasi/kompresi sharp), geolocation opsional, jam server WIB, dan riwayat pribadi bertema hangat (PRD 3.3/3.4 via class `.theme-employee`). Karyawan `WFO` (mis. `gwenyth@hr.co.id`) hanya melihat halaman kosong dengan caption *"WFO attendance belum ada, sedang dalam perbaikan, hanya bisa WFH saja."* (jadwal, tombol punch, dan riwayat disembunyikan; riwayat tidak dimuat). Payload login & `GET /api/auth/me` kini menyertakan `workArrangement` agar status ini diketahui tanpa menunggu `my-today`; polling `my-today` tetap berjalan sehingga halaman pulih otomatis bila HRD mengubah skema kerja menjadi `WFH`/`WFA`.
- **Smart punch**: server membaca jadwal & presensi terbaru; status `PRESENT`/`LATE` + `late_minutes` dihitung dari `start_time + grace_late_minutes`, `actual_work_minutes` dihitung saat clock-out. Multi-shift membuat baris `attendances` baru per `schedule_id` (BR-02); shift cross-day kemarin yang masih aktif/terbuka ikut tampil sebagai carry-over dan clock-out tetap terikat pada `attendance_date` tanggal mulai shift (BR-03).
- **Idempotency & race**: klien mengirim `Idempotency-Key` (header atau field form) dan menonaktifkan tombol saat in-flight. Replay key yang sama mengembalikan hasil tersimpan (`idempotent: true`) tanpa menggandakan log. Semua punch diserialisasi dengan row lock `employees` + `FOR UPDATE` baris `attendances` + unique `schedule_id`; jika state terbaru sudah diproses proses lain (mis. HRD manual punch di masa depan), permintaan ditolak `409` dan **hanya** menambah `attendance_logs` gagal (`raw_payload.result=FAILED`, `reason=RACE_CONFLICT/SESSION_COMPLETED/...`) tanpa mengubah `attendances`. Core `AttendanceService.punchForEmployee` siap dipakai ulang untuk `source: HRD_MANUAL` (guard sesi paralel/kedaluwarsa tetap berlaku untuk semua source).
- **Utilitas audit (`AttendanceUtilityService`)**: logika domain stateless (kesegaran permintaan `analyzeRequestFreshness`, guard jendela shift `analyzePunchWindow`, guard paralel `analyzeParallelMultiAttendance`, komposisi `analyzeSessionBlock`, geofence, integritas perangkat web) dipisah di `backend/src/modules/attendances/attendance-utility.service.ts` dengan konstanta radius geofence **100 m**, akurasi GPS maks **250 m**, dan jendela replay **60 detik**. Audit bersifat **non-blocking** (tidak mengubah `attendances.status`/`late_minutes`), kecuali `clientTimestampMs` yang dikirim dan berselisih > 60 detik dari jam server → `400 EXPIRED_REQUEST` + log `FAILED` (replay lookup tetap dijalankan sebelum cek ini agar retry jaringan mengembalikan snapshot lama; frontend mengirim waktu yang sudah dikompensasi offset `serverTime`).
- **Struktur modul presensi**: `attendances.service.ts` kini orkestrator (`my-today`, `my-history`, `punchAsEmployee`, `punchForEmployee`, `applyPunch`, helper input). Domain sesi + pemilihan/guard ada di `attendance-session.service.ts`, guard murni di `attendance-utility.service.ts`, audit di `attendance-audit.service.ts`, baca/tulis `attendance_logs` (replay idempotency, log sukses/gagal) di `attendance-log.service.ts`, tipe bersama di `attendance-punch.types.ts`, dan helper murni (`computeNextAction`, `compareSessions`, `distanceToStart`, `isDuplicateEntryError`, `normalizeFingerprint`) di `attendance-punch.util.ts`. Cabang `ALREADY_CLOCKED_IN`/`DUPLICATE_REQUEST` yang tidak terpakai dihapus karena duplikasi per sesi sudah dijaga state machine + unique `schedule_id`.
- **Kolom audit baru di `attendance_logs`** (terisi untuk log SUCCESS maupun FAILED): `work_arrangement` (snapshot skema kerja), `gps_accuracy_m`, `geofence_status` (`VALID`/`OUT_OF_RADIUS`/`LOW_GPS_ACCURACY`/`NO_REGISTERED_POINT`), `geofence_distance_m` (Haversine), `audit_status` (`FLAGGED` bila perangkat mencurigakan, selain itu status geofence), `audit_flags` (JSON array: `DEVICE_SHARED_ACROSS_ACCOUNTS`, `MODIFIED_GEOLOCATION_API`, `USER_AGENT_MISMATCH`, status geofence non-VALID), `device_fingerprint` + index `(device_fingerprint, punched_at)`. Meta mentah (`clientTimestampMs`, `reportedPlatform`, `isNativeGeolocation`, `userAgent`, `accuracy`) dan ringkasan audit juga tersimpan di `raw_payload.audit`. Log lama/sebelum perubahan tetap valid dengan kolom audit `NULL`.
- **Frontend audit**: `frontend/src/lib/device.ts` menghasilkan fingerprint perangkat persisten (`localStorage`), platform (`navigator.platform`), dan heuristik geolocation native; `PunchModal` mengirim `accuracy`, `clientTimestampMs` (terkoreksi `serverTime`), `isNativeGeolocation`, `reportedPlatform`, dan header `X-Device-Fingerprint`, serta menampilkan `±akurasi`. `AttendanceDetailModal` menampilkan skema kerja karyawan dan ringkasan audit per log (badge status, jarak, akurasi, flag, fingerprint ringkas). Form karyawan memiliki select Skema Kerja (WFO/WFA/WFH).
- **Perubahan skema**: dengan `DB_SYNC=true`, TypeORM `synchronize` menambahkan kolom/enum/index baru saat backend restart. Untuk data demo yang bersih (termasuk `work_arrangement` pada akun seed), gunakan `docker compose down -v && docker compose up -d --build`.

## Dev lokal

```bash
# backend
cd backend && npm install && npm run start:dev

# frontend
cd frontend && npm install && npm run dev
```

Backend membaca `backend/.env` (DB di `localhost:3306`). Frontend membaca `frontend/.env` (`VITE_API_BASE_URL=http://localhost:3000/api`).


