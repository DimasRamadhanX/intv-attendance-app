import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AttendanceLog } from '../../attendances/entities/attendance-log.entity';
import { Attendance } from '../../attendances/entities/attendance.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { QueryMonitoringDto } from '../dto/query-monitoring.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(AttendanceLog)
    private readonly attendanceLogRepository: Repository<AttendanceLog>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
  ) {}

  async findAttendances(query: QueryMonitoringDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.attendanceRepository
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .leftJoinAndSelect('attendance.schedule', 'schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .orderBy('attendance.attendanceDate', 'DESC')
      .addOrderBy('employee.fullName', 'ASC')
      .addOrderBy('shift.startTime', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.startDate) {
      qb.andWhere('attendance.attendanceDate >= :startDate', {
        startDate: query.startDate,
      });
    }
    if (query.endDate) {
      qb.andWhere('attendance.attendanceDate <= :endDate', {
        endDate: query.endDate,
      });
    }
    if (query.departmentId !== undefined) {
      qb.andWhere('employee.departmentId = :departmentId', {
        departmentId: query.departmentId,
      });
    }
    if (query.status) {
      qb.andWhere('attendance.status = :status', { status: query.status });
    }
    if (query.search) {
      qb.andWhere(
        '(employee.fullName LIKE :search OR employee.employeeCode LIKE :search)',
        { search: `%${query.search.trim()}%` },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findLogs(employeeId: number, date?: string) {
    const employee = await this.employeeRepository.findOne({
      where: { id: employeeId },
      relations: { department: true },
    });
    if (!employee) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (date && !DATE_PATTERN.test(date)) {
      throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
    }

    const qb = this.attendanceLogRepository
      .createQueryBuilder('log')
      .where('log.employeeId = :employeeId', { employeeId })
      .orderBy('log.punchedAt', 'ASC');

    if (date) {
      // Sertakan clock-out shift cross-day yang tercatat pada hari berikutnya.
      const from = parseDateOnly(date);
      const endOfDay = addDays(from, 1);
      const attendances = await this.attendanceRepository.find({
        where: { employeeId, attendanceDate: date },
      });
      const latestClockOut = attendances.reduce<Date | null>(
        (latest, attendance) =>
          attendance.clockOut && (!latest || attendance.clockOut > latest)
            ? attendance.clockOut
            : latest,
        null,
      );
      const to =
        latestClockOut && latestClockOut > endOfDay
          ? new Date(latestClockOut.getTime() + 60_000)
          : endOfDay;
      qb.andWhere('log.punchedAt >= :from AND log.punchedAt < :to', {
        from,
        to,
      });
    }

    const logs = await qb.getMany();
    return { employee, date: date ?? null, logs };
  }
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
