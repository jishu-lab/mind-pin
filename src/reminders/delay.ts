import { MAX_TIMER_MS } from '../constants';
import type { Note } from '../types';
import { isOpen } from './schedule';

/** Clamp a timer delay so Node does not overflow and fire immediately. */
export function clampTimerDelay(delayMs: number): number {
  if (!Number.isFinite(delayMs) || delayMs <= 0) {
    return 0;
  }
  return Math.min(Math.floor(delayMs), MAX_TIMER_MS);
}

export function nextReminderAt(notes: readonly Note[]): number | undefined {
  let soonest: number | undefined;
  for (const note of notes) {
    if (!isOpen(note) || !note.reminder) {
      continue;
    }
    const at = Date.parse(note.reminder.nextAt);
    if (!Number.isFinite(at)) {
      continue;
    }
    if (soonest === undefined || at < soonest) {
      soonest = at;
    }
  }
  return soonest;
}
