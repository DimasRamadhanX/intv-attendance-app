import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export class CreateShiftDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @Matches(TIME_PATTERN, { message: 'startTime harus berformat HH:mm' })
  startTime!: string;

  @Matches(TIME_PATTERN, { message: 'endTime harus berformat HH:mm' })
  endTime!: string;

  @IsOptional()
  @IsBoolean()
  isCrossDay?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  breakMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  graceLateMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  workMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
