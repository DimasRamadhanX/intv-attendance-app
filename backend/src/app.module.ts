import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'path';
import { SeedModule } from './database/seeds/seed.module';
import { AuthModule } from './modules/auth/auth.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { Department } from './modules/departments/entities/department.entity';
import { EmployeesModule } from './modules/employees/employees.module';
import { Employee } from './modules/employees/entities/employee.entity';
import { HealthController } from './modules/health/health.controller';
import { User } from './modules/users/entities/user.entity';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const nodeEnv = config.get<string>('NODE_ENV');
        const dbSync = config.get<string>('DB_SYNC');

        return {
          type: 'mysql',
          host: config.get<string>('DB_HOST') || 'db',
          port: Number(config.get<number>('DB_PORT')) || 3306,
          username:
            config.get<string>('DB_USERNAME') ||
            config.get<string>('DB_USER') ||
            'appuser',
          password: config.get<string>('DB_PASSWORD') || 'apppassword',
          database: config.get<string>('DB_NAME') || 'intv_attendance',
          entities: [User, Employee, Department],
          synchronize: dbSync === 'true' || nodeEnv !== 'production',
          extra: {
            allowPublicKeyRetrieval: true,
          },
        };
      },
    }),
    UsersModule,
    EmployeesModule,
    DepartmentsModule,
    AuthModule,
    SeedModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}