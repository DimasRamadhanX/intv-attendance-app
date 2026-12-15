import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { UserRole } from '../../common/constants/roles.constant';
import { Department } from '../../modules/departments/entities/department.entity';
import { Employee } from '../../modules/employees/entities/employee.entity';
import { User } from '../../modules/users/entities/user.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
  ) {}

  async onApplicationBootstrap() {
    if (process.env.SEED_ON_STARTUP === 'false') {
      return;
    }

    if ((await this.userRepository.count({ withDeleted: true })) > 0) {
      return;
    }

    const department =
      (await this.departmentRepository.findOne({
        where: { code: 'HR' },
        withDeleted: true,
      })) ??
      (await this.departmentRepository.save(
        this.departmentRepository.create({
          code: 'HR',
          name: 'Human Resources',
          description: 'Departemen SDM',
          isActive: true,
        }),
      ));

    await this.createAccount({
      email: 'hr@example.com',
      password: 'Password123!',
      role: UserRole.HR_ADMIN,
      employeeCode: 'HR-001',
      fullName: 'HR Admin',
      position: 'HR Manager',
      departmentId: department.id,
    });

    await this.createAccount({
      email: 'employee@example.com',
      password: 'Password123!',
      role: UserRole.EMPLOYEE,
      employeeCode: 'EMP-001',
      fullName: 'Karyawan Contoh',
      position: 'Staff',
      departmentId: department.id,
    });

    this.logger.log(
      'Seed selesai: hr@example.com & employee@example.com (password: Password123!)',
    );
  }

  private async createAccount(data: {
    email: string;
    password: string;
    role: UserRole;
    employeeCode: string;
    fullName: string;
    position: string;
    departmentId: number;
  }) {
    const user = await this.userRepository.save(
      this.userRepository.create({
        email: data.email,
        passwordHash: await bcrypt.hash(data.password, 10),
        role: data.role,
        isActive: true,
      }),
    );

    await this.employeeRepository.save(
      this.employeeRepository.create({
        userId: user.id,
        departmentId: data.departmentId,
        employeeCode: data.employeeCode,
        fullName: data.fullName,
        position: data.position,
      }),
    );
  }
}

