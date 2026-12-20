import { REMINDER_SAFETY_POLL_MS } from '../constants';
import type { MindPinConfig } from '../config';
import type { NoteStore } from '../store/note-store';
import { ACTION_LABEL, actionFromLabel, toastMessage, type ToastModel } from './bundle';
import { ReminderController } from './controller';
import { clampTimerDelay, nextReminderAt } from './delay';

export interface ReminderTimers {
  setTimeout(handler: () => void, delayMs: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(handler: () => void, delayMs: number): unknown;
  clearInterval(id: unknown): void;
}

export interface ReminderServiceOptions {
  now?: () => Date;
  timers?: ReminderTimers;
  notify?: (message: string, actions: readonly string[]) => Promise<string | undefined>;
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
  private scheduledDelayMs: number | undefined;
  private readonly controller: ReminderController;
  private readonly timers: ReminderTimers;
  private readonly now: () => Date;
  private readonly notify: (message: string, actions: readonly string[]) => Promise<string | undefined>;

  constructor(
    private readonly store: NoteStore,
    private readonly config: () => MindPinConfig,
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

  start(): void {
    this.stopWatching?.();
    this.stopWatching = this.store.onDidChange(() => this.arm());
    void this.controller.onWorkspaceOpen().finally(() => this.arm());
    this.clearSafety();
    this.safety = this.timers.setInterval(() => {
      if (this.controller.toastOpen) {
        return;
      }
      void this.controller.tick().finally(() => this.arm());
    }, REMINDER_SAFETY_POLL_MS);
    this.arm();
  }

  refresh(): void {
    this.arm();
  }

  branchChanged(scope: string): void {
    void this.controller.onBranchObserved(scope);
  }

  dispose(): void {
    this.stopWatching?.();
    this.stopWatching = undefined;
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
    // A due note waiting on an open toast must not spin a zero-delay timer.
    // Closing, dismissing, or choosing Close drains the queue and rearms.
    if (delayMs === 0 && this.controller.toastOpen) {
      this.scheduledDelayMs = undefined;
      return;
    }
    this.scheduledDelayMs = delayMs;
    this.timeout = this.timers.setTimeout(() => {
      this.timeout = undefined;
      this.scheduledDelayMs = undefined;
      void this.controller.tick().finally(() => this.arm());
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

  private async showToast(model: ToastModel): Promise<ReturnType<typeof actionFromLabel>> {
    const labels = model.actions.map((action) => ACTION_LABEL[action]);
    const choice = await this.notify(toastMessage(model), labels);
    return actionFromLabel(choice);
  }
}
