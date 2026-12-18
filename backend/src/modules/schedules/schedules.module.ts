import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Attendance } from '../attendances/entities/attendance.entity';
import { Employee } from '../employees/entities/employee.entity';
import { Shift } from '../shifts/entities/shift.entity';
import { EmployeeSchedule } from './entities/employee-schedule.entity';
import { SchedulesController } from './controllers/schedules.controller';
import { SchedulesService } from './services/schedules.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([EmployeeSchedule, Employee, Shift, Attendance]),
  ],
  controllers: [SchedulesController],
  providers: [SchedulesService],
  exports: [TypeOrmModule],
})
export class SchedulesModule {}
