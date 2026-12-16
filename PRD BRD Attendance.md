# **DOKUMEN KEBUTUHAN BISNIS & PRODUK (BRD & PRD)**

**Sistem Absensi WFH & Monitoring Karyawan Berbasis Multi-Shift**

* **Versi Dokumen:** 1.2 (Ringkas & Bertahap)  
* **Status Baseline:** Modul Autentikasi (Login) & RBAC (*Role-Based Access Control*) Selesai (Perlu Verifikasi Skema & Seed DB Awal)  
* **Target Penyelesaian:** 3–4 Hari Kerja (Batas Maksimal: 5 Hari Kerja)

## **BAGIAN 1: BUSINESS REQUIREMENTS DOCUMENT (BRD)**

### **1.1 Latar Belakang & Konteks Proyek**

Perusahaan membutuhkan aplikasi web terintegrasi untuk mencatat kehadiran karyawan yang bekerja dari rumah (*Work From Home* / WFH) sekaligus memfasilitasi tim HRD dalam mengelola data master dan memantau kepatuhan jam kerja secara terpusat. Karena operasional mencakup pola kerja reguler, shift malam lintas hari (*cross-day*), hingga jadwal terpisah (*multi-shift* / *split-shift*) dalam satu hari, sistem absensi harus terikat pada jadwal kerja harian yang terstruktur dengan fondasi autentikasi dan database yang terverifikasi sejak awal  
.

### **1.2 Tujuan Bisnis (*Business Objectives*)**

* **Validasi Kehadiran WFH Akuntabel:** Mencatat setiap aktivitas masuk dan pulang kerja karyawan WFH secara *real-time* berdasarkan waktu server serta dilengkapi bukti foto visual.  
* **Sentralisasi Pengelolaan Master Data:** Memberikan kendali penuh kepada Admin HRD untuk mengelola departemen, profil karyawan, template shift, dan penjadwalan harian dalam satu sistem.  
* **Transparansi & Integritas Audit HRD (*View-Only*):** Menyediakan dashboard pemantauan kehadiran bagi Admin HRD yang bersifat *read-only* (tanpa akses ubah riwayat absensi) agar data rekap tetap objektif untuk kebutuhan *payroll*.  
* **Kesiapan Skalabilitas Layanan:** Membangun backend modular dengan NestJS, MySQL, dan React.js agar domain Autentikasi/RBAC, Master Data & Jadwal, serta Transaksi Absensi & Media terpisah rapi  
* .

### **1.3 Ruang Lingkup Proyek (*Project Scope*)**

| Kategori | Cakupan Modul / Fitur | Keterangan Status |
| :---- | :---- | :---- |
| **Completed Baseline** | **Autentikasi Login, RBAC & DB Check** | Modul selesai; membutuhkan verifikasi tabel users, status is\_active, dan *seed* akun HRD\_ADMIN awal di MySQL. |
| **In-Scope** | **Manajemen Master Data** | CRUD Master Departemen (departments), Master Karyawan (employees), dan Master Template Shift (shifts). |
| **In-Scope** | **Penjadwalan Kerja Harian (Roster)** | Penugasan jadwal kerja harian (employee\_schedules) yang mendukung *multi-shift* dan hari libur terjadwal. |
| **In-Scope** | **Aplikasi Absensi WFH Karyawan** | Pencatatan *clock-in* dan *clock-out* dengan waktu server serta unggah foto bukti WFH untuk tiap sesi shift. |
| **In-Scope** | **Monitoring Absensi HRD (View-Only)** | Rekap kehadiran harian/periode bagi Admin HRD beserta inspeksi foto bukti WFH dan log *tap* mentah (*read-only*). |
| **Out-of-Scope** | **Modul Penggajian (*Payroll*) & Cuti Mandiri** | Perhitungan slip gaji dan alur persetujuan cuti/lembur berjenjang belum termasuk fase ini, namun kolom is\_locked dan status LEAVE/SICK disiapkan di skema DB . |

### **1.4 Pemangku Kepentingan & Matriks Akses (RBAC Existing)**

