export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string, error?: unknown): void;
}

export const noopLogger: Logger = {
  info() {
    return undefined;
  },
  warn() {
    return undefined;
  },
  error() {
    return undefined;
  },
};

export function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}

export function runSafely(logger: Logger, context: string, work: () => Promise<unknown> | unknown): void {
  try {
    const result = work();
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
      void (result as PromiseLike<unknown>).then(undefined, (error) => {
        logger.error(context, error);
      });
    }
  } catch (error) {
    logger.error(context, error);
  }
}
