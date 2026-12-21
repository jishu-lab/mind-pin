import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { DEFAULT_CONFIG, readConfig } from '../src/config';
import type { PingNotesConfig } from '../src/config';
import { UNCLASSIFIED } from '../src/constants';
import { ReminderController, type ReminderHost } from '../src/reminders/controller';
import { ACTION_LABEL, bundleNotes, toastDetail, toastMessage } from '../src/reminders/bundle';
import {
  buildReminder,
  computeNextAt,
  formatOnceLabel,
  intervalIdOf,
  localDateValue,
  localTimeValue,
  normalizeCustomMinutes,
  reminderLabel,
} from '../src/reminders/interval';
import { clampTimerDelay } from '../src/reminders/delay';
import { MAX_TIMER_MS } from '../src/constants';
import { advanceReminder, dueNotes, snoozeReminder } from '../src/reminders/schedule';
import { NoteStore } from '../src/store/note-store';
import type { Note, NoteInput } from '../src/types';
import { input, tempDir } from './helpers';

test('intervals: repeating offsets and tomorrow at 09:00 local on the next day', () => {
  const afternoon = new Date(2026, 11, 18, 17, 4, 0);
  assert.equal(computeNextAt('1min', afternoon).getTime() - afternoon.getTime(), 1 * 60_000);
  assert.equal(computeNextAt('5min', afternoon).getTime() - afternoon.getTime(), 5 * 60_000);
  assert.equal(computeNextAt('15min', afternoon).getTime() - afternoon.getTime(), 15 * 60_000);
  assert.equal(computeNextAt('30min', afternoon).getTime() - afternoon.getTime(), 30 * 60_000);
  assert.equal(computeNextAt('1h', afternoon).getTime() - afternoon.getTime(), 60 * 60_000);
  assert.equal(computeNextAt('2h', afternoon).getTime() - afternoon.getTime(), 120 * 60_000);
  assert.equal(computeNextAt('custom', afternoon, 7).getTime() - afternoon.getTime(), 7 * 60_000);
  assert.equal(normalizeCustomMinutes(1), 1);
  assert.equal(normalizeCustomMinutes(10080), 10080);
  assert.equal(normalizeCustomMinutes(0), null);
  assert.equal(normalizeCustomMinutes(1.5), null);
  assert.equal(normalizeCustomMinutes(10081), null);
  assert.equal(reminderLabel({ kind: 'every', everyMinutes: 7, nextAt: afternoon.toISOString() }), 'Every 7 min');
  assert.equal(clampTimerDelay(-10), 0);
  assert.equal(clampTimerDelay(60_000), 60_000);
  assert.equal(clampTimerDelay(MAX_TIMER_MS + 50), MAX_TIMER_MS);
  const tomorrow = computeNextAt('tomorrow', afternoon);
  assert.equal(tomorrow.getFullYear(), 2026);
  assert.equal(tomorrow.getMonth(), 11);
  assert.equal(tomorrow.getDate(), 19);
  assert.equal(tomorrow.getHours(), 9);
  assert.equal(tomorrow.getMinutes(), 0);

  const morning = new Date(2026, 11, 18, 8, 15, 0);
  const stillTomorrow = computeNextAt('tomorrow', morning);
  assert.equal(stillTomorrow.getDate(), 19);
  assert.equal(stillTomorrow.getHours(), 9);

  const yearEnd = computeNextAt('tomorrow', new Date(2026, 11, 31, 22, 0, 0));
  assert.equal(yearEnd.getMonth(), 0);
  assert.equal(yearEnd.getDate(), 1);
  assert.equal(yearEnd.getHours(), 9);
});

