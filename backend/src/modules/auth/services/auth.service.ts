import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { EmployeesService } from '../../employees/services/employees.service';
import { UsersService } from '../../users/services/users.service';
import { LoginDto } from '../dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly employeesService: EmployeesService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmailWithPassword(email);

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Email atau password tidak valid');
    }

    if (user.deletedAt || !user.isActive) {
      throw new ForbiddenException('Akun tidak aktif');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Email atau password tidak valid');
    }

    const employee = await this.employeesService.findByUserId(user.id);

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        employeeId: employee?.id ?? null,
        employeeName: employee?.fullName ?? null,
        workArrangement: employee?.workArrangement ?? null,
      },
    };
  }

  async getProfile(userId: number) {
    const user = await this.usersService.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedException('Sesi tidak valid');
    }

    const employee = await this.employeesService.findByUserId(user.id);

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      employeeId: employee?.id ?? null,
      employeeName: employee?.fullName ?? null,
      workArrangement: employee?.workArrangement ?? null,
    };
  }
}