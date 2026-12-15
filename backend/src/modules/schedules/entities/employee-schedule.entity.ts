import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { BaseEntity } from '../../../database/entities/base.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { Shift } from '../../shifts/entities/shift.entity';

@Entity('employee_schedules')
@Unique(['employeeId', 'workDate', 'shiftId'])
export class EmployeeSchedule extends BaseEntity {
  @Column({ name: 'employee_id', type: 'int' })
  employeeId!: number;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  employee?: Employee;

  @Column({ name: 'shift_id', type: 'int', nullable: true })
  shiftId!: number | null;

  @ManyToOne(() => Shift, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'shift_id' })
  shift?: Shift | null;

  @Column({ name: 'work_date', type: 'date' })
  workDate!: string;

  @Column({ name: 'is_off_day', type: 'boolean', default: false })
  isOffDay!: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  notes!: string | null;
}