| Peran (Role) | Deskripsi Pengguna | Hak Akses Sistem |
| :---- | :---- | :---- |
| **Karyawan (**EMPLOYEE**)** | Seluruh pegawai yang menjalani jadwal WFH | Login ke portal karyawan, melihat jadwal shift aktif hari ini, melakukan *clock-in* dan *clock-out* disertai unggah foto bukti WFH, serta melihat riwayat absensi pribadi. |
| **Admin HRD (**HRD\_ADMIN**)** | Staf pengelola SDM dan operasional kehadiran | Login ke portal admin, melakukan CRUD master departemen, master karyawan, master shift, dan roster harian, serta memantau seluruh data absensi dan foto bukti secara **view-only** . |

### **1.5 Aturan Bisnis Inti (*Business Rules*)**

1. **BR-01 (Wajib Bukti Foto & Timestamp Server):** Setiap transaksi absensi WFH wajib menyertakan unggahan file foto valid dan memakai waktu server saat permintaan diterima untuk mencegah manipulasi jam perangkat klien.  
2. **BR-02 (Isolasi Sesi Multi-Shift):** Jika karyawan memiliki lebih dari satu jadwal shift pada tanggal yang sama (misalnya Shift 1 pukul 08:00–12:00 dan Shift 2 pukul 17:00–21:00), absensi pada Shift 2 wajib tercatat sebagai **baris rekap baru** yang terikat pada jadwal Shift 2 tanpa menimpa data Shift 1\.  
3. **BR-03 (Penanganan Shift Lintas Hari / *Cross-Day*):** Untuk shift dengan is\_cross\_day \= TRUE (contoh 22:00–06:00), *clock-out* pada keesokan harinya tetap diikat pada tanggal mulai shift (attendance\_date).  
4. **BR-04 (Perhitungan Status & Toleransi):** Status kehadiran otomatis ditetapkan menjadi PRESENT jika clock\_in \<= scheduled\_start \+ grace\_late\_minutes, atau LATE jika melewati batas toleransi tersebut.  
5. **BR-05 (Prinsip *View-Only* pada Rekap Absensi HRD):** Admin HRD hanya memiliki hak baca (*read-only*) terhadap catatan absensi yang telah disubmit karyawan beserta log mentahnya demi menjaga integritas audit  
6. .

## **BAGIAN 2: PRODUCT REQUIREMENTS DOCUMENT (PRD)**

### **2.1 Arsitektur Teknis**

Sistem dibangun memakai **TypeScript**, **NestJS**, **MySQL**, dan **React.js** dengan pemisahan tanggung jawab layanan secara modular:

```
                        +-----------------------+
                        |   Frontend React.js   |
                        | (Employee & HRD Web)  |
                        +-----------+-----------+
                                    | REST API (JWT Bearer)
                                    v
                        +-----------------------+
                        |   NestJS API Layer    |
                        |  (Validasi JWT/RBAC)  |
                        +--+--------+--------+--+
                           |        |        |
          +----------------+        |        +----------------+
          v                         v                         v
+-------------------+   +-----------------------+   +-------------------+
|   Auth & Users    |   | Master Data & Roster  |   | Attendance & Media|
| (DB Check & RBAC) |   | (Dept, Emp, Shifts)   |   |  (Logs & Recap)   |
+---------+---------+   +-----------+-----------+   +---------+---------+
          |                         |                         |
          +-------------------------+-------------------------+
                                    v
                        +-------------------+
                        |  Database MySQL   |
                        |  & Media Storage  |
                        +-------------------+
```

* **Auth & Users Module:** Menangani pengecekan kesiapan tabel users, login kredensial, penerbitan token JWT, serta dekorator peran (@Roles('EMPLOYEE'), @Roles('HRD\_ADMIN')).  
* **Master Data & Roster Module:** Mengelola data master departments, employees, shifts, dan pembentukan jadwal harian employee\_schedules.  
* **Attendance & Media Module:** Menangani penerimaan *tap* absensi, unggah file foto bukti WFH, penyimpanan *raw log* (attendance\_logs), serta pemrosesan rekap harian (attendances) untuk monitoring HRD  
* .

### **2.2 Desain Skema Database (MySQL)**

Tabel users diverifikasi pada tahap awal sebagai induk autentikasi, diikuti tabel master dan relasi **Many-to-Many (\$M:N\$)** antara employees dan shifts melalui employee\_schedules:

