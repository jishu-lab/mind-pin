import {
  DEFAULT_CUSTOM_MINUTES,
  DEFAULT_DATE_TIME,
  INTERVALS,
  MAX_REMINDER_MINUTES,
  MIN_REMINDER_MINUTES,
} from '../constants';
import type { IntervalId, NoteReminder } from '../types';

export interface PickedDateTime {
  remindDate?: string | null;
  remindTime?: string | null;
}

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
  if (interval === 'tomorrow' || interval === 'date') {
    return undefined;
  }
  if (interval === 'custom') {
    return normalizeCustomMinutes(customMinutes) ?? undefined;
  }
  return intervalSpec(interval).minutes;
}

export function localDateValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localTimeValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function tomorrowDateValue(from: Date): string {
  const next = new Date(from.getTime());
  next.setDate(next.getDate() + 1);
  return localDateValue(next);
}

export function normalizeRemindDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.split('-').map((part) => Number(part));
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  return value;
}

export function normalizeRemindTime(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(':').map((part) => Number(part));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59) {
    return null;
  }
  return value;
}

export function localDateTime(dateValue: string | null | undefined, timeValue: string | null | undefined): Date | null {
  const date = normalizeRemindDate(dateValue);
  const time = normalizeRemindTime(timeValue);
  if (!date || !time) {
    return null;
  }
  const [year, month, day] = date.split('-').map((part) => Number(part));
  const [hours, minutes] = time.split(':').map((part) => Number(part));
  const next = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    next.getFullYear() !== year ||
    next.getMonth() !== month - 1 ||
    next.getDate() !== day ||
    next.getHours() !== hours ||
    next.getMinutes() !== minutes
  ) {
    return null;
  }
  return next;
}

export function defaultPickedDateTime(from: Date): { remindDate: string; remindTime: string } {
  return { remindDate: tomorrowDateValue(from), remindTime: DEFAULT_DATE_TIME };
}

export function pickedDateTimeFromReminder(
  reminder: NoteReminder | null | undefined,
  from: Date,
): { remindDate: string; remindTime: string } {
  if (reminder?.kind === 'once') {
    const at = new Date(reminder.nextAt);
    if (Number.isFinite(at.getTime())) {
      return { remindDate: localDateValue(at), remindTime: localTimeValue(at) };
    }
  }
  return defaultPickedDateTime(from);
}

export function isTomorrowMorning(nextAt: string, now: Date): boolean {
  const at = new Date(nextAt);
  if (!Number.isFinite(at.getTime())) {
    return false;
  }
  return localDateValue(at) === tomorrowDateValue(now) && localTimeValue(at) === DEFAULT_DATE_TIME;
}

export function intervalIdOf(reminder: NoteReminder | null | undefined, now = new Date()): IntervalId {
  if (!reminder) {
    return '30min';
  }
  if (reminder.kind === 'once') {
    return isTomorrowMorning(reminder.nextAt, now) ? 'tomorrow' : 'date';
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

export function reminderLabel(reminder: NoteReminder | null | undefined, now = new Date()): string | undefined {
  if (!reminder) {
    return undefined;
  }
  if (reminder.kind === 'once') {
    return formatOnceLabel(reminder.nextAt, now);
  }
  const id = intervalIdOf(reminder, now);
  if (id === 'custom') {
    return minuteLabel(reminder.everyMinutes ?? DEFAULT_CUSTOM_MINUTES);
  }
  return intervalSpec(id).label;
}

export function reminderShort(reminder: NoteReminder | null | undefined, now = new Date()): string | undefined {
  if (!reminder) {
    return undefined;
  }
  if (reminder.kind === 'once') {
    return formatOnceLabel(reminder.nextAt, now);
  }
  const id = intervalIdOf(reminder, now);
  if (id === 'custom') {
    return `${reminder.everyMinutes ?? DEFAULT_CUSTOM_MINUTES}m`;
  }
  return intervalSpec(id).short;
}

/** Next fire time. Tomorrow is always 09:00 local on the next calendar day. */
export function computeNextAt(
  interval: IntervalId,
  from: Date,
  customMinutes?: number | null,
  picked?: PickedDateTime,
): Date {
  if (interval === 'tomorrow') {
    const next = new Date(from.getTime());
    next.setDate(next.getDate() + 1);
    next.setHours(9, 0, 0, 0);
    return next;
  }
  if (interval === 'date') {
    const next = localDateTime(picked?.remindDate, picked?.remindTime);
    if (!next) {
      throw new Error('Pick a date and time for the reminder.');
    }
    return next;
  }
  const minutes = minutesForInterval(interval, customMinutes);
  if (!minutes) {
    throw new Error('Choose a reminder interval in whole minutes.');
  }
  return new Date(from.getTime() + minutes * 60_000);
}

export function buildReminder(
  interval: IntervalId,
  from: Date,
  customMinutes?: number | null,
  picked?: PickedDateTime,
): NoteReminder {
  const reminder: NoteReminder = {
    kind: interval === 'tomorrow' || interval === 'date' ? 'once' : 'every',
    nextAt: computeNextAt(interval, from, customMinutes, picked).toISOString(),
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
  picked?: PickedDateTime,
  now = new Date(),
): boolean {
  if (interval === 'tomorrow') {
    return reminder.kind === 'once' && isTomorrowMorning(reminder.nextAt, now);
  }
  if (interval === 'date') {
    if (reminder.kind !== 'once') {
      return false;
    }
    const next = localDateTime(picked?.remindDate, picked?.remindTime);
    return next !== null && reminder.nextAt === next.toISOString();
  }
  if (reminder.kind !== 'every') {
    return false;
  }
  return reminder.everyMinutes === minutesForInterval(interval, customMinutes);
}

export function formatOnceLabel(nextAt: string, now: Date): string {
  if (isTomorrowMorning(nextAt, now)) {
    return 'Tomorrow';
  }
  const at = new Date(nextAt);
  const datePart = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = localTimeValue(at);
  return time === DEFAULT_DATE_TIME ? datePart : `${datePart} ${time}`;
}

function minuteLabel(minutes: number): string {
  return minutes === 1 ? 'Every 1 min' : `Every ${minutes} min`;
}
