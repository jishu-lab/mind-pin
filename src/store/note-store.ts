import { randomUUID } from 'node:crypto';
import type { IntervalId, Note, NoteDocument, NoteDraft, NoteInput, Priority } from '../types';
import {
  NoteNotFoundError,
  NoteStoreReadOnlyError,
  NoteValidationError,
  type StoreReadOnlyReason,
} from '../util/errors';
import { normalizePriority, normalizeScope, normalizeTag, normalizeText } from '../util/text';
import { validateNoteInput } from '../util/validation';
import {
  buildReminder,
  intervalIdOf,
  normalizeRemindDate,
  normalizeRemindTime,
  reminderMatches,
} from '../reminders/interval';
import { advanceReminder, snoozeReminder } from '../reminders/schedule';
import { emptyDocument } from './normalize';
import { JsonFileNoteStorage, type NoteDocumentStorage, type NoteStorageLoadResult } from './storage';

export interface StoreOptions {
  now?: () => Date;
  newId?: () => string;
}

const LOAD_FAILED_MESSAGE =
  'PingNotes could not read notes.json, so saving is disabled to prevent overwriting your notes. Reload once the file is readable.';

export class NoteStore {
  private readonly storage: NoteDocumentStorage;
  private document: NoteDocument = emptyDocument();
  private lastMtimeMs: number | undefined;
  private readOnlyState: { reason: StoreReadOnlyReason; message: string } | undefined;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  loadWarning: string | undefined;

  constructor(
    filePathOrStorage: string | NoteDocumentStorage,
    private readonly options: StoreOptions = {},
  ) {
    this.storage =
      typeof filePathOrStorage === 'string' ? new JsonFileNoteStorage(filePathOrStorage) : filePathOrStorage;
  }

  get isReadOnly(): boolean {
    return this.readOnlyState !== undefined;
  }

  get readOnlyReason(): StoreReadOnlyReason | undefined {
    return this.readOnlyState?.reason;
  }

  get readOnlyMessage(): string | undefined {
    return this.readOnlyState?.message;
  }

  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  load(): Promise<void> {
    return this.enqueue(async () => {
      try {
        const loaded = await this.storage.load();
        this.applyLoaded(loaded);
      } catch (error) {
        this.markLoadFailed();
        throw error;
      }
    });
  }

  reload(): Promise<void> {
    return this.enqueue(async () => {
      try {
        const loaded = await this.storage.load();
        this.applyLoaded(loaded);
        this.emit();
      } catch (error) {
        this.markLoadFailed();
        this.emit();
        throw error;
      }
    });
  }

  reloadIfChanged(): Promise<boolean> {
    return this.enqueue(async () => {
      if (!this.storage.statMtimeMs) {
        return false;
      }
      try {
        const mtimeMs = await this.storage.statMtimeMs();
        if (this.readOnlyState?.reason !== 'load-failed' && mtimeMs === this.lastMtimeMs) {
          return false;
        }
        const loaded = await this.storage.load();
        this.applyLoaded(loaded);
        this.emit();
        return true;
      } catch (error) {
        this.markLoadFailed();
        this.emit();
        throw error;
      }
    });
  }

  snapshot(): NoteDocument {
    return structuredClone(this.document);
  }

  notes(): Note[] {
    return this.document.notes.map((note) => structuredClone(note));
  }

  openNotes(): Note[] {
    return this.notes().filter((note) => note.completedAt === null);
  }

  get(id: string): Note | undefined {
    const note = this.document.notes.find((item) => item.id === id);
    return note ? structuredClone(note) : undefined;
  }

  draft(): NoteDraft | null {
    return this.document.draft ? structuredClone(this.document.draft) : null;
  }

  create(input: NoteInput): Promise<Note> {
    return this.mutate((doc, now) => {
      const note = this.buildNote(input, now);
      doc.notes.push(note);
      return note;
    });
  }

  createAndClearDraft(input: NoteInput): Promise<Note> {
    return this.mutate((doc, now) => {
      const note = this.buildNote(input, now);
      doc.notes.push(note);
      doc.draft = null;
      return note;
    });
  }

  update(id: string, input: NoteInput): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const existing = doc.notes[index];
      const next = this.buildNote(input, now, existing);
      doc.notes[index] = next;
      return next;
    });
  }

  updateAndComplete(id: string, input: NoteInput): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const existing = doc.notes[index];
      const updated = this.buildNote(input, now, existing);
      const next: Note = {
        ...updated,
        completedAt: updated.completedAt ?? now.toISOString(),
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  updateAndReopen(id: string, input: NoteInput): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const existing = doc.notes[index];
      const updated = this.buildNote(input, now, existing);
      const next: Note = {
        ...updated,
        completedAt: null,
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  complete(id: string): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const existing = doc.notes[index];
      const next: Note = {
        ...existing,
        completedAt: existing.completedAt ?? now.toISOString(),
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  reopen(id: string): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const existing = doc.notes[index];
      const next: Note = {
        ...existing,
        completedAt: null,
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  remove(id: string): Promise<Note> {
    return this.mutate((doc) => {
      const index = indexOfNote(doc, id);
      const [removed] = doc.notes.splice(index, 1);
      return removed;
    });
  }

  restore(note: Note): Promise<Note> {
    return this.mutate((doc) => {
      const index = doc.notes.findIndex((item) => item.id === note.id);
      const copy = structuredClone(note);
      if (index >= 0) {
        doc.notes[index] = copy;
      } else {
        doc.notes.push(copy);
      }
      return copy;
    });
  }

  move(id: string, scope: string): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const next: Note = {
        ...doc.notes[index],
        scope: normalizeScope(scope),
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  setPriority(id: string, priority: Priority): Promise<Note> {
    return this.mutate((doc, now) => {
      const index = indexOfNote(doc, id);
      const next: Note = {
        ...doc.notes[index],
        priority: normalizePriority(priority),
        updatedAt: now.toISOString(),
      };
      doc.notes[index] = next;
      return next;
    });
  }

  snooze(ids: readonly string[], minutes: number, now = this.now()): Promise<void> {
    return this.mutate((doc) => {
      for (const id of ids) {
        const index = doc.notes.findIndex((note) => note.id === id);
        if (index < 0) {
          continue;
        }
        doc.notes[index] = snoozeReminder(doc.notes[index], minutes, now);
      }
    }, now);
  }

  advanceDue(ids: readonly string[], now = this.now()): Promise<void> {
    return this.mutate((doc) => {
      const due = new Set(ids);
      for (let index = 0; index < doc.notes.length; index += 1) {
        const note = doc.notes[index];
        if (due.has(note.id)) {
          doc.notes[index] = advanceReminder(note, now);
        }
      }
    }, now);
  }

  setDraft(draft: NoteDraft | null): Promise<void> {
    return this.enqueue(async () => {
      const reloaded = await this.syncBeforeWrite();
      const nextDoc = structuredClone(this.document);
      if (draft && draft.text.trim()) {
        nextDoc.draft = {
          text: draft.text.replace(/\r\n/g, '\n'),
          scope: normalizeScope(draft.scope),
          priority: normalizePriority(draft.priority),
          tag: normalizeTag(draft.tag),
          remind: draft.remind,
          interval: draft.interval,
          updatedAt: draft.updatedAt,
        };
        if (typeof draft.customMinutes === 'number') {
          nextDoc.draft.customMinutes = draft.customMinutes;
        }
        const remindDate = normalizeRemindDate(draft.remindDate);
        const remindTime = normalizeRemindTime(draft.remindTime);
        if (remindDate) {
          nextDoc.draft.remindDate = remindDate;
        }
        if (remindTime) {
          nextDoc.draft.remindTime = remindTime;
        }
      } else {
        nextDoc.draft = null;
      }
      try {
        const saved = await this.storage.save(nextDoc);
        this.document = nextDoc;
        this.lastMtimeMs = saved.mtimeMs;
      } catch (error) {
        if (reloaded) {
          this.emit();
        }
        throw error;
      }
      if (reloaded) {
        this.emit();
      }
    });
  }

  clearDraft(): Promise<void> {
    return this.setDraft(null);
  }

  private buildNote(input: NoteInput, now: Date, existing?: Note): Note {
    const validationError = validateNoteInput(input, {
      now,
      existingReminder: existing?.reminder ?? null,
    });
    if (validationError) {
      throw new NoteValidationError(validationError);
    }
    const text = normalizeText(input.text);
    if (!text) {
      throw new NoteValidationError('A note needs a few words before it can be saved.');
    }
    const createdAt = existing?.createdAt ?? now.toISOString();
    const reminder = this.resolveReminder(existing, input, now);
    const note: Note = {
      id: existing?.id ?? this.options.newId?.() ?? randomUUID(),
      text,
      scope: normalizeScope(input.scope),
      priority: normalizePriority(input.priority),
      reminder: reminder.reminder,
      createdAt,
      updatedAt: now.toISOString(),
      completedAt: existing?.completedAt ?? null,
      snoozedUntil: reminder.snoozedUntil,
    };
    const tag = normalizeTag(input.tag);
    if (tag) {
      note.tag = tag;
    }
    return note;
  }

  private resolveReminder(
    existing: Note | undefined,
    input: NoteInput,
    now: Date,
  ): { reminder: Note['reminder']; snoozedUntil: string | null } {
    if (!input.remind) {
      return { reminder: null, snoozedUntil: null };
    }
    if (existing?.reminder && reminderMatches(existing.reminder, input.interval, input.customMinutes, input, now)) {
      return { reminder: structuredClone(existing.reminder), snoozedUntil: existing.snoozedUntil };
    }
    return { reminder: buildReminder(input.interval, now, input.customMinutes, input), snoozedUntil: null };
  }

  private mutate<T>(work: (doc: NoteDocument, now: Date) => T, now = this.now()): Promise<T> {
    return this.enqueue(async () => {
      const reloaded = await this.syncBeforeWrite();
      const nextDoc = structuredClone(this.document);
      let result: T;
      try {
        result = work(nextDoc, now);
      } catch (error) {
        if (reloaded) {
          this.emit();
        }
        throw error;
      }
      try {
        const saved = await this.storage.save(nextDoc);
        this.document = nextDoc;
        this.lastMtimeMs = saved.mtimeMs;
      } catch (error) {
        if (reloaded) {
          this.emit();
        }
        throw error;
      }
      this.emit();
      return structuredClone(result);
    });
  }

  private applyLoaded(loaded: NoteStorageLoadResult): void {
    this.document = loaded.document;
    this.loadWarning = loaded.warning;
    this.lastMtimeMs = loaded.mtimeMs;
    if (loaded.unsupportedVersion !== undefined) {
      this.readOnlyState = {
        reason: 'unsupported-schema',
        message:
          loaded.warning ??
          `PingNotes cannot save changes because notes.json uses a newer schema version (${loaded.unsupportedVersion}).`,
      };
    } else {
      this.readOnlyState = undefined;
    }
  }

  private markLoadFailed(): void {
    this.readOnlyState = { reason: 'load-failed', message: LOAD_FAILED_MESSAGE };
    this.loadWarning = LOAD_FAILED_MESSAGE;
  }

  private assertWritable(): void {
    if (this.readOnlyState) {
      throw new NoteStoreReadOnlyError(this.readOnlyState.message, this.readOnlyState.reason);
    }
  }

  private async syncBeforeWrite(): Promise<boolean> {
    this.assertWritable();
    if (!this.storage.statMtimeMs) {
      return false;
    }
    const mtimeMs = await this.storage.statMtimeMs();
    if (mtimeMs === this.lastMtimeMs) {
      return false;
    }
    try {
      const loaded = await this.storage.load();
      this.applyLoaded(loaded);
    } catch (error) {
      this.markLoadFailed();
      this.emit();
      throw error;
    }
    if (this.readOnlyState) {
      this.emit();
      this.assertWritable();
    }
    return true;
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work, work);
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}

function indexOfNote(doc: NoteDocument, id: string): number {
  const index = doc.notes.findIndex((note) => note.id === id);
  if (index < 0) {
    throw new NoteNotFoundError(id);
  }
  return index;
}

export function draftFromInput(input: NoteInput, now: Date): NoteDraft | null {
  if (!input.text.trim()) {
    return null;
  }
  const draft: NoteDraft = {
    text: input.text.replace(/\r\n/g, '\n'),
    scope: normalizeScope(input.scope),
    priority: normalizePriority(input.priority),
    remind: input.remind,
    interval: input.interval,
    updatedAt: now.toISOString(),
  };
  if (input.interval === 'custom' && typeof input.customMinutes === 'number') {
    draft.customMinutes = input.customMinutes;
  }
  const remindDate = normalizeRemindDate(input.remindDate);
  const remindTime = normalizeRemindTime(input.remindTime);
  if (remindDate) {
    draft.remindDate = remindDate;
  }
  if (remindTime) {
    draft.remindTime = remindTime;
  }
  const tag = normalizeTag(input.tag);
  if (tag) {
    draft.tag = tag;
  }
  return draft;
}

export function intervalOfNote(note: Note, fallback: IntervalId): IntervalId {
  return note.reminder ? intervalIdOf(note.reminder) : fallback;
}