```sql
-- 0. Tabel Akun Autentikasi & RBAC (Diverifikasi saat startup & seed awal)
CREATE TABLE users (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('EMPLOYEE', 'HRD_ADMIN') NOT NULL DEFAULT 'EMPLOYEE',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 1. Master Departemen
CREATE TABLE departments (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    code VARCHAR(30) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 2. Master Karyawan (Terhubung ke tabel users dan departments)
CREATE TABLE employees (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT UNIQUE NOT NULL,
    department_id BIGINT NOT NULL,
    employee_code VARCHAR(30) UNIQUE NOT NULL,       -- NIP / ID Karyawan
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    position VARCHAR(80) NOT NULL,
    hire_date DATE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_emp_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT fk_emp_dept FOREIGN KEY (department_id) REFERENCES departments(id)
);

-- 3. Master Template Shift
CREATE TABLE shifts (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    code VARCHAR(30) UNIQUE NOT NULL,                -- Contoh: 'REG-08', 'SPLIT-1', 'SHF-MALAM'
    name VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_cross_day BOOLEAN NOT NULL DEFAULT FALSE,     -- TRUE jika melewati pukul 00:00
    break_minutes INT NOT NULL DEFAULT 60,
    grace_late_minutes INT NOT NULL DEFAULT 15,
    work_minutes INT NOT NULL DEFAULT 480,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 4. Roster / Jadwal Kerja Harian (Mendukung Multi-Shift per Tanggal)
CREATE TABLE employee_schedules (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    employee_id BIGINT NOT NULL,
    shift_id BIGINT NULL,                            -- NULL jika hari libur terjadwal
    work_date DATE NOT NULL,
    is_off_day BOOLEAN NOT NULL DEFAULT FALSE,
    notes VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_emp_date_shift (employee_id, work_date, shift_id),
    CONSTRAINT fk_sched_emp FOREIGN KEY (employee_id) REFERENCES employees(id),
    CONSTRAINT fk_sched_shift FOREIGN KEY (shift_id) REFERENCES shifts(id)
);

-- 5. Raw Log Absensi (Append-Only untuk Audit)
CREATE TABLE attendance_logs (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    employee_id BIGINT NOT NULL,
    punched_at DATETIME NOT NULL,
    punch_type ENUM('IN', 'OUT', 'AUTO') NOT NULL DEFAULT 'AUTO',
    source VARCHAR(30) NOT NULL DEFAULT 'WEB_WFH',
    photo_url VARCHAR(255) NOT NULL,
    latitude DECIMAL(10, 7) NULL,
    longitude DECIMAL(10, 7) NULL,
    raw_payload JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_logs_emp_punched (employee_id, punched_at),
    CONSTRAINT fk_log_emp FOREIGN KEY (employee_id) REFERENCES employees(id)
);

-- 6. Rekap Kehadiran per Sesi Shift (Sumber View-Only HRD & Payroll)
CREATE TABLE attendances (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    employee_id BIGINT NOT NULL,
    schedule_id BIGINT NULL,                         -- 1 baris per sesi jadwal (multi-shift)
    attendance_date DATE NOT NULL,
    clock_in DATETIME NULL,
    clock_out DATETIME NULL,
    clock_in_photo_url VARCHAR(255) NULL,
    clock_out_photo_url VARCHAR(255) NULL,
    status ENUM('PRESENT', 'LATE', 'ABSENT', 'LEAVE', 'SICK', 'HOLIDAY', 'OFF') NOT NULL,
    late_minutes INT NOT NULL DEFAULT 0,
    actual_work_minutes INT NOT NULL DEFAULT 0,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_att_schedule (schedule_id),
    INDEX idx_att_date_emp (attendance_date, employee_id),
    CONSTRAINT fk_att_emp FOREIGN KEY (employee_id) REFERENCES employees(id),
    CONSTRAINT fk_att_sched FOREIGN KEY (schedule_id) REFERENCES employee_schedules(id)
);
```

### **2.3 Spesifikasi Fitur & *User Stories***

#### **Epic 1: Manajemen Master Data (**HRD\_ADMIN**)**

