// Errors the AI pipeline throws. AiError carries a kind the UI acts on ('key'
// shows the AI settings banner). A stop the caller asked for is a plain Error
// named 'AbortError', so it never reads as a failure.

export type AiErrorKind = 'key' | 'network' | 'quota' | 'other';

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: AiErrorKind,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export function abortError(): Error {
  const error = new Error('Stopped.');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/** Anything thrown inside the pipeline, as an AiError. Check isAbortError first: aborts are rethrown, not mapped. */
export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  return new AiError('Something went wrong while talking to the AI provider. Try again.', 'other');
}
