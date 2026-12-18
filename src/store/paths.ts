import path from 'node:path';

export function notesFilePath(storagePath: string | undefined, globalStoragePath: string): string {
  return path.join(storagePath ?? globalStoragePath, 'mindpin', 'notes.json');
}