* **US-1.1 (Master Departemen & Karyawan):** Admin HRD dapat menambah, melihat, dan memperbarui data departemen serta profil karyawan (NIP, nama, email, departemen, jabatan, tanggal bergabung, status aktif).  
  * *Acceptance Criteria:* Validasi keunikan employee\_code dan email; terhubung ke user\_id di tabel users; menonaktifkan karyawan (is\_active \= FALSE) mencegah penjadwalan baru dan blokir akses baru tanpa menghapus riwayat lama.  
* **US-1.2 (Master Template Shift):** Admin HRD dapat membuat dan mengubah template jam kerja beserta durasi istirahat, toleransi telat (grace\_late\_minutes), dan penanda *cross-day*.  
  * *Acceptance Criteria:* Mendukung is\_cross\_day \= TRUE untuk shift malam (misalnya 22:00–06:00) dan menyimpan aturan toleransi sebagai acuan kalkulasi otomatis.

#### **Epic 2: Penjadwalan Kerja Harian / Roster Multi-Shift (**HRD\_ADMIN**)**

* **US-2.1 (Assign & Bulk Generate Roster Harian):** Admin HRD dapat menetapkan satu atau lebih shift pada tanggal tertentu maupun menandai hari libur (is\_off\_day).  
  * *Acceptance Criteria:* Mendukung penugasan lebih dari satu shift (SPLIT-1 dan SPLIT-2) pada tanggal yang sama bagi satu karyawan serta fitur *bulk generate* berdasarkan rentang tanggal.

#### **Epic 3: Aplikasi Absensi WFH Karyawan (**EMPLOYEE**)**

* **US-3.1 (Lihat Jadwal Hari Ini):** Karyawan dapat melihat daftar sesi shift aktif pada hari berjalan (termasuk shift malam kemarin yang belum melewati batas akhir *cross-day*) beserta status masing-masing sesi.  
* **US-3.2 (Submit Clock-In & Clock-Out dengan Bukti Foto WFH):** Karyawan dapat melakukan absensi masuk maupun pulang dengan mengunggah foto bukti WFH.  
  * *Acceptance Criteria:*  
    * Unggah foto wajib diisi (format JPG/JPEG/PNG/WEBP, maks. 5 MB) dan waktu pencatatan diambil sepenuhnya dari jam server (NOW()).  
    * **Alur Multi-Shift:** Jika sesi Shift 1 sudah selesai dan karyawan melakukan absensi pada Shift 2, sistem membuat **baris baru (**INSERT**)** pada attendances untuk schedule\_id Shift 2 tanpa mengubah baris Shift 1\.  
    * Keterlambatan dihitung otomatis ke late\_minutes dengan status LATE apabila melewati start\_time \+ grace\_late\_minutes.

#### **Epic 4: Monitoring Absensi Karyawan View-Only (**HRD\_ADMIN**)**

* **US-4.1 (Tabel Rekap Kehadiran & Filter):** Admin HRD dapat memantau seluruh absensi berdasarkan tanggal, departemen, status (PRESENT, LATE, ABSENT, OFF), atau pencarian nama/NIP tanpa opsi ubah/hapus.  
  * *Acceptance Criteria:* Karyawan *multi-shift* ditampilkan terkelompok (*grouped row*) per sesi; shift lintas hari menampilkan penanda pulang (\+1d); tidak tersedia aksi PUT/PATCH/DELETE pada data absensi.  
* **US-4.2 (Inspeksi Bukti Foto WFH & Audit Raw Log):** Admin HRD dapat membuka pratinjau foto bukti WFH (*clock-in* & *clock-out*) serta daftar *tap* mentah dari attendance\_logs dalam modal *read-only*  
* .

### **2.4 Spesifikasi Kontrak API (*REST API Endpoints*)**

Seluruh endpoint terproteksi dijaga oleh *Auth Guard* (memvalidasi JWT & status aktif user di DB) serta *RBAC Guard*:

