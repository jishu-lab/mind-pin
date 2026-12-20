import { copyFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';

export function notesFilePath(storagePath: string | undefined, globalStoragePath: string): string {
  return path.join(storagePath ?? globalStoragePath, 'pingnotes', 'notes.json');
}

export function legacyNotesFilePath(storagePath: string | undefined, globalStoragePath: string): string {
  return path.join(storagePath ?? globalStoragePath, 'mindpin', 'notes.json');
}

/** Copy legacy mindpin/notes.json into pingnotes/notes.json once, when the new file is not on disk yet. */
export async function migrateLegacyNotesFile(currentPath: string, legacyPath: string): Promise<boolean> {
  if (await fileExists(currentPath)) {
    return false;
  }
  if (!(await fileExists(legacyPath))) {
    return false;
  }
  await mkdir(path.dirname(currentPath), { recursive: true });
  await copyFile(legacyPath, currentPath);
  return true;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (nodeCode(error) === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

function nodeCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}
