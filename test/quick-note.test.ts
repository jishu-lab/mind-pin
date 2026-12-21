import assert from 'node:assert/strict';
import { utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { dueNotes } from '../src/reminders/schedule';
import { applyQuickNoteMessage } from '../src/views/quick-note/actions';
import type { DraftPayload } from '../src/views/messages';
import { input, tempDir, testStore } from './helpers';

test('mark done saves modal edits, completes the note, and stops its reminder', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const store = testStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => 'note-1',
    });
    await store.load();
    const created = await store.create(input({
      text: 'Ask Ravi if staging Redis TTL changed',
      remind: true,
      interval: '1min',
    }));
    assert.equal(store.openNotes().length, 1);

    const ignored = await applyQuickNoteMessage(store, undefined, {
      type: 'markDone',
      draft: draftFrom('Should not complete a new note'),
    }, now);
    assert.equal(ignored.status, 'ignored');
    assert.equal(store.get(created.id)?.completedAt, null);

    const result = await applyQuickNoteMessage(store, created.id, {
      type: 'markDone',
      draft: draftFrom('Ask Ravi if staging Redis TTL changed — updated'),
    }, now);
    assert.deepEqual(result, { status: 'closed', flash: 'Note completed' });
    const done = store.get(created.id);
    assert.equal(done?.text, 'Ask Ravi if staging Redis TTL changed — updated');
    assert.ok(done?.completedAt);
    assert.equal(store.openNotes().length, 0);
    assert.equal(dueNotes(store.notes(), new Date('2026-12-20T12:00:00.000Z')).length, 0);
  } finally {
    await cleanup();
  }
});

test('reopen saves modal edits and returns a completed note to the open list', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const store = testStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => 'note-2',
    });
    await store.load();
    const created = await store.create(input({
      text: 'Write ADR for caching layer',
      remind: true,
      interval: '30min',
    }));
    await store.complete(created.id);
    assert.equal(store.openNotes().length, 0);

    const ignored = await applyQuickNoteMessage(store, undefined, {
      type: 'reopen',
      draft: draftFrom('Should not reopen without an existing note'),
    }, now);
    assert.equal(ignored.status, 'ignored');

    const result = await applyQuickNoteMessage(store, created.id, {
      type: 'reopen',
      draft: draftFrom('Write ADR for caching layer — revised'),
    }, now);
    assert.deepEqual(result, { status: 'closed', flash: 'Note reopened' });
    const open = store.get(created.id);
    assert.equal(open?.text, 'Write ADR for caching layer — revised');
    assert.equal(open?.completedAt, null);
    assert.equal(store.openNotes().length, 1);
    assert.equal(open?.reminder?.everyMinutes, 30);
  } finally {
    await cleanup();
  }
});

test('mark done and reopen reject a blank note body', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const store = testStore(path.join(dir, 'notes.json'), { newId: () => 'note-3' });
    await store.load();
    const created = await store.create(input({ text: 'Confirm cart total rounding' }));
    const blank = await applyQuickNoteMessage(store, created.id, {
      type: 'markDone',
      draft: draftFrom('   '),
    });
    assert.equal(blank.status, 'invalid');
    assert.equal(store.get(created.id)?.completedAt, null);
    assert.equal(store.get(created.id)?.text, 'Confirm cart total rounding');
  } finally {
    await cleanup();
  }
});

test('saving, completing, or reopening a note deleted elsewhere closes with a warning', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const storeA = testStore(file, { newId: () => 'note-gone' });
    const storeB = testStore(file);
    await storeA.load();
    await storeB.load();

    const created = await storeA.create(input({ text: 'Original note' }));
    await storeB.reload();
    await storeB.remove(created.id);
    const future = new Date(Date.now() + 2_000);
    await utimes(file, future, future);

    let changes = 0;
    storeA.onDidChange(() => {
      changes += 1;
    });

    const saveResult = await applyQuickNoteMessage(storeA, created.id, {
      type: 'save',
      draft: draftFrom('Edited after external delete'),
    });
    assert.equal(saveResult.status, 'closed');
    assert.match(saveResult.warning ?? '', /deleted elsewhere/i);
    assert.equal(storeA.notes().length, 0);
    assert.equal(changes, 1);

    const markDoneResult = await applyQuickNoteMessage(storeA, created.id, {
      type: 'markDone',
      draft: draftFrom('Complete missing note'),
    });
    assert.equal(markDoneResult.status, 'closed');
    assert.match(markDoneResult.warning ?? '', /deleted elsewhere/i);

    const reopenResult = await applyQuickNoteMessage(storeA, created.id, {
      type: 'reopen',
      draft: draftFrom('Reopen missing note'),
    });
    assert.equal(reopenResult.status, 'closed');
    assert.match(reopenResult.warning ?? '', /deleted elsewhere/i);
  } finally {
    await cleanup();
  }
});

test('quick note modal stays responsive and reports error when store is read-only', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    await writeFile(file, JSON.stringify({ version: 2, notes: [] }), 'utf8');
    const store = testStore(file);
    await store.load();

    const draftResult = await applyQuickNoteMessage(store, undefined, {
      type: 'draft',
      draft: draftFrom('Unsaved draft'),
    });
    assert.equal(draftResult.status, 'ignored');

    const cancelResult = await applyQuickNoteMessage(store, undefined, {
      type: 'cancel',
      draft: draftFrom('Unsaved draft'),
    });
    assert.equal(cancelResult.status, 'closed');

    const saveResult = await applyQuickNoteMessage(store, undefined, {
      type: 'save',
      draft: draftFrom('Blocked save'),
    });
    assert.equal(saveResult.status, 'invalid');
    assert.match(saveResult.message, /newer schema version \(2\)/);
  } finally {
    await cleanup();
  }
});

function draftFrom(text: string): DraftPayload {
  return {
    text,
    scope: 'feat/auth-flow',
    priority: 'none',
    tag: null,
    remind: true,
    interval: '30min',
    customMinutes: null,
    remindDate: null,
    remindTime: null,
  };
}
