import * as vscode from 'vscode';
import { readConfig, type MindPinConfig } from './config';
import { registerCommands } from './commands/register';
import { BranchTracker } from './git/branch-tracker';
import { ReminderService } from './reminders/service';
import { notesFilePath } from './store/paths';
import { NoteStore } from './store/note-store';
import { QuickNotePanel } from './views/quick-note/panel';
import { NotesSidebarProvider } from './views/sidebar/provider';
import { StatusBarController } from './views/status-bar';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const store = new NoteStore(notesFilePath(context.storageUri?.fsPath, context.globalStorageUri.fsPath));
  await store.load();

  const config = (): MindPinConfig => readConfig((section) => vscode.workspace.getConfiguration().get(section));
  const branches = new BranchTracker();
  const statusBar = new StatusBarController(store, config);
  const quickNote = new QuickNotePanel(context, store, () => branches.getScope(), config, (message) => statusBar.flash(message));
  const sidebar = new NotesSidebarProvider(
    context,
    store,
    () => branches.getScope(),
    (noteId) => {
      void quickNote.open(noteId);
    },
    (message) => statusBar.flash(message),
  );
  const reminders = new ReminderService(
    store,
    config,
    {
      openNote: (id) => {
        void quickNote.open(id);
      },
      focusNotes: () => {
        void vscode.commands.executeCommand('mindpin.notes.focus');
      },
    },
    {
      notify: async (message, actions) => {
        return vscode.window.showInformationMessage(message, { modal: false }, ...actions);
      },
    },
  );

  const stopWatchingStore = store.onDidChange(() => {
    statusBar.refresh();
    sidebar.refresh();
  });
  context.subscriptions.push(
    { dispose: stopWatchingStore },
    branches.onDidChangeScope((scope) => {
      sidebar.refresh();
      reminders.branchChanged(scope);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('mindpin')) {
        statusBar.refresh();
        sidebar.refresh();
        reminders.refresh();
      }
    }),
    vscode.window.registerWebviewViewProvider('mindpin.notes', sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    quickNote.register(),
    quickNote,
    sidebar,
    statusBar,
    branches,
    reminders,
    ...registerCommands({
      openQuickNote: (noteId) => quickNote.open(noteId),
      focusNotes: () => {
        void vscode.commands.executeCommand('mindpin.notes.focus');
      },
    }),
  );

  reminders.start();
  await branches.start();

  if (store.loadWarning) {
    void vscode.window.showWarningMessage(store.loadWarning);
  }
}

export function deactivate(): void {
  return undefined;
}
