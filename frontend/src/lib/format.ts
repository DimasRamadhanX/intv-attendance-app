export function formatTime(time: string | null): string {
  if (!time) {
    return '-';
  }
  return time.slice(0, 5);
}

export function formatDate(value: string | null): string {
  if (!value) {
    return '-';
  }
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimeOfDate(value: string | null): string {
  if (!value) {
    return '-';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return date
    .toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace('.', ':');
}

export function formatDateTime(value: string | null): string {
  if (!value) {
    return '-';
  }
  return `${formatDate(value)} ${formatTimeOfDate(value)}`;
}

export function toDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dateInputFromToday(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return toDateInput(date);
}

export function buildDateRange(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    return [];
  }

  const dates: string[] = [];
  for (let offset = 0; offset < 62; offset += 1) {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
    );
    if (date > end) {
      break;
    }
    dates.push(toDateInput(date));
  }
  return dates;
}

export function formatDayLabel(date: string): string {
  const value = new Date(`${date}T00:00:00`);
  return value.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

export function currentWeekRange(base: Date = new Date()): {
  start: string;
  end: string;
} {
  const day = base.getDay(); // 0 = Minggu, 1 = Senin, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;

  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMonday);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return {
    start: toDateInput(monday),
    end: toDateInput(sunday),
  };
}
