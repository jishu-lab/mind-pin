import { MAX_TOAST_LINES, NOTE_LINE_LIMIT, PRIORITY_RANK } from '../constants';
import type { Note, Priority } from '../types';
import { firstLine, priorityLabel, scopeLabel } from '../util/text';
import { reminderShort } from './interval';

export type ToastTrigger = 'schedule' | 'workspace' | 'branch';

export type ToastAction = 'markDone' | 'snooze30' | 'snooze60' | 'open' | 'openNotes' | 'close';

export interface ToastModel {
  trigger: ToastTrigger;
  title: string;
  lines: string[];
  overflow: string | null;
  actions: ToastAction[];
  noteIds: string[];
}

export const ACTION_LABEL: Record<ToastAction, string> = {
  markDone: 'Mark Done',
  snooze30: 'Snooze 30m',
  snooze60: 'Snooze 1h',
  open: 'Open',
  openNotes: 'Open Notes',
  close: 'Close',
};

export function sortForToast(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => {
    const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rank !== 0) {
      return rank;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export function bundleNotes(
  notes: readonly Note[],
  options: { trigger: ToastTrigger; showNoteText: boolean },
): ToastModel {
  const ordered = sortForToast(notes);
  const single = ordered.length === 1;
  const anyReminder = ordered.some((note) => note.reminder !== null);
  const actions = actionsFor(single, anyReminder);
  const showText = options.showNoteText && ordered.length > 0;
  const lines = showText
    ? ordered.slice(0, single ? 1 : MAX_TOAST_LINES).map((note) => formatLine(note, !single))
    : [];
  const hidden = ordered.length - MAX_TOAST_LINES;
  const overflow = showText && !single && hidden > 0 ? overflowLine(hidden) : null;
  return {
    trigger: options.trigger,
    title: toastTitle(ordered, options.trigger, single),
    lines,
    overflow,
    actions,
    noteIds: ordered.map((note) => note.id),
  };
}

export function toastDetail(model: ToastModel): string | undefined {
  const parts = [...model.lines];
  if (model.overflow) {
    parts.push(model.overflow);
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

/** VS Code collapses notification newlines, so the quoted note stays on one line after a separator. */
export function toastMessage(model: ToastModel): string {
  const detail = toastDetail(model);
  return detail ? `${model.title} — ${detail.replace(/\n/g, ' · ')}` : model.title;
}

export function actionFromLabel(label: string | undefined): ToastAction | undefined {
  if (!label) {
    return undefined;
  }
  const found = (Object.keys(ACTION_LABEL) as ToastAction[]).find((key) => ACTION_LABEL[key] === label);
  return found;
}

function actionsFor(single: boolean, anyReminder: boolean): ToastAction[] {
  const actions: ToastAction[] = single
    ? ['markDone', 'snooze30', 'open', 'close']
    : ['openNotes', 'snooze30', 'snooze60', 'close'];
  if (!anyReminder) {
    return actions.filter((action) => action !== 'snooze30' && action !== 'snooze60');
  }
  return actions;
}

function toastTitle(notes: readonly Note[], trigger: ToastTrigger, single: boolean): string {
  if (single || trigger !== 'schedule') {
    return 'Project Notes · Reminder';
  }
  const shorts = new Set(notes.map((note) => reminderShort(note.reminder)).filter((value): value is string => Boolean(value)));
  if (shorts.size === 1) {
    return `Project Notes · ${[...shorts][0]} Reminder`;
  }
  return 'Project Notes · Reminder';
}

function formatLine(note: Note, multi: boolean): string {
  const text = firstLine(note.text, NOTE_LINE_LIMIT);
  const scope = scopeLabel(note.scope);
  const priority = note.priority === 'none' ? '' : `${priorityWord(note.priority)} · `;
  if (!multi) {
    const tag = note.tag ? ` · ${note.tag}` : '';
    return `${priority}${text} — ${scope}${tag}`;
  }
  return `• ${priority}${text} (${scope})`;
}

function priorityWord(priority: Priority): string {
  return priorityLabel(priority);
}

function overflowLine(hidden: number): string {
  const noun = hidden === 1 ? 'note' : 'notes';
  return `+ ${hidden} more ${noun} · Turn off previews in Settings`;
}
