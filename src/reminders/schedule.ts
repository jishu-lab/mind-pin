import type { Note } from '../types';

export function isOpen(note: Note): boolean {
  return note.completedAt === null;
}

export function dueNotes(notes: readonly Note[], now: Date): Note[] {
  const time = now.getTime();
  return notes.filter((note) => {
    if (!isOpen(note) || !note.reminder) {
      return false;
    }
    const next = Date.parse(note.reminder.nextAt);
    return Number.isFinite(next) && next <= time;
  });
}

export function advanceReminder(note: Note, now: Date): Note {
  if (!note.reminder) {
    return note;
  }
  const updatedAt = now.toISOString();
  if (note.reminder.kind === 'once') {
    return { ...note, reminder: null, snoozedUntil: null, updatedAt };
  }
  const minutes = note.reminder.everyMinutes;
  return {
    ...note,
    snoozedUntil: null,
    updatedAt,
    reminder: {
      kind: 'every',
      everyMinutes: minutes,
      nextAt: new Date(now.getTime() + minutes * 60_000).toISOString(),
    },
  };
}

export function snoozeReminder(note: Note, minutes: number, now: Date): Note {
  if (!note.reminder || !isOpen(note)) {
    return note;
  }
  const until = new Date(now.getTime() + minutes * 60_000).toISOString();
  return {
    ...note,
    snoozedUntil: until,
    updatedAt: now.toISOString(),
    reminder: { ...note.reminder, nextAt: until },
  };
}

export function openNotesForScope(notes: readonly Note[], scope: string): Note[] {
  return notes.filter((note) => isOpen(note) && note.scope === scope);
}
