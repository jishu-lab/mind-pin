import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { IntervalId, Note, NoteDocument, NoteDraft, NoteInput, Priority } from '../types';
import { normalizePriority, normalizeScope, normalizeTag, normalizeText } from '../util/text';
import {
  buildReminder,
  computeNextAt,
  intervalIdOf,
  minutesForInterval,
  normalizeRemindDate,
  normalizeRemindTime,
  reminderMatches,
} from '../reminders/interval';
import { advanceReminder, snoozeReminder } from '../reminders/schedule';
import { emptyDocument, normalizeDocument } from './normalize';

export interface StoreOptions {
  now?: () => Date;
  newId?: () => string;
}

export class NoteStore {
  private document: NoteDocument = emptyDocument();
  private chain: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  loadWarning: string | undefined;

  constructor(
    private readonly filePath: string,
    private readonly options: StoreOptions = {},
  ) {}

  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      this.document = normalizeDocument(JSON.parse(raw) as unknown);
    } catch (error) {
      const code = nodeCode(error);
      if (code === 'ENOENT') {
        this.document = emptyDocument();
        return;
      }
      if (error instanceof SyntaxError) {
        await this.preserveCorruptFile();
        this.document = emptyDocument();
        this.loadWarning = 'PingNotes could not read notes.json. The previous file was kept beside it.';
        return;
      }
      throw error;
    }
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
    return this.mutate((now) => {
      const note = this.buildNote(input, now);
      this.document.notes.push(note);
      return note;
    });
  }

  update(id: string, input: NoteInput): Promise<Note> {
    return this.mutate((now) => {
      const index = this.indexOf(id);
      const existing = this.document.notes[index];
      const next = this.buildNote(input, now, existing);
      this.document.notes[index] = next;
      return next;
    });
  }

  complete(id: string): Promise<Note> {
    return this.mutate((now) => {
      const index = this.indexOf(id);
      const existing = this.document.notes[index];
      const next: Note = {
        ...existing,
        completedAt: existing.completedAt ?? now.toISOString(),
        updatedAt: now.toISOString(),
      };
      this.document.notes[index] = next;
      return next;
    });
  }

  reopen(id: string): Promise<Note> {
    return this.mutate((now) => {
      const index = this.indexOf(id);
      const existing = this.document.notes[index];
      const next: Note = {
        ...existing,
        completedAt: null,
        updatedAt: now.toISOString(),
      };
      this.document.notes[index] = next;
      return next;
    });
  }

  remove(id: string): Promise<Note> {
    return this.mutate(() => {
      const index = this.indexOf(id);
      const [removed] = this.document.notes.splice(index, 1);
      return removed;
    });
  }

  restore(note: Note): Promise<Note> {
    return this.mutate(() => {
      const index = this.document.notes.findIndex((item) => item.id === note.id);
      const copy = structuredClone(note);
      if (index >= 0) {
        this.document.notes[index] = copy;
      } else {
        this.document.notes.push(copy);
      }
      return copy;
    });
  }

  move(id: string, scope: string): Promise<Note> {
    return this.mutate((now) => {
      const index = this.indexOf(id);
      const next: Note = {
        ...this.document.notes[index],
        scope: normalizeScope(scope),
        updatedAt: now.toISOString(),
      };
      this.document.notes[index] = next;
      return next;
    });
  }

  setPriority(id: string, priority: Priority): Promise<Note> {
    return this.mutate((now) => {
      const index = this.indexOf(id);
      const next: Note = {
        ...this.document.notes[index],
        priority: normalizePriority(priority),
        updatedAt: now.toISOString(),
      };
      this.document.notes[index] = next;
      return next;
    });
  }

  snooze(ids: readonly string[], minutes: number, now = this.now()): Promise<void> {
    return this.mutate(() => {
      for (const id of ids) {
        const index = this.document.notes.findIndex((note) => note.id === id);
        if (index < 0) {
          continue;
        }
        this.document.notes[index] = snoozeReminder(this.document.notes[index], minutes, now);
      }
    }, now);
  }

  advanceDue(ids: readonly string[], now = this.now()): Promise<void> {
    return this.mutate(() => {
      const due = new Set(ids);
      for (let index = 0; index < this.document.notes.length; index += 1) {
        const note = this.document.notes[index];
        if (due.has(note.id)) {
          this.document.notes[index] = advanceReminder(note, now);
        }
      }
    }, now);
  }

  setDraft(draft: NoteDraft | null): Promise<void> {
    return this.enqueue(async () => {
      if (draft && draft.text.trim()) {
        this.document.draft = {
          text: draft.text.replace(/\r\n/g, '\n'),
          scope: normalizeScope(draft.scope),
          priority: normalizePriority(draft.priority),
          tag: normalizeTag(draft.tag),
          remind: draft.remind,
          interval: draft.interval,
          updatedAt: draft.updatedAt,
        };
        if (typeof draft.customMinutes === 'number') {
          this.document.draft.customMinutes = draft.customMinutes;
        }
        const remindDate = normalizeRemindDate(draft.remindDate);
        const remindTime = normalizeRemindTime(draft.remindTime);
        if (remindDate) {
          this.document.draft.remindDate = remindDate;
        }
        if (remindTime) {
          this.document.draft.remindTime = remindTime;
        }
      } else {
        this.document.draft = null;
      }
      await this.write();
    });
  }

  clearDraft(): Promise<void> {
    return this.setDraft(null);
  }

  private buildNote(input: NoteInput, now: Date, existing?: Note): Note {
    const text = normalizeText(input.text);
    if (!text) {
      throw new Error('A note needs a few words before it can be saved.');
    }
    const createdAt = existing?.createdAt ?? now.toISOString();
    const reminder = this.resolveReminder(existing, input, now);
    const note: Note = {
      id: existing?.id ?? this.options.newId?.() ?? crypto.randomUUID(),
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
    if (input.interval === 'custom' && !minutesForInterval('custom', input.customMinutes)) {
      throw new Error('Enter a whole number of minutes from 1 to 10080.');
    }
    if (existing?.reminder && reminderMatches(existing.reminder, input.interval, input.customMinutes, input, now)) {
      return { reminder: structuredClone(existing.reminder), snoozedUntil: existing.snoozedUntil };
    }
    if (input.interval === 'date') {
      const next = computeNextAt('date', now, input.customMinutes, input);
      if (next.getTime() <= now.getTime()) {
        throw new Error('Pick a future date and time.');
      }
    }
    return { reminder: buildReminder(input.interval, now, input.customMinutes, input), snoozedUntil: null };
  }

  private mutate<T>(work: (now: Date) => T, now = this.now()): Promise<T> {
    return this.enqueue(async () => {
      const result = work(now);
      await this.write();
      this.emit();
      return result;
    });
  }

  private indexOf(id: string): number {
    const index = this.document.notes.findIndex((note) => note.id === id);
    if (index < 0) {
      throw new Error(`Note ${id} was not found.`);
    }
    return index;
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

  private async write(): Promise<void> {
    const dir = path.dirname(this.filePath);
    await mkdir(dir, { recursive: true });
    const payload = `${JSON.stringify(this.serialize(), null, 2)}\n`;
    const tmp = path.join(dir, `.notes.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
    try {
      await writeFile(tmp, payload, 'utf8');
      await rename(tmp, this.filePath);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }

  private serialize(): NoteDocument {
    const document: NoteDocument = {
      version: 1,
      notes: this.document.notes.map((note) => {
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
    if (this.document.draft) {
      document.draft = this.document.draft;
    }
    return document;
  }

  private async preserveCorruptFile(): Promise<void> {
    try {
      await rename(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
    } catch {
      // The unreadable file stays where it is if it cannot be moved.
    }
  }
}

function nodeCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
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
