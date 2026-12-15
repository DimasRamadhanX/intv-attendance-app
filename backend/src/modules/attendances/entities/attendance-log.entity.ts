import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { PunchType } from '../../../common/constants/attendance.constant';
import { BaseEntity } from '../../../database/entities/base.entity';
import { Employee } from '../../employees/entities/employee.entity';

const numericTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('attendance_logs')
export class AttendanceLog extends BaseEntity {
  @Column({ name: 'employee_id', type: 'int' })
  employeeId!: number;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  employee?: Employee;

  @Column({ name: 'punched_at', type: 'datetime' })
  punchedAt!: Date;

  @Column({
    name: 'punch_type',
    type: 'enum',
    enum: PunchType,
    default: PunchType.AUTO,
  })
  punchType!: PunchType;

  @Column({ type: 'varchar', length: 30, default: 'WEB_WFH' })
  source!: string;

  @Column({ name: 'photo_url', type: 'varchar', length: 255 })
  photoUrl!: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    nullable: true,
    transformer: numericTransformer,
  })
  latitude!: number | null;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    nullable: true,
    transformer: numericTransformer,
  })
  longitude!: number | null;

  @Column({ name: 'raw_payload', type: 'json', nullable: true })
  rawPayload!: Record<string, unknown> | null;
}
