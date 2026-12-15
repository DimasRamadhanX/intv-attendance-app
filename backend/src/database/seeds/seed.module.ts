import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttendanceLog } from '../../modules/attendances/entities/attendance-log.entity';
import { Attendance } from '../../modules/attendances/entities/attendance.entity';
import { Department } from '../../modules/departments/entities/department.entity';
import { Employee } from '../../modules/employees/entities/employee.entity';
import { EmployeeSchedule } from '../../modules/schedules/entities/employee-schedule.entity';
import { Shift } from '../../modules/shifts/entities/shift.entity';
import { User } from '../../modules/users/entities/user.entity';
import { SeedService } from './seed';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Employee,
      Department,
      Shift,
      EmployeeSchedule,
      Attendance,
      AttendanceLog,
    ]),
  ],
  providers: [SeedService],
})
export class SeedModule {}
