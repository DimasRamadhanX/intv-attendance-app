import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class SaveScheduleCellDto {
  @IsInt()
  @Min(1)
  employeeId!: number;

  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Tanggal harus berformat YYYY-MM-DD',
  })
  workDate!: string;

  @IsBoolean()
  isOffDay!: boolean;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  shiftIds?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string | null;
}
