import * as path from 'node:path';
import * as vscode from 'vscode';
import { ConfigService } from './config-service';
import { COMMANDS, VIEWS } from './constants';
import { registerCommands } from './commands/register';
import { BranchTracker } from './git/branch-tracker';
import { ReminderService } from './reminders/service';
import { ReminderSound } from './reminders/sound';
import { legacyNotesFilePath, migrateLegacyNotesFile, notesFilePath } from './store/paths';
import { NoteStore } from './store/note-store';
import { formatError, runSafely, type Logger } from './util/logger';
import { QuickNotePanel } from './views/quick-note/panel';
import { NotesSidebarProvider } from './views/sidebar/provider';
import { StatusBarController } from './views/status-bar';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel('PingNotes');
  const logger = createOutputLogger(output);

  const storagePath = context.storageUri?.fsPath;
  const globalStoragePath = context.globalStorageUri.fsPath;
  const notesPath = notesFilePath(storagePath, globalStoragePath);
  const store = new NoteStore(notesPath);
  let startupWarning: string | undefined;

  try {
    await migrateLegacyNotesFile(notesPath, legacyNotesFilePath(storagePath, globalStoragePath));
  } catch (error) {
    logger.error('Failed to migrate legacy notes file', error);
  }

  try {
    await store.load();
    startupWarning = store.loadWarning;
  } catch (error) {
    logger.error('Failed to load notes.json', error);
    startupWarning =
      store.readOnlyMessage ?? 'PingNotes could not read notes.json. Check the PingNotes output channel for details.';
  }

  const configService = new ConfigService();
  const config = () => configService.current();
  const branches = new BranchTracker(logger);
  const sound = new ReminderSound({
    wavPath: vscode.Uri.joinPath(context.extensionUri, 'media', 'reminder.wav').fsPath,
    enabled: () => config().reminderSound,
  });
  const flashEmitter = new vscode.EventEmitter<string>();
  const flash = (message: string) => flashEmitter.fire(message);

  const quickNote = new QuickNotePanel(
    context,
    store,
    () => branches.getScope(),
    config,
    flash,
    logger,
    () => sidebar.refresh(),
  );
  const sidebar = new NotesSidebarProvider(
    context,
    store,
    () => branches.getScope(),
    (noteId) => {
      runSafely(logger, 'sidebar.openQuickNote', () => quickNote.open(noteId));
    },
    flash,
    logger,
  );
  const reminders = new ReminderService(
    store,
    config,
    {
      openNote: (id) => {
        runSafely(logger, 'reminders.openNote', () => quickNote.open(id));
      },
      focusNotes: () => {
        runSafely(logger, 'reminders.focusNotes', () =>
          Promise.resolve(vscode.commands.executeCommand(COMMANDS.focusNotesView)),
        );
      },
    },
    {
      logger,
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
  const statusBar = new StatusBarController(store, config, () => reminders.dueAlertNotes());

  const stopWatchingStore = store.onDidChange(() => {
    statusBar.refresh();
    sidebar.refresh();
  });
  const stopWatchingReminders = reminders.onDidChange(() => {
    statusBar.refresh();
  });
  const watcher = watchNotesFile(notesPath, store, logger);

  context.subscriptions.push(
    output,
    configService,
    flashEmitter,
    flashEmitter.event((message) => statusBar.flash(message)),
    { dispose: stopWatchingStore },
    { dispose: stopWatchingReminders },
    watcher,
    branches.onDidChangeScope((scope) => {
      sidebar.refresh();
      reminders.branchChanged(scope);
    }),
    configService.onDidChange(() => {
      statusBar.refresh();
      sidebar.refresh();
      reminders.refresh();
    }),
    vscode.window.registerWebviewViewProvider(VIEWS.sidebarNotes, sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    quickNote.register(),
    quickNote,
    sidebar,
    statusBar,
    branches,
    reminders,
    sound,
    ...registerCommands(
      {
        openQuickNote: (noteId) => quickNote.open(noteId),
        focusNotes: () => {
          runSafely(logger, 'commands.focusNotes', () =>
            Promise.resolve(vscode.commands.executeCommand(COMMANDS.focusNotesView)),
          );
        },
      },
      logger,
    ),
  );

  reminders.start();
  await branches.start();

  if (store.readOnlyReason === 'load-failed' && startupWarning) {
    promptRetryLoad(startupWarning, store, flash, logger);
  } else if (startupWarning) {
    void vscode.window.showWarningMessage(startupWarning);
  }
}

export function deactivate(): void {
  return undefined;
}

function promptRetryLoad(
  message: string,
  store: NoteStore,
  flash: (message: string) => void,
  logger: Logger,
): void {
  void vscode.window.showErrorMessage(message, 'Retry Load').then((choice) => {
    if (choice !== 'Retry Load') {
      return;
    }
    runSafely(logger, 'store.reload', async () => {
      try {
        await store.reload();
        if (store.loadWarning) {
          void vscode.window.showWarningMessage(store.loadWarning);
        } else {
          flash('Notes reloaded');
        }
      } catch (error) {
        logger.error('Failed to reload notes.json', error);
        promptRetryLoad(
          store.readOnlyMessage ?? 'PingNotes still could not read notes.json.',
          store,
          flash,
          logger,
        );
      }
    });
  });
}

function createOutputLogger(channel: vscode.OutputChannel): Logger {
  return {
    info(message) {
      channel.appendLine(`[INFO] ${message}`);
    },
    warn(message) {
      channel.appendLine(`[WARN] ${message}`);
    },
    error(message, error) {
      const detail = error === undefined ? '' : `: ${formatError(error)}`;
      channel.appendLine(`[ERROR] ${message}${detail}`);
    },
  };
}

function watchNotesFile(notesPath: string, store: NoteStore, logger: Logger): vscode.Disposable {
  const pattern = new vscode.RelativePattern(vscode.Uri.file(path.dirname(notesPath)), path.basename(notesPath));
  const watcher = vscode.workspace.createFileSystemWatcher(pattern);
  const reload = () => {
    runSafely(logger, 'notesWatcher.reloadIfChanged', () => store.reloadIfChanged());
  };
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(reload),
    watcher.onDidCreate(reload),
    watcher.onDidDelete(reload),
  );
}
