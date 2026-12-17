import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../../../common/constants/roles.constant';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { QueryMonitoringDto } from '../dto/query-monitoring.dto';
import { MonitoringService } from '../services/monitoring.service';

@ApiTags('Monitoring')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.HR_ADMIN)
@Controller('monitoring')
export class MonitoringController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Get('attendances')
  findAttendances(@Query() query: QueryMonitoringDto) {
    return this.monitoringService.findAttendances(query);
  }

  @Get('attendances/:employeeId/logs')
  findLogs(
    @Param('employeeId', ParseIntPipe) employeeId: number,
    @Query('date') date?: string,
  ) {
    return this.monitoringService.findLogs(employeeId, date);
  }
}
