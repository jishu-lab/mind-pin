import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { UNCLASSIFIED } from '../src/constants';
import { migrateDocument } from '../src/store/normalize';
import { NoteStore } from '../src/store/note-store';
import type { NoteDocumentStorage } from '../src/store/storage';
import type { NoteDocument } from '../src/types';
import { NoteStoreReadOnlyError } from '../src/util/errors';
import { buildSidebar } from '../src/views/sidebar/grouping';
import { legacyNotesFilePath, migrateLegacyNotesFile, notesFilePath } from '../src/store/paths';
import { input, tempDir, testStore } from './helpers';

test('notes file lives under pingnotes/ and falls back to global storage', () => {
  assert.equal(notesFilePath(undefined, '/global'), path.join('/global', 'pingnotes', 'notes.json'));
  assert.equal(notesFilePath('/workspace', '/global'), path.join('/workspace', 'pingnotes', 'notes.json'));
  assert.equal(legacyNotesFilePath('/workspace', '/global'), path.join('/workspace', 'mindpin', 'notes.json'));
});

test('legacy mindpin/notes.json is copied into pingnotes/notes.json once', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const current = notesFilePath(dir, dir);
    const legacy = legacyNotesFilePath(dir, dir);
    await mkdir(path.dirname(legacy), { recursive: true });
    await writeFile(legacy, JSON.stringify({
      version: 1,
      notes: [{
        id: 'legacy-1',
        text: 'Keep this existing note',
        scope: 'feat/auth-flow',
        priority: 'high',
        reminder: null,
        createdAt: '2026-12-18T17:04:00.000Z',
        updatedAt: '2026-12-18T17:04:00.000Z',
        completedAt: null,
        snoozedUntil: null,
      }],
    }), 'utf8');

    assert.equal(await migrateLegacyNotesFile(current, legacy), true);
    const store = testStore(current);
    await store.load();
    assert.equal(store.notes()[0]?.text, 'Keep this existing note');
    assert.equal(JSON.parse(await readFile(current, 'utf8')).notes[0].id, 'legacy-1');

    await writeFile(legacy, JSON.stringify({ version: 1, notes: [] }), 'utf8');
    assert.equal(await migrateLegacyNotesFile(current, legacy), false);
    const reloaded = testStore(current);
    await reloaded.load();
    assert.equal(reloaded.notes()[0]?.text, 'Keep this existing note');
  } finally {
    await cleanup();
  }
});

test('store creates, updates, completes, deletes, and restores notes', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    let tick = new Date('2026-12-18T17:00:00.000Z');
    let count = 0;
    const store = testStore(path.join(dir, 'pingnotes', 'notes.json'), {
      now: () => tick,
      newId: () => `id-${++count}`,
    });
    await store.load();

    const created = await store.create(input({ priority: 'high', tag: '#Billing', remind: true, interval: '1h' }));
    assert.equal(created.id, 'id-1');
    assert.equal(created.tag, 'Billing');
    assert.equal(created.scope, 'feat/auth-flow');
    assert.equal(created.reminder?.kind, 'every');
    assert.equal(created.reminder?.everyMinutes, 60);
    assert.equal(created.completedAt, null);

    tick = new Date('2026-12-18T17:05:00.000Z');
    const updated = await store.update(created.id, input({
      text: 'Check Stripe webhook retry timeout on 504s — Ravi mentioned staging',
      priority: 'high',
      tag: 'Billing',
      remind: true,
      interval: '1h',
    }));
    assert.equal(updated.createdAt, created.createdAt);
    assert.equal(updated.reminder?.nextAt, created.reminder?.nextAt);
    assert.match(updated.text, /Ravi/);

    const completed = await store.complete(created.id);
    assert.ok(completed.completedAt);
    assert.equal(store.openNotes().length, 0);
    assert.equal(store.notes().length, 1);
    const reopened = await store.reopen(created.id);
    assert.equal(reopened.completedAt, null);
    assert.equal(store.openNotes().length, 1);
    await store.complete(created.id);

    const removed = await store.remove(created.id);
    assert.equal(store.notes().length, 0);
    await store.restore(removed);
    assert.equal(store.get(created.id)?.text, removed.text);
  } finally {
    await cleanup();
  }
});

