import { BRANCH_TOAST_COOLDOWN_MS, UNCLASSIFIED } from '../constants';
import type { MindPinConfig } from '../config';
import type { Note } from '../types';
import { classifyBranchChange, shouldToastBranch } from '../git/branch';
import { bundleNotes, type ToastAction, type ToastModel, type ToastTrigger } from './bundle';
import { dueNotes, openNotesForScope } from './schedule';

export interface ReminderHost {
  now(): Date;
  config(): MindPinConfig;
  openNotes(): Note[];
  advanceDue(ids: readonly string[], now: Date): Promise<void>;
  snooze(ids: readonly string[], minutes: number, now: Date): Promise<void>;
  complete(id: string): Promise<void>;
  showToast(model: ToastModel): Promise<ToastAction | undefined>;
  focusNotes(): void;
  openNote(id: string): void;
}

type FollowUp = 'schedule' | { type: 'branch'; branch: string } | null;

/**
 * Decides when a toast is allowed on screen.
 * Scheduled reminders advance as soon as the toast is shown so a later tick
 * cannot stack a second copy. Workspace-open and branch toasts advance only
 * the notes that were already due, for the same reason.
 */
export class ReminderController {
  private inFlight = false;
  private followUp: FollowUp = null;

  get toastOpen(): boolean {
    return this.inFlight;
  }
  private branchReady = false;
  private branch = UNCLASSIFIED;
  private readonly lastBranchToast = new Map<string, number>();
  private workspaceShown = false;
  private readonly startedAt: number;

  constructor(private readonly host: ReminderHost) {
    this.startedAt = host.now().getTime();
  }

  async onWorkspaceOpen(): Promise<void> {
    if (this.workspaceShown) {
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
    await this.present('workspace', notes);
  }

  onBranchObserved(next: string): Promise<void> {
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
    const config = this.host.config();
    if (!config.remindersEnabled) {
      return;
    }
    const due = dueNotes(this.host.openNotes(), this.host.now());
    if (due.length === 0) {
      return;
    }
    await this.present('schedule', due);
  }

  private async maybeBranchToast(switched: boolean, branch: string): Promise<void> {
    const config = this.host.config();
    if (!config.remindersEnabled || !config.onBranchSwitch) {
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
    await this.present('branch', notes);
  }

  private async present(trigger: ToastTrigger, notes: readonly Note[]): Promise<void> {
    if (notes.length === 0) {
      return;
    }
    if (this.inFlight) {
      this.followUp = trigger === 'branch' ? { type: 'branch', branch: this.branch } : 'schedule';
      return;
    }
    this.inFlight = true;
    try {
      const now = this.host.now();
      const config = this.host.config();
      const model = bundleNotes(notes, { trigger, showNoteText: config.showNoteText });
      const dueIds = dueNotes(
        notes.filter((note) => model.noteIds.includes(note.id)),
        now,
      ).map((note) => note.id);
      if (dueIds.length > 0) {
        await this.host.advanceDue(dueIds, now);
      }
      const action = await this.host.showToast(model);
      await this.handleAction(action, model, this.host.now());
    } finally {
      this.inFlight = false;
      const follow = this.followUp;
      this.followUp = null;
      if (follow && typeof follow === 'object') {
        const branchNotes = openNotesForScope(this.host.openNotes(), follow.branch);
        if (branchNotes.length > 0) {
          await this.present('branch', branchNotes);
        }
      }
      // A toast that stayed open must not drop later due notes or the next repeat.
      await this.tick();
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
        await this.host.complete(id);
      }
      return;
    }
    if (action === 'snooze30' || action === 'snooze60') {
      await this.host.snooze(model.noteIds, action === 'snooze30' ? 30 : 60, now);
    }
    // Close and a dismissed toast leave the already-advanced schedule unchanged.
  }
}

export { BRANCH_TOAST_COOLDOWN_MS };