test('picked local date and time become a one-off nextAt', () => {
  const from = new Date(2026, 11, 20, 15, 30, 0);
  const next = computeNextAt('date', from, null, { remindDate: '2026-12-24', remindTime: '14:45' });
  assert.equal(next.getFullYear(), 2026);
  assert.equal(next.getMonth(), 11);
  assert.equal(next.getDate(), 24);
  assert.equal(next.getHours(), 14);
  assert.equal(next.getMinutes(), 45);
  const reminder = buildReminder('date', from, null, { remindDate: '2026-12-24', remindTime: '09:00' });
  assert.equal(reminder.kind, 'once');
  assert.equal(reminder.everyMinutes, undefined);
  assert.equal(localDateValue(new Date(reminder.nextAt)), '2026-12-24');
  assert.equal(localTimeValue(new Date(reminder.nextAt)), '09:00');
  assert.equal(intervalIdOf(reminder, from), 'date');
  assert.equal(formatOnceLabel(reminder.nextAt, from), 'Dec 24');
  assert.equal(formatOnceLabel(next.toISOString(), from), 'Dec 24 14:45');
  const tomorrowMorning = buildReminder('tomorrow', from);
  assert.equal(intervalIdOf(tomorrowMorning, from), 'tomorrow');
  assert.equal(reminderLabel(tomorrowMorning, from), 'Tomorrow');
});

test('firing and snoozing keep the chosen interval and clear a one-shot', () => {
  const now = new Date('2026-12-18T18:00:00.000Z');
  const repeating = note({
    reminder: { kind: 'every', everyMinutes: 60, nextAt: '2026-12-18T17:00:00.000Z' },
    snoozedUntil: '2026-12-18T17:30:00.000Z',
  });
  const advanced = advanceReminder(repeating, now);
  assert.equal(advanced.reminder?.everyMinutes, 60);
  assert.equal(advanced.reminder?.nextAt, new Date(now.getTime() + 60 * 60_000).toISOString());
  assert.equal(advanced.snoozedUntil, null);

  const snoozed = snoozeReminder(repeating, 30, now);
  assert.equal(snoozed.reminder?.everyMinutes, 60);
  assert.equal(snoozed.reminder?.nextAt, new Date(now.getTime() + 30 * 60_000).toISOString());
  assert.equal(snoozed.snoozedUntil, snoozed.reminder?.nextAt);
  assert.equal(reminderLabel(snoozed.reminder), 'Every 1 hour');

  const once = note({ reminder: { kind: 'once', nextAt: '2026-12-18T17:00:00.000Z' } });
  assert.equal(advanceReminder(once, now).reminder, null);
  assert.deepEqual(
    dueNotes(
      [
        repeating,
        note({ id: 'done', completedAt: now.toISOString() }),
        note({ id: 'later', reminder: { kind: 'every', everyMinutes: 30, nextAt: '2026-12-19T17:00:00.000Z' } }),
      ],
      now,
    ).map((item) => item.id),
    ['n1'],
  );
});

