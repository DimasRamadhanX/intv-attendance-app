# Intv Attendance App

Boilerplate presensi dengan autentikasi JWT dan RBAC (role `EMPLOYEE` dan `HR_ADMIN`).

## Cold start (Docker)

```bash
cp .env.example .env   # sesuaikan secret
docker compose up -d --build
```

- Frontend: http://localhost:8080
- API: http://localhost:3000/api
- Swagger: http://localhost:3000/docs

Database otomatis dibuat (`DB_SYNC=true`) dan di-seed saat start bila tabel `users` masih kosong:

| Akun | Password | Role |
| --- | --- | --- |
| hr@example.com | Password123! | HR_ADMIN |
| employee@example.com | Password123! | EMPLOYEE |

Set `SEED_ON_STARTUP=false` untuk menonaktifkan seed.

## Dev lokal

```bash
# backend
cd backend && npm install && npm run start:dev

# frontend
cd frontend && npm install && npm run dev
```

Backend membaca `backend/.env` (DB di `localhost:3306`). Frontend membaca `frontend/.env` (`VITE_API_BASE_URL=http://localhost:3000/api`).

## RBAC

- Guard per controller: `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.HR_ADMIN)`.
- `GET /api/auth/me` mengembalikan profil user yang sedang login (`id`, `email`, `role`, `employeeId`, `employeeName`).
- Sidebar frontend memfilter menu berdasarkan role: `EMPLOYEE` melihat Presensi; `HR_ADMIN` melihat Monitoring dan Karyawan.
- Route frontend dilindungi `ProtectedRoute`; role yang salah diarahkan ke `/403`.

