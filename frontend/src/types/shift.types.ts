export interface Shift {
  id: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  isCrossDay: boolean;
  breakMinutes: number;
  graceLateMinutes: number;
  workMinutes: number;
  isActive: boolean;
}

export interface ShiftPayload {
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  isCrossDay: boolean;
  breakMinutes: number;
  graceLateMinutes: number;
  workMinutes: number;
  isActive: boolean;
}