test('toasts quote note text, bundle overflow, and drop previews when asked', () => {
  const stripe = note({
    id: 'stripe',
    text: 'Check Stripe webhook retry timeout on 504s',
    priority: 'high',
    tag: 'Billing',
    reminder: { kind: 'every', everyMinutes: 60, nextAt: '2026-12-18T17:00:00.000Z' },
  });
  const ravi = note({
    id: 'ravi',
    text: 'Ask Ravi if staging Redis TTL changed',
    priority: 'medium',
    tag: 'API',
    scope: 'feat/auth-flow',
    reminder: { kind: 'every', everyMinutes: 60, nextAt: '2026-12-18T17:00:00.000Z' },
  });
  const extra = note({
    id: 'extra',
    text: 'Double-check error toast copy on login',
    priority: 'none',
    reminder: { kind: 'every', everyMinutes: 60, nextAt: '2026-12-18T17:00:00.000Z' },
  });
  const single = bundleNotes([ravi], { trigger: 'schedule', showNoteText: true });
  assert.equal(single.title, 'PingNotes · 🟠 Med');
  assert.deepEqual(single.lines, ['Ask Ravi if staging Redis TTL changed — feat/auth-flow · API']);
  assert.equal(single.overflow, null);
  assert.deepEqual(single.actions.map((action) => ACTION_LABEL[action]), ['Mark Done', 'Snooze 30m', 'Open', 'Close']);

  const multi = bundleNotes([extra, stripe, ravi], { trigger: 'schedule', showNoteText: true });
  assert.equal(multi.title, 'PingNotes');
  assert.equal(multi.lines.length, 2);
  assert.match(multi.lines[0] ?? '', /🔴 High · Check Stripe webhook retry timeout on 504s \(feat\/auth-flow\)/);
  assert.match(multi.lines[1] ?? '', /🟠 Med · Ask Ravi if staging Redis TTL changed/);
  assert.equal(multi.overflow, '+ 1 more note · Turn off previews in Settings');
  assert.deepEqual(multi.actions.map((action) => ACTION_LABEL[action]), ['Open Notes', 'Snooze 30m', 'Close']);
  assert.match(toastDetail(multi) ?? '', /more note/);
  assert.equal(toastMessage(single), 'PingNotes · 🟠 Med — Ask Ravi if staging Redis TTL changed — feat/auth-flow · API');
  assert.equal(bundleNotes([stripe], { trigger: 'schedule', showNoteText: true }).title, 'PingNotes · 🔴 High');
  assert.equal(
    bundleNotes([note({ id: 'low', priority: 'low', text: 'Low preview' })], { trigger: 'schedule', showNoteText: true }).title,
    'PingNotes · 🔵 Low',
  );
  assert.equal(toastMessage(single).includes('\n'), false);

  const twoExtra = bundleNotes([stripe, ravi, extra, note({ id: 'four', priority: 'low' })], {
    trigger: 'schedule',
    showNoteText: true,
  });
  assert.equal(twoExtra.overflow, '+ 2 more notes · Turn off previews in Settings');

  const hidden = bundleNotes([stripe, ravi, extra], { trigger: 'schedule', showNoteText: false });
  assert.deepEqual(hidden.lines, []);
  assert.equal(hidden.overflow, null);
  assert.equal(hidden.title, 'PingNotes');
  assert.equal(toastDetail(hidden), undefined);

  const mixed = bundleNotes(
    [stripe, note({ id: 'tomorrow', reminder: { kind: 'once', nextAt: '2026-12-19T17:00:00.000Z' }, priority: 'low' })],
    { trigger: 'schedule', showNoteText: true },
  );
  assert.equal(mixed.title, 'PingNotes');

  const plain = bundleNotes([note({ reminder: null, text: 'No reminder here' })], {
    trigger: 'branch',
    showNoteText: true,
  });
  assert.deepEqual(plain.actions, ['markDone', 'open', 'close']);
});