test('short and custom reminder intervals persist in notes.json', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const store = testStore(file, {
      now: () => new Date('2026-12-20T09:00:00.000Z'),
      newId: sequentialIds(),
    });
    await store.load();
    assert.equal((await store.create(input({ text: 'One minute ping', remind: true, interval: '1min' }))).reminder?.everyMinutes, 1);
    assert.equal((await store.create(input({ text: 'Five minute ping', remind: true, interval: '5min' }))).reminder?.everyMinutes, 5);
    assert.equal((await store.create(input({ text: 'Fifteen minute ping', remind: true, interval: '15min' }))).reminder?.everyMinutes, 15);
    const custom = await store.create(input({ text: 'Custom ping', remind: true, interval: 'custom', customMinutes: 7 }));
    assert.equal(custom.reminder?.everyMinutes, 7);
    const saved = JSON.parse(await readFile(file, 'utf8')) as { notes: Array<{ reminder: { everyMinutes: number } }> };
    assert.deepEqual(saved.notes.map((note) => note.reminder.everyMinutes), [1, 5, 15, 7]);
    const reloaded = testStore(file);
    await reloaded.load();
    assert.deepEqual(reloaded.notes().map((note) => note.reminder?.everyMinutes), [1, 5, 15, 7]);
  } finally {
    await cleanup();
  }
});

test('a picked date reminder stores a one-off nextAt and rejects a past time', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const now = new Date(2026, 11, 20, 15, 0, 0);
    const store = testStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => 'date-1',
    });
    await store.load();
    const created = await store.create(input({
      text: 'Review the holiday freeze plan',
      remind: true,
      interval: 'date',
      remindDate: '2026-12-24',
      remindTime: '10:15',
    }));
    assert.equal(created.reminder?.kind, 'once');
    assert.equal(created.reminder?.everyMinutes, undefined);
    const next = new Date(created.reminder?.nextAt ?? '');
    assert.equal(next.getFullYear(), 2026);
    assert.equal(next.getMonth(), 11);
    assert.equal(next.getDate(), 24);
    assert.equal(next.getHours(), 10);
    assert.equal(next.getMinutes(), 15);
    await assert.rejects(() => store.create(input({
      text: 'Already passed',
      remind: true,
      interval: 'date',
      remindDate: '2026-12-20',
      remindTime: '09:00',
    })));
    await store.setDraft({
      text: 'Keep the picked date',
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: true,
      interval: 'date',
      remindDate: '2026-12-24',
      remindTime: '10:15',
      updatedAt: now.toISOString(),
    });
    const reloaded = testStore(path.join(dir, 'notes.json'));
    await reloaded.load();
    assert.equal(reloaded.draft()?.interval, 'date');
    assert.equal(reloaded.draft()?.remindDate, '2026-12-24');
    assert.equal(reloaded.draft()?.remindTime, '10:15');
  } finally {
    await cleanup();
  }
});

test('blank text is rejected and does not create a file entry', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const store = testStore(path.join(dir, 'notes.json'));
    await store.load();
    await assert.rejects(() => store.create(input({ text: '   \n' })));
    assert.equal(store.notes().length, 0);
  } finally {
    await cleanup();
  }
});

test('empty scope and Unclassified fall back to unclassified without rewriting other notes', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const store = testStore(path.join(dir, 'notes.json'), { newId: sequentialIds() });
    await store.load();
    const loose = await store.create(input({ text: 'Write ADR for caching layer', scope: '' }));
    const labeled = await store.create(input({ text: 'Update Node version in CI', scope: 'Unclassified' }));
    const branched = await store.create(input({ text: 'Ask Ravi if staging Redis TTL changed', scope: 'feat/auth-flow' }));
    assert.equal(loose.scope, UNCLASSIFIED);
    assert.equal(labeled.scope, UNCLASSIFIED);
    await store.move(branched.id, 'fix/cart-totals');
    assert.equal(store.get(loose.id)?.scope, UNCLASSIFIED);
    assert.equal(store.get(branched.id)?.scope, 'fix/cart-totals');
  } finally {
    await cleanup();
  }
});

test('priority and recency sorting, tag filtering, and branch scoping keep every open note', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    let tick = new Date(2026, 11, 16, 12, 0, 0);
    const store = testStore(path.join(dir, 'notes.json'), {
      now: () => tick,
      newId: sequentialIds(),
    });
    await store.load();
    tick = new Date(2026, 11, 18, 17, 4, 0);
    await store.create(input({ text: 'Check Stripe webhook retry timeout on 504s', priority: 'high', tag: 'Billing' }));
    tick = new Date(2026, 11, 18, 16, 6, 0);
    await store.create(input({ text: 'Ask Ravi if staging Redis TTL changed', priority: 'medium', tag: 'API' }));
    tick = new Date(2026, 11, 17, 15, 0, 0);
    await store.create(input({ text: 'Double-check error toast copy on login', priority: 'none', tag: 'UX' }));
    tick = new Date(2026, 11, 16, 12, 0, 0);
    await store.create(input({ text: 'Update Node version in CI pipeline before release', scope: UNCLASSIFIED, priority: 'high', tag: 'DevOps' }));
    tick = new Date(2026, 11, 14, 12, 0, 0);
    await store.create(input({ text: 'Write ADR for caching layer', scope: UNCLASSIFIED, priority: 'none' }));
    tick = new Date(2026, 11, 18, 12, 0, 0);
    await store.create(input({ text: 'Confirm cart total rounding', scope: 'fix/cart-totals', priority: 'low', tag: 'Billing' }));
    await store.create(input({ text: 'Second cart note', scope: 'fix/cart-totals', priority: 'low' }));

    const now = new Date(2026, 11, 18, 17, 6, 0);
    const all = buildSidebar(store.notes(), {
      currentBranch: 'feat/auth-flow',
      scopeFilter: 'all',
      tagFilter: null,
      sort: 'priority',
      now,
    });
    assert.deepEqual(all.counts, { all: 7, branch: 3, unclassified: 2 });
    assert.ok(all.pinned);
    assert.deepEqual(all.pinned?.notes.map((note) => note.priority), ['high', 'medium', 'none']);
    assert.equal(all.pinned?.notes[0]?.title, 'Check Stripe webhook retry timeout on 504s');
    assert.equal(all.pinned?.notes[0]?.relativeTime, '2m ago');
    assert.equal(all.pinned?.notes[1]?.relativeTime, '1h ago');
    assert.equal(all.pinned?.notes[2]?.relativeTime, 'Yesterday');
    assert.equal(all.unclassified?.notes[0]?.relativeTime, '2d ago');
    assert.equal(all.unclassified?.notes[1]?.relativeTime, '4d ago');
    assert.equal(all.others?.branches[0]?.scope, 'fix/cart-totals');
    assert.equal(all.others?.branches[0]?.count, 2);
    assert.deepEqual(all.tags, ['API', 'Billing', 'DevOps', 'UX']);

    const byTag = buildSidebar(store.notes(), {
      currentBranch: 'feat/auth-flow',
      scopeFilter: 'all',
      tagFilter: 'Billing',
      sort: 'priority',
      now,
    });
    assert.deepEqual(byTag.counts, all.counts);
    assert.equal(byTag.pinned?.count, 1);
    assert.equal(byTag.others?.branches[0]?.count, 1);

    const branchOnly = buildSidebar(store.notes(), {
      currentBranch: 'feat/auth-flow',
      scopeFilter: 'branch',
      tagFilter: null,
      sort: 'recency',
      now,
    });
    assert.equal(branchOnly.unclassified, null);
    assert.equal(branchOnly.others, null);
    assert.deepEqual(branchOnly.pinned?.notes.map((note) => note.title.startsWith('Check') || note.title.startsWith('Ask') || note.title.startsWith('Double')), [true, true, true]);
    assert.ok(Date.parse(branchOnly.pinned?.notes[0]?.createdAt ?? '') > Date.parse(branchOnly.pinned?.notes[1]?.createdAt ?? ''));

    const switched = buildSidebar(store.notes(), {
      currentBranch: 'main',
      scopeFilter: 'all',
      tagFilter: null,
      sort: 'priority',
      now,
    });
    assert.equal(switched.pinned?.count, 0);
    assert.equal(switched.others?.branches.some((branch) => branch.scope === 'feat/auth-flow'), true);
    assert.equal(store.notes().find((note) => note.scope === 'feat/auth-flow')?.scope, 'feat/auth-flow');

    const currentNote = all.pinned?.notes[0];
    assert.deepEqual(currentNote?.moveTargets.map((target) => target.id), [UNCLASSIFIED]);
    const otherNote = all.others?.branches[0]?.notes[0];
    assert.deepEqual(otherNote?.moveTargets.map((target) => target.id), [UNCLASSIFIED, 'feat/auth-flow']);
  } finally {
    await cleanup();
  }
});