| Method | Endpoint | Role Akses | Deskripsi Fungsi |
| :---- | :---- | :---- | :---- |
| GET | /api/health | Public | Pengecekan kesehatan layanan & koneksi database MySQL awal. |
| POST | /api/auth/login | Public | Autentikasi kredensial terhadap tabel users dan penerbitan JWT. |
| GET | /api/auth/me | EMPLOYEE, HRD\_ADMIN | Verifikasi sesi aktif user dan profil karyawan terkait. |
| GET | /api/departments | HRD\_ADMIN | Mengambil daftar master departemen. |
| POST | /api/departments | HRD\_ADMIN | Menambahkan master departemen baru. |
| PATCH | /api/departments/:id | HRD\_ADMIN | Memperbarui data atau status departemen. |
| GET | /api/employees | HRD\_ADMIN | Mengambil daftar master karyawan (paginasi & pencarian). |
| POST | /api/employees | HRD\_ADMIN | Menambahkan data master karyawan baru (sekaligus akun users). |
| PATCH | /api/employees/:id | HRD\_ADMIN | Memperbarui profil atau status aktif karyawan. |
| GET | /api/shifts | HRD\_ADMIN, EMPLOYEE | Mengambil daftar master template shift. |
| POST | /api/shifts | HRD\_ADMIN | Membuat template shift baru (jam kerja, toleransi telat, *cross-day*). |
| PATCH | /api/shifts/:id | HRD\_ADMIN | Memperbarui konfigurasi template shift. |
| GET | /api/schedules | HRD\_ADMIN | Melihat matriks jadwal kerja berdasarkan rentang tanggal & departemen. |
| POST | /api/schedules/bulk | HRD\_ADMIN | Menetapkan atau men-generate jadwal harian (*multi-shift* / *off-day*). |
| GET | /api/attendance/my-today | EMPLOYEE | Mengambil daftar sesi jadwal hari ini beserta status absensi karyawan aktif. |
| POST | /api/attendance/punch | EMPLOYEE | Menerima multipart/form-data (foto bukti WFH \+ opsi schedule\_id), menyimpan ke attendance\_logs, dan memproses INSERT/UPDATE pada attendances. |
| GET | /api/attendance/my-history | EMPLOYEE | Melihat riwayat absensi pribadi karyawan. |
| GET | /api/monitoring/attendances | HRD\_ADMIN | Mengambil rekap kehadiran seluruh karyawan secara **view-only** dengan filter. |
| GET | /api/monitoring/attendances/:employeeId/logs | HRD\_ADMIN | Mengambil detail *raw log* (attendance\_logs) dan URL foto bukti WFH (*read-only*) . |

### **2.5 Persyaratan Non-Fungsional (*Non-Functional Requirements*)**

* **Keamanan & Otorisasi:** Setiap endpoint memvalidasi token JWT dan status aktif akun; karyawan hanya dapat mengirim absensi untuk employee\_id miliknya sendiri, sedangkan /api/monitoring/\* khusus untuk HRD\_ADMIN.  
* **Validasi Media Foto WFH:** Backend memvalidasi tipe MIME (image/jpeg, image/png, image/webp) dan ukuran maksimal **5 MB** sebelum menyimpan ke penyimpanan objek (*S3/MinIO*) atau direktori statis terproteksi.  
* **Konsistensi Waktu:** Seluruh pencatatan waktu mengacu pada zona waktu server terstandar (Asia/Jakarta / WIB).  
* **Jejak Audit (*Auditability*):** Tabel attendance\_logs bersifat *append-only* (tidak pernah ditimpa atau dihapus) sehingga setiap percobaan *tap* tetap tercatat  
* .

## **BAGIAN 3: PANDUAN DESAIN UI/UX & SISTEM DESAIN FRONTEND**

### **3.1 Prinsip Desain Utama (*Enterprise Utility*)**

Antarmuka dirancang sebagai alat kerja operasional yang presisi, tenang, dan mudah dipindai (*high scannability*):

