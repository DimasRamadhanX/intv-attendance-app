import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, Repository } from 'typeorm';
import { UserRole } from '../../common/constants/roles.constant';
import { Department } from '../departments/entities/department.entity';
import { User } from '../users/entities/user.entity';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { QueryEmployeeDto } from './dto/query-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { Employee } from './entities/employee.entity';

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateEmployeeDto): Promise<Employee> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const normalizedCode = dto.employeeCode.trim();

    const [existingEmail, existingCode] = await Promise.all([
      this.userRepository.findOne({ where: { email: normalizedEmail } }),
      this.employeeRepository.findOne({ where: { employeeCode: normalizedCode } }),
    ]);

    if (existingEmail) {
      throw new ConflictException('Email sudah terdaftar');
    }
    if (existingCode) {
      throw new ConflictException('Kode karyawan sudah digunakan');
    }

    await this.ensureDepartmentExists(dto.departmentId);

    const passwordHash = await bcrypt.hash(dto.password, 10);

    return this.dataSource.transaction(async (manager) => {
      const user = manager.create(User, {
        email: normalizedEmail,
        passwordHash,
        role: dto.role ?? UserRole.EMPLOYEE,
        isActive: true,
      });
      const savedUser = await manager.save(User, user);

      const employee = manager.create(Employee, {
        userId: savedUser.id,
        employeeCode: normalizedCode,
        fullName: dto.fullName.trim(),
        departmentId: dto.departmentId ?? null,
        position: dto.position?.trim() ?? null,
        hireDate: dto.hireDate ?? null,
        isActive: true,
      });
      const savedEmployee = await manager.save(Employee, employee);

      savedEmployee.user = savedUser;
      return savedEmployee;
    });
  }

  async findAll(query: QueryEmployeeDto): Promise<{
    items: Employee[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.employeeRepository
      .createQueryBuilder('employee')
      .leftJoinAndSelect('employee.user', 'user')
      .leftJoinAndSelect('employee.department', 'department')
      .orderBy('employee.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.search) {
      qb.andWhere(
        '(employee.fullName LIKE :search OR employee.employeeCode LIKE :search OR user.email LIKE :search)',
        { search: `%${query.search.trim()}%` },
      );
    }
    if (query.departmentId !== undefined) {
      qb.andWhere('employee.departmentId = :departmentId', {
        departmentId: query.departmentId,
      });
    }
    if (query.isActive !== undefined) {
      qb.andWhere('employee.isActive = :isActive', {
        isActive: query.isActive === 'true',
      });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(id: number): Promise<Employee> {
    const employee = await this.employeeRepository.findOne({
      where: { id },
      relations: { user: true, department: true },
    });
    if (!employee) {
      throw new NotFoundException('Data karyawan tidak ditemukan');
    }
    return employee;
  }

  async findByUserId(userId: number): Promise<Employee | null> {
    return this.employeeRepository.findOne({
      where: { userId },
      relations: { user: true, department: true },
    });
  }

  async update(id: number, dto: UpdateEmployeeDto): Promise<Employee> {
    const employee = await this.findOne(id);

    if (dto.employeeCode && dto.employeeCode.trim() !== employee.employeeCode) {
      const duplicateCode = await this.employeeRepository.findOne({
        where: { employeeCode: dto.employeeCode.trim() },
      });
      if (duplicateCode) {
        throw new ConflictException('Kode karyawan sudah digunakan');
      }
      employee.employeeCode = dto.employeeCode.trim();
    }

    if (dto.fullName !== undefined) {
      employee.fullName = dto.fullName.trim();
    }
    if (dto.departmentId !== undefined) {
      await this.ensureDepartmentExists(dto.departmentId);
      employee.departmentId = dto.departmentId;
    }
    if (dto.position !== undefined) {
      employee.position = dto.position ? dto.position.trim() : null;
    }
    if (dto.hireDate !== undefined) {
      employee.hireDate = dto.hireDate;
    }
    if (dto.isActive !== undefined) {
      employee.isActive = dto.isActive;
    }

    return this.dataSource.transaction(async (manager) => {
      if (employee.userId && (dto.role !== undefined || dto.isActive !== undefined)) {
        const user = await manager.findOne(User, { where: { id: employee.userId } });
        if (user) {
          if (dto.role !== undefined) {
            user.role = dto.role;
          }
          if (dto.isActive !== undefined) {
            user.isActive = dto.isActive;
          }
          await manager.save(User, user);
        }
      }

      await manager.save(Employee, employee);
      return this.findOne(id);
    });
  }

  private async ensureDepartmentExists(
    departmentId: number | null | undefined,
  ): Promise<void> {
    if (departmentId === null || departmentId === undefined) {
      return;
    }
    const department = await this.departmentRepository.findOne({
      where: { id: departmentId },
    });
    if (!department) {
      throw new NotFoundException('Departemen tidak ditemukan');
    }
  }
}