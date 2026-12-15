import { UserRole } from '../constants/roles';
import { ApiEnvelope } from './api.types';

export type { ApiEnvelope };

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