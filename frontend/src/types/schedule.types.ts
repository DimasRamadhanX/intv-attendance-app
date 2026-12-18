import { Employee } from './employee.types';
import { Shift } from './shift.types';

export interface EmployeeSchedule {
  id: number;
  employeeId: number;
  shiftId: number | null;
  workDate: string;
  isOffDay: boolean;
  notes: string | null;
  employee: Employee;
  shift: Shift | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BulkSchedulePayload {
  employeeIds: number[];
  shiftIds?: number[];
  startDate: string;
  endDate: string;
  daysOfWeek?: number[];
  isOffDay?: boolean;
  notes?: string | null;
}

export interface BulkScheduleResult {
  created: number;
  skipped: number;
  overwritten: number;
}

export interface SaveScheduleCellPayload {
  employeeId: number;
  workDate: string;
  isOffDay: boolean;
  shiftIds?: number[];
  notes?: string | null;
}

export interface ScheduleCellResult {
  entries: EmployeeSchedule[];
  created: number;
  updated: number;
  deleted: number;
  overwritten: number;
}

export interface DeleteScheduleCellResult {
  deleted: number;
}

export interface UpdateSchedulePayload {
  shiftId?: number | null;
  isOffDay?: boolean;
  notes?: string | null;
}
