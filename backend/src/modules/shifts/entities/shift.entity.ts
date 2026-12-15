import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../../database/entities/base.entity';

@Entity('shifts')
export class Shift extends BaseEntity {
  @Column({ type: 'varchar', length: 30, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ name: 'start_time', type: 'time' })
  startTime!: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime!: string;

  @Column({ name: 'is_cross_day', type: 'boolean', default: false })
  isCrossDay!: boolean;

  @Column({ name: 'break_minutes', type: 'int', default: 60 })
  breakMinutes!: number;

  @Column({ name: 'grace_late_minutes', type: 'int', default: 15 })
  graceLateMinutes!: number;

  @Column({ name: 'work_minutes', type: 'int', default: 480 })
  workMinutes!: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;
}
