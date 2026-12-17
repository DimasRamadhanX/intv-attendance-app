import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeeSchedule } from '../schedules/entities/employee-schedule.entity';
import { AttendanceAuditService } from './attendance-audit.service';
import { AttendanceLogService } from './attendance-log.service';
import { AttendanceSessionService } from './attendance-session.service';
import { AttendanceController } from './attendances.controller';
import { AttendanceService } from './attendances.service';
import { AttendanceUtilityService } from './attendance-utility.service';
import { AttendanceLog } from './entities/attendance-log.entity';
import { Attendance } from './entities/attendance.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Attendance,
      AttendanceLog,
      Employee,
      EmployeeSchedule,
    ]),
  ],
  controllers: [AttendanceController],
  providers: [
    AttendanceService,
    AttendanceUtilityService,
    AttendanceSessionService,
    AttendanceAuditService,
    AttendanceLogService,
  ],
  exports: [TypeOrmModule, AttendanceService, AttendanceUtilityService],
})
export class AttendancesModule {}

