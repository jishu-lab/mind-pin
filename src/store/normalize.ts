import { DOCUMENT_VERSION, isIntervalId } from '../constants';
import type { IntervalId, Note, NoteDocument, NoteDraft, NoteReminder, Priority } from '../types';
import { normalizePriority, normalizeScope, normalizeTag, normalizeText } from '../util/text';
import { normalizeCustomMinutes, normalizeRemindDate, normalizeRemindTime } from '../reminders/interval';

export function emptyDocument(): NoteDocument {
  return { version: DOCUMENT_VERSION, notes: [] };
}

export interface DocumentMigrationResult {
  document: NoteDocument;
  warning?: string;
  unsupportedVersion?: number;
}

/**
 * Dispatch schema migrations before normalizing fields.
 * Unknown future versions are normalized for read-only display and flagged so writes are blocked.
 */
export function migrateDocument(raw: unknown): DocumentMigrationResult {
  if (!raw || typeof raw !== 'object') {
    return { document: emptyDocument() };
  }
  const source = raw as { version?: unknown };
  const version = source.version;
  if (typeof version === 'number' && Number.isFinite(version) && version > DOCUMENT_VERSION) {
    return {
      document: normalizeDocument(raw),
      warning: `PingNotes opened notes.json saved by a newer schema version (${version}). Notes are read-only so newer data is not overwritten; update PingNotes to save changes.`,
      unsupportedVersion: version,
    };
  }
  return { document: normalizeDocument(raw) };
}

export function normalizeDocument(raw: unknown): NoteDocument {
  if (!raw || typeof raw !== 'object') {
    return emptyDocument();
  }
  const source = raw as Partial<NoteDocument>;
  const notes = Array.isArray(source.notes)
    ? source.notes.map((note) => normalizeNote(note)).filter((note): note is Note => note !== null)
    : [];
  const draft = normalizeDraft(source.draft);
  return draft ? { version: DOCUMENT_VERSION, notes, draft } : { version: DOCUMENT_VERSION, notes };
}

function normalizeNote(raw: unknown): Note | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const source = raw as Partial<Note>;
  if (typeof source.id !== 'string' || !source.id) {
    return null;
  }
  const text = typeof source.text === 'string' ? normalizeText(source.text) : null;
  if (!text) {
    return null;
  }
  const createdAt = typeof source.createdAt === 'string' ? source.createdAt : new Date(0).toISOString();
  const updatedAt = typeof source.updatedAt === 'string' ? source.updatedAt : createdAt;
  return {
    id: source.id,
    text,
    scope: normalizeScope(typeof source.scope === 'string' ? source.scope : undefined),
    priority: normalizePriority(source.priority),
    tag: normalizeTag(typeof source.tag === 'string' ? source.tag : undefined),
    reminder: normalizeReminder(source.reminder),
    createdAt,
    updatedAt,
    completedAt: typeof source.completedAt === 'string' ? source.completedAt : null,
    snoozedUntil: typeof source.snoozedUntil === 'string' ? source.snoozedUntil : null,
  };
}

function normalizeReminder(raw: unknown): NoteReminder | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const source = raw as Partial<NoteReminder>;
  if (typeof source.nextAt !== 'string' || !Number.isFinite(Date.parse(source.nextAt))) {
    return null;
  }
  if (source.kind === 'once') {
    return { kind: 'once', nextAt: source.nextAt };
  }
  if (source.kind === 'every') {
    const minutes = typeof source.everyMinutes === 'number' && source.everyMinutes > 0 ? source.everyMinutes : 30;
    return { kind: 'every', everyMinutes: minutes, nextAt: source.nextAt };
  }
  return null;
}

function normalizeDraft(raw: unknown): NoteDraft | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const source = raw as Partial<NoteDraft>;
  if (typeof source.text !== 'string') {
    return null;
  }
  const text = source.text.replace(/\r\n/g, '\n');
  if (!text.trim()) {
    return null;
  }
  const interval: IntervalId = isIntervalId(source.interval) ? source.interval : '30min';
  const priority: Priority = normalizePriority(source.priority);
  const draft: NoteDraft = {
    text,
    scope: normalizeScope(typeof source.scope === 'string' ? source.scope : undefined),
    priority,
    tag: normalizeTag(typeof source.tag === 'string' ? source.tag : undefined),
    remind: source.remind === true,
    interval,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : new Date(0).toISOString(),
  };
  const customMinutes = normalizeCustomMinutes(source.customMinutes);
  if (customMinutes) {
    draft.customMinutes = customMinutes;
  }
  const remindDate = normalizeRemindDate(source.remindDate);
  const remindTime = normalizeRemindTime(source.remindTime);
  if (remindDate) {
    draft.remindDate = remindDate;
  }
  if (remindTime) {
    draft.remindTime = remindTime;
  }
  return draft;
}
