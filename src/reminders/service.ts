import * as vscode from 'vscode';
import type { MindPinConfig } from '../config';
import type { NoteStore } from '../store/note-store';
import { ACTION_LABEL, actionFromLabel, toastDetail, type ToastModel } from './bundle';
import { ReminderController } from './controller';

export class ReminderService implements vscode.Disposable {
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly controller: ReminderController;

  constructor(
    store: NoteStore,
    config: () => MindPinConfig,
    actions: { openNote(id: string): void; focusNotes(): void },
  ) {
    this.controller = new ReminderController({
      now: () => new Date(),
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

  start(): void {
    void this.controller.onWorkspaceOpen();
    this.timer = setInterval(() => {
      void this.controller.tick();
    }, 15_000);
  }

  branchChanged(scope: string): void {
    void this.controller.onBranchObserved(scope);
  }

  dispose(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async showToast(model: ToastModel): Promise<ReturnType<typeof actionFromLabel>> {
    const labels = model.actions.map((action) => ACTION_LABEL[action]);
    const detail = toastDetail(model);
    const options: vscode.MessageOptions = { modal: false };
    if (detail) {
      options.detail = detail;
    }
    const choice = await vscode.window.showInformationMessage(model.title, options, ...labels);
    return actionFromLabel(choice);
  }
}