test('persistence is atomic and round-trips the documented document', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'pingnotes', 'notes.json');
    const store = testStore(file, {
      now: () => new Date('2026-12-18T17:04:00.000Z'),
      newId: () => 'b7e1c2a0-4f0a-4a1e-9c2d-6a0e9f2b1c33',
    });
    await store.load();
    await store.create(input({
      text: 'Check Stripe webhook retry timeout on 504s — Ravi mentioned staging might be timing out early.',
      priority: 'high',
      tag: 'Billing',
      remind: true,
      interval: '1h',
    }));
    const files = await readdir(path.join(dir, 'pingnotes'));
    assert.deepEqual(files, ['notes.json']);
    const saved = JSON.parse(await readFile(file, 'utf8')) as { version: number; notes: Array<Record<string, unknown>> };
    assert.equal(saved.version, 1);
    assert.equal(saved.notes[0]?.priority, 'high');
    assert.equal(saved.notes[0]?.scope, 'feat/auth-flow');
    assert.equal((saved.notes[0]?.reminder as { everyMinutes: number }).everyMinutes, 60);
    assert.equal(saved.notes[0]?.completedAt, null);

    const reloaded = testStore(file);
    await reloaded.load();
    assert.equal(reloaded.notes()[0]?.tag, 'Billing');
    await reloaded.setDraft({
      text: 'A draft thought',
      scope: 'feat/auth-flow',
      priority: 'low',
      remind: false,
      interval: '30min',
      updatedAt: '2026-12-18T17:10:00.000Z',
    });
    const again = testStore(file);
    await again.load();
    assert.equal(again.draft()?.text, 'A draft thought');
    await again.clearDraft();
    assert.equal(again.draft(), null);
  } finally {
    await cleanup();
  }
});

test('a corrupt notes file is preserved and does not block a fresh store', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    await writeFile(file, '{', 'utf8');
    const store = testStore(file);
    await store.load();
    assert.match(store.loadWarning ?? '', /could not read/);
    assert.equal(store.notes().length, 0);
    const names = await readdir(dir);
    assert.equal(names.some((name) => name.startsWith('notes.json.corrupt-')), true);
  } finally {
    await cleanup();
  }
});

test('failed writes roll back in-memory state and do not emit change events', async () => {
  let shouldFail = false;
  let saveCount = 0;
  let persisted = { version: 1 as const, notes: [] as NoteStore['notes'] extends () => infer R ? R : never };
  const storage: NoteDocumentStorage = {
    async load() {
      return { document: structuredClone(persisted) };
    },
    async save(document) {
      saveCount += 1;
      if (shouldFail) {
        throw new Error('disk full');
      }
      persisted = structuredClone(document);
      return {};
    },
  };
  const store = new NoteStore(storage, { newId: sequentialIds() });
  await store.load();
  let changes = 0;
  store.onDidChange(() => {
    changes += 1;
  });

  await store.setDraft({
    text: 'Draft text',
    scope: 'feat/auth-flow',
    priority: 'none',
    remind: false,
    interval: '30min',
    updatedAt: '2026-12-20T09:00:00.000Z',
  });
  const created = await store.createAndClearDraft(input({ text: 'Saved atomically' }));
  assert.equal(store.draft(), null);
  assert.equal(store.notes().length, 1);
  assert.equal(changes, 1);
  assert.equal(saveCount, 2);

  await store.updateAndComplete(created.id, input({ text: 'Updated and done' }));
  assert.equal(store.get(created.id)?.text, 'Updated and done');
  assert.ok(store.get(created.id)?.completedAt);
  assert.equal(changes, 2);
  assert.equal(saveCount, 3);

  shouldFail = true;
  await assert.rejects(() => store.create(input({ text: 'Will fail to write' })), /disk full/);
  assert.equal(store.notes().length, 1);
  assert.equal(changes, 2);
});

