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
}
