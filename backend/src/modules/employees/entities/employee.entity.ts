import { Column, Entity, JoinColumn, ManyToOne, OneToOne } from 'typeorm';
import { WorkArrangement } from '../../../common/constants/work-arrangement.constant';
import { BaseEntity } from '../../../database/entities/base.entity';
import { Department } from '../../departments/entities/department.entity';
import { User } from '../../users/entities/user.entity';

@Entity('employees')
export class Employee extends BaseEntity {
  @Column({ name: 'user_id', type: 'int', unique: true, nullable: true })
  userId!: number | null;

  @OneToOne(() => User, (user) => user.employee, {
    onDelete: 'RESTRICT',
    nullable: true,
  })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'department_id', type: 'int', nullable: true })
  departmentId!: number | null;

  @ManyToOne(() => Department, (department) => department.employees, {
    onDelete: 'RESTRICT',
    nullable: true,
  })
  @JoinColumn({ name: 'department_id' })
  department?: Department;

  @Column({ name: 'employee_code', type: 'varchar', length: 50, unique: true })
  employeeCode!: string;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  position!: string | null;

  @Column({ name: 'hire_date', type: 'date', nullable: true })
  hireDate!: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({
    name: 'work_arrangement',
    type: 'enum',
    enum: WorkArrangement,
    default: WorkArrangement.WFH,
  })
  workArrangement!: WorkArrangement;

  /**
   * Titik lokasi GIS native MySQL (`POINT SRID 4326`, latitude lalu longitude).
   * Tidak pernah di-select langsung oleh TypeORM; service membaca/menulis
   * lewat `ST_Latitude`/`ST_Longitude` dan `POINT_SQL_EXPRESSION`.
   */
  @Column({ type: 'point', nullable: true, select: false })
  location?: string | null;

  /** Properti turunan (bukan kolom) yang diisi service saat membaca data. */
  latitude?: number | null;
  longitude?: number | null;
}