import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { AttendanceStatus } from '../../../common/constants/attendance.constant';
import { BaseEntity } from '../../../database/entities/base.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { EmployeeSchedule } from '../../schedules/entities/employee-schedule.entity';

@Entity('attendances')
@Unique(['scheduleId'])
export class Attendance extends BaseEntity {
  @Column({ name: 'employee_id', type: 'int' })
  employeeId!: number;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  employee?: Employee;

  @Column({ name: 'schedule_id', type: 'int', nullable: true })
  scheduleId!: number | null;

  @ManyToOne(() => EmployeeSchedule, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'schedule_id' })
  schedule?: EmployeeSchedule | null;

  @Column({ name: 'attendance_date', type: 'date' })
  attendanceDate!: string;

  @Column({ name: 'clock_in', type: 'datetime', nullable: true })
  clockIn!: Date | null;

  @Column({ name: 'clock_out', type: 'datetime', nullable: true })
  clockOut!: Date | null;

  @Column({
    name: 'clock_in_photo_url',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  clockInPhotoUrl!: string | null;

  @Column({
    name: 'clock_out_photo_url',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  clockOutPhotoUrl!: string | null;

  @Column({
    type: 'enum',
    enum: AttendanceStatus,
    default: AttendanceStatus.ABSENT,
  })
  status!: AttendanceStatus;

  @Column({ name: 'late_minutes', type: 'int', default: 0 })
  lateMinutes!: number;

  @Column({ name: 'actual_work_minutes', type: 'int', default: 0 })
  actualWorkMinutes!: number;

  @Column({ name: 'is_locked', type: 'boolean', default: false })
  isLocked!: boolean;
}
