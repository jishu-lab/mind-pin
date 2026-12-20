import {
  DEFAULT_CUSTOM_MINUTES,
  INTERVALS,
  MAX_REMINDER_MINUTES,
  MIN_REMINDER_MINUTES,
} from '../constants';
import type { IntervalId, NoteReminder } from '../types';

export function intervalSpec(id: IntervalId) {
  const spec = INTERVALS.find((item) => item.id === id);
  if (!spec) {
    return INTERVALS.find((item) => item.id === '30min') ?? INTERVALS[0];
  }
  return spec;
}

export function normalizeCustomMinutes(value: unknown): number | null {
  const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isInteger(numeric)) {
    return null;
  }
  if (numeric < MIN_REMINDER_MINUTES || numeric > MAX_REMINDER_MINUTES) {
    return null;
  }
  return numeric;
}

export function customMinutesOrDefault(value: unknown, fallback = DEFAULT_CUSTOM_MINUTES): number {
  return normalizeCustomMinutes(value) ?? fallback;
}

export function minutesForInterval(interval: IntervalId, customMinutes?: number | null): number | undefined {
  if (interval === 'tomorrow') {
    return undefined;
  }
  if (interval === 'custom') {
    return normalizeCustomMinutes(customMinutes) ?? undefined;
  }
  return intervalSpec(interval).minutes;
}

export function intervalIdOf(reminder: NoteReminder | null | undefined): IntervalId {
  if (!reminder) {
    return '30min';
  }
  if (reminder.kind === 'once') {
    return 'tomorrow';
  }
  const minutes = reminder.everyMinutes ?? 30;
  const preset = INTERVALS.find((item) => item.kind === 'every' && item.minutes === minutes);
  return preset?.id ?? 'custom';
}

export function customMinutesOf(reminder: NoteReminder | null | undefined, fallback = DEFAULT_CUSTOM_MINUTES): number {
  if (reminder?.kind === 'every') {
    return customMinutesOrDefault(reminder.everyMinutes, fallback);
  }
  return fallback;
}

export function reminderLabel(reminder: NoteReminder | null | undefined): string | undefined {
  if (!reminder) {
    return undefined;
  }
  const id = intervalIdOf(reminder);
  if (id === 'custom') {
    return minuteLabel(reminder.everyMinutes ?? DEFAULT_CUSTOM_MINUTES);
  }
  return intervalSpec(id).label;
}

export function reminderShort(reminder: NoteReminder | null | undefined): string | undefined {
  if (!reminder) {
    return undefined;
  }
  const id = intervalIdOf(reminder);
  if (id === 'custom') {
    return `${reminder.everyMinutes ?? DEFAULT_CUSTOM_MINUTES}m`;
  }
  return intervalSpec(id).short;
}

/** Next fire time. Tomorrow is always 09:00 local on the next calendar day. */
export function computeNextAt(interval: IntervalId, from: Date, customMinutes?: number | null): Date {
  if (interval === 'tomorrow') {
    const next = new Date(from.getTime());
    next.setDate(next.getDate() + 1);
    next.setHours(9, 0, 0, 0);
    return next;
  }
  const minutes = minutesForInterval(interval, customMinutes);
  if (!minutes) {
    throw new Error('Choose a reminder interval in whole minutes.');
  }
  return new Date(from.getTime() + minutes * 60_000);
}

export function buildReminder(interval: IntervalId, from: Date, customMinutes?: number | null): NoteReminder {
  const reminder: NoteReminder = {
    kind: interval === 'tomorrow' ? 'once' : 'every',
    nextAt: computeNextAt(interval, from, customMinutes).toISOString(),
  };
  const minutes = minutesForInterval(interval, customMinutes);
  if (minutes) {
    reminder.everyMinutes = minutes;
  }
  return reminder;
}

export function reminderMatches(
  reminder: NoteReminder,
  interval: IntervalId,
  customMinutes?: number | null,
): boolean {
  if (interval === 'tomorrow') {
    return reminder.kind === 'once';
  }
  if (reminder.kind !== 'every') {
    return false;
  }
  return reminder.everyMinutes === minutesForInterval(interval, customMinutes);
}

function minuteLabel(minutes: number): string {
  return minutes === 1 ? 'Every 1 min' : `Every ${minutes} min`;
}