1. **Permukaan Datar (*Flat Surfaces*):** Pakai warna solid untuk latar belakang kartu, tombol, header, dan badge; hindari gradasi mencolok maupun *glassmorphism*.  
2. **Pemisahan Berbasis Garis:** Pakai border 1px solid sebagai pemisah utama; bayangan dibatasi maksimal box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06) khusus pada modal/dropdown.  
3. **Radius Sudut Terkendali:** Terapkan 4px untuk input, tombol, kartu, dan modal, serta 2px untuk badge/tag.  
4. **Kepadatan Informasi & Angka Tabular:** Terapkan tata letak *dense-enterprise* pada tabel monitoring, matriks roster, dan log audit, serta wajib memakai font-variant-numeric: tabular-nums pada angka jam (08:00, \+1d, 15m), NIP, dan tanggal.  
5. **Ikonografi & Bahasa Visual Bersih:** Pakai ikon garis SVG *outline* (16px–18px) tanpa emoji maupun ilustrasi dekoratif berlebihan di dalam antarmuka kerja  
6. .

### **3.2 Sistem Tipografi (Verdana)**

Seluruh antarmuka memakai keluarga font **Verdana** ('Verdana', Geneva, Tahoma, sans-serif) dengan hierarki ukuran berikut:

| Peran Tipografi | Weight | Ukuran / Line-Height | Penggunaan |
| :---- | :---- | :---- | :---- |
| **Judul Halaman (H1)** | Bold (700) | 20px / 1.3 | Judul halaman portal & nama modul utama |
| **Sub-judul (H2, H3)** | Bold (700) | 15px–16px / 1.35 | Judul kartu, header modal, nama bagian form |
| **Header Tabel & Label Form** | Bold (700) | 12px / 1.3 (uppercase, tracking 0.03em) | Header kolom tabel (CLOCK-IN, STATUS), label input |
| **Penegas, Angka & Tombol** | Semi-Bold (600) | 13px / 1.4 | Tombol aksi, nilai jam absensi, NIP, badge status, total rekap |
| **Body & Isi Tabel** | Medium (500) | 13px / 1.5 | Isi baris tabel, deskripsi singkat, isi modal, catatan |
| **Teks Sekunder** | Medium (500) | 11px–12px / 1.4 | Keterangan batas ukuran file, *timestamp* log kecil |

### **3.3 Alokasi Palet Warna Berdasarkan Peran (Cool vs Warm)**

Palet utama terdiri dari 5 warna: **Cool** (\#58B5DB, \#58DBB9, \#627C86) dan **Warm** (\#DBBA58, \#DB9D58).

* **Portal Admin HRD — Tema Dingin (*Cool Slate & Sky*):**  
  * **Navigasi / Sidebar:** \#627C86 dengan teks \#FFFFFF / \#F1F5F7.  
  * **Aksen Utama:** \#58B5DB (hover \#3F9EC4) dengan teks gelap \#0F262F untuk tombol primer dan fokus input.  
  * **Latar & Permukaan:** Background \#F3F6F7, surface kartu/tabel \#FFFFFF, border \#D5DFE2, teks utama \#1D2A30, teks sekunder \#53666E.  
  * **Badge Status:** PRESENT (latar \#E8F8F4, teks \#1F5C4D, border \#58DBB9), LATE (latar \#FBF4DF, teks \#6E5310, border \#DBBA58), ABSENT (latar \#FBEAEA, teks \#8A2B2B), OFF / HOLIDAY / LEAVE (latar \#EDF1F3, teks \#52646C).  
* **Portal Karyawan — Tema Hangat (*Warm Ochre & Gold*):**  
  * **Tombol Aksi Utama (*Clock-In* / *Clock-Out*):** \#DB9D58 (hover \#C48844) dengan teks gelap \#241C14 agar kontras terjaga.  
  * **Aksen Sekunder:** \#DBBA58 untuk penanda sesi shift aktif dan badge status LATE.  
  * **Latar & Permukaan:** Background \#FBF8F3, surface kartu \#FFFFFF, border \#E6DDD0, teks utama \#28211A, teks sekunder \#6A5E52 (aksen netral \#627C86 hanya untuk metadata atau ikon garis)  
  * .

### **3.4 CSS Design Tokens**

```css
:root {
  --font-family-base: 'Verdana', Geneva, Tahoma, sans-serif;

  /* Raw Palette */
  --color-cool-sky: #58B5DB;
  --color-cool-mint: #58DBB9;
  --color-cool-slate: #627C86;
  --color-warm-ochre: #DB9D58;
  --color-warm-gold: #DBBA58;

  /* Shared Neutral Ink */
  --color-ink-dark: #1D2A30;
  --color-ink-muted: #53666E;

  /* HRD Admin (Cool Theme) */
  --hrd-bg: #F3F6F7;
  --hrd-surface: #FFFFFF;
  --hrd-border: #D5DFE2;
  --hrd-nav-bg: #627C86;
  --hrd-nav-text: #FFFFFF;
  --hrd-primary: #58B5DB;
  --hrd-primary-hover: #3F9EC4;
  --hrd-primary-text: #0F262F;
  --hrd-positive-bg: #E8F8F4;
  --hrd-positive-text: #1F5C4D;
  --hrd-positive-border: #58DBB9;

  /* Employee (Warm Theme) */
  --emp-bg: #FBF8F3;
  --emp-surface: #FFFFFF;
  --emp-border: #E6DDD0;
  --emp-primary: #DB9D58;
  --emp-primary-hover: #C48844;
  --emp-primary-text: #241C14;
  --emp-secondary: #DBBA58;
  --emp-ink: #28211A;
  --emp-ink-muted: #6A5E52;

  /* Radii & Elevation */
  --radius-sm: 2px;
  --radius-md: 4px;
  --border-width: 1px;
  --shadow-subtle: 0 1px 2px rgba(0, 0, 0, 0.06);
}
```

## **BAGIAN 4: TAHAPAN PENGERJAAN (FASE 0, FASE 1, & FASE 2\)**

| Fase | Fokus Utama | Cakupan Teknis & Deliverable | Kriteria Selesai (Definition of Done) |
| :---- | :---- | :---- | :---- |
| **Fase 0: Fondasi DB, Auth Check & Master Data** | Kesiapan skema database, validasi Auth/RBAC di DB, serta data induk inti | • Verifikasi koneksi MySQL (/api/health) & migrasi 7 tabel (users, departments, employees, shifts, employee\_schedules, attendance\_logs, attendances). • Pengecekan integrasi modul Auth ke tabel users (is\_active, role) \+ *seeding* akun awal HRD\_ADMIN dan sampel EMPLOYEE. • Implementasi Backend API & UI dasar Master Data (departments, employees, shifts). | Admin HRD dapat login dengan JWT valid, tabel users terhubung aman ke employees, serta data master departemen, karyawan, dan template shift dapat dibuat dan diperbarui. |
| **Fase 1: Portal & Fitur HRD** | Penjadwalan operasional (*roster*) dan pemantauan absensi *view-only* | • Implementasi endpoint & halaman **Roster Jadwal Harian** (GET /api/schedules, POST /api/schedules/bulk) yang mendukung *multi-shift* dan hari libur. • Implementasi endpoint & dashboard **Monitoring Absensi HRD** (GET /api/monitoring/attendances) dengan filter tanggal, departemen, status, dan pencarian. • Implementasi modal *read-only* untuk pratinjau bukti foto WFH dan audit *raw log* (GET /api/monitoring/attendances/:employeeId/logs). | Admin HRD dapat menyusun jadwal *multi-shift* karyawan dan memantau rekap kehadiran beserta bukti foto serta *raw log* secara *view-only* tanpa akses ubah/hapus data absensi. |
| **Fase 2: Portal & Fitur Karyawan (WFH)** | Pencatatan kehadiran harian/multi-shift dengan bukti foto & waktu server | • Implementasi endpoint & UI **Jadwal Hari Ini** (GET /api/attendance/my-today) termasuk deteksi sesi *cross-day* yang masih aktif. • Implementasi **Punch Clock-In & Clock-Out** (POST /api/attendance/punch) dengan validasi foto wajib (maks. 5 MB), *server timestamp*, penyimpanan *append-only* ke attendance\_logs, serta isolasi baris *multi-shift* pada attendances. • Implementasi halaman **Riwayat Absensi Pribadi** (GET /api/attendance/my-history) dan pengujian *end-to-end* skenario telat, *multi-shift*, dan *cross-day*. | Karyawan dapat melakukan *clock-in* dan *clock-out* WFH dengan foto bukti, status PRESENT/LATE terhitung otomatis dari waktu server, dan seluruh transaksi langsung terbaca akurat pada dashboard monitoring HRD. |

