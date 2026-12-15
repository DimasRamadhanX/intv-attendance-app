import { USER_ROLES, UserRole } from './roles';

export const APP_ROUTES = {
  LOGIN: '/login',
  HOME: '/',
  ATTENDANCE: '/attendance',
  MONITORING: '/monitoring',
  EMPLOYEES: '/employees',
  FORBIDDEN: '/403',
} as const;

export interface NavItem {
  label: string;
  to: string;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Presensi', to: APP_ROUTES.ATTENDANCE, roles: [USER_ROLES.EMPLOYEE] },
  { label: 'Monitoring', to: APP_ROUTES.MONITORING, roles: [USER_ROLES.HR_ADMIN] },
  { label: 'Karyawan', to: APP_ROUTES.EMPLOYEES, roles: [USER_ROLES.HR_ADMIN] },
];

export const API_ENDPOINTS = {
  HEALTH: '/health',
  LOGIN: '/auth/login',
  ME: '/auth/me',
  ADMIN_CHECK: '/auth/admin-check',
  EMPLOYEES: '/employees',
  DEPARTMENTS: '/departments',
} as const;