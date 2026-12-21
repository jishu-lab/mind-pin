import * as vscode from 'vscode';
import { COMMANDS } from '../constants';
import { noopLogger, runSafely, type Logger } from '../util/logger';

export function registerCommands(
  deps: {
    openQuickNote(noteId?: string): Promise<void> | void;
    focusNotes(): void;
  },
  logger: Logger = noopLogger,
): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand(COMMANDS.openQuickNote, (noteId?: string) => {
      runSafely(logger, COMMANDS.openQuickNote, () =>
        deps.openQuickNote(typeof noteId === 'string' ? noteId : undefined),
      );
    }),
    vscode.commands.registerCommand(COMMANDS.focusNotes, () => {
      runSafely(logger, COMMANDS.focusNotes, () => deps.focusNotes());
    }),
  ];
}
