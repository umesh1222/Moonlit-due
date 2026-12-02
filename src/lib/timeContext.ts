export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

export interface ClientTimeContext {
  iso: string;
  dateLabel: string;
  timeLabel: string;
  dayOfWeek: string;
  timeOfDay: DayPart;
  hour24: number;
  timeZone: string;
}

export function getDayPartFromHour(hour24: number): DayPart {
  if (hour24 >= 5 && hour24 < 12) return 'morning';
  if (hour24 >= 12 && hour24 < 17) return 'afternoon';
  if (hour24 >= 17 && hour24 < 21) return 'evening';
  return 'night';
}

export function getClientTimeContext(now: Date = new Date()): ClientTimeContext {
  const hour24 = now.getHours();
  const timeOfDay = getDayPartFromHour(hour24);

  let dateLabel = now.toDateString();
  let timeLabel = `${hour24}:00`;
  let dayOfWeek = '';
  let timeZone = '';

  try {
    dateLabel = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(now);
    timeLabel = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);
    dayOfWeek = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    // Fallback to basic values above
  }

  return {
    iso: now.toISOString(),
    dateLabel,
    timeLabel,
    dayOfWeek,
    timeOfDay,
    hour24,
    timeZone,
  };
}

export function getConversationHeaderLabel(now: Date = new Date()): string {
  const ctx = getClientTimeContext(now);
  const partLabel: Record<DayPart, string> = {
    morning: 'Morning',
    afternoon: 'Afternoon',
    evening: 'Evening',
    night: ctx.hour24 >= 23 || ctx.hour24 < 5 ? 'Late night' : 'Night',
  };

  let shortDate = 'Today';
  try {
    shortDate = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(now);
  } catch {
    shortDate = 'Today';
  }

  return `Private space · ${shortDate} · ${partLabel[ctx.timeOfDay]}`;
}
