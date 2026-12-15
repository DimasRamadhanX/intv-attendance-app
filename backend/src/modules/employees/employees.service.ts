import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, Repository } from 'typeorm';
import { UserRole } from '../../common/constants/roles.constant';
import { User } from '../users/entities/user.entity';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { Employee } from './entities/employee.entity';

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepository: Repository<Employee>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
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
      });
      const savedEmployee = await manager.save(Employee, employee);

      savedEmployee.user = savedUser;
      return savedEmployee;
    });
  }

  async findAll(): Promise<Employee[]> {
    return this.employeeRepository.find({
      relations: { user: true, department: true },
      order: { id: 'DESC' },
    });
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
      employee.departmentId = dto.departmentId;
    }
    if (dto.position !== undefined) {
      employee.position = dto.position ? dto.position.trim() : null;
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

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    const employee = await this.findOne(id);

    await this.dataSource.transaction(async (manager) => {
      if (employee.userId) {
        await manager.update(User, { id: employee.userId }, { isActive: false });
        await manager.softDelete(User, { id: employee.userId });
      }
      await manager.softDelete(Employee, { id: employee.id });
    });

    return { deleted: true, id };
  }
}