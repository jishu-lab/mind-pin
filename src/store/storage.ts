import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DOCUMENT_VERSION } from '../constants';
import type { Note, NoteDocument } from '../types';
import { nodeCode } from '../util/errors';
import { emptyDocument, migrateDocument } from './normalize';

export interface NoteStorageLoadResult {
  document: NoteDocument;
  warning?: string;
  mtimeMs?: number;
  unsupportedVersion?: number;
}

export interface NoteStorageSaveResult {
  mtimeMs?: number;
}

export interface NoteDocumentStorage {
  load(): Promise<NoteStorageLoadResult>;
  save(document: NoteDocument): Promise<NoteStorageSaveResult>;
  statMtimeMs?(): Promise<number | undefined>;
}

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RENAME_RETRY_DELAYS_MS = [15, 30, 60];

export class JsonFileNoteStorage implements NoteDocumentStorage {
  constructor(private readonly filePath: string) {}

  async load(): Promise<NoteStorageLoadResult> {
    try {
      const info = await stat(this.filePath);
      const raw = await readFile(this.filePath, 'utf8');
      const migrated = migrateDocument(JSON.parse(raw) as unknown);
      return {
        document: migrated.document,
        warning: migrated.warning,
        mtimeMs: info.mtimeMs,
        unsupportedVersion: migrated.unsupportedVersion,
      };
    } catch (error) {
      const code = nodeCode(error);
      if (code === 'ENOENT') {
        return { document: emptyDocument() };
      }
      if (error instanceof SyntaxError) {
        await this.preserveCorruptFile();
        return {
          document: emptyDocument(),
          warning: 'PingNotes could not read notes.json. The previous file was kept beside it.',
        };
      }
      throw error;
    }
  }

  async save(document: NoteDocument): Promise<NoteStorageSaveResult> {
    const dir = path.dirname(this.filePath);
    await mkdir(dir, { recursive: true });
    const payload = `${JSON.stringify(serializeDocument(document), null, 2)}\n`;
    const tmp = path.join(dir, `.notes.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
    try {
      await writeFile(tmp, payload, 'utf8');
      await renameWithRetry(tmp, this.filePath);
      const mtimeMs = await this.statMtimeMs();
      return { mtimeMs };
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }

  async statMtimeMs(): Promise<number | undefined> {
    try {
      const info = await stat(this.filePath);
      return info.mtimeMs;
    } catch (error) {
      if (nodeCode(error) === 'ENOENT') {
        return undefined;
      }
      throw error;
    }
  }

  private async preserveCorruptFile(): Promise<void> {
    try {
      await rename(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      // The unreadable file stays where it is if it cannot be moved.
    }
  }
}

export function serializeDocument(source: NoteDocument): NoteDocument {
  const document: NoteDocument = {
    version: DOCUMENT_VERSION,
    notes: source.notes.map((note) => {
      const copy: Note = {
        id: note.id,
        text: note.text,
        scope: note.scope,
        priority: note.priority,
        reminder: note.reminder,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        completedAt: note.completedAt,
        snoozedUntil: note.snoozedUntil,
      };
      if (note.tag) {
        copy.tag = note.tag;
      }
      return copy;
    }),
  };
  if (source.draft) {
    document.draft = source.draft;
  }
  return document;
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  let attempt = 0;
  while (true) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = nodeCode(error);
      const delayMs = RENAME_RETRY_DELAYS_MS[attempt];
      if (!code || !RETRYABLE_RENAME_CODES.has(code) || delayMs === undefined) {
        throw error;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