test('scheduled, workspace, and branch reminders do not duplicate the same note', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    let now = new Date('2026-12-18T18:00:00.000Z');
    let id = 0;
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => `note-${++id}`,
    });
    await store.load();
    await store.create(sample({ text: 'Check Stripe webhook retry timeout on 504s', priority: 'high', remind: true, interval: '1h' }));
    await store.create(sample({ text: 'Ask Ravi if staging Redis TTL changed', priority: 'medium', tag: 'API', remind: true, interval: '1h' }));
    await store.create(sample({ text: 'Kept on another branch', scope: 'fix/cart-totals', remind: true, interval: '1h' }));
    now = new Date('2026-12-18T19:30:00.000Z');

    const shown: string[] = [];
    let nextAction: 'snooze30' | 'markDone' | undefined;
    const host = fakeHost(store, () => now, (model) => {
      shown.push(model.title);
      const action = nextAction;
      nextAction = undefined;
      return action;
    });
    const controller = new ReminderController(host);

    await controller.onWorkspaceOpen();
    assert.equal(shown.length, 3);
    assert.deepEqual(new Set(shown), new Set(['PingNotes · 🔴 High', 'PingNotes · 🟠 Med', 'PingNotes']));
    await controller.onWorkspaceOpen();
    await controller.tick();
    assert.equal(shown.length, 3);

    await controller.onBranchObserved('feat/auth-flow');
    const beforeSwitch = store.notes().map((item) => item.scope);
    await controller.onBranchObserved('fix/cart-totals');
    assert.equal(shown.length, 4);
    assert.deepEqual(store.notes().map((item) => item.scope), beforeSwitch);

    const branchToastAt = now.getTime();
    now = new Date(branchToastAt + 30_000);
    await controller.onBranchObserved('main');
    await controller.onBranchObserved('fix/cart-totals');
    assert.equal(shown.length, 4);

    now = new Date(branchToastAt + 91_000);
    await controller.onBranchObserved('feat/auth-flow');
    assert.equal(shown.length, 6);
    await controller.onBranchObserved(UNCLASSIFIED);
    assert.equal(shown.length, 6);

    host.configValue = { ...DEFAULT_CONFIG, remindersEnabled: false };
    now = new Date('2026-12-18T21:00:00.000Z');
    await controller.tick();
    assert.equal(shown.length, 6);

    host.configValue = { ...DEFAULT_CONFIG, showNoteText: false };
    await controller.tick();
    assert.match(shown.at(-1) ?? '', /^PingNotes/);
    assert.equal(host.lastModel?.lines.length, 0);
    assert.equal(shown.length, 9);

    nextAction = 'snooze30';
    now = new Date('2026-12-18T22:00:01.000Z');
    await controller.tick();
    const snoozed = store.openNotes().find((item) => item.snoozedUntil);
    assert.equal(snoozed?.reminder?.everyMinutes, 60);
    assert.equal(snoozed?.snoozedUntil, new Date(now.getTime() + 30 * 60_000).toISOString());

    nextAction = 'markDone';
    now = new Date(Date.parse(snoozed?.snoozedUntil ?? now.toISOString()) + 1000);
    await controller.tick();
    assert.ok(store.notes().some((item) => item.completedAt));
  } finally {
    await cleanup();
  }
});

test('resolving HEAD during startup is not a branch switch', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const now = new Date('2026-12-18T19:30:00.000Z');
    const store = new NoteStore(path.join(dir, 'notes.json'), { now: () => now, newId: () => 'startup-note' });
    await store.load();
    await store.create(sample({ remind: true, interval: '1h' }));
    let toasts = 0;
    const controller = new ReminderController({
      now: () => now,
      config: () => ({ ...DEFAULT_CONFIG }),
      openNotes: () => store.openNotes(),
      advanceDue: (ids, at) => store.advanceDue(ids, at),
      snooze: (ids, minutes, at) => store.snooze(ids, minutes, at),
      complete: async (id) => {
        await store.complete(id);
      },
      showToast: async () => {
        toasts += 1;
        return undefined;
      },
      focusNotes() {
        return undefined;
      },
      openNote() {
        return undefined;
      },
    });
    await controller.onBranchObserved(UNCLASSIFIED);
    await controller.onBranchObserved('feat/auth-flow');
    assert.equal(toasts, 0);
    await controller.onBranchObserved('fix/cart-totals');
    await controller.onBranchObserved('feat/auth-flow');
    assert.equal(toasts, 1);
  } finally {
    await cleanup();
  }
});

