import * as vscode from 'vscode';
import type { PingNotesConfig } from '../config';
import { COMMANDS, VIEWS } from '../constants';
import type { NoteStore } from '../store/note-store';
import type { Note } from '../types';
import { dueStatusBarPresentation, statusBarPresentation } from './status-text';

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly store: NoteStore,
    private readonly config: () => PingNotesConfig,
    private readonly dueNotes: () => readonly Note[] = () => [],
  ) {
    // The Git branch item uses priority 100, which places this pill immediately to its right.
    this.item = vscode.window.createStatusBarItem(VIEWS.statusBarItem, vscode.StatusBarAlignment.Left, 99);
    this.item.name = 'PingNotes';
    this.item.command = COMMANDS.openQuickNote;
    this.item.show();
    this.disposables.push(this.item);
    this.render();
  }

  refresh(): void {
    if (this.flashTimer) {
      return;
    }
    this.render();
  }

  flash(message: string): void {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    this.item.text = `$(check) ${message}`;
    this.item.tooltip = message;
    this.item.backgroundColor = undefined;
    this.item.color = undefined;
    this.flashTimer = setTimeout(() => {
      this.flashTimer = undefined;
      this.render();
    }, 1600);
  }

  dispose(): void {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    this.disposables.forEach((item) => item.dispose());
  }

  private render(): void {
    const due = dueStatusBarPresentation(this.dueNotes());
    if (due) {
      this.item.text = due.text;
      this.item.tooltip = due.tooltip;
      this.item.accessibilityInformation = { label: due.ariaLabel, role: 'button' };
      this.item.command = due.command;
      this.item.backgroundColor = new vscode.ThemeColor(due.background);
      this.item.color = new vscode.ThemeColor(
        due.background === 'statusBarItem.errorBackground'
          ? 'statusBarItem.errorForeground'
          : 'statusBarItem.warningForeground',
      );
      return;
    }

    const open = this.store.openNotes();
    const high = open.filter((note) => note.priority === 'high').length;
    const presentation = statusBarPresentation(open.length, high, this.config().highPriorityAccent);
    this.item.text = presentation.text;
    this.item.tooltip = presentation.tooltip;
    this.item.accessibilityInformation = { label: presentation.ariaLabel, role: 'button' };
    this.item.command = COMMANDS.openQuickNote;
    if (presentation.warning) {
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.warningForeground');
    } else {
      this.item.backgroundColor = undefined;
      this.item.color = undefined;
    }
  }
}
