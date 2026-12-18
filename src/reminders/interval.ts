import { INTERVALS } from '../constants';
import type { IntervalId, NoteReminder } from '../types';

export function intervalSpec(id: IntervalId) {
  const spec = INTERVALS.find((item) => item.id === id);
  if (!spec) {
    return INTERVALS[0];
  }
  return spec;
}

export function intervalIdOf(reminder: NoteReminder | null | undefined): IntervalId {
  if (!reminder || reminder.kind === 'once') {
    return reminder ? 'tomorrow' : '30min';
  }
  if (reminder.everyMinutes === 120) {
    return '2h';
  }
  if (reminder.everyMinutes === 60) {
    return '1h';
  }
  return '30min';
}

export function reminderLabel(reminder: NoteReminder | null | undefined): string | undefined {
  if (!reminder) {
    return undefined;
  }
  return intervalSpec(intervalIdOf(reminder)).label;
}

export function reminderShort(reminder: NoteReminder | null | undefined): string | undefined {
  if (!reminder) {
    return undefined;
  }
  return intervalSpec(intervalIdOf(reminder)).short;
}

/** Next fire time. Tomorrow is always 09:00 local on the next calendar day. */
export function computeNextAt(interval: IntervalId, from: Date): Date {
  const spec = intervalSpec(interval);
  if (spec.kind === 'every' && spec.minutes) {
    return new Date(from.getTime() + spec.minutes * 60_000);
  }
  const next = new Date(from.getTime());
  next.setDate(next.getDate() + 1);
  next.setHours(9, 0, 0, 0);
  return next;
}

export function buildReminder(interval: IntervalId, from: Date): NoteReminder {
  const spec = intervalSpec(interval);
  const reminder: NoteReminder = {
    kind: spec.kind,
    nextAt: computeNextAt(interval, from).toISOString(),
  };
  if (spec.kind === 'every' && spec.minutes) {
    reminder.everyMinutes = spec.minutes;
  }
  return reminder;
}
