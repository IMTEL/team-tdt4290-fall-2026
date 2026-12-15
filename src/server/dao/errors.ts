/** The most a template's `content` may take, as JSON. The same limit RAGdoll had. */
export const MAX_TEMPLATE_CONTENT_BYTES = 64 * 1024;

/** The most a counsellor's settings may take, as JSON. The same limit RAGdoll had. */
export const MAX_SETTINGS_BYTES = 16 * 1024;

/** A record too large to store. Routes answer 413. */
export class TooLargeError extends Error {
  constructor(what: string, maxBytes: number) {
    super(`${what} must be at most ${maxBytes} bytes`);
    this.name = 'TooLargeError';
  }
}

/** The database is not configured, e.g. MONGODB_URI is missing. Routes answer 500. */
export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

/** Throws TooLargeError if `value` takes more than `maxBytes` as JSON. */
export function assertMaxBytes(value: unknown, maxBytes: number, what: string): void {
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > maxBytes) {
    throw new TooLargeError(what, maxBytes);
  }
}
