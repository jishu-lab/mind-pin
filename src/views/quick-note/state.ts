import { UNCLASSIFIED } from '../../constants';
import type { IntervalId, Note, NoteDraft } from '../../types';
import { customMinutesOf, customMinutesOrDefault, intervalIdOf } from '../../reminders/interval';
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
}): QuickNoteState {
  const fallbackMinutes = customMinutesOrDefault(input.defaultCustomMinutes);
  const source = input.note
    ? {
        text: input.note.text,
        scope: input.note.scope,
        priority: input.note.priority,
        tag: input.note.tag ?? null,
        remind: input.note.reminder !== null,
        interval: input.note.reminder ? intervalIdOf(input.note.reminder) : input.defaultInterval,
        customMinutes: input.note.reminder
          ? customMinutesOf(input.note.reminder, fallbackMinutes)
          : fallbackMinutes,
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
        }
      : {
          text: '',
          scope: input.currentBranch,
          priority: 'none' as const,
          tag: null,
          remind: true,
          interval: input.defaultInterval,
          customMinutes: fallbackMinutes,
        };

  return {
    revision: input.revision,
    editing: input.note !== null,
    completed: input.note !== null && input.note.completedAt !== null,
    text: source.text,
    scope: source.scope,
    priority: source.priority,
    tag: source.tag,
    remind: source.remind,
    interval: source.interval,
    customMinutes: source.customMinutes,
    scopes: scopeOptions(input.currentBranch, input.notes, source.scope),
    tags: tagOptions(input.notes, source.tag),
    returnFile: input.returnFile,
    saveHint: input.isMac ? 'Cmd+Enter' : 'Ctrl+Enter',
  };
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
