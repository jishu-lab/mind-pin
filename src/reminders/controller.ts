import { BRANCH_TOAST_COOLDOWN_MS, UNCLASSIFIED } from '../constants';
import type { PingNotesConfig } from '../config';
import type { Note } from '../types';
import { NoteNotFoundError } from '../util/errors';
import { classifyBranchChange, shouldToastBranch } from '../git/branch';
import { bundleNotes, type ToastAction, type ToastModel, type ToastTrigger } from './bundle';
import { dueNotes, openNotesForScope } from './schedule';

export type ToastGroupingPolicy = 'per-note' | 'bundled';

export interface ReminderControllerOptions {
  toastGrouping?: ToastGroupingPolicy;
}

export interface ReminderHost {
  now(): Date;
  config(): PingNotesConfig;
  openNotes(): Note[];
  advanceDue(ids: readonly string[], now: Date): Promise<void>;
  snooze(ids: readonly string[], minutes: number, now: Date): Promise<void>;
  complete(id: string): Promise<void>;
  showToast(model: ToastModel): Promise<ToastAction | undefined>;
  focusNotes(): void;
  openNote(id: string): void;
}

/**
 * Decides when a toast is allowed on screen.
 * Depending on `toastGrouping`, notes are presented either individually (`per-note`)
 * or grouped into a single bundled toast (`bundled`). A note that already has an open
 * toast is not shown again until that toast closes.
 * Scheduled reminders advance as soon as the toast is shown so a later tick
 * cannot stack a second copy of the same note.
 */
export class ReminderController {
  private readonly activeNotes = new Set<string>();
  private readonly awaitingDue = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly toastGrouping: ToastGroupingPolicy;
  private branchReady = false;
  private branch = UNCLASSIFIED;
  private readonly lastBranchToast = new Map<string, number>();
  private workspaceShown = false;
  private disposed = false;
  private readonly startedAt: number;

  constructor(
    private readonly host: ReminderHost,
    options: ReminderControllerOptions = {},
  ) {
    this.startedAt = host.now().getTime();
    this.toastGrouping = options.toastGrouping ?? 'per-note';
  }

  get toastOpen(): boolean {
    return this.activeNotes.size > 0;
  }

  /** Note ids whose due reminder toast is still waiting for an action. */
  awaitingDueIds(): ReadonlySet<string> {
    return this.awaitingDue;
  }

  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  hasPresentableDueNotes(): boolean {
    if (this.disposed || !this.host.config().remindersEnabled) {
      return false;
    }
    return dueNotes(this.host.openNotes(), this.host.now()).some((note) => !this.activeNotes.has(note.id));
  }

  async onWorkspaceOpen(): Promise<void> {
    if (this.disposed || this.workspaceShown) {
      return;
    }
    this.workspaceShown = true;
    const config = this.host.config();
    if (!config.remindersEnabled) {
      return;
    }
    if (!config.onWorkspaceOpen) {
      await this.tick();
      return;
    }
    const notes = this.host.openNotes();
    if (notes.length === 0) {
      await this.tick();
      return;
    }
    await this.presentNotes('workspace', notes);
  }

  onBranchObserved(next: string): Promise<void> {
    if (this.disposed) {
      return Promise.resolve();
    }
    const change = classifyBranchChange(this.branchReady, this.branch, next);
    this.branchReady = change.initialized;
    const previous = this.branch;
    this.branch = change.next;
    // Git often reports "no branch" and then the real HEAD a moment later.
    // That resolution is not a checkout, so it should not raise a toast.
    const settling = previous === UNCLASSIFIED && this.host.now().getTime() - this.startedAt < 2000;
    if (change.switched && settling) {
      return Promise.resolve();
    }
    return this.maybeBranchToast(change.switched, change.next);
  }

  async tick(): Promise<void> {
    if (this.disposed) {
      return;
    }
    const config = this.host.config();
    if (!config.remindersEnabled) {
      return;
    }
    const due = dueNotes(this.host.openNotes(), this.host.now()).filter((note) => !this.activeNotes.has(note.id));
    if (due.length === 0) {
      return;
    }
    await this.presentNotes('schedule', due);
  }

  private async maybeBranchToast(switched: boolean, branch: string): Promise<void> {
    const config = this.host.config();
    if (this.disposed || !config.remindersEnabled || !config.onBranchSwitch) {
      return;
    }
    const notes = openNotesForScope(this.host.openNotes(), branch);
    const now = this.host.now().getTime();
    if (
      !shouldToastBranch({
        switched,
        openCount: notes.length,
        lastToastAt: this.lastBranchToast.get(branch),
        now,
      })
    ) {
      return;
    }
    this.lastBranchToast.set(branch, now);
    await this.presentNotes('branch', notes);
  }

  private async presentNotes(trigger: ToastTrigger, notes: readonly Note[]): Promise<void> {
    const pending = notes.filter((note) => !this.activeNotes.has(note.id));
    if (pending.length === 0 || this.disposed) {
      return;
    }
    if (this.toastGrouping === 'bundled' && pending.length > 1) {
      await this.presentGroup(trigger, pending);
      return;
    }
    await Promise.all(pending.map((note) => this.presentGroup(trigger, [note])));
  }

  private async presentGroup(trigger: ToastTrigger, notes: readonly Note[]): Promise<void> {
    const claimed = notes.filter((note) => !this.activeNotes.has(note.id));
    if (claimed.length === 0 || this.disposed) {
      return;
    }
    for (const note of claimed) {
      this.activeNotes.add(note.id);
    }
    try {
      const now = this.host.now();
      const config = this.host.config();
      const model = bundleNotes(claimed, { trigger, showNoteText: config.showNoteText });
      const dueIds = dueNotes(claimed, now).map((note) => note.id);
      if (dueIds.length > 0) {
        for (const id of dueIds) {
          this.awaitingDue.add(id);
        }
        this.emitChange();
        await this.host.advanceDue(dueIds, now);
      }
      if (this.disposed) {
        return;
      }
      const action = await this.host.showToast(model);
      if (this.disposed) {
        return;
      }
      await this.handleAction(action, model, this.host.now());
    } finally {
      for (const note of claimed) {
        this.activeNotes.delete(note.id);
        this.awaitingDue.delete(note.id);
      }
      if (!this.disposed) {
        this.emitChange();
        await this.tick();
      }
    }
  }

  private emitChange(): void {
    if (this.disposed) {
      return;
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async handleAction(action: ToastAction | undefined, model: ToastModel, now: Date): Promise<void> {
    if (!action) {
      return;
    }
    if (action === 'openNotes') {
      this.host.focusNotes();
      return;
    }
    if (action === 'open') {
      const id = model.noteIds[0];
      if (id) {
        this.host.openNote(id);
      }
      return;
    }
    if (action === 'markDone') {
      const id = model.noteIds[0];
      if (id) {
        try {
          await this.host.complete(id);
        } catch (error) {
          if (!(error instanceof NoteNotFoundError)) {
            throw error;
          }
        }
      }
      return;
    }
    if (action === 'snooze30') {
      await this.host.snooze(model.noteIds, 30, now);
    }
    // Close and a dismissed toast leave the already-advanced schedule unchanged.
  }
}

export { BRANCH_TOAST_COOLDOWN_MS };
