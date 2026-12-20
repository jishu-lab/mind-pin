import * as vscode from 'vscode';

export function registerCommands(deps: {
  openQuickNote(noteId?: string): Promise<void> | void;
  focusNotes(): void;
}): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('pingnotes.openQuickNote', (noteId?: string) => {
      void deps.openQuickNote(typeof noteId === 'string' ? noteId : undefined);
    }),
    vscode.commands.registerCommand('pingnotes.focusNotes', () => {
      deps.focusNotes();
    }),
  ];
}
