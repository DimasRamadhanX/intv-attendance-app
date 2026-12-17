import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { Between, Repository } from 'typeorm';
import { sharp } from '../../common/utils/sharp.util';
import {
  AttendanceStatus,
  PunchType,
} from '../../common/constants/attendance.constant';
import { UserRole } from '../../common/constants/roles.constant';
import { WorkArrangement } from '../../common/constants/work-arrangement.constant';
import { POINT_SQL_EXPRESSION } from '../../common/utils/geo.util';
import { UPLOAD_DIR } from '../../common/utils/multer.config';
import { AttendanceLog } from '../../modules/attendances/entities/attendance-log.entity';
import { Attendance } from '../../modules/attendances/entities/attendance.entity';
import { Department } from '../../modules/departments/entities/department.entity';
import { Employee } from '../../modules/employees/entities/employee.entity';
import { EmployeeSchedule } from '../../modules/schedules/entities/employee-schedule.entity';
import { Shift } from '../../modules/shifts/entities/shift.entity';
import { User } from '../../modules/users/entities/user.entity';

const DEFAULT_PASSWORD = 'Password123!';
const DEMO_PHOTO_NAME = 'seed-wfh-proof.jpg';

interface SeedAccount {
  email: string;
  role: UserRole;
  employeeCode: string;
  fullName: string;
  position: string;
  departmentCode: string;
  hireDate: string;
  workArrangement: WorkArrangement;
  latitude?: number;
  longitude?: number;
}

const DEPARTMENTS = [
  { code: 'HR', name: 'Human Resources', description: 'Departemen SDM' },
  { code: 'ENG', name: 'Engineering', description: 'Rekayasa perangkat lunak' },
  { code: 'OPS', name: 'Operations', description: 'Operasional layanan' },
];

const SHIFTS = [
  {
    code: 'REG-08',
    name: 'Reguler Pagi',
    startTime: '08:00:00',
    endTime: '17:00:00',
    isCrossDay: false,
    breakMinutes: 60,
    graceLateMinutes: 15,
    workMinutes: 480,
  },
  {
    code: 'SPLIT-1',
    name: 'Split Pagi',
    startTime: '08:00:00',
    endTime: '12:00:00',
    isCrossDay: false,
    breakMinutes: 0,
    graceLateMinutes: 15,
    workMinutes: 240,
  },
  {
    code: 'SPLIT-2',
    name: 'Split Sore',
    startTime: '17:00:00',
    endTime: '21:00:00',
    isCrossDay: false,
    breakMinutes: 0,
    graceLateMinutes: 15,
    workMinutes: 240,
  },
  {
    code: 'MALAM-22',
    name: 'Shift Malam',
    startTime: '22:00:00',
    endTime: '06:00:00',
    isCrossDay: true,
    breakMinutes: 60,
    graceLateMinutes: 15,
    workMinutes: 480,
  },
];

const ACCOUNTS: SeedAccount[] = [
  {
    email: 'catherine@hr.co.id',
    role: UserRole.HR_ADMIN,
    employeeCode: 'HR-002',
    fullName: 'Catherine',
    position: 'HRD Manager',
    departmentCode: 'HR',
    hireDate: '2022-06-01',
    workArrangement: WorkArrangement.WFO,
    latitude: -6.2088,
    longitude: 106.8456,
  },
  {
    email: 'gwenyth@hr.co.id',
    role: UserRole.EMPLOYEE,
    employeeCode: 'EMP-005',
    fullName: 'Gwenyth',
    position: 'HR Staff',
    departmentCode: 'HR',
    hireDate: '2025-02-03',
    workArrangement: WorkArrangement.WFO,
    latitude: -6.2115,
    longitude: 106.8472,
  },
  {
    email: 'hr@example.com',
    role: UserRole.HR_ADMIN,
    employeeCode: 'HR-001',
    fullName: 'HR Admin',
    position: 'HR Manager',
    departmentCode: 'HR',
    hireDate: '2023-01-02',
    workArrangement: WorkArrangement.WFA,
  },
  {
    email: 'employee@example.com',
    role: UserRole.EMPLOYEE,
    employeeCode: 'EMP-001',
    fullName: 'Karyawan Contoh',
    position: 'Staff Administrasi',
    departmentCode: 'HR',
    hireDate: '2024-01-15',
    workArrangement: WorkArrangement.WFH,
  },
  {
    email: 'budi@example.com',
    role: UserRole.EMPLOYEE,
    employeeCode: 'EMP-002',
    fullName: 'Budi Santoso',
    position: 'Software Engineer',
    departmentCode: 'ENG',
    hireDate: '2024-02-01',
    workArrangement: WorkArrangement.WFO,
  },
  {
    email: 'siti@example.com',
    role: UserRole.EMPLOYEE,
    employeeCode: 'EMP-003',
    fullName: 'Siti Aminah',
    position: 'Operations Staff',
    departmentCode: 'OPS',
    hireDate: '2024-03-11',
    workArrangement: WorkArrangement.WFA,
  },
  {
    email: 'andi@example.com',
    role: UserRole.EMPLOYEE,
    employeeCode: 'EMP-004',
    fullName: 'Andi Wijaya',
    position: 'Operations Staff',
    departmentCode: 'OPS',
    hireDate: '2024-06-03',
    workArrangement: WorkArrangement.WFO,
  },
];

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    @InjectRepository(Shift)
    private readonly shiftRepository: Repository<Shift>,
    @InjectRepository(EmployeeSchedule)
    private readonly scheduleRepository: Repository<EmployeeSchedule>,
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(AttendanceLog)
    private readonly attendanceLogRepository: Repository<AttendanceLog>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.SEED_ON_STARTUP === 'false') {
      return;
    }

    const departments = await this.seedDepartments();
    const shifts = await this.seedShifts();
    await this.seedEmployees(departments);
    await this.seedSchedules(shifts);
    await this.seedDemoAttendance();

    this.logger.log(
      `Seed selesai: ${ACCOUNTS.length} akun demo tersedia (password: ${DEFAULT_PASSWORD})`,
    );
  }

  private async seedDepartments(): Promise<Map<string, Department>> {
    const result = new Map<string, Department>();
    for (const data of DEPARTMENTS) {
      let department = await this.departmentRepository.findOne({
        where: { code: data.code },
        withDeleted: true,
      });
      if (!department) {
        department = await this.departmentRepository.save(
          this.departmentRepository.create({ ...data, isActive: true }),
        );
      }
      result.set(data.code, department);
    }
    return result;
  }

  private async seedShifts(): Promise<Map<string, Shift>> {
    const result = new Map<string, Shift>();
    for (const data of SHIFTS) {
      let shift = await this.shiftRepository.findOne({
        where: { code: data.code },
        withDeleted: true,
      });
      if (!shift) {
        shift = await this.shiftRepository.save(
          this.shiftRepository.create({ ...data, isActive: true }),
        );
      }
      result.set(data.code, shift);
    }
    return result;
  }

  private async seedEmployees(
    departments: Map<string, Department>,
  ): Promise<void> {
    for (const account of ACCOUNTS) {
      const existingUser = await this.userRepository.findOne({
        where: { email: account.email },
        withDeleted: true,
      });
      if (existingUser) {
        await this.ensureSeedLocation(existingUser.id, account);
        continue;
      }

      const department = departments.get(account.departmentCode);
      const user = await this.userRepository.save(
        this.userRepository.create({
          email: account.email,
          passwordHash: await bcrypt.hash(DEFAULT_PASSWORD, 10),
          role: account.role,
          isActive: true,
        }),
      );

      await this.employeeRepository.save(
        this.employeeRepository.create({
          userId: user.id,
          departmentId: department?.id ?? null,
          employeeCode: account.employeeCode,
          fullName: account.fullName,
          position: account.position,
          hireDate: account.hireDate,
          isActive: true,
          workArrangement: account.workArrangement,
        }),
      );

      await this.ensureSeedLocation(user.id, account);
    }
  }

  private async ensureSeedLocation(
    userId: number,
    account: SeedAccount,
  ): Promise<void> {
    if (account.latitude === undefined || account.longitude === undefined) {
      return;
    }
    const employee = await this.employeeRepository.findOne({
      where: { userId },
    });
    if (!employee) {
      return;
    }
    const rows = await this.employeeRepository.query<
      Array<{ has_location: number | string | null }>
    >('SELECT location IS NOT NULL AS has_location FROM employees WHERE id = ?', [
      employee.id,
    ]);
    if (rows[0] && Number(rows[0].has_location) === 1) {
      return;
    }
    await this.employeeRepository.manager.query(
      `UPDATE employees SET location = ${POINT_SQL_EXPRESSION} WHERE id = ?`,
      [account.longitude, account.latitude, employee.id],
    );
  }

  private async seedSchedules(shifts: Map<string, Shift>): Promise<void> {
    const employees = await this.employeeRepository.find();
    const byCode = new Map(
      employees.map((employee) => [employee.employeeCode, employee]),
    );
    const regularShift = shifts.get('REG-08');
    const splitMorning = shifts.get('SPLIT-1');
    const splitEvening = shifts.get('SPLIT-2');
    const nightShift = shifts.get('MALAM-22');
    if (!regularShift || !splitMorning || !splitEvening || !nightShift) {
      return;
    }
    const splitShifts = [splitMorning, splitEvening];

    const dates = listDates(-3, 3);
    const demoDate = pickDemoDate();
    const multiShiftDate = pickMultiShiftDate();
    const splitEmployee = byCode.get('EMP-001');
    const nightEmployee = byCode.get('EMP-003');
    const offDayEmployee = byCode.get('EMP-002');

    interface DesiredSchedule {
      employeeId: number;
      shiftId: number | null;
      workDate: string;
      isOffDay: boolean;
      notes: string | null;
    }
    const desired: DesiredSchedule[] = [];

    for (const workDate of dates) {
      const isSunday = weekdayOf(workDate) === 0;
      for (const employee of employees) {
        if (isSunday) {
          desired.push({
            employeeId: employee.id,
            shiftId: null,
            workDate,
            isOffDay: true,
            notes: 'Hari Minggu',
          });
        } else if (
          splitEmployee &&
          employee.id === splitEmployee.id &&
          workDate === multiShiftDate
        ) {
          for (const shift of splitShifts) {
            desired.push({
              employeeId: employee.id,
              shiftId: shift.id,
              workDate,
              isOffDay: false,
              notes: 'Demo multi-shift',
            });
          }
        } else if (
          offDayEmployee &&
          employee.id === offDayEmployee.id &&
          workDate === multiShiftDate
        ) {
          desired.push({
            employeeId: employee.id,
            shiftId: null,
            workDate,
            isOffDay: true,
            notes: 'Cuti terjadwal',
          });
        } else if (
          nightEmployee &&
          employee.id === nightEmployee.id &&
          workDate === demoDate
        ) {
          desired.push({
            employeeId: employee.id,
            shiftId: nightShift.id,
            workDate,
            isOffDay: false,
            notes: 'Demo cross-day',
          });
        } else {
          desired.push({
            employeeId: employee.id,
            shiftId: regularShift.id,
            workDate,
            isOffDay: false,
            notes: null,
          });
        }
      }
    }

    const existing = await this.scheduleRepository.find({
      where: { workDate: Between(dates[0], dates[dates.length - 1]) },
    });
    const existingKeys = new Set(existing.map(scheduleKey));
    const newRows = desired.filter((row) => {
      const key = scheduleKey(row);
      if (existingKeys.has(key)) {
        return false;
      }
      existingKeys.add(key);
      return true;
    });

    if (newRows.length > 0) {
      await this.scheduleRepository.save(
        this.scheduleRepository.create(newRows),
      );
    }
  }

  private async seedDemoAttendance(): Promise<void> {
    if ((await this.attendanceRepository.count()) > 0) {
      return;
    }

    const demoDate = pickDemoDate();
    const schedules = await this.scheduleRepository.find({
      where: { workDate: demoDate, isOffDay: false },
      relations: { employee: true, shift: true },
    });
    if (schedules.length === 0) {
      return;
    }

    const photoUrl = await this.ensureDemoPhoto();
    // null berarti karyawan absen tanpa tap (status ABSENT).
    const rules: Record<string, { clockIn: string; clockOut: string } | null> = {
      'EMP-001': { clockIn: '08:02', clockOut: '17:05' },
      'EMP-002': { clockIn: '08:27', clockOut: '17:03' },
      'EMP-003': { clockIn: '22:01', clockOut: '06:03' },
      'EMP-004': null,
      'EMP-005': { clockIn: '08:05', clockOut: '17:01' },
    };

    for (const schedule of schedules) {
      const employee = schedule.employee;
      if (!employee || !(employee.employeeCode in rules)) {
        continue;
      }
      const rule = rules[employee.employeeCode];

      if (!rule) {
        await this.attendanceRepository.save(
          this.attendanceRepository.create({
            employeeId: employee.id,
            scheduleId: schedule.id,
            attendanceDate: schedule.workDate,
            status: AttendanceStatus.ABSENT,
            lateMinutes: 0,
            actualWorkMinutes: 0,
            isLocked: false,
          }),
        );
        continue;
      }

      const clockIn = atTime(schedule.workDate, rule.clockIn);
      const clockOutDay = schedule.shift?.isCrossDay
        ? addDays(parseLocalDate(schedule.workDate), 1)
        : parseLocalDate(schedule.workDate);
      const clockOut = atTime(toDateString(clockOutDay), rule.clockOut);
      const lateMinutes = computeLateMinutes(schedule.shift, clockIn);
      const actualWorkMinutes = Math.max(
        0,
        minutesBetween(clockIn, clockOut) - (schedule.shift?.breakMinutes ?? 0),
      );

      await this.attendanceRepository.save(
        this.attendanceRepository.create({
          employeeId: employee.id,
          scheduleId: schedule.id,
          attendanceDate: schedule.workDate,
          clockIn,
          clockOut,
          clockInPhotoUrl: photoUrl,
          clockOutPhotoUrl: photoUrl,
          status:
            lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
          lateMinutes,
          actualWorkMinutes,
          isLocked: false,
        }),
      );

      await this.attendanceLogRepository.save([
        this.attendanceLogRepository.create({
          employeeId: employee.id,
          punchedAt: clockIn,
          punchType: PunchType.IN,
          source: 'WEB_WFH',
          photoUrl,
          workArrangement: employee.workArrangement,
        }),
        this.attendanceLogRepository.create({
          employeeId: employee.id,
          punchedAt: clockOut,
          punchType: PunchType.OUT,
          source: 'WEB_WFH',
          photoUrl,
          workArrangement: employee.workArrangement,
        }),
      ]);
    }
  }

  private async ensureDemoPhoto(): Promise<string> {
    if (!existsSync(UPLOAD_DIR)) {
      mkdirSync(UPLOAD_DIR, { recursive: true });
    }
    const filePath = join(UPLOAD_DIR, DEMO_PHOTO_NAME);
    if (!existsSync(filePath)) {
      await sharp({
        create: {
          width: 640,
          height: 480,
          channels: 3,
          background: { r: 88, g: 181, b: 219 },
        },
      })
        .jpeg({ quality: 70 })
        .toFile(filePath);
    }
    return `/uploads/${DEMO_PHOTO_NAME}`;
  }
}

function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function atTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00`);
}

function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
}

function weekdayOf(date: string): number {
  return parseLocalDate(date).getDay();
}

function listDates(startOffset: number, endOffset: number): string[] {
  const today = new Date();
  const dates: string[] = [];
  for (let offset = startOffset; offset <= endOffset; offset += 1) {
    dates.push(
      toDateString(
        new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset),
      ),
    );
  }
  return dates;
}

function pickDemoDate(): string {
  const previousWorkDates = listDates(-3, -1).filter(
    (date) => weekdayOf(date) !== 0,
  );
  return previousWorkDates[previousWorkDates.length - 1] ?? toDateString(new Date());
}

function pickMultiShiftDate(): string {
  return listDates(0, 3).find((date) => weekdayOf(date) !== 0) ?? toDateString(new Date());
}

function computeLateMinutes(
  shift: Shift | null | undefined,
  clockIn: Date,
): number {
  if (!shift) {
    return 0;
  }
  const scheduledStart = atTime(
    toDateString(clockIn),
    shift.startTime.slice(0, 5),
  );
  return Math.max(
    0,
    minutesBetween(scheduledStart, clockIn) - shift.graceLateMinutes,
  );
}

function scheduleKey(schedule: {
  employeeId: number;
  workDate: string;
  shiftId: number | null;
}): string {
  return `${schedule.employeeId}|${schedule.workDate}|${schedule.shiftId ?? 'OFF'}`;
}