test('bundled toast grouping policy presents multiple notes in one toast and respects dispose', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    let now = new Date('2026-12-18T18:00:00.000Z');
    let id = 0;
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => `bundle-${++id}`,
    });
    await store.load();
    await store.create(sample({ text: 'First bundled note', priority: 'high' }));
    await store.create(sample({ text: 'Second bundled note', priority: 'medium' }));
    now = new Date('2026-12-18T19:30:00.000Z');

    const shown: Array<{ noteIds: string[] }> = [];
    let releaseToast: (() => void) | undefined;
    const controller = new ReminderController(
      {
        now: () => now,
        config: () => ({ ...DEFAULT_CONFIG }),
        openNotes: () => store.openNotes(),
        advanceDue: (ids, at) => store.advanceDue(ids, at),
        snooze: (ids, minutes, at) => store.snooze(ids, minutes, at),
        complete: async (noteId) => {
          await store.complete(noteId);
        },
        showToast: async (model) => {
          shown.push({ noteIds: model.noteIds });
          await new Promise<void>((resolve) => {
            releaseToast = resolve;
          });
          return undefined;
        },
        focusNotes() {
          return undefined;
        },
        openNote() {
          return undefined;
        },
      },
      { toastGrouping: 'bundled' },
    );

    const pending = controller.onWorkspaceOpen();
    for (let i = 0; i < 50 && !releaseToast; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    assert.equal(shown.length, 1);
    assert.equal(shown[0]?.noteIds.length, 2);

    // Disposing while a toast is open prevents post-close ticks from firing again.
    now = new Date('2026-12-18T21:00:00.000Z');
    controller.dispose();
    releaseToast?.();
    await pending;
    assert.equal(shown.length, 1);
  } finally {
    await cleanup();
  }
});

test('settings fall back when a value is missing or unknown', () => {
  assert.deepEqual(readConfig(() => undefined), DEFAULT_CONFIG);
  const custom = readConfig((section) => {
    if (section === 'pingnotes.reminders') {
      return { enabled: false, showNoteText: false, defaultInterval: 'tomorrow', onBranchSwitch: false, onWorkspaceOpen: false };
    }
    if (section === 'pingnotes.statusBar') {
      return { showHighPriorityAccent: false };
    }
    return undefined;
  });
  assert.equal(custom.remindersEnabled, false);
  assert.equal(custom.defaultInterval, 'tomorrow');
  assert.equal(custom.highPriorityAccent, false);
  assert.equal(custom.reminderSound, true);
  assert.equal(readConfig(() => ({ sound: false })).reminderSound, false);
  assert.equal(readConfig(() => ({ defaultInterval: 'weekly' })).defaultInterval, '30min');
  assert.equal(readConfig(() => ({ defaultInterval: '1min' })).defaultInterval, '1min');
  assert.equal(readConfig(() => ({ defaultInterval: 'custom', customMinutes: 12 })).customMinutes, 12);
  assert.equal(readConfig(() => ({ customMinutes: 0 })).customMinutes, 10);
});

function note(overrides: Partial<Note>): Note {
  return {
    id: 'n1',
    text: 'Check Stripe webhook retry timeout on 504s',
    scope: 'feat/auth-flow',
    priority: 'none',
    reminder: { kind: 'every', everyMinutes: 30, nextAt: '2026-12-18T17:00:00.000Z' },
    createdAt: '2026-12-18T17:00:00.000Z',
    updatedAt: '2026-12-18T17:00:00.000Z',
    completedAt: null,
    snoozedUntil: null,
    ...overrides,
  };
}

function sample(overrides: Partial<NoteInput> = {}): NoteInput {
  return input({ remind: true, interval: '1h', ...overrides });
}

function fakeHost(
  store: NoteStore,
  now: () => Date,
  onToast: (model: ReturnType<typeof bundleNotes>) => 'snooze30' | 'markDone' | undefined,
): ReminderHost & { configValue: PingNotesConfig; lastModel?: ReturnType<typeof bundleNotes> } {
  const host = {
    configValue: { ...DEFAULT_CONFIG },
    lastModel: undefined as ReturnType<typeof bundleNotes> | undefined,
    now,
    config: () => host.configValue,
    openNotes: () => store.openNotes(),
    advanceDue: (ids: readonly string[], at: Date) => store.advanceDue(ids, at),
    snooze: (ids: readonly string[], minutes: number, at: Date) => store.snooze(ids, minutes, at),
    complete: async (id: string) => {
      await store.complete(id);
    },
    showToast: async (model: ReturnType<typeof bundleNotes>) => {
      host.lastModel = model;
      return onToast(model);
    },
    focusNotes() {
      return undefined;
    },
    openNote() {
      return undefined;
    },
  };
  return host;
}
