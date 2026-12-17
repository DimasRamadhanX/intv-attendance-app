import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { CreateShiftDto } from '../dto/create-shift.dto';
import { UpdateShiftDto } from '../dto/update-shift.dto';
import { Shift } from '../entities/shift.entity';

@Injectable()
export class ShiftsService {
  constructor(
    @InjectRepository(Shift)
    private readonly shiftRepository: Repository<Shift>,
  ) {}

  async create(dto: CreateShiftDto): Promise<Shift> {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.shiftRepository.findOne({
      where: { code },
      withDeleted: true,
    });
    if (existing) {
      throw new ConflictException('Kode shift sudah digunakan');
    }

    const shift = this.shiftRepository.create({
      code,
      name: dto.name.trim(),
      startTime: normalizeTime(dto.startTime),
      endTime: normalizeTime(dto.endTime),
      isCrossDay: dto.isCrossDay ?? false,
      breakMinutes: dto.breakMinutes ?? 60,
      graceLateMinutes: dto.graceLateMinutes ?? 15,
      workMinutes: dto.workMinutes ?? 480,
      isActive: dto.isActive ?? true,
    });

    validateTimeRange(shift);
    return this.shiftRepository.save(shift);
  }

  async findAll(): Promise<Shift[]> {
    return this.shiftRepository.find({
      order: { startTime: 'ASC', code: 'ASC' },
    });
  }

  async findOne(id: number): Promise<Shift> {
    const shift = await this.shiftRepository.findOne({ where: { id } });
    if (!shift) {
      throw new NotFoundException(`Shift #${id} tidak ditemukan`);
    }
    return shift;
  }

  async update(id: number, dto: UpdateShiftDto): Promise<Shift> {
    const shift = await this.findOne(id);

    if (dto.code !== undefined) {
      const code = dto.code.trim().toUpperCase();
      if (code !== shift.code) {
        const duplicate = await this.shiftRepository.findOne({
          where: { code, id: Not(id) },
          withDeleted: true,
        });
        if (duplicate) {
          throw new ConflictException('Kode shift sudah digunakan');
        }
        shift.code = code;
      }
    }
    if (dto.name !== undefined) {
      shift.name = dto.name.trim();
    }
    if (dto.startTime !== undefined) {
      shift.startTime = normalizeTime(dto.startTime);
    }
    if (dto.endTime !== undefined) {
      shift.endTime = normalizeTime(dto.endTime);
    }
    if (dto.isCrossDay !== undefined) {
      shift.isCrossDay = dto.isCrossDay;
    }
    if (dto.breakMinutes !== undefined) {
      shift.breakMinutes = dto.breakMinutes;
    }
    if (dto.graceLateMinutes !== undefined) {
      shift.graceLateMinutes = dto.graceLateMinutes;
    }
    if (dto.workMinutes !== undefined) {
      shift.workMinutes = dto.workMinutes;
    }
    if (dto.isActive !== undefined) {
      shift.isActive = dto.isActive;
    }

    validateTimeRange(shift);
    return this.shiftRepository.save(shift);
  }
}

function normalizeTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}

function validateTimeRange(
  shift: Pick<Shift, 'startTime' | 'endTime' | 'isCrossDay'>,
): void {
  const crossesMidnight = shift.endTime <= shift.startTime;
  if (shift.isCrossDay && !crossesMidnight) {
    throw new BadRequestException(
      'Shift cross-day harus memiliki jam selesai lebih awal dari jam mulai',
    );
  }
  if (!shift.isCrossDay && crossesMidnight) {
    throw new BadRequestException(
      'Jam selesai harus setelah jam mulai, atau aktifkan cross-day',
    );
  }
}
