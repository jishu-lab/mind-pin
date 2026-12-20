import * as vscode from 'vscode';
import { readConfig, type PingNotesConfig } from './config';
import { registerCommands } from './commands/register';
import { BranchTracker } from './git/branch-tracker';
import { ReminderService } from './reminders/service';
import { ReminderSound } from './reminders/sound';
import { legacyNotesFilePath, migrateLegacyNotesFile, notesFilePath } from './store/paths';
import { NoteStore } from './store/note-store';
import { QuickNotePanel } from './views/quick-note/panel';
import { NotesSidebarProvider } from './views/sidebar/provider';
import { StatusBarController } from './views/status-bar';
import type { Note } from './types';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const storagePath = context.storageUri?.fsPath;
  const globalStoragePath = context.globalStorageUri.fsPath;
  const notesPath = notesFilePath(storagePath, globalStoragePath);
  await migrateLegacyNotesFile(notesPath, legacyNotesFilePath(storagePath, globalStoragePath));
  const store = new NoteStore(notesPath);
  await store.load();

  const config = (): PingNotesConfig => readConfig((section) => vscode.workspace.getConfiguration().get(section));
  const branches = new BranchTracker();
  const sound = new ReminderSound({
    wavPath: vscode.Uri.joinPath(context.extensionUri, 'media', 'reminder.wav').fsPath,
    enabled: () => config().reminderSound,
  });
  let dueNotes: () => readonly Note[] = () => [];
  const statusBar = new StatusBarController(store, config, () => dueNotes());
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
        void vscode.commands.executeCommand('pingnotes.notes.focus');
      },
    },
    {
      notify: async (message, actions, options) => {
        const modal = { modal: false as const };
        if (options.severity === 'error') {
          return vscode.window.showErrorMessage(message, modal, ...actions);
        }
        if (options.severity === 'warning') {
          return vscode.window.showWarningMessage(message, modal, ...actions);
        }
        return vscode.window.showInformationMessage(message, modal, ...actions);
      },
      playSound: () => sound.play(),
    },
  );
  dueNotes = () => reminders.dueAlertNotes();
  statusBar.refresh();

  const stopWatchingStore = store.onDidChange(() => {
    statusBar.refresh();
    sidebar.refresh();
  });
  const stopWatchingReminders = reminders.onDidChange(() => {
    statusBar.refresh();
  });
  context.subscriptions.push(
    { dispose: stopWatchingStore },
    { dispose: stopWatchingReminders },
    branches.onDidChangeScope((scope) => {
      sidebar.refresh();
      reminders.branchChanged(scope);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('pingnotes')) {
        statusBar.refresh();
        sidebar.refresh();
        reminders.refresh();
      }
    }),
    vscode.window.registerWebviewViewProvider('pingnotes.notes', sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    quickNote.register(),
    quickNote,
    sidebar,
    statusBar,
    branches,
    reminders,
    sound,
    ...registerCommands({
      openQuickNote: (noteId) => quickNote.open(noteId),
      focusNotes: () => {
        void vscode.commands.executeCommand('pingnotes.notes.focus');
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