test('reloadIfChanged picks up external writes to notes.json and ignores self-writes', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const storeA = testStore(file, { newId: () => 'from-a' });
    const storeB = testStore(file, { newId: () => 'from-b' });
    await storeA.load();
    await storeB.load();
    let reloaded = 0;
    storeA.onDidChange(() => {
      reloaded += 1;
    });

    await storeA.create(input({ text: 'Note from window A' }));
    assert.equal(await storeA.reloadIfChanged(), false);
    assert.equal(reloaded, 1);

    await new Promise((resolve) => setTimeout(resolve, 25));
    await storeB.create(input({ text: 'Note from window B' }));
    assert.equal(await storeA.reloadIfChanged(), true);
    assert.equal(reloaded, 2);
    assert.equal(storeA.get('from-b')?.text, 'Note from window B');
  } finally {
    await cleanup();
  }
});

test('migrateDocument warns and flags unsupportedVersion when opening a newer schema version', () => {
  const migrated = migrateDocument({ version: 2, notes: [] });
  assert.equal(migrated.document.version, 1);
  assert.equal(migrated.unsupportedVersion, 2);
  assert.match(migrated.warning ?? '', /newer schema version \(2\)/);
});

test('failed load enters read-only mode and refuses mutations until reload succeeds', async () => {
  let failLoad = true;
  let saveCount = 0;
  let persisted: NoteDocument = {
    version: 1,
    notes: [
      {
        id: 'existing-1',
        text: 'Do not overwrite me',
        scope: 'main',
        priority: 'high',
        reminder: null,
        createdAt: '2026-12-20T09:00:00.000Z',
        updatedAt: '2026-12-20T09:00:00.000Z',
        completedAt: null,
        snoozedUntil: null,
      },
    ],
  };
  const storage: NoteDocumentStorage = {
    async load() {
      if (failLoad) {
        const err = new Error('file locked') as NodeJS.ErrnoException;
        err.code = 'EBUSY';
        throw err;
      }
      return { document: structuredClone(persisted), mtimeMs: 100 };
    },
    async save(document) {
      saveCount += 1;
      persisted = structuredClone(document);
      return { mtimeMs: 200 };
    },
  };
  const store = new NoteStore(storage, { newId: () => 'new-1' });
  let changes = 0;
  store.onDidChange(() => {
    changes += 1;
  });

  await assert.rejects(() => store.load(), /file locked/);
  assert.equal(store.isReadOnly, true);
  assert.equal(store.readOnlyReason, 'load-failed');
  assert.match(store.loadWarning ?? '', /could not read notes\.json/);

  await assert.rejects(() => store.create(input({ text: 'Blocked create' })), NoteStoreReadOnlyError);
  await assert.rejects(
    () =>
      store.setDraft({
        text: 'Blocked draft',
        scope: 'main',
        priority: 'none',
        remind: false,
        interval: '30min',
        updatedAt: '2026-12-20T09:05:00.000Z',
      }),
    NoteStoreReadOnlyError,
  );
  assert.equal(saveCount, 0);
  assert.equal(persisted.notes.length, 1);
  assert.equal(persisted.notes[0]?.id, 'existing-1');

  failLoad = false;
  await store.reload();
  assert.equal(store.isReadOnly, false);
  assert.equal(store.readOnlyReason, undefined);
  assert.equal(store.get('existing-1')?.text, 'Do not overwrite me');
  assert.equal(changes, 1);

  await store.create(input({ text: 'Now writable' }));
  assert.equal(saveCount, 1);
  assert.equal(persisted.notes.length, 2);
  assert.equal(persisted.notes.some((note) => note.id === 'existing-1'), true);
});

