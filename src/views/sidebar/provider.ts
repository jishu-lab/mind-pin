import * as vscode from 'vscode';
import { buildSidebar } from '../../store/grouping';
import type { NoteStore } from '../../store/note-store';
import type { ScopeFilter, SortMode } from '../../types';
import { createNonce } from '../../util/nonce';
import { parseSidebarMessage, type SidebarViewState } from '../messages';
import { renderSidebarHtml } from './document';

interface SidebarUi {
  scopeFilter: ScopeFilter;
  tag: string | null;
  sort: SortMode;
  expanded: string[];
}

const UI_KEY = 'mindpin.sidebar';

export class NotesSidebarProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private messages: vscode.Disposable | undefined;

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
    this.view?.webview.postMessage({ type: 'state', state: this.viewState() });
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
    const now = new Date();
    return {
      model: buildSidebar(this.store.notes(), {
        currentBranch: this.currentBranch(),
        scopeFilter: ui.scopeFilter,
        tagFilter: ui.tag,
        sort: ui.sort,
        now,
      }),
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
    if (parsed.type === 'filter') {
      await this.updateUi({ scopeFilter: parsed.scope });
      return;
    }
    if (parsed.type === 'tag') {
      await this.updateUi({ tag: parsed.tag });
      return;
    }
    if (parsed.type === 'sort') {
      await this.updateUi({ sort: parsed.sort });
      return;
    }
    if (parsed.type === 'toggleBranch') {
      const ui = this.ui();
      const expanded = ui.expanded.includes(parsed.scope)
        ? ui.expanded.filter((scope) => scope !== parsed.scope)
        : [...ui.expanded, parsed.scope];
      await this.updateUi({ expanded });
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

  private ui(): SidebarUi {
    const stored = this.context.workspaceState.get<Partial<SidebarUi>>(UI_KEY);
    return {
      scopeFilter: stored?.scopeFilter === 'branch' || stored?.scopeFilter === 'unclassified' ? stored.scopeFilter : 'all',
      tag: typeof stored?.tag === 'string' ? stored.tag : null,
      sort: stored?.sort === 'recency' ? 'recency' : 'priority',
      expanded: Array.isArray(stored?.expanded) ? stored.expanded.filter((item) => typeof item === 'string') : [],
    };
  }

  private async updateUi(patch: Partial<SidebarUi>): Promise<void> {
    const next = { ...this.ui(), ...patch };
    await this.context.workspaceState.update(UI_KEY, next);
    this.refresh();
  }
}
