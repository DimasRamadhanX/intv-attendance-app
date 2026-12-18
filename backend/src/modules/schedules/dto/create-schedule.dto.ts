import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateScheduleDto {
  @IsInt()
  @Min(1)
  employeeId!: number;

  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Tanggal harus berformat YYYY-MM-DD',
  })
  workDate!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  shiftId?: number | null;

  @IsOptional()
  @IsBoolean()
  isOffDay?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string | null;
}
