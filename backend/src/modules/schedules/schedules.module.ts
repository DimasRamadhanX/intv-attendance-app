import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../employees/entities/employee.entity';
import { Shift } from '../shifts/entities/shift.entity';
import { EmployeeSchedule } from './entities/employee-schedule.entity';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [TypeOrmModule.forFeature([EmployeeSchedule, Employee, Shift])],
  controllers: [SchedulesController],
  providers: [SchedulesService],
  exports: [TypeOrmModule],
})
export class SchedulesModule {}
