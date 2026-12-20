import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import { DEFAULT_CONFIG } from '../src/config';
import { bundleNotes } from '../src/reminders/bundle';
import { ReminderService } from '../src/reminders/service';
import { toastNotifyOptions, toastSeverityForPriority } from '../src/reminders/severity';
import {
  escapePowerShellSingleQuoted,
  playerCommands,
  ReminderSound,
  type ReminderSoundOptions,
} from '../src/reminders/sound';
import { NoteStore } from '../src/store/note-store';
import type { Note, Priority } from '../src/types';
import { dueReminderBackground, dueStatusBarPresentation } from '../src/views/status-text';
import { input, tempDir } from './helpers';

test('priority maps to a non-modal toast severity', () => {
  assert.equal(toastSeverityForPriority('high'), 'error');
  assert.equal(toastSeverityForPriority('medium'), 'warning');
  assert.equal(toastSeverityForPriority('low'), 'info');
  assert.equal(toastSeverityForPriority('none'), 'info');
  assert.equal(toastSeverityForPriority(undefined), 'info');

  for (const priority of ['high', 'medium', 'low', 'none', undefined] as const) {
    const options = toastNotifyOptions(priority);
    assert.equal(options.modal, false);
    assert.notEqual(options.modal, true);
  }
  assert.deepEqual(toastNotifyOptions('high'), { severity: 'error', modal: false });
  assert.deepEqual(toastNotifyOptions('medium'), { severity: 'warning', modal: false });
  assert.deepEqual(toastNotifyOptions('low'), { severity: 'info', modal: false });
  assert.deepEqual(toastNotifyOptions('none'), { severity: 'info', modal: false });
});

test('due reminder toasts keep colored titles and route notify by priority', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const now = new Date('2026-12-20T10:00:00.000Z');
    let id = 0;
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => now,
      newId: () => `alert-${++id}`,
    });
    await store.load();
    await store.create(input({ text: 'High due note', priority: 'high', remind: true, interval: '1h' }));
    await store.create(input({ text: 'Medium due note', priority: 'medium', remind: true, interval: '1h' }));
    await store.create(input({ text: 'Low due note', priority: 'low', remind: true, interval: '1h' }));
    await store.create(input({ text: 'Plain due note', priority: 'none', remind: true, interval: '1h' }));

    const later = new Date(now.getTime() + 2 * 60 * 60_000);
    const calls: Array<{ message: string; actions: readonly string[]; severity: string; modal: boolean }> = [];
    const releases: Array<(value: string | undefined) => void> = [];
    const service = new ReminderService(
      store,
      () => ({ ...DEFAULT_CONFIG, onWorkspaceOpen: false }),
      {
        openNote() {
          return undefined;
        },
        focusNotes() {
          return undefined;
        },
      },
      {
        now: () => later,
        timers: idleTimers(),
        notify: async (message, actions, options) => {
          calls.push({ message, actions, severity: options.severity, modal: options.modal });
          return new Promise((resolve) => {
            releases.push(resolve);
          });
        },
      },
    );

    service.start();
    await waitFor(() => calls.length === 4);
    const byText = Object.fromEntries(calls.map((call) => [call.message, call]));
    assert.equal(byText['PingNotes · 🔴 High — High due note — feat/auth-flow']?.severity, 'error');
    assert.equal(byText['PingNotes · 🟠 Med — Medium due note — feat/auth-flow']?.severity, 'warning');
    assert.equal(byText['PingNotes · 🔵 Low — Low due note — feat/auth-flow']?.severity, 'info');
    assert.equal(byText['PingNotes — Plain due note — feat/auth-flow']?.severity, 'info');
    for (const call of calls) {
      assert.equal(call.modal, false);
      assert.deepEqual(call.actions, ['Mark Done', 'Snooze 30m', 'Open', 'Close']);
    }

    const due = service.dueAlertNotes();
    assert.equal(due.length, 4);
    const presentation = dueStatusBarPresentation(due);
    assert.equal(presentation?.text, '$(bell-dot) 4 PingNotes due');
    assert.equal(presentation?.background, 'statusBarItem.errorBackground');
    assert.equal(dueReminderBackground(due.map((note) => note.priority)), 'statusBarItem.errorBackground');

    for (const release of releases) {
      release('Close');
    }
    await waitFor(() => service.dueAlertNotes().length === 0);
    assert.equal(dueReminderBackground(service.dueAlertNotes().map((note) => note.priority)), undefined);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('status bar due state stays in sync after snooze, complete, and close', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const createdAt = new Date('2026-12-20T10:00:00.000Z');
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => createdAt,
      newId: () => 'sync-note',
    });
    await store.load();
    await store.create(input({ text: 'Keep the pill in sync', priority: 'medium', remind: true, interval: '1h' }));
    const dueAt = new Date(createdAt.getTime() + 60 * 60_000);
    let release: ((value: string | undefined) => void) | undefined;
    const service = new ReminderService(
      store,
      () => ({ ...DEFAULT_CONFIG, onWorkspaceOpen: false }),
      {
        openNote() {
          return undefined;
        },
        focusNotes() {
          return undefined;
        },
      },
      {
        now: () => dueAt,
        timers: idleTimers(),
        notify: async () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      },
    );

    service.start();
    await waitFor(() => release !== undefined);
    assert.equal(service.dueAlertNotes().length, 1);
    assert.equal(dueStatusBarPresentation(service.dueAlertNotes())?.background, 'statusBarItem.warningBackground');
    release?.(undefined);
    await waitFor(() => service.dueAlertNotes().length === 0);

    await store.snooze(['sync-note'], 30, dueAt);
    assert.equal(service.dueAlertNotes().length, 0);

    const again = new Date(dueAt.getTime() + 30 * 60_000);
    const serviceAgain = new ReminderService(
      store,
      () => ({ ...DEFAULT_CONFIG, onWorkspaceOpen: false }),
      {
        openNote() {
          return undefined;
        },
        focusNotes() {
          return undefined;
        },
      },
      {
        now: () => again,
        timers: idleTimers(),
        notify: async () => 'Mark Done',
      },
    );
    serviceAgain.start();
    await waitFor(() => store.get('sync-note')?.completedAt !== null);
    assert.equal(serviceAgain.dueAlertNotes().length, 0);
    service.dispose();
    serviceAgain.dispose();
  } finally {
    await cleanup();
  }
});

test('reminder sound respects the setting and coalesces overlapping fires', async () => {
  const plays: string[] = [];
  let enabled = true;
  const timers = new FakeDelay();
  const sound = new ReminderSound({
    wavPath: '/ext/media/reminder.wav',
    enabled: () => enabled,
    fileExists: () => true,
    coalesceMs: 20,
    schedule: timers.schedule,
    cancel: timers.cancel,
    spawnPlayer: (command, args) => {
      plays.push(`${command} ${args.join(' ')}`);
      return fakeChild();
    },
    platform: 'linux',
  });

  sound.play();
  sound.play();
  sound.play();
  assert.equal(plays.length, 0);
  timers.flush();
  assert.equal(plays.length, 1);
  assert.match(plays[0] ?? '', /^paplay /);

  enabled = false;
  sound.play();
  timers.flush();
  assert.equal(plays.length, 1);

  enabled = true;
  sound.play();
  timers.flush();
  assert.equal(plays.length, 2);
  sound.dispose();
});

