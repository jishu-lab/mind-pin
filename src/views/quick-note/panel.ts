import * as path from 'node:path';
import * as vscode from 'vscode';
import type { PingNotesConfig } from '../../config';
import type { NoteInput } from '../../types';
import { createNonce } from '../../util/nonce';
import { draftFromInput, type NoteStore } from '../../store/note-store';
import type { DraftPayload } from '../messages';
import { parseQuickNoteMessage } from '../messages';
import { renderQuickNoteHtml } from './document';
import { buildQuickNoteState } from './state';

interface EditorAnchor {
  uri: vscode.Uri;
  selection: vscode.Selection;
  viewColumn: vscode.ViewColumn | undefined;
}

export class QuickNotePanel implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private editingId: string | undefined;
  private anchor: EditorAnchor | undefined;
  private revision = 0;
  private panelSubscriptions: vscode.Disposable[] = [];
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly store: NoteStore,
    private readonly currentBranch: () => string,
    private readonly config: () => PingNotesConfig,
    private readonly flash: (message: string) => void,
  ) {}

  register(): vscode.Disposable {
    return vscode.window.registerWebviewPanelSerializer('pingnotes.quickNote', {
      deserializeWebviewPanel: async (panel) => {
        this.attach(panel);
      },
    });
  }

  async open(noteId?: string): Promise<void> {
    if (noteId && !this.store.get(noteId)) {
      noteId = undefined;
    }
    this.editingId = noteId;
    this.revision += 1;
    if (!this.panel) {
      this.captureAnchor();
      const panel = vscode.window.createWebviewPanel('pingnotes.quickNote', 'Quick Note', vscode.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
      });
      panel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'icon.svg');
      this.attach(panel);
      return;
    }
    this.panel.reveal(vscode.ViewColumn.Active);
    this.postState();
  }

  dispose(): void {
    this.panel?.dispose();
    this.panelSubscriptions.forEach((item) => item.dispose());
    this.disposables.forEach((item) => item.dispose());
  }

  private attach(panel: vscode.WebviewPanel): void {
    this.panel = panel;
    const webview = panel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
    };
    webview.html = this.html(webview);
    this.panelSubscriptions.forEach((item) => item.dispose());
    this.panelSubscriptions = [
      webview.onDidReceiveMessage((message) => {
        void this.onMessage(message);
      }),
      panel.onDidDispose(() => {
        this.panel = undefined;
        this.restoreAnchor();
      }),
    ];
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'quick-note.js'),
    );
    return renderQuickNoteHtml({
      nonce: createNonce(),
      cspSource: webview.cspSource,
      scriptUri: script.toString(),
      state: this.state(),
    });
  }

  private state() {
    const note = this.editingId ? (this.store.get(this.editingId) ?? null) : null;
    return buildQuickNoteState({
      revision: this.revision,
      note,
      draft: note ? null : this.store.draft(),
      currentBranch: this.currentBranch(),
      notes: this.store.notes(),
      defaultInterval: this.config().defaultInterval,
      defaultCustomMinutes: this.config().customMinutes,
      returnFile: this.anchor ? path.basename(this.anchor.uri.fsPath) : null,
      isMac: process.platform === 'darwin',
    });
  }

  private postState(): void {
    this.panel?.webview.postMessage({ type: 'state', state: this.state() });
  }

  private async onMessage(message: unknown): Promise<void> {
    const parsed = parseQuickNoteMessage(message);
    if (!parsed) {
      return;
    }
    if (parsed.type === 'ready') {
      this.postState();
      return;
    }
    if (parsed.type === 'draft') {
      if (!this.editingId) {
        await this.store.setDraft(draftFromInput(toInput(parsed.draft), new Date()));
      }
      return;
    }
    if (parsed.type === 'cancel') {
      if (!this.editingId) {
        await this.store.setDraft(draftFromInput(toInput(parsed.draft), new Date()));
      }
      this.panel?.dispose();
      return;
    }
    const input = toInput(parsed.draft);
    try {
      if (this.editingId && this.store.get(this.editingId)) {
        await this.store.update(this.editingId, input);
      } else {
        await this.store.create(input);
        await this.store.clearDraft();
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'PingNotes could not save that note.';
      this.panel?.webview.postMessage({ type: 'invalid', message: detail });
      return;
    }
    this.flash('Note saved');
    this.panel?.dispose();
  }

  private captureAnchor(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      this.anchor = undefined;
      return;
    }
    this.anchor = {
      uri: editor.document.uri,
      selection: new vscode.Selection(editor.selection.start, editor.selection.end),
      viewColumn: editor.viewColumn,
    };
  }

  private restoreAnchor(): void {
    const anchor = this.anchor;
    if (!anchor) {
      return;
    }
    void vscode.window
      .showTextDocument(anchor.uri, {
        viewColumn: anchor.viewColumn,
        selection: anchor.selection,
        preview: false,
        preserveFocus: false,
      })
      .then(
        (editor) => {
          editor.selection = anchor.selection;
          editor.revealRange(anchor.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
        },
        () => undefined,
      );
  }
}

function toInput(draft: DraftPayload): NoteInput {
  return {
    text: draft.text,
    scope: draft.scope,
    priority: draft.priority,
    tag: draft.tag,
    remind: draft.remind,
    interval: draft.interval,
    customMinutes: draft.customMinutes,
  };
}
