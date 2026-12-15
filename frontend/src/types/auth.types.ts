import { UserRole } from '../constants/roles';

export interface AuthUser {
  id: number | string;
  email: string;
  role: UserRole;
  employeeId?: number | null;
  employeeName?: string | null;
}

export interface LoginResponseData {
  accessToken: string;
  user: AuthUser;
}

export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  data: T;
}