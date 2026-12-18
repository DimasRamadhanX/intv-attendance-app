import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Shift } from '../../shifts/entities/shift.entity';
import { BulkScheduleDto } from '../dto/bulk-schedule.dto';
import { QueryScheduleDto } from '../dto/query-schedule.dto';
import { EmployeeSchedule } from '../entities/employee-schedule.entity';

const MAX_RANGE_DAYS = 365; 
// PKWT skenario dasar
const DAY_IN_MS = 86_400_000;

@Injectable()
export class SchedulesService {
  constructor(
    @InjectRepository(EmployeeSchedule)
    private readonly scheduleRepository: Repository<EmployeeSchedule>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    @InjectRepository(Shift)
    private readonly shiftRepository: Repository<Shift>,
  ) {}

  async findAll(query: QueryScheduleDto): Promise<EmployeeSchedule[]> {
    listDates(query.startDate, query.endDate);

    const qb = this.scheduleRepository
      .createQueryBuilder('schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .leftJoinAndSelect('schedule.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .where('schedule.workDate BETWEEN :startDate AND :endDate', {
        startDate: query.startDate,
        endDate: query.endDate,
      })
      .orderBy('employee.fullName', 'ASC')
      .addOrderBy('schedule.workDate', 'ASC')
      .addOrderBy('shift.startTime', 'ASC');

    if (query.departmentId !== undefined) {
      qb.andWhere('employee.departmentId = :departmentId', {
        departmentId: query.departmentId,
      });
    }

    return qb.getMany();
  }

  async bulk(
    dto: BulkScheduleDto,
  ): Promise<{ created: number; skipped: number }> {
    const isOffDay = dto.isOffDay ?? false;
    const shiftIds = dto.shiftIds ?? [];

    if (isOffDay && shiftIds.length > 0) {
      throw new BadRequestException('Hari libur tidak boleh memiliki shift');
    }
    if (!isOffDay && shiftIds.length === 0) {
      throw new BadRequestException('Pilih minimal satu shift');
    }

    const dates = listDates(dto.startDate, dto.endDate);
    const daysOfWeek = dto.daysOfWeek?.length
      ? new Set(dto.daysOfWeek)
      : null;
    const targetDates = daysOfWeek
      ? dates.filter((date) => daysOfWeek.has(weekdayOf(date)))
      : dates;

    if (targetDates.length === 0) {
      throw new BadRequestException(
        'Tidak ada tanggal yang sesuai dengan hari yang dipilih',
      );
    }

    const employees = await this.employeeRepository.find({
      where: { id: In(dto.employeeIds) },
      relations: { user: true },
    });
    const activeEmployees = employees.filter(
      (employee) => employee.isActive && employee.user?.isActive,
    );
    if (activeEmployees.length !== dto.employeeIds.length) {
      throw new BadRequestException(
        'Karyawan tidak ditemukan atau sudah nonaktif',
      );
    }

    if (!isOffDay) {
      const shifts = await this.shiftRepository.find({
        where: { id: In(shiftIds), isActive: true },
      });
      if (shifts.length !== shiftIds.length) {
        throw new BadRequestException('Shift tidak ditemukan atau sudah nonaktif');
      }
    }

    const existing = await this.scheduleRepository.find({
      where: {
        employeeId: In(dto.employeeIds),
        workDate: Between(dto.startDate, dto.endDate),
      },
    });
    const existingKeys = new Set(existing.map(scheduleKey));

    const newRows: EmployeeSchedule[] = [];
    for (const employee of activeEmployees) {
      for (const workDate of targetDates) {
        const shiftOptions = isOffDay ? [null] : shiftIds;
        for (const shiftId of shiftOptions) {
          const key = scheduleKey({
            employeeId: employee.id,
            workDate,
            shiftId,
          });
          if (existingKeys.has(key)) {
            continue;
          }
          existingKeys.add(key);
          newRows.push(
            this.scheduleRepository.create({
              employeeId: employee.id,
              shiftId,
              workDate,
              isOffDay,
              notes: dto.notes ?? null,
            }),
          );
        }
      }
    }

    if (newRows.length > 0) {
      await this.scheduleRepository.save(newRows);
    }

    const totalCombinations =
      activeEmployees.length *
      targetDates.length *
      (isOffDay ? 1 : shiftIds.length);

    return {
      created: newRows.length,
      skipped: totalCombinations - newRows.length,
    };
  }
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function listDates(startDate: string, endDate: string): string[] {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    throw new BadRequestException('Rentang tanggal tidak valid');
  }

  const totalDays = Math.floor((end.getTime() - start.getTime()) / DAY_IN_MS) + 1;
  if (totalDays > MAX_RANGE_DAYS) {
    throw new BadRequestException(
      `Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari`,
    );
  }

  const dates: string[] = [];
  for (let cursor = start; cursor <= end; cursor = new Date(cursor.getTime() + DAY_IN_MS)) {
    dates.push(formatDateOnly(cursor));
  }
  return dates;
}

function weekdayOf(date: string): number {
  return parseDateOnly(date).getUTCDay();
}

function scheduleKey(schedule: {
  employeeId: number;
  workDate: string;
  shiftId: number | null;
}): string {
  return `${schedule.employeeId}|${schedule.workDate}|${schedule.shiftId ?? 'OFF'}`;
}
