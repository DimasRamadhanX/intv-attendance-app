import { UserRole } from '../constants/roles';
import { Department } from './department.types';

export interface EmployeeUser {
  id: number;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface Employee {
  id: number;
  userId: number | null;
  employeeCode: string;
  fullName: string;
  position: string | null;
  departmentId: number | null;
  department: Department | null;
  hireDate: string | null;
  isActive: boolean;
  latitude: number | null;
  longitude: number | null;
  user: EmployeeUser | null;
}

export interface EmployeeListResponse {
  items: Employee[];
  total: number;
  page: number;
  limit: number;
}

export interface CreateEmployeePayload {
  email: string;
  password: string;
  role: UserRole;
  employeeCode: string;
  fullName: string;
  departmentId: number | null;
  position: string | null;
  hireDate: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface UpdateEmployeePayload {
  employeeCode: string;
  fullName: string;
  departmentId: number | null;
  position: string | null;
  hireDate: string | null;
  role: UserRole;
  isActive: boolean;
  latitude: number | null;
  longitude: number | null;
}

