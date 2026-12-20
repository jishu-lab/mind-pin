import type { NoteInput } from '../../types';
import { draftFromInput, type NoteStore } from '../../store/note-store';
import type { DraftPayload, QuickNoteToHost } from '../messages';

export type QuickNoteActionResult =
  | { status: 'ignored' }
  | { status: 'drafted' }
  | { status: 'closed'; flash?: string }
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
      await store.setDraft(draftFromInput(toInput(message.draft), now));
      return { status: 'drafted' };
    }
    return { status: 'ignored' };
  }
  if (message.type === 'cancel') {
    if (!editingId) {
      await store.setDraft(draftFromInput(toInput(message.draft), now));
    }
    return { status: 'closed' };
  }

  const input = toInput(message.draft);
  try {
    if (message.type === 'save') {
      if (editingId && store.get(editingId)) {
        await store.update(editingId, input);
      } else {
        await store.create(input);
        await store.clearDraft();
      }
      return { status: 'closed', flash: 'Note saved' };
    }
    if (!editingId || !store.get(editingId)) {
      return { status: 'ignored' };
    }
    await store.update(editingId, input);
    if (message.type === 'markDone') {
      await store.complete(editingId);
      return { status: 'closed', flash: 'Note completed' };
    }
    await store.reopen(editingId);
    return { status: 'closed', flash: 'Note reopened' };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'PingNotes could not save that note.';
    return { status: 'invalid', message: detail };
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