test('newer schema version keeps store read-only and never downgrades notes.json', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const rawFuture = JSON.stringify(
      {
        version: 2,
        futureFlag: true,
        notes: [
          {
            id: 'v2-note',
            text: 'Created by newer PingNotes',
            scope: 'main',
            priority: 'high',
            reminder: null,
            createdAt: '2026-12-20T09:00:00.000Z',
            updatedAt: '2026-12-20T09:00:00.000Z',
            completedAt: null,
            snoozedUntil: null,
            futureMetadata: { keep: 'intact' },
          },
        ],
      },
      null,
      2,
    );
    await writeFile(file, rawFuture, 'utf8');

    const store = testStore(file, { newId: () => 'blocked' });
    await store.load();
    assert.equal(store.isReadOnly, true);
    assert.equal(store.readOnlyReason, 'unsupported-schema');
    assert.match(store.loadWarning ?? '', /newer schema version \(2\)/);
    assert.equal(store.get('v2-note')?.text, 'Created by newer PingNotes');

    await assert.rejects(() => store.create(input({ text: 'Should not write' })), NoteStoreReadOnlyError);
    await assert.rejects(() => store.complete('v2-note'), NoteStoreReadOnlyError);
    await assert.rejects(
      () =>
        store.setDraft({
          text: 'Should not autosave',
          scope: 'main',
          priority: 'none',
          remind: false,
          interval: '30min',
          updatedAt: '2026-12-20T09:05:00.000Z',
        }),
      NoteStoreReadOnlyError,
    );

    assert.equal(await readFile(file, 'utf8'), rawFuture);
  } finally {
    await cleanup();
  }
});

test('mutate and setDraft reload external writes before saving so two windows do not overwrite each other', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const storeA = testStore(file, { newId: () => 'from-a' });
    const storeB = testStore(file, { newId: () => 'from-b' });
    await storeA.load();
    await storeB.load();

    await storeA.create(input({ text: 'Note from window A' }));
    const future = new Date(Date.now() + 2_000);
    await utimes(file, future, future);

    // storeB writes without having called reloadIfChanged first.
    await storeB.create(input({ text: 'Note from window B' }));
    assert.equal(storeB.get('from-a')?.text, 'Note from window A');
    assert.equal(storeB.get('from-b')?.text, 'Note from window B');

    const later = new Date(Date.now() + 4_000);
    await utimes(file, later, later);
    await storeA.setDraft({
      text: 'Draft from window A',
      scope: 'feat/auth-flow',
      priority: 'none',
      remind: false,
      interval: '30min',
      updatedAt: '2026-12-20T09:10:00.000Z',
    });

    const verified = testStore(file);
    await verified.load();
    assert.equal(verified.get('from-a')?.text, 'Note from window A');
    assert.equal(verified.get('from-b')?.text, 'Note from window B');
    assert.equal(verified.draft()?.text, 'Draft from window A');
  } finally {
    await cleanup();
  }
});

test('reloadIfChanged clears in-memory state when notes.json is deleted externally', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const file = path.join(dir, 'notes.json');
    const store = testStore(file, { newId: () => 'to-delete' });
    await store.load();
    await store.create(input({ text: 'Will vanish externally' }));
    assert.equal(store.notes().length, 1);

    let changes = 0;
    store.onDidChange(() => {
      changes += 1;
    });

    await rm(file);
    assert.equal(await store.reloadIfChanged(), true);
    assert.equal(store.notes().length, 0);
    assert.equal(changes, 1);

    assert.equal(await store.reloadIfChanged(), false);
    assert.equal(changes, 1);
  } finally {
    await cleanup();
  }
});

function sequentialIds(): () => string {
  let count = 0;
  return () => `id-${++count}`;
}
