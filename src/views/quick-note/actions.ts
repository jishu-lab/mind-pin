import type { NoteInput } from '../../types';
import { NoteNotFoundError, NoteStoreReadOnlyError, NoteValidationError } from '../../util/errors';
import { draftFromInput, type NoteStore } from '../../store/note-store';
import type { DraftPayload, QuickNoteToHost } from '../messages';

export type QuickNoteActionResult =
  | { status: 'ignored' }
  | { status: 'drafted' }
  | { status: 'closed'; flash?: string; warning?: string }
  | { status: 'invalid'; message: string };

export async function applyQuickNoteMessage(
  store: NoteStore,
  editingId: string | undefined,
  message: QuickNoteToHost,
  now = new Date(),
): Promise<QuickNoteActionResult> {
  if (message.type === 'ready') {
    return { status: 'ignored' };
  }
  if (message.type === 'draft') {
    if (!editingId) {
      try {
        await store.setDraft(draftFromInput(toInput(message.draft), now));
        return { status: 'drafted' };
      } catch (error) {
        if (error instanceof NoteStoreReadOnlyError) {
          return { status: 'ignored' };
        }
        throw error;
      }
    }
    return { status: 'ignored' };
  }
  if (message.type === 'cancel') {
    if (!editingId) {
      try {
        await store.setDraft(draftFromInput(toInput(message.draft), now));
      } catch (error) {
        if (!(error instanceof NoteStoreReadOnlyError)) {
          throw error;
        }
      }
    }
    return { status: 'closed' };
  }

  const input = toInput(message.draft);
  try {
    if (message.type === 'save') {
      if (editingId) {
        await store.update(editingId, input);
      } else {
        await store.createAndClearDraft(input);
      }
      return { status: 'closed', flash: 'Note saved' };
    }
    if (!editingId) {
      return { status: 'ignored' };
    }
    if (message.type === 'markDone') {
      await store.updateAndComplete(editingId, input);
      return { status: 'closed', flash: 'Note completed' };
    }
    await store.updateAndReopen(editingId, input);
    return { status: 'closed', flash: 'Note reopened' };
  } catch (error) {
    if (error instanceof NoteNotFoundError) {
      return {
        status: 'closed',
        warning: 'This note was deleted elsewhere and could not be updated.',
      };
    }
    if (error instanceof NoteValidationError || error instanceof Error) {
      return { status: 'invalid', message: error.message };
    }
    return { status: 'invalid', message: 'PingNotes could not save that note.' };
  }
}

export function toInput(draft: DraftPayload): NoteInput {
  return {
    text: draft.text,
    scope: draft.scope,
    priority: draft.priority,
    tag: draft.tag,
    remind: draft.remind,
    interval: draft.interval,
    customMinutes: draft.customMinutes,
    remindDate: draft.remindDate,
    remindTime: draft.remindTime,
  };
}
