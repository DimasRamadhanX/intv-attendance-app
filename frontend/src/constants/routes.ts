import { USER_ROLES, UserRole } from './roles';

export const APP_ROUTES = {
  LOGIN: '/login',
  HOME: '/',
  ATTENDANCE: '/attendance',
  MONITORING: '/monitoring',
  SCHEDULES: '/schedules',
  EMPLOYEES: '/employees',
  SHIFTS: '/shifts',
  DEPARTMENTS: '/departments',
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
  { label: 'Jadwal', to: APP_ROUTES.SCHEDULES, roles: [USER_ROLES.HR_ADMIN] },
  { label: 'Karyawan', to: APP_ROUTES.EMPLOYEES, roles: [USER_ROLES.HR_ADMIN] },
  { label: 'Shift', to: APP_ROUTES.SHIFTS, roles: [USER_ROLES.HR_ADMIN] },
  { label: 'Departemen', to: APP_ROUTES.DEPARTMENTS, roles: [USER_ROLES.HR_ADMIN] },
];

export const API_ENDPOINTS = {
  HEALTH: '/health',
  LOGIN: '/auth/login',
  ME: '/auth/me',
  ADMIN_CHECK: '/auth/admin-check',
  EMPLOYEES: '/employees',
  DEPARTMENTS: '/departments',
  SHIFTS: '/shifts',
  SCHEDULES: '/schedules',
  SCHEDULES_BULK: '/schedules/bulk',
  SCHEDULES_CELL: '/schedules/cell',
  scheduleById: (id: number) => `/schedules/${id}`,
  MONITORING_ATTENDANCES: '/monitoring/attendances',
  monitoringLogs: (employeeId: number) =>
    `/monitoring/attendances/${employeeId}/logs`,
  ATTENDANCE_MY_TODAY: '/attendance/my-today',
  ATTENDANCE_MY_HISTORY: '/attendance/my-history',
  ATTENDANCE_PUNCH: '/attendance/punch',
} as const;