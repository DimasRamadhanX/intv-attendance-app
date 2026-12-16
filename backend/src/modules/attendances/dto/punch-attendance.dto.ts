import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const PUNCH_ACTIONS = ['IN', 'OUT'] as const;
export type PunchAction = (typeof PUNCH_ACTIONS)[number];

export class PunchAttendanceDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  scheduleId?: number;

  /**
   * Petunjuk aksi yang diharapkan klien. Server tetap membaca jadwal & data
   * presensi terbaru; jika aksi tidak cocok dengan state terbaru (mis. sudah
   * diproses HRD/permintaan lain) permintaan ditolak dan dicatat sebagai log gagal.
   */
  @IsOptional()
  @IsIn(PUNCH_ACTIONS)
  action?: PunchAction;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}
