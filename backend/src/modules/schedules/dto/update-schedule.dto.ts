import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateScheduleDto {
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
