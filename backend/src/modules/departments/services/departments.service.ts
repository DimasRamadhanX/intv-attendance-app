import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateDepartmentDto } from '../dto/create-department.dto';
import { UpdateDepartmentDto } from '../dto/update-department.dto';
import { Department } from '../entities/department.entity';

@Injectable()
export class DepartmentsService {
  constructor(
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
  ) {}

  async create(createDepartmentDto: CreateDepartmentDto): Promise<Department> {
    const normalizedCode = createDepartmentDto.code.trim().toUpperCase();
    const normalizedName = createDepartmentDto.name.trim();

    const existing = await this.departmentRepository.findOne({
      where: [{ code: normalizedCode }, { name: normalizedName }],
      withDeleted: true,
    });

    if (existing) {
      throw new ConflictException(
        'Department code or name already exists.',
      );
    }

    const department = this.departmentRepository.create({
      code: normalizedCode,
      name: normalizedName,
      description: createDepartmentDto.description ?? null,
      isActive: createDepartmentDto.isActive ?? true,
    });

    return this.departmentRepository.save(department);
  }

  async findAll(): Promise<Department[]> {
    return this.departmentRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findOne(id: number): Promise<Department> {
    const department = await this.departmentRepository.findOne({
      where: { id },
    });

    if (!department) {
      throw new NotFoundException(`Department #${id} not found.`);
    }

    return department;
  }

  async update(
    id: number,
    updateDepartmentDto: UpdateDepartmentDto,
  ): Promise<Department> {
    const department = await this.findOne(id);

    const nextCode =
      updateDepartmentDto.code !== undefined
        ? updateDepartmentDto.code.trim().toUpperCase()
        : department.code;

    const nextName =
      updateDepartmentDto.name !== undefined
        ? updateDepartmentDto.name.trim()
        : department.name;

    if (nextCode !== department.code || nextName !== department.name) {
      const duplicate = await this.departmentRepository
        .createQueryBuilder('department')
        .withDeleted()
        .where('department.id != :id', { id })
        .andWhere(
          '(department.code = :code OR department.name = :name)',
          { code: nextCode, name: nextName },
        )
        .getOne();

      if (duplicate) {
        throw new ConflictException(
          'Department code or name already exists.',
        );
      }
    }

    department.code = nextCode;
    department.name = nextName;

    if (updateDepartmentDto.description !== undefined) {
      department.description = updateDepartmentDto.description;
    }

    if (updateDepartmentDto.isActive !== undefined) {
      department.isActive = updateDepartmentDto.isActive;
    }

    return this.departmentRepository.save(department);
  }

  async remove(id: number): Promise<{ message: string }> {
    const department = await this.findOne(id);
    await this.departmentRepository.softRemove(department);
    return { message: `Department #${id} removed.` };
  }
}