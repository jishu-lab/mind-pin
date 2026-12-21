import { REMINDER_SAFETY_POLL_MS } from '../constants';
import type { PingNotesConfig } from '../config';
import type { Note } from '../types';
import { noopLogger, type Logger } from '../util/logger';
import { ACTION_LABEL, actionFromLabel, toastMessage, type ToastModel } from './bundle';
import { ReminderController, type ToastGroupingPolicy } from './controller';
import { clampTimerDelay, nextReminderAt } from './delay';
import { dueNotes } from './schedule';
import { toastNotifyOptions, type ToastNotifyOptions } from './severity';

export interface ReminderStorePort {
  openNotes(): Note[];
  advanceDue(ids: readonly string[], now?: Date): Promise<void>;
  snooze(ids: readonly string[], minutes: number, now?: Date): Promise<void>;
  complete(id: string): Promise<unknown>;
  onDidChange(listener: () => void): () => void;
}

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
  logger?: Logger;
  toastGrouping?: ToastGroupingPolicy;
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
  private scheduledDueAt: number | undefined;
  private lastDueSignature = '';
  private disposed = false;
  private readonly listeners = new Set<() => void>();
  private readonly controller: ReminderController;
  private readonly timers: ReminderTimers;
  private readonly now: () => Date;
  private readonly logger: Logger;
  private readonly notify: (
    message: string,
    actions: readonly string[],
    options: ToastNotifyOptions,
  ) => Promise<string | undefined>;
  private readonly playSound: () => void;

  constructor(
    private readonly store: ReminderStorePort,
    private readonly config: () => PingNotesConfig,
    actions: { openNote(id: string): void; focusNotes(): void },
    options: ReminderServiceOptions = {},
  ) {
    this.timers = options.timers ?? defaultTimers;
    this.now = options.now ?? (() => new Date());
    this.logger = options.logger ?? noopLogger;
    this.notify =
      options.notify ??
      (async () => {
        return undefined;
      });
    this.playSound = options.playSound ?? (() => undefined);
    this.controller = new ReminderController(
      {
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
      },
      { toastGrouping: options.toastGrouping },
    );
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
    if (this.disposed) {
      return;
    }
    this.stopWatching?.();
    this.stopWatchingController?.();
    this.stopWatching = this.store.onDidChange(() => {
      this.arm();
      this.emitChange(true);
    });
    this.stopWatchingController = this.controller.onDidChange(() => this.emitChange(true));
    this.runControllerTask('onWorkspaceOpen', () => this.controller.onWorkspaceOpen(), true);
    this.clearSafety();
    this.safety = this.timers.setInterval(() => {
      this.runControllerTask('safetyTick', () => this.controller.tick(), false);
    }, REMINDER_SAFETY_POLL_MS);
    this.arm();
    this.emitChange(true);
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    this.arm(true);
    this.emitChange(true);
  }

  branchChanged(scope: string): void {
    if (this.disposed) {
      return;
    }
    void this.controller.onBranchObserved(scope).catch((error) => {
      this.logger.error('Failed to handle branch reminder check', error);
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopWatching?.();
    this.stopWatching = undefined;
    this.stopWatchingController?.();
    this.stopWatchingController = undefined;
    this.controller.dispose();
    this.clearTimeout();
    this.clearSafety();
    this.listeners.clear();
  }

  private runControllerTask(label: string, task: () => Promise<void>, forceEmit: boolean): void {
    void task()
      .catch((error) => {
        this.logger.error(`ReminderService.${label} failed`, error);
      })
      .finally(() => {
        if (this.disposed) {
          return;
        }
        this.arm();
        this.emitChange(forceEmit);
      });
  }

  private arm(force = false): void {
    if (this.disposed) {
      return;
    }
    if (!this.config().remindersEnabled) {
      this.clearTimeout();
      return;
    }
    const dueAt = nextReminderAt(this.store.openNotes());
    if (dueAt === undefined) {
      this.clearTimeout();
      return;
    }
    const delayMs = clampTimerDelay(dueAt - this.now().getTime());
    // A note whose toast is still open must not spin a zero-delay timer.
    // Other due notes can still present, and Close or dismiss rearms the repeat.
    if (delayMs === 0 && !this.controller.hasPresentableDueNotes()) {
      this.clearTimeout();
      return;
    }
    if (!force && this.timeout !== undefined && this.scheduledDueAt === dueAt && delayMs > 0) {
      return;
    }
    this.clearTimeout();
    this.scheduledDelayMs = delayMs;
    this.scheduledDueAt = dueAt;
    this.timeout = this.timers.setTimeout(() => {
      this.timeout = undefined;
      this.scheduledDelayMs = undefined;
      this.scheduledDueAt = undefined;
      this.runControllerTask('timerTick', () => this.controller.tick(), true);
    }, delayMs);
  }

  private clearTimeout(): void {
    if (this.timeout !== undefined) {
      this.timers.clearTimeout(this.timeout);
      this.timeout = undefined;
    }
    this.scheduledDelayMs = undefined;
    this.scheduledDueAt = undefined;
  }

  private clearSafety(): void {
    if (this.safety !== undefined) {
      this.timers.clearInterval(this.safety);
      this.safety = undefined;
    }
  }

  private emitChange(force = false): void {
    if (this.disposed) {
      return;
    }
    const signature = this.dueAlertNotes()
      .map((note) => `${note.id}:${note.priority}`)
      .sort()
      .join('|');
    if (!force && signature === this.lastDueSignature) {
      return;
    }
    this.lastDueSignature = signature;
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
