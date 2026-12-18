import { formatTime } from '../../lib/format';
import { Shift } from '../../types/shift.types';

interface ShiftPickerProps {
  shifts: Shift[];
  selectedIds: number[];
  onChange: (next: number[]) => void;
  loading?: boolean;
  loadingText?: string;
  emptyText?: string;
  disabled?: boolean;
}

export function ShiftPicker({
  shifts,
  selectedIds,
  onChange,
  loading = false,
  loadingText = 'Memuat shift...',
  emptyText = 'Belum ada shift aktif.',
  disabled = false,
}: ShiftPickerProps) {
  if (loading) {
    return <p className="muted">{loadingText}</p>;
  }
  if (shifts.length === 0) {
    return <p className="muted">{emptyText}</p>;
  }

  return (
    <div className="pick-list">
      {shifts.map((shift) => {
        const selected = selectedIds.includes(shift.id);
        const unavailable = !shift.isActive && !selected;
        const optionDisabled = disabled || unavailable;
        return (
          <label
            key={shift.id}
            className={`pick-option${selected ? ' is-selected' : ''}${
              optionDisabled ? ' is-disabled' : ''
            }`}
          >
            <input
              type="checkbox"
              checked={selected}
              disabled={optionDisabled}
              onChange={() =>
                onChange(
                  selected
                    ? selectedIds.filter((id) => id !== shift.id)
                    : [...selectedIds, shift.id],
                )
              }
            />
            <span className="pick-option-body">
              <span className="pick-option-title">
                {shift.name}
                {!shift.isActive && (
                  <span className="pick-option-badge">Nonaktif</span>
                )}
              </span>
              <span className="pick-option-meta tabular">
                {`${shift.code} · (${formatTime(shift.startTime)} - ${formatTime(
                  shift.endTime,
                )}${shift.isCrossDay ? ', +1 hari' : ''})`}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
