export const WORK_ARRANGEMENTS = {
  WFO: 'WFO',
  WFA: 'WFA',
  WFH: 'WFH',
} as const;

export type WorkArrangement =
  (typeof WORK_ARRANGEMENTS)[keyof typeof WORK_ARRANGEMENTS];

export const WORK_ARRANGEMENT_OPTIONS: Array<{
  value: WorkArrangement;
  label: string;
}> = [
  { value: 'WFO', label: 'WFO — Work From Office' },
  { value: 'WFA', label: 'WFA — Work From Anywhere' },
  { value: 'WFH', label: 'WFH — Work From Home' },
];

export const WORK_ARRANGEMENT_LABELS: Record<WorkArrangement, string> = {
  WFO: 'Work From Office',
  WFA: 'Work From Anywhere',
  WFH: 'Work From Home',
};

export const WORK_ARRANGEMENT_UNAVAILABLE_MESSAGE =
  'WFO attendance belum ada, sedang dalam perbaikan, hanya bisa WFH saja.';
