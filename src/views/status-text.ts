import { COMMANDS } from '../constants';
import type { Note, Priority } from '../types';
import { firstLine } from '../util/text';

export type StatusBarBackground = 'statusBarItem.errorBackground' | 'statusBarItem.warningBackground';

export interface StatusPresentation {
  text: string;
  warning: boolean;
  tooltip: string;
  ariaLabel: string;
}

export interface DueStatusPresentation {
  text: string;
  tooltip: string;
  ariaLabel: string;
  background: StatusBarBackground;
  command: typeof COMMANDS.focusNotes;
}

export function statusBarPresentation(openCount: number, highCount: number, accent: boolean): StatusPresentation {
  const warning = accent && highCount > 0;
  const text = warning ? `$(note) ${openCount} Notes · ${highCount} High` : `$(note) ${openCount} Notes`;
  const notes = openCount === 1 ? '1 open note' : `${openCount} open notes`;
  const high = highCount === 1 ? '1 high priority' : `${highCount} high priority`;
  const detail = warning ? `${notes}, ${high}` : notes;
  return {
    text,
    warning,
    tooltip: `PingNotes — ${detail}. Click to capture a note.`,
    ariaLabel: `PingNotes, ${detail}`,
  };
}

export function dueReminderBackground(priorities: readonly Priority[]): StatusBarBackground | undefined {
  if (priorities.length === 0) {
    return undefined;
  }
  return priorities.includes('high') ? 'statusBarItem.errorBackground' : 'statusBarItem.warningBackground';
}

export function dueStatusBarPresentation(notes: readonly Pick<Note, 'text' | 'priority'>[]): DueStatusPresentation | undefined {
  if (notes.length === 0) {
    return undefined;
  }
  const count = notes.length;
  const text = count === 1 ? '$(bell-dot) 1 PingNotes due' : `$(bell-dot) ${count} PingNotes due`;
  const titles = notes.map((note) => firstLine(note.text, 80)).filter((title) => title.length > 0);
  const listed = titles.length > 0 ? titles.join('\n') : `${count} due reminder${count === 1 ? '' : 's'}`;
  const background = dueReminderBackground(notes.map((note) => note.priority)) ?? 'statusBarItem.warningBackground';
  return {
    text,
    tooltip: `PingNotes due reminders:\n${listed}\nClick to open Project Notes.`,
    ariaLabel: count === 1 ? 'PingNotes, 1 due reminder' : `PingNotes, ${count} due reminders`,
    background,
    command: COMMANDS.focusNotes,
  };
}
