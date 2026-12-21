import { MAX_REMINDER_MINUTES, MIN_REMINDER_MINUTES } from '../constants';
import { computeNextAt, localDateTime, minutesForInterval, reminderMatches } from '../reminders/interval';
import type { NoteInput, NoteReminder } from '../types';
import { normalizeText } from './text';

export interface ValidateNoteOptions {
  now?: Date;
  existingReminder?: NoteReminder | null;
  allowUnchangedDateTime?: boolean;
}

export function validateNoteInput(input: NoteInput, options: ValidateNoteOptions = {}): string | null {
  if (!normalizeText(input.text)) {
    return 'A note needs a few words before it can be saved.';
  }
  if (!input.remind) {
    return null;
  }
  if (input.interval === 'custom' && !minutesForInterval('custom', input.customMinutes)) {
    return `Enter a whole number of minutes from ${MIN_REMINDER_MINUTES} to ${MAX_REMINDER_MINUTES}.`;
  }
  const now = options.now ?? new Date();
  if (
    options.existingReminder &&
    reminderMatches(options.existingReminder, input.interval, input.customMinutes, input, now)
  ) {
    return null;
  }
  if (input.interval === 'date') {
    if (!input.remindDate || !input.remindTime) {
      return 'Pick a date and time for the reminder.';
    }
    const picked = localDateTime(input.remindDate, input.remindTime);
    if (!picked) {
      return 'Pick a date and time for the reminder.';
    }
    if (picked.getTime() <= now.getTime() && !options.allowUnchangedDateTime) {
      return 'Pick a future date and time.';
    }
    try {
      computeNextAt('date', now, input.customMinutes, input);
    } catch (error) {
      return error instanceof Error ? error.message : 'Pick a date and time for the reminder.';
    }
  }
  return null;
}
