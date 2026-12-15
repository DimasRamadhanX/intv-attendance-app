import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Department } from '../../modules/departments/entities/department.entity';
import { Employee } from '../../modules/employees/entities/employee.entity';
import { User } from '../../modules/users/entities/user.entity';
import { SeedService } from './seed';

@Module({
  imports: [TypeOrmModule.forFeature([User, Employee, Department])],
  providers: [SeedService],
})
export class SeedModule {}
