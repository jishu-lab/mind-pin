import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NoteStore, type StoreOptions } from '../src/store/note-store';
import type { NoteInput } from '../src/types';

export async function tempDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(tmpdir(), 'pingnotes-'));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export function testStore(file: string, options: StoreOptions = {}): NoteStore {
  return new NoteStore(file, options);
}

export function input(overrides: Partial<NoteInput> = {}): NoteInput {
  return {
    text: 'Check Stripe webhook retry timeout on 504s',
    scope: 'feat/auth-flow',
    priority: 'none',
    tag: null,
    remind: false,
    interval: '30min',
    ...overrides,
  };
}
