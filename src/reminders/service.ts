import { REMINDER_SAFETY_POLL_MS } from '../constants';
import type { PingNotesConfig } from '../config';
import type { NoteStore } from '../store/note-store';
import type { Note } from '../types';
import { ACTION_LABEL, actionFromLabel, toastMessage, type ToastModel } from './bundle';
import { ReminderController } from './controller';
import { clampTimerDelay, nextReminderAt } from './delay';
import { dueNotes } from './schedule';
import { toastNotifyOptions, type ToastNotifyOptions } from './severity';

export interface ReminderTimers {
  setTimeout(handler: () => void, delayMs: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(handler: () => void, delayMs: number): unknown;
  clearInterval(id: unknown): void;
}

export interface ReminderServiceOptions {
  now?: () => Date;
  timers?: ReminderTimers;
  notify?: (message: string, actions: readonly string[], options: ToastNotifyOptions) => Promise<string | undefined>;
  playSound?: () => void;
}

const defaultTimers: ReminderTimers = {
  setTimeout: (handler, delayMs) => setTimeout(handler, delayMs),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (handler, delayMs) => setInterval(handler, delayMs),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

export class ReminderService {
  private timeout: unknown;
  private safety: unknown;
  private stopWatching: (() => void) | undefined;
  private stopWatchingController: (() => void) | undefined;
  private scheduledDelayMs: number | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly controller: ReminderController;
  private readonly timers: ReminderTimers;
  private readonly now: () => Date;
  private readonly notify: (
    message: string,
    actions: readonly string[],
    options: ToastNotifyOptions,
  ) => Promise<string | undefined>;
  private readonly playSound: () => void;

  constructor(
    private readonly store: NoteStore,
    private readonly config: () => PingNotesConfig,
    actions: { openNote(id: string): void; focusNotes(): void },
    options: ReminderServiceOptions = {},
  ) {
    this.timers = options.timers ?? defaultTimers;
    this.now = options.now ?? (() => new Date());
    this.notify =
      options.notify ??
      (async () => {
        return undefined;
      });
    this.playSound = options.playSound ?? (() => undefined);
    this.controller = new ReminderController({
      now: () => this.now(),
      config,
      openNotes: () => store.openNotes(),
      advanceDue: (ids, now) => store.advanceDue(ids, now),
      snooze: (ids, minutes, now) => store.snooze(ids, minutes, now),
      complete: async (id) => {
        await store.complete(id);
      },
      showToast: (model) => this.showToast(model),
      focusNotes: () => actions.focusNotes(),
      openNote: (id) => actions.openNote(id),
    });
  }

  /** Delay currently armed for the next reminder, in milliseconds. */
  get pendingDelayMs(): number | undefined {
    return this.scheduledDelayMs;
  }

  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Open notes whose reminder is due, plus notes whose due toast is still
   * waiting for Mark Done, Snooze, Open, or Close.
   */
  dueAlertNotes(): Note[] {
    const open = this.store.openNotes();
    const due = dueNotes(open, this.now());
    const awaiting = this.controller.awaitingDueIds();
    if (awaiting.size === 0) {
      return due;
    }
    const seen = new Set(due.map((note) => note.id));
    const extra = open.filter((note) => awaiting.has(note.id) && !seen.has(note.id));
    return extra.length === 0 ? due : [...due, ...extra];
  }

  start(): void {
    this.stopWatching?.();
    this.stopWatchingController?.();
    this.stopWatching = this.store.onDidChange(() => {
      this.arm();
      this.emitChange();
    });
    this.stopWatchingController = this.controller.onDidChange(() => this.emitChange());
    void this.controller.onWorkspaceOpen().finally(() => {
      this.arm();
      this.emitChange();
    });
    this.clearSafety();
    this.safety = this.timers.setInterval(() => {
      void this.controller.tick().finally(() => {
        this.arm();
        this.emitChange();
      });
    }, REMINDER_SAFETY_POLL_MS);
    this.arm();
    this.emitChange();
  }

  refresh(): void {
    this.arm();
    this.emitChange();
  }

  branchChanged(scope: string): void {
    void this.controller.onBranchObserved(scope);
  }

  dispose(): void {
    this.stopWatching?.();
    this.stopWatching = undefined;
    this.stopWatchingController?.();
    this.stopWatchingController = undefined;
    this.clearTimeout();
    this.clearSafety();
  }

  private arm(): void {
    this.clearTimeout();
    if (!this.config().remindersEnabled) {
      return;
    }
    const dueAt = nextReminderAt(this.store.openNotes());
    if (dueAt === undefined) {
      return;
    }
    const delayMs = clampTimerDelay(dueAt - this.now().getTime());
    // A note whose toast is still open must not spin a zero-delay timer.
    // Other due notes can still present, and Close or dismiss rearms the repeat.
    if (delayMs === 0 && !this.controller.hasPresentableDueNotes()) {
      this.scheduledDelayMs = undefined;
      return;
    }
    this.scheduledDelayMs = delayMs;
    this.timeout = this.timers.setTimeout(() => {
      this.timeout = undefined;
      this.scheduledDelayMs = undefined;
      void this.controller.tick().finally(() => {
        this.arm();
        this.emitChange();
      });
    }, delayMs);
  }

  private clearTimeout(): void {
    if (this.timeout !== undefined) {
      this.timers.clearTimeout(this.timeout);
      this.timeout = undefined;
    }
    this.scheduledDelayMs = undefined;
  }

  private clearSafety(): void {
    if (this.safety !== undefined) {
      this.timers.clearInterval(this.safety);
      this.safety = undefined;
    }
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async showToast(model: ToastModel): Promise<ReturnType<typeof actionFromLabel>> {
    const labels = model.actions.map((action) => ACTION_LABEL[action]);
    try {
      this.playSound();
    } catch {
      // Audio is optional and must not block the toast.
    }
    const choice = await this.notify(toastMessage(model), labels, toastNotifyOptions(model.priority));
    return actionFromLabel(choice);
  }
}
