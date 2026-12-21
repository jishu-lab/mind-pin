import * as path from 'node:path';
import * as vscode from 'vscode';
import type { PingNotesConfig } from '../../config';
import { VIEWS } from '../../constants';
import { noopLogger, runSafely, type Logger } from '../../util/logger';
import { createNonce } from '../../util/nonce';
import type { NoteStore } from '../../store/note-store';
import {
  parseQuickNoteMessage,
  parseQuickNotePersistedState,
  type HostToQuickNote,
} from '../messages';
import { applyQuickNoteMessage } from './actions';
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

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly store: NoteStore,
    private readonly currentBranch: () => string,
    private readonly config: () => PingNotesConfig,
    private readonly flash: (message: string) => void,
    private readonly logger: Logger = noopLogger,
    private readonly onRefresh: () => void = () => undefined,
  ) {}

  register(): vscode.Disposable {
    return vscode.window.registerWebviewPanelSerializer(VIEWS.quickNotePanel, {
      deserializeWebviewPanel: async (panel, persisted) => {
        const restored = parseQuickNotePersistedState(persisted);
        this.editingId = restored.editingId && this.store.get(restored.editingId) ? restored.editingId : undefined;
        this.revision += 1;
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
      const panel = vscode.window.createWebviewPanel(VIEWS.quickNotePanel, 'Quick Note', vscode.ViewColumn.Active, {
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
    this.disposePanelSubscriptions();
    this.panel?.dispose();
    this.panel = undefined;
    this.editingId = undefined;
    this.anchor = undefined;
  }

  private attach(panel: vscode.WebviewPanel): void {
    this.disposePanelSubscriptions();
    this.panel = panel;
    const webview = panel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
    };
    webview.html = this.html(webview);
    this.panelSubscriptions = [
      webview.onDidReceiveMessage((message) => {
        runSafely(this.logger, 'QuickNotePanel.onMessage', () => this.onMessage(message));
      }),
      panel.onDidDispose(() => {
        this.disposePanelSubscriptions();
        this.panel = undefined;
        this.editingId = undefined;
        this.restoreAnchor();
      }),
    ];
  }

  private disposePanelSubscriptions(): void {
    this.panelSubscriptions.forEach((item) => item.dispose());
    this.panelSubscriptions = [];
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
      now: new Date(),
    });
  }

  private post(message: HostToQuickNote): void {
    void this.panel?.webview.postMessage(message);
  }

  private postState(): void {
    this.post({ type: 'state', state: this.state() });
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
    const result = await applyQuickNoteMessage(this.store, this.editingId, parsed);
    if (result.status === 'invalid') {
      this.post({ type: 'invalid', message: result.message });
      return;
    }
    if (result.status === 'closed') {
      if (result.flash) {
        this.flash(result.flash);
      }
      if (result.warning) {
        this.onRefresh();
        void vscode.window.showWarningMessage(result.warning);
      }
      this.panel?.dispose();
    }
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
    this.anchor = undefined;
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