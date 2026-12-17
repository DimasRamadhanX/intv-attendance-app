import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../../../common/constants/roles.constant';
import {
  CurrentUser,
  JwtUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import {
  imageUploadOptions,
  ProcessedImageResult,
  SanitizeAndCompressImagePipe,
} from '../../../common/utils/multer.config';
import { AttendanceService } from '../services/attendances.service';
import { PunchAttendanceDto } from '../dto/punch-attendance.dto';
import { QueryMyHistoryDto } from '../dto/query-my-history.dto';

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.EMPLOYEE)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('my-today')
  getMyToday(@CurrentUser() user: JwtUserPayload) {
    return this.attendanceService.getMyToday(Number(user.userId));
  }

  @Get('my-history')
  getMyHistory(
    @CurrentUser() user: JwtUserPayload,
    @Query() query: QueryMyHistoryDto,
  ) {
    return this.attendanceService.getMyHistory(Number(user.userId), query);
  }

  @Post('punch')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('photo', imageUploadOptions))
  punch(
    @CurrentUser() user: JwtUserPayload,
    @Body() dto: PunchAttendanceDto,
    @UploadedFile(new SanitizeAndCompressImagePipe())
    photo: ProcessedImageResult,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('user-agent') userAgent?: string,
    @Headers('x-device-fingerprint') deviceFingerprint?: string,
  ) {
    return this.attendanceService.punchAsEmployee(
      Number(user.userId),
      dto,
      photo,
      idempotencyKey,
      { userAgent, deviceFingerprint },
    );
  }
}
