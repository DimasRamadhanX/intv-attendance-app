import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../../../common/constants/roles.constant';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { BulkScheduleDto } from '../dto/bulk-schedule.dto';
import { CreateScheduleDto } from '../dto/create-schedule.dto';
import { DeleteScheduleCellDto } from '../dto/delete-schedule-cell.dto';
import { QueryScheduleDto } from '../dto/query-schedule.dto';
import { SaveScheduleCellDto } from '../dto/save-schedule-cell.dto';
import { UpdateScheduleDto } from '../dto/update-schedule.dto';
import { SchedulesService } from '../services/schedules.service';

@ApiTags('Schedules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.HR_ADMIN)
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get()
  findAll(@Query() query: QueryScheduleDto) {
    return this.schedulesService.findAll(query);
  }

  @Post('bulk')
  bulk(@Body() dto: BulkScheduleDto) {
    return this.schedulesService.bulk(dto);
  }

  @Post()
  create(@Body() dto: CreateScheduleDto) {
    return this.schedulesService.create(dto);
  }

  @Put('cell')
  saveCell(@Body() dto: SaveScheduleCellDto) {
    return this.schedulesService.saveCell(dto);
  }

  @Delete('cell')
  removeCell(@Query() query: DeleteScheduleCellDto) {
    return this.schedulesService.removeCell(query.employeeId, query.workDate);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateScheduleDto) {
    return this.schedulesService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.schedulesService.remove(id);
  }
}
