import * as vscode from 'vscode';
import type { NoteStore } from '../../store/note-store';
import { createNonce } from '../../util/nonce';
import { parseSidebarMessage, type SidebarViewState } from '../messages';
import { renderSidebarHtml } from './document';
import { applySidebarMessage, normalizeSidebarUi, sidebarModelFor, type SidebarUiState } from './session';

const UI_KEY = 'pingnotes.sidebar';

export class NotesSidebarProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private messages: vscode.Disposable | undefined;
  private uiState: SidebarUiState | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly store: NoteStore,
    private readonly currentBranch: () => string,
    private readonly openQuickNote: (noteId?: string) => void,
    private readonly flash: (message: string) => void,
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
    };
    webviewView.webview.html = this.html(webviewView.webview);
    this.messages?.dispose();
    this.messages = webviewView.webview.onDidReceiveMessage((message) => {
      void this.onMessage(message);
    });
    this.refresh();
  }

  refresh(): void {
    this.updateBadge();
    void this.view?.webview.postMessage({ type: 'state', state: this.viewState() });
  }

  dispose(): void {
    this.messages?.dispose();
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'sidebar.js'));
    return renderSidebarHtml({
      nonce: createNonce(),
      cspSource: webview.cspSource,
      scriptUri: script.toString(),
      state: this.viewState(),
    });
  }

  private viewState(): SidebarViewState {
    const ui = this.ui();
    return {
      model: sidebarModelFor(this.store.notes(), ui, this.currentBranch(), new Date()),
      expanded: ui.expanded,
      captureHint: process.platform === 'darwin' ? 'Cmd+Alt+N' : 'Ctrl+Alt+N',
    };
  }

  private async onMessage(message: unknown): Promise<void> {
    const parsed = parseSidebarMessage(message);
    if (!parsed || parsed.type === 'ready') {
      if (parsed?.type === 'ready') {
        this.refresh();
      }
      return;
    }
    if (parsed.type === 'capture') {
      this.openQuickNote();
      return;
    }
    if (parsed.type === 'open') {
      this.openQuickNote(parsed.id);
      return;
    }
    if (parsed.type === 'filter' || parsed.type === 'tag' || parsed.type === 'sort' || parsed.type === 'toggleBranch') {
      await this.updateUi(applySidebarMessage(this.ui(), parsed));
      return;
    }
    if (parsed.type === 'done') {
      await this.store.complete(parsed.id);
      this.flash('Note completed');
      return;
    }
    if (parsed.type === 'delete') {
      const removed = await this.store.remove(parsed.id);
      const choice = await vscode.window.showInformationMessage('Note deleted', 'Undo');
      if (choice === 'Undo') {
        await this.store.restore(removed);
      }
      return;
    }
    if (parsed.type === 'snooze') {
      await this.store.snooze([parsed.id], parsed.minutes);
      this.flash(parsed.minutes === 30 ? 'Snoozed for 30 minutes' : 'Snoozed for 1 hour');
      return;
    }
    if (parsed.type === 'move') {
      await this.store.move(parsed.id, parsed.scope);
      this.flash(parsed.scope === 'unclassified' ? 'Moved to Unclassified' : `Moved to ${parsed.scope}`);
      return;
    }
    await this.store.setPriority(parsed.id, parsed.priority);
    this.flash('Priority updated');
  }

  private updateBadge(): void {
    if (!this.view) {
      return;
    }
    const count = this.store.openNotes().length;
    this.view.badge = count > 0 ? { value: count, tooltip: count === 1 ? '1 open note' : `${count} open notes` } : undefined;
  }

  private ui(): SidebarUiState {
    if (!this.uiState) {
      this.uiState = normalizeSidebarUi(this.context.workspaceState.get<Partial<SidebarUiState>>(UI_KEY));
    }
    return this.uiState;
  }

  private async updateUi(next: SidebarUiState): Promise<void> {
    this.uiState = next;
    this.refresh();
    await this.context.workspaceState.update(UI_KEY, next);
  }
}
