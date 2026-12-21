import { INTERVALS, UNCLASSIFIED, type IntervalSpec } from '../../constants';
import type { IntervalId, Note, NoteDraft } from '../../types';
import {
  customMinutesOf,
  customMinutesOrDefault,
  defaultPickedDateTime,
  intervalIdOf,
  localDateValue,
  normalizeRemindDate,
  normalizeRemindTime,
  pickedDateTimeFromReminder,
} from '../../reminders/interval';
import { isOpen } from '../../reminders/schedule';
import { scopeLabel } from '../../util/text';
import type { QuickNoteState } from '../messages';

export function buildQuickNoteState(input: {
  revision: number;
  note: Note | null;
  draft: NoteDraft | null;
  currentBranch: string;
  notes: readonly Note[];
  defaultInterval: IntervalId;
  defaultCustomMinutes: number;
  returnFile: string | null;
  isMac: boolean;
  now?: Date;
}): QuickNoteState {
  const now = input.now ?? new Date();
  const fallbackMinutes = customMinutesOrDefault(input.defaultCustomMinutes);
  const fallbackPicked = defaultPickedDateTime(now);
  const source = input.note
    ? {
        text: input.note.text,
        scope: input.note.scope,
        priority: input.note.priority,
        tag: input.note.tag ?? null,
        remind: input.note.reminder !== null,
        interval: input.note.reminder ? intervalIdOf(input.note.reminder, now) : input.defaultInterval,
        customMinutes: input.note.reminder
          ? customMinutesOf(input.note.reminder, fallbackMinutes)
          : fallbackMinutes,
        ...pickedDateTimeFromReminder(input.note.reminder, now),
      }
    : input.draft
      ? {
          text: input.draft.text,
          scope: input.draft.scope,
          priority: input.draft.priority,
          tag: input.draft.tag ?? null,
          remind: input.draft.remind,
          interval: input.draft.interval,
          customMinutes: customMinutesOrDefault(input.draft.customMinutes, fallbackMinutes),
          remindDate: normalizeRemindDate(input.draft.remindDate) ?? fallbackPicked.remindDate,
          remindTime: normalizeRemindTime(input.draft.remindTime) ?? fallbackPicked.remindTime,
        }
      : {
          text: '',
          scope: input.currentBranch,
          priority: 'none' as const,
          tag: null,
          remind: true,
          interval: input.defaultInterval,
          customMinutes: fallbackMinutes,
          ...fallbackPicked,
        };

  return {
    revision: input.revision,
    editing: input.note !== null,
    editingId: input.note?.id ?? null,
    completed: input.note !== null && input.note.completedAt !== null,
    text: source.text,
    scope: source.scope,
    priority: source.priority,
    tag: source.tag,
    remind: source.remind,
    interval: resolveVisibleInterval(source.interval, source.remind, input.defaultInterval),
    preferredInterval: source.interval,
    customMinutes: source.customMinutes,
    remindDate: source.remindDate,
    remindTime: source.remindTime,
    todayDate: localDateValue(now),
    scopes: scopeOptions(input.currentBranch, input.notes, source.scope),
    tags: tagOptions(input.notes, source.tag),
    returnFile: input.returnFile,
    saveHint: input.isMac ? 'Cmd+Enter' : 'Ctrl+Enter',
  };
}

export interface ReminderToggleState {
  remind: boolean;
  visibleInterval: IntervalId;
  preferredInterval: IntervalId;
  lastNonDateInterval: IntervalId;
  remindDate: string;
  remindTime: string;
}

export function createReminderToggleState(input: {
  remind: boolean;
  interval: IntervalId;
  preferredInterval?: IntervalId;
  fallbackInterval?: IntervalId;
  remindDate: string;
  remindTime: string;
}): ReminderToggleState {
  const preferredInterval = input.preferredInterval ?? input.interval;
  const fallback =
    input.fallbackInterval && input.fallbackInterval !== 'date'
      ? input.fallbackInterval
      : input.interval !== 'date'
        ? input.interval
        : '30min';
  return {
    remind: input.remind,
    visibleInterval: resolveVisibleInterval(preferredInterval, input.remind, fallback),
    preferredInterval,
    lastNonDateInterval: fallback,
    remindDate: input.remindDate,
    remindTime: input.remindTime,
  };
}

export function toggleRemindControl(current: ReminderToggleState, remind: boolean): ReminderToggleState {
  return {
    ...current,
    remind,
    visibleInterval: resolveVisibleInterval(current.preferredInterval, remind, current.lastNonDateInterval),
  };
}

export function selectIntervalControl(current: ReminderToggleState, interval: IntervalId): ReminderToggleState {
  const lastNonDateInterval = interval !== 'date' ? interval : current.lastNonDateInterval;
  return {
    ...current,
    preferredInterval: interval,
    lastNonDateInterval,
    visibleInterval: resolveVisibleInterval(interval, current.remind, lastNonDateInterval),
  };
}

export function intervalOptionsForRemind(remind: boolean): readonly IntervalSpec[] {
  return remind ? INTERVALS : INTERVALS.filter((item) => item.id !== 'date');
}

export function resolveVisibleInterval(
  interval: IntervalId,
  remind: boolean,
  fallback: IntervalId = '30min',
): IntervalId {
  if (remind || interval !== 'date') {
    return interval;
  }
  return fallback !== 'date' ? fallback : '30min';
}

export function quickNoteCompletionControl(
  state: Pick<QuickNoteState, 'editing' | 'completed'>,
): 'markDone' | 'reopen' | null {
  if (!state.editing) {
    return null;
  }
  return state.completed ? 'reopen' : 'markDone';
}

function scopeOptions(currentBranch: string, notes: readonly Note[], selected: string): { id: string; label: string }[] {
  const ids: string[] = [];
  const add = (id: string) => {
    if (!ids.includes(id)) {
      ids.push(id);
    }
  };
  if (currentBranch !== UNCLASSIFIED) {
    add(currentBranch);
  }
  add(UNCLASSIFIED);
  for (const note of notes) {
    if (isOpen(note)) {
      add(note.scope);
    }
  }
  add(selected);
  return ids.map((id) => ({ id, label: scopeLabel(id) }));
}

function tagOptions(notes: readonly Note[], selected: string | null): string[] {
  const tags = new Set<string>();
  for (const note of notes) {
    if (note.tag) {
      tags.add(note.tag);
    }
  }
  if (selected) {
    tags.add(selected);
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
}
