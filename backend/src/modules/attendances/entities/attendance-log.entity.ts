import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { PunchType } from '../../../common/constants/attendance.constant';
import { BaseEntity } from '../../../database/entities/base.entity';
import { Employee } from '../../employees/entities/employee.entity';

const numericTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('attendance_logs')
@Index('idx_attendance_logs_device_fingerprint', [
  'deviceFingerprint',
  'punchedAt',
])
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

  /** Snapshot skema kerja karyawan saat tap (`WorkArrangement`). */
  @Column({
    name: 'work_arrangement',
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  workArrangement!: string | null;

  @Column({
    name: 'gps_accuracy_m',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  gpsAccuracyM!: number | null;

  @Column({
    name: 'geofence_status',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  geofenceStatus!: string | null;

  @Column({
    name: 'geofence_distance_m',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  geofenceDistanceM!: number | null;

  @Column({ name: 'audit_status', type: 'varchar', length: 20, nullable: true })
  auditStatus!: string | null;

  @Column({ name: 'audit_flags', type: 'json', nullable: true })
  auditFlags!: string[] | null;

  @Column({
    name: 'device_fingerprint',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  deviceFingerprint!: string | null;
}