test('sound player chooses a platform command and fails silently', () => {
  assert.deepEqual(playerCommands('darwin', '/tmp/reminder.wav'), [{ command: 'afplay', args: ['/tmp/reminder.wav'] }]);
  assert.deepEqual(playerCommands('linux', '/tmp/reminder.wav').map((item) => item.command), ['paplay', 'aplay']);
  const windows = playerCommands('win32', "C:\\Users\\O'Brien\\reminder.wav")[0];
  assert.equal(windows?.command, 'powershell');
  assert.deepEqual(windows?.args.slice(0, 5), ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command']);
  assert.match(windows?.args[5] ?? '', /System\.Media\.SoundPlayer 'C:\\Users\\O''Brien\\reminder.wav'/);
  assert.equal(escapePowerShellSingleQuoted("a'b"), "a''b");

  const spawnOptions: Array<{ platform: string; detached: boolean | undefined; windowsHide: boolean | undefined }> = [];
  for (const platform of ['win32', 'darwin', 'linux'] as const) {
    const timers = new FakeDelay();
    const sound = new ReminderSound({
      wavPath: '/ext/media/reminder.wav',
      enabled: () => true,
      fileExists: () => true,
      coalesceMs: 0,
      schedule: timers.schedule,
      cancel: timers.cancel,
      platform,
      spawnPlayer: (_command, _args, options) => {
        spawnOptions.push({ platform, detached: options.detached, windowsHide: options.windowsHide });
        return fakeChild();
      },
    });
    sound.play();
    timers.flush();
    sound.dispose();
  }
  assert.deepEqual(spawnOptions, [
    { platform: 'win32', detached: false, windowsHide: true },
    { platform: 'darwin', detached: true, windowsHide: true },
    { platform: 'linux', detached: true, windowsHide: true },
  ]);

  const sound = new ReminderSound({
    wavPath: '/missing/reminder.wav',
    enabled: () => true,
    fileExists: () => false,
    coalesceMs: 0,
    schedule: (handler) => {
      handler();
      return 1;
    },
    spawnPlayer: () => {
      throw new Error('should not spawn');
    },
  } satisfies ReminderSoundOptions);
  assert.doesNotThrow(() => sound.play());
});

test('bundled toast models keep the note priority used for severity', () => {
  const high = bundleNotes([sample('high')], { trigger: 'schedule', showNoteText: true });
  const medium = bundleNotes([sample('medium')], { trigger: 'schedule', showNoteText: true });
  const low = bundleNotes([sample('low')], { trigger: 'schedule', showNoteText: true });
  const none = bundleNotes([sample('none')], { trigger: 'schedule', showNoteText: true });
  assert.equal(high.priority, 'high');
  assert.equal(toastNotifyOptions(high.priority).severity, 'error');
  assert.equal(toastNotifyOptions(medium.priority).severity, 'warning');
  assert.equal(toastNotifyOptions(low.priority).severity, 'info');
  assert.equal(toastNotifyOptions(none.priority).severity, 'info');
  assert.equal(high.title, 'PingNotes · 🔴 High');
  assert.equal(medium.title, 'PingNotes · 🟠 Med');
  assert.equal(low.title, 'PingNotes · 🔵 Low');
  assert.equal(none.title, 'PingNotes');
});

function idleTimers() {
  return {
    setTimeout: () => 1,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined,
  };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(predicate(), true);
}

function sample(priority: Priority): Note {
  return {
    id: priority,
    text: `${priority} note`,
    scope: 'feat/auth-flow',
    priority,
    reminder: { kind: 'every', everyMinutes: 30, nextAt: '2026-12-18T17:00:00.000Z' },
    createdAt: '2026-12-18T17:00:00.000Z',
    updatedAt: '2026-12-18T17:00:00.000Z',
    completedAt: null,
    snoozedUntil: null,
  };
}

function fakeChild(): EventEmitter & { unref: () => void } {
  const child = new EventEmitter() as EventEmitter & { unref: () => void };
  child.unref = () => undefined;
  return child;
}

class FakeDelay {
  private handler: (() => void) | undefined;

  schedule = (handler: () => void): number => {
    this.handler = handler;
    return 1;
  };

  cancel = (): void => {
    this.handler = undefined;
  };

  flush(): void {
    const handler = this.handler;
    this.handler = undefined;
    handler?.();
  }
}
