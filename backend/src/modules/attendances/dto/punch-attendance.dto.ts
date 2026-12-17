import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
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

function parseBooleanInput(value: unknown): unknown {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true' || value === '1' || value === 1) {
    return true;
  }
  if (value === 'false' || value === '0' || value === 0) {
    return false;
  }
  return value;
}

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

  /** Akurasi GPS (meter) dari Geolocation API; audit hanya, tidak memblokir. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracy?: number;

  /** Waktu klien (epoch ms) saat tombol presensi ditekan; dipakai cek kesegaran. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  clientTimestampMs?: number;

  /** `true` bila geolocation berasal dari API browser asli (bukan dimodifikasi). */
  @IsOptional()
  @Transform(({ value }) => parseBooleanInput(value))
  @IsBoolean()
  isNativeGeolocation?: boolean;

  /** Platform yang dilaporkan klien (mis. `Win32`, `Linux x86_64`, `iPhone`). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reportedPlatform?: string;
}
