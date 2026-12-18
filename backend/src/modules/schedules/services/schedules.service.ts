import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Attendance } from '../../attendances/entities/attendance.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { Shift } from '../../shifts/entities/shift.entity';
import { BulkScheduleDto } from '../dto/bulk-schedule.dto';
import { CreateScheduleDto } from '../dto/create-schedule.dto';
import { QueryScheduleDto } from '../dto/query-schedule.dto';
import { SaveScheduleCellDto } from '../dto/save-schedule-cell.dto';
import { UpdateScheduleDto } from '../dto/update-schedule.dto';
import { EmployeeSchedule } from '../entities/employee-schedule.entity';

const MAX_RANGE_DAYS = 365;
// PKWT skenario dasar
const DAY_IN_MS = 86_400_000;

interface CellMutationCounts {
  created: number;
  updated: number;
  deleted: number;
  overwritten: number;
}

interface ApplyCellOptions {
  isOffDay: boolean;
  shiftIds: number[];
  notes: string | null;
  replaceShifts: boolean;
}

export interface ScheduleCellResult extends CellMutationCounts {
  entries: EmployeeSchedule[];
}

export interface BulkScheduleResult {
  created: number;
  skipped: number;
  overwritten: number;
}

@Injectable()
export class SchedulesService {
  constructor(
    @InjectRepository(EmployeeSchedule)
    private readonly scheduleRepository: Repository<EmployeeSchedule>,
    private readonly dataSource: DataSource,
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

  async bulk(dto: BulkScheduleDto): Promise<BulkScheduleResult> {
    const isOffDay = dto.isOffDay ?? false;
    const shiftIds = dto.shiftIds ?? [];
    validateShiftSelection(isOffDay, shiftIds.length > 0);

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

    const notes = normalizeNotes(dto.notes ?? null);

    return this.dataSource.transaction(async (manager) => {
      const employees = await manager.find(Employee, {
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
        await this.assertActiveShifts(manager, shiftIds);
      }

      const repo = manager.getRepository(EmployeeSchedule);
      const existing = await repo
        .createQueryBuilder('schedule')
        .setLock('pessimistic_write')
        .where('schedule.employeeId IN (:...employeeIds)', {
          employeeIds: dto.employeeIds,
        })
        .andWhere('schedule.workDate BETWEEN :startDate AND :endDate', {
          startDate: dto.startDate,
          endDate: dto.endDate,
        })
        .getMany();

      const grouped = new Map<string, EmployeeSchedule[]>();
      for (const row of existing) {
        const key = cellKey(row.employeeId, row.workDate);
        const rows = grouped.get(key) ?? [];
        rows.push(row);
        grouped.set(key, rows);
      }

      const removeIds: number[] = [];
      const toSave: EmployeeSchedule[] = [];
      let created = 0;
      let overwritten = 0;

      for (const employee of activeEmployees) {
        for (const workDate of targetDates) {
          const rows = grouped.get(cellKey(employee.id, workDate)) ?? [];

          if (isOffDay) {
            const offRows = rows.filter(isValidOffEntry).sort(newestFirst);
            const keeper = offRows[0];
            for (const row of rows) {
              if (row.id === keeper?.id) {
                continue;
              }
              removeIds.push(row.id);
              if (!isValidOffEntry(row)) {
                overwritten += 1;
              }
            }

            if (keeper) {
              continue;
            }
            toSave.push(
              repo.create({
                employeeId: employee.id,
                shiftId: null,
                workDate,
                isOffDay: true,
                notes,
              }),
            );
            created += 1;
          } else {
            const existingShiftMap = new Map<number, EmployeeSchedule>();
            for (const row of rows) {
              if (isOffLike(row)) {
                removeIds.push(row.id);
                overwritten += 1;
                continue;
              }
              if (row.shiftId !== null) {
                existingShiftMap.set(row.shiftId, row);
              }
            }

            for (const shiftId of shiftIds) {
              if (existingShiftMap.has(shiftId)) {
                continue;
              }
              const newRow = repo.create({
                employeeId: employee.id,
                shiftId,
                workDate,
                isOffDay: false,
                notes,
              });
              toSave.push(newRow);
              existingShiftMap.set(shiftId, newRow);
              created += 1;
            }
          }
        }
      }

      await this.assertNoAttendance(manager, removeIds);
      if (removeIds.length > 0) {
        await repo.delete({ id: In(removeIds) });
      }
      if (toSave.length > 0) {
        await repo.save(toSave);
      }

      const totalCombinations =
        activeEmployees.length *
        targetDates.length *
        (isOffDay ? 1 : shiftIds.length);

      return {
        created,
        skipped: totalCombinations - created,
        overwritten,
      };
    });
  }

  async create(dto: CreateScheduleDto): Promise<EmployeeSchedule> {
    const isOffDay = dto.isOffDay ?? false;
    const shiftId = dto.shiftId ?? null;
    validateShiftSelection(isOffDay, shiftId !== null);
    const notes = normalizeNotes(dto.notes ?? null);

    return this.dataSource.transaction(async (manager) => {
      await this.assertActiveEmployee(manager, dto.employeeId);
      const existing = await this.lockCellRows(
        manager,
        dto.employeeId,
        dto.workDate,
      );
      if (!isOffDay && shiftId !== null) {
        await this.assertActiveShifts(manager, [shiftId]);
      }

      await this.applyCellRows(
        manager,
        dto.employeeId,
        dto.workDate,
        existing,
        {
          isOffDay,
          shiftIds: isOffDay || shiftId === null ? [] : [shiftId],
          notes,
          replaceShifts: false,
        },
      );

      const entries = await this.loadCellEntries(
        manager,
        dto.employeeId,
        dto.workDate,
      );
      const entry = isOffDay
        ? entries.find((item) => item.isOffDay)
        : entries.find((item) => item.shiftId === shiftId);
      if (!entry) {
        throw new BadRequestException('Gagal menyimpan jadwal');
      }
      return entry;
    });
  }

  async saveCell(dto: SaveScheduleCellDto): Promise<ScheduleCellResult> {
    const isOffDay = dto.isOffDay;
    const shiftIds = dto.shiftIds ?? [];
    validateShiftSelection(isOffDay, shiftIds.length > 0);
    const notes = normalizeNotes(dto.notes ?? null);

    return this.dataSource.transaction(async (manager) => {
      await this.assertActiveEmployee(manager, dto.employeeId);
      const existing = await this.lockCellRows(
        manager,
        dto.employeeId,
        dto.workDate,
      );
      if (!isOffDay) {
        const assignedShiftIds = new Set<number>();
        for (const row of existing) {
          if (row.shiftId !== null) {
            assignedShiftIds.add(row.shiftId);
          }
        }
        await this.assertActiveShifts(manager, shiftIds, assignedShiftIds);
      }

      const counts = await this.applyCellRows(
        manager,
        dto.employeeId,
        dto.workDate,
        existing,
        {
          isOffDay,
          shiftIds,
          notes,
          replaceShifts: true,
        },
      );
      const entries = await this.loadCellEntries(
        manager,
        dto.employeeId,
        dto.workDate,
      );
      return { ...counts, entries };
    });
  }

  async removeCell(
    employeeId: number,
    workDate: string,
  ): Promise<{ deleted: number }> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await this.lockCellRows(manager, employeeId, workDate);
      if (rows.length === 0) {
        return { deleted: 0 };
      }
      const ids = rows.map((row) => row.id);
      await this.assertNoAttendance(manager, ids);
      await manager.getRepository(EmployeeSchedule).delete({ id: In(ids) });
      return { deleted: ids.length };
    });
  }

  async remove(id: number): Promise<{ id: number; deleted: boolean }> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(EmployeeSchedule);
      const schedule = await repo
        .createQueryBuilder('schedule')
        .setLock('pessimistic_write')
        .where('schedule.id = :id', { id })
        .getOne();
      if (!schedule) {
        throw new NotFoundException('Jadwal tidak ditemukan');
      }
      await this.assertNoAttendance(manager, [schedule.id]);
      await repo.delete({ id: schedule.id });
      return { id: schedule.id, deleted: true };
    });
  }

  async update(id: number, dto: UpdateScheduleDto): Promise<EmployeeSchedule> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(EmployeeSchedule);
      const current = await repo
        .createQueryBuilder('schedule')
        .setLock('pessimistic_write')
        .where('schedule.id = :id', { id })
        .getOne();
      if (!current) {
        throw new NotFoundException('Jadwal tidak ditemukan');
      }

      if (dto.isOffDay === true && dto.shiftId != null) {
        throw new BadRequestException('Hari libur tidak boleh memiliki shift');
      }

      const nextIsOffDay = dto.isOffDay ?? current.isOffDay;
      const nextShiftId = nextIsOffDay
        ? null
        : dto.shiftId !== undefined
          ? dto.shiftId
          : current.shiftId;
      validateShiftSelection(nextIsOffDay, nextShiftId !== null);
      const notes =
        dto.notes !== undefined ? normalizeNotes(dto.notes) : current.notes;
      const semanticsChanged =
        nextIsOffDay !== current.isOffDay || nextShiftId !== current.shiftId;

      if (semanticsChanged) {
        await this.assertNoAttendance(manager, [current.id]);
      }
      if (!nextIsOffDay && nextShiftId !== null) {
        const allowedInactiveIds = new Set<number>();
        if (current.shiftId !== null) {
          allowedInactiveIds.add(current.shiftId);
        }
        await this.assertActiveShifts(manager, [nextShiftId], allowedInactiveIds);
      }

      if (!semanticsChanged) {
        if (notes !== current.notes) {
          current.notes = notes;
          await repo.save(current);
        }
        return this.loadEntryById(manager, current.id);
      }

      const existing = await this.lockCellRows(
        manager,
        current.employeeId,
        current.workDate,
      );
      const removeIds: number[] = [];
      let targetRow: EmployeeSchedule = current;

      if (nextIsOffDay) {
        const existingOff = existing.find(
          (row) => row.id !== current.id && isValidOffEntry(row),
        );
        if (existingOff) {
          removeIds.push(current.id);
          for (const row of existing) {
            if (row.id !== existingOff.id && row.id !== current.id) {
              removeIds.push(row.id);
            }
          }
          existingOff.notes = notes;
          targetRow = existingOff;
        } else {
          for (const row of existing) {
            if (row.id !== current.id) {
              removeIds.push(row.id);
            }
          }
          current.isOffDay = true;
          current.shiftId = null;
          current.notes = notes;
        }
      } else {
        let duplicateTarget: EmployeeSchedule | undefined;
        for (const row of existing) {
          if (row.id === current.id) {
            continue;
          }
          if (isOffLike(row)) {
            removeIds.push(row.id);
            continue;
          }
          if (row.shiftId === nextShiftId) {
            duplicateTarget = row;
          }
        }

        if (duplicateTarget) {
          removeIds.push(current.id);
          duplicateTarget.notes = notes;
          targetRow = duplicateTarget;
        } else {
          current.isOffDay = false;
          current.shiftId = nextShiftId;
          current.notes = notes;
        }
      }

      await this.assertNoAttendance(manager, removeIds);
      if (removeIds.length > 0) {
        await repo.delete({ id: In(removeIds) });
      }
      await repo.save(targetRow);
      return this.loadEntryById(manager, targetRow.id);
    });
  }

  private async assertActiveEmployee(
    manager: EntityManager,
    employeeId: number,
  ): Promise<void> {
    const employee = await manager.findOne(Employee, {
      where: { id: employeeId },
      relations: { user: true },
    });
    if (!employee || !employee.isActive || !employee.user?.isActive) {
      throw new BadRequestException(
        'Karyawan tidak ditemukan atau sudah nonaktif',
      );
    }
  }

  private async assertActiveShifts(
    manager: EntityManager,
    shiftIds: number[],
    allowedInactiveIds: Set<number> = new Set(),
  ): Promise<void> {
    const uniqueIds = Array.from(new Set(shiftIds));
    if (uniqueIds.length === 0) {
      return;
    }
    const shifts = await manager.find(Shift, {
      where: { id: In(uniqueIds) },
    });
    if (
      shifts.length !== uniqueIds.length ||
      shifts.some(
        (shift) => !shift.isActive && !allowedInactiveIds.has(shift.id),
      )
    ) {
      throw new BadRequestException('Shift tidak ditemukan atau sudah nonaktif');
    }
  }

  private async lockCellRows(
    manager: EntityManager,
    employeeId: number,
    workDate: string,
  ): Promise<EmployeeSchedule[]> {
    return manager
      .getRepository(EmployeeSchedule)
      .createQueryBuilder('schedule')
      .setLock('pessimistic_write')
      .where('schedule.employeeId = :employeeId', { employeeId })
      .andWhere('schedule.workDate = :workDate', { workDate })
      .getMany();
  }

  private async assertNoAttendance(
    manager: EntityManager,
    scheduleIds: number[],
  ): Promise<void> {
    const ids = Array.from(new Set(scheduleIds));
    if (ids.length === 0) {
      return;
    }
    const count = await manager
      .getRepository(Attendance)
      .createQueryBuilder('attendance')
      .withDeleted()
      .where('attendance.scheduleId IN (:...ids)', { ids })
      .getCount();
    if (count > 0) {
      throw new ConflictException(
        'Jadwal sudah memiliki presensi sehingga tidak dapat dihapus atau ditimpa',
      );
    }
  }

  private async loadCellEntries(
    manager: EntityManager,
    employeeId: number,
    workDate: string,
  ): Promise<EmployeeSchedule[]> {
    return manager
      .getRepository(EmployeeSchedule)
      .createQueryBuilder('schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .leftJoinAndSelect('schedule.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .where('schedule.employeeId = :employeeId', { employeeId })
      .andWhere('schedule.workDate = :workDate', { workDate })
      .orderBy('shift.startTime', 'ASC')
      .addOrderBy('schedule.id', 'ASC')
      .getMany();
  }

  private async loadEntryById(
    manager: EntityManager,
    id: number,
  ): Promise<EmployeeSchedule> {
    const entry = await manager
      .getRepository(EmployeeSchedule)
      .createQueryBuilder('schedule')
      .leftJoinAndSelect('schedule.shift', 'shift')
      .leftJoinAndSelect('schedule.employee', 'employee')
      .leftJoinAndSelect('employee.department', 'department')
      .where('schedule.id = :id', { id })
      .getOne();
    if (!entry) {
      throw new NotFoundException('Jadwal tidak ditemukan');
    }
    return entry;
  }

  private async applyCellRows(
    manager: EntityManager,
    employeeId: number,
    workDate: string,
    existing: EmployeeSchedule[],
    options: ApplyCellOptions,
  ): Promise<CellMutationCounts> {
    const repo = manager.getRepository(EmployeeSchedule);
    const removeIds: number[] = [];
    const toSave: EmployeeSchedule[] = [];
    let created = 0;
    let updated = 0;
    let deleted = 0;
    let overwritten = 0;

    if (options.isOffDay) {
      const keeper = existing.filter(isValidOffEntry).sort(newestFirst)[0];
      for (const row of existing) {
        if (row.id === keeper?.id) {
          continue;
        }
        removeIds.push(row.id);
        if (isValidOffEntry(row)) {
          deleted += 1;
        } else {
          overwritten += 1;
        }
      }

      if (keeper) {
        if (keeper.notes !== options.notes) {
          keeper.notes = options.notes;
          toSave.push(keeper);
          updated += 1;
        }
      } else {
        toSave.push(
          repo.create({
            employeeId,
            workDate,
            shiftId: null,
            isOffDay: true,
            notes: options.notes,
          }),
        );
        created += 1;
      }
    } else {
      const targetShiftIds = new Set(options.shiftIds);
      const keptShiftIds = new Set<number>();

      for (const row of existing) {
        if (isOffLike(row)) {
          removeIds.push(row.id);
          overwritten += 1;
          continue;
        }
        if (
          row.shiftId !== null &&
          options.replaceShifts &&
          !targetShiftIds.has(row.shiftId)
        ) {
          removeIds.push(row.id);
          deleted += 1;
          continue;
        }
        if (row.shiftId !== null) {
          keptShiftIds.add(row.shiftId);
          if (targetShiftIds.has(row.shiftId) && row.notes !== options.notes) {
            row.notes = options.notes;
            toSave.push(row);
            updated += 1;
          }
        }
      }

      for (const shiftId of options.shiftIds) {
        if (keptShiftIds.has(shiftId)) {
          continue;
        }
        toSave.push(
          repo.create({
            employeeId,
            workDate,
            shiftId,
            isOffDay: false,
            notes: options.notes,
          }),
        );
        created += 1;
      }
    }

    await this.assertNoAttendance(manager, removeIds);
    if (removeIds.length > 0) {
      await repo.delete({ id: In(removeIds) });
    }
    if (toSave.length > 0) {
      await repo.save(toSave);
    }

    return { created, updated, deleted, overwritten };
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

function cellKey(employeeId: number, workDate: string): string {
  return `${employeeId}|${workDate}`;
}

function normalizeNotes(notes: string | null | undefined): string | null {
  if (notes === null || notes === undefined) {
    return null;
  }
  const trimmed = notes.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateShiftSelection(
  isOffDay: boolean,
  hasShift: boolean,
): void {
  if (isOffDay && hasShift) {
    throw new BadRequestException('Hari libur tidak boleh memiliki shift');
  }
  if (!isOffDay && !hasShift) {
    throw new BadRequestException('Pilih minimal satu shift');
  }
}

function isValidOffEntry(schedule: EmployeeSchedule): boolean {
  return schedule.isOffDay && schedule.shiftId === null;
}

function isOffLike(schedule: EmployeeSchedule): boolean {
  return schedule.isOffDay || schedule.shiftId === null;
}

function newestFirst(a: EmployeeSchedule, b: EmployeeSchedule): number {
  const aTime = new Date(a.updatedAt ?? a.createdAt).getTime();
  const bTime = new Date(b.updatedAt ?? b.createdAt).getTime();
  if (aTime !== bTime) {
    return bTime - aTime;
  }
  return b.id - a.id;
}
