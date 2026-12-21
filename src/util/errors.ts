export class NoteValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoteValidationError';
  }
}

export class NoteNotFoundError extends Error {
  constructor(readonly noteId: string) {
    super(`Note ${noteId} was not found.`);
    this.name = 'NoteNotFoundError';
  }
}

export type StoreReadOnlyReason = 'load-failed' | 'unsupported-schema';

export class NoteStoreReadOnlyError extends Error {
  constructor(
    message: string,
    readonly reason: StoreReadOnlyReason,
  ) {
    super(message);
    this.name = 'NoteStoreReadOnlyError';
  }
}

export function nodeCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}
