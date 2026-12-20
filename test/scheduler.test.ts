import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { DEFAULT_CONFIG } from '../src/config';
import { ReminderService, type ReminderTimers } from '../src/reminders/service';
import { nextReminderAt } from '../src/reminders/delay';
import { localDateValue, localTimeValue } from '../src/reminders/interval';
import { NoteStore } from '../src/store/note-store';
import { input, tempDir } from './helpers';

test('creating a 1 minute reminder arms a timer and fires the notification', async () => {
  await assertReminderFires('1min', 1);
});

test('creating 5 and 15 minute reminders schedule the matching delay', async () => {
  await assertScheduledDelay('5min', 5);
  await assertScheduledDelay('15min', 15);
});

test('a custom minute reminder persists, schedules, and fires', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => 'custom-note',
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices);
    const created = await store.create(
      input({ text: 'Ping the custom reminder', remind: true, interval: 'custom', customMinutes: 7 }),
    );
    assert.equal(created.reminder?.everyMinutes, 7);
    assert.equal(created.reminder?.nextAt, new Date(clock.now().getTime() + 7 * 60_000).toISOString());
    await clock.settle();
    assert.deepEqual(clock.pendingTimeoutDelays(), [7 * 60_000]);

    const reloaded = new NoteStore(path.join(dir, 'notes.json'));
    await reloaded.load();
    assert.equal(reloaded.get('custom-note')?.reminder?.everyMinutes, 7);

    await clock.advance(7 * 60_000);
    await waitFor(() => notices.length === 1);
    assert.match(notices[0] ?? '', /PingNotes/);
    assert.match(notices[0] ?? '', /Ping the custom reminder/);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('updating a note reschedules the reminder timer', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => 'edit-note',
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices);
    await store.create(input({ remind: true, interval: '15min' }));
    await clock.settle();
    assert.deepEqual(clock.pendingTimeoutDelays(), [15 * 60_000]);

    await store.update('edit-note', input({ remind: true, interval: '1min' }));
    await clock.settle();
    assert.deepEqual(clock.pendingTimeoutDelays(), [1 * 60_000]);
    assert.equal(nextReminderAt(store.openNotes()), clock.now().getTime() + 60_000);

    await clock.advance(60_000);
    await waitFor(() => notices.length === 1);
    assert.match(notices[0] ?? '', /Check Stripe webhook retry timeout on 504s/);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('two 1 minute notes both fire and then repeat on later cycles', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    let id = 0;
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => `repeat-${++id}`,
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices);
    await store.create(input({ text: 'This is a test note', scope: 'feat/mindpin-v1', priority: 'low', tag: 'Mind pin', remind: true, interval: '1min' }));
    await clock.advance(2_000);
    await store.create(input({ text: 'This is another test note', scope: 'unclassified', priority: 'medium', tag: 'Unclassified tag', remind: true, interval: '1min' }));
    await clock.settle();

    await clock.advance(60_000);
    await waitFor(() => notices.length === 2);
    assert.match(notices[0] ?? '', /PingNotes · 🔵 Low — This is a test note/);
    assert.match(notices[1] ?? '', /PingNotes · 🟠 Med — This is another test note/);

    await clock.advance(60_000);
    await waitFor(() => notices.length === 4);
    assert.match(notices[2] ?? '', /This is a test note/);
    assert.match(notices[3] ?? '', /This is another test note/);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('an open toast does not block a different note, and the same note does not stack', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    let id = 0;
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => `open-${++id}`,
    });
    await store.load();
    const notices: string[] = [];
    const releases: Array<(value: string | undefined) => void> = [];
    const service = startService(store, clock, notices, () => new Promise((resolve) => {
      releases.push(resolve);
    }));
    await store.create(input({ text: 'First open toast', remind: true, interval: '1min' }));
    await clock.advance(2_000);
    await store.create(input({ text: 'Second open toast', scope: 'unclassified', remind: true, interval: '1min' }));

    await clock.advance(58_000);
    await waitFor(() => notices.length === 1);
    assert.equal(store.get('open-1')?.reminder?.nextAt, '2026-12-20T09:02:00.000Z');

    await clock.advance(2_000);
    await waitFor(() => notices.length === 2);
    assert.match(notices[1] ?? '', /Second open toast/);
    assert.equal(store.get('open-2')?.reminder?.nextAt, '2026-12-20T09:02:02.000Z');

    await clock.advance(60_000);
    await clock.settle();
    assert.equal(notices.length, 2);
    assert.equal(notices.filter((message) => message.includes('First open toast')).length, 1);

    releases[0]?.(undefined);
    await waitFor(() => notices.length === 3);
    assert.match(notices[2] ?? '', /First open toast/);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('Close and a dismissed toast leave the next interval unchanged', async () => {
  await assertDismissKeepsInterval(undefined);
  await assertDismissKeepsInterval('Close');
});

test('closing a one-off date reminder does not fire it again', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => 'date-note',
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices, async () => 'Close');
    const fireAt = new Date(clock.now().getTime() + 60 * 60_000);
    await store.create(input({
      text: 'Date reminder closes cleanly',
      remind: true,
      interval: 'date',
      remindDate: localDateValue(fireAt),
      remindTime: localTimeValue(fireAt),
    }));
    await clock.settle();
    assert.equal(store.get('date-note')?.reminder?.kind, 'once');
    await clock.advance(60 * 60_000);
    await waitFor(() => notices.length === 1);
    assert.match(notices[0] ?? '', /Date reminder closes cleanly/);
    assert.equal(store.get('date-note')?.reminder, null);
    await clock.advance(30 * 60_000);
    await clock.settle();
    assert.equal(notices.length, 1);
    assert.equal(service.pendingDelayMs, undefined);
    service.dispose();
  } finally {
    await cleanup();
  }
});

test('custom minutes outside 1 to 10080 are rejected', async () => {
  const { dir, cleanup } = await tempDir();
  try {
    const store = new NoteStore(path.join(dir, 'notes.json'));
    await store.load();
    await assert.rejects(() => store.create(input({ remind: true, interval: 'custom', customMinutes: 0 })));
    await assert.rejects(() => store.create(input({ remind: true, interval: 'custom', customMinutes: 10081 })));
    await assert.rejects(() => store.create(input({ remind: true, interval: 'custom', customMinutes: 2.5 })));
    assert.equal(store.notes().length, 0);
  } finally {
    await cleanup();
  }
});

async function assertReminderFires(interval: '1min' | '5min' | '15min', minutes: number): Promise<void> {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => `${interval}-note`,
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices);
    await store.create(input({ text: `Remind me in ${minutes} min`, remind: true, interval }));
    await clock.settle();
    assert.equal(service.pendingDelayMs, minutes * 60_000);
    await clock.advance(minutes * 60_000 - 1);
    await clock.settle();
    assert.equal(notices.length, 0);
    await clock.advance(1);
    await waitFor(() => notices.length === 1);
    assert.match(notices[0] ?? '', new RegExp(`Remind me in ${minutes} min`));
    service.dispose();
  } finally {
    await cleanup();
  }
}

async function assertScheduledDelay(interval: '5min' | '15min', minutes: number): Promise<void> {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => `${interval}-delay`,
    });
    await store.load();
    const service = startService(store, clock, []);
    await store.create(input({ remind: true, interval }));
    await clock.settle();
    assert.equal(service.pendingDelayMs, minutes * 60_000);
    service.dispose();
  } finally {
    await cleanup();
  }
}

function startService(
  store: NoteStore,
  clock: FakeClock,
  notices: string[],
  notify?: (message: string) => Promise<string | undefined>,
): ReminderService {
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
      now: () => clock.now(),
      timers: clock.timers,
      notify: async (message) => {
        notices.push(message);
        if (notify) {
          return notify(message);
        }
        return undefined;
      },
    },
  );
  service.start();
  return service;
}

async function assertDismissKeepsInterval(choice: string | undefined): Promise<void> {
  const { dir, cleanup } = await tempDir();
  try {
    const clock = new FakeClock(new Date('2026-12-20T09:00:00.000Z'));
    const store = new NoteStore(path.join(dir, 'notes.json'), {
      now: () => clock.now(),
      newId: () => 'dismiss-note',
    });
    await store.load();
    const notices: string[] = [];
    const service = startService(store, clock, notices, async () => choice);
    await store.create(input({ text: 'Dismiss keeps the interval', remind: true, interval: '1min' }));
    await clock.advance(60_000);
    await waitFor(() => notices.length === 1);
    assert.equal(store.get('dismiss-note')?.reminder?.everyMinutes, 1);
    assert.equal(store.get('dismiss-note')?.snoozedUntil, null);
    assert.equal(
      store.get('dismiss-note')?.reminder?.nextAt,
      new Date(clock.now().getTime() + 60_000).toISOString(),
    );
    await clock.advance(60_000);
    await waitFor(() => notices.length === 2);
    service.dispose();
  } finally {
    await cleanup();
  }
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

class FakeClock {
  private seq = 1;
  private nowMs: number;
  private readonly timeouts = new Map<number, { at: number; delay: number; fn: () => void }>();
  private readonly intervals = new Map<number, { every: number; next: number; fn: () => void }>();
  readonly timers: ReminderTimers;

  constructor(start: Date) {
    this.nowMs = start.getTime();
    this.timers = {
      setTimeout: (handler, delayMs) => {
        const id = this.seq;
        this.seq += 1;
        this.timeouts.set(id, { at: this.nowMs + delayMs, delay: delayMs, fn: handler });
        return id;
      },
      clearTimeout: (id) => {
        this.timeouts.delete(id as number);
      },
      setInterval: (handler, delayMs) => {
        const id = this.seq;
        this.seq += 1;
        this.intervals.set(id, { every: delayMs, next: this.nowMs + delayMs, fn: handler });
        return id;
      },
      clearInterval: (id) => {
        this.intervals.delete(id as number);
      },
    };
  }

  now(): Date {
    return new Date(this.nowMs);
  }

  pendingTimeoutDelays(): number[] {
    return [...this.timeouts.values()].map((timer) => timer.delay).sort((a, b) => a - b);
  }

  async settle(): Promise<void> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  async advance(ms: number): Promise<void> {
    const target = this.nowMs + ms;
    while (true) {
      const next = this.nextEvent(target);
      if (!next) {
        break;
      }
      this.nowMs = next.at;
      next.fire();
      await this.settle();
    }
    this.nowMs = target;
    await this.settle();
  }

  private nextEvent(target: number): { at: number; fire: () => void } | undefined {
    let chosen: { at: number; fire: () => void } | undefined;
    for (const [id, timer] of this.timeouts) {
      if (timer.at <= target && (!chosen || timer.at < chosen.at)) {
        chosen = {
          at: timer.at,
          fire: () => {
            this.timeouts.delete(id);
            timer.fn();
          },
        };
      }
    }
    for (const timer of this.intervals.values()) {
      if (timer.next <= target && (!chosen || timer.next < chosen.at)) {
        chosen = {
          at: timer.next,
          fire: () => {
            timer.fn();
            timer.next += timer.every;
          },
        };
      }
    }
    return chosen;
  }
}
