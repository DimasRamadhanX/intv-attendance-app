export interface Department {
  id: number;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface DepartmentPayload {
  code: string;
  name: string;
  description?: string | null;
  isActive?: boolean;
}
