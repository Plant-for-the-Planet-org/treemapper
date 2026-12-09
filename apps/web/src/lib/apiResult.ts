// The shared fetchers (`customFetch`) never throw: an HTTP error, a network
// failure and a server-side refusal all come back as a resolved value with a
// non-200 `statusCode`. So `await save(); toast.success(...)` reports success
// for a save that failed, and an optimistic update is never rolled back.
//
// Wrap the result instead:
//   assertOk(await updateThing(...), 'Could not save')
// It returns the result when the call worked and throws otherwise, so the
// existing try/catch around the call does the right thing.

export type ApiResultLike = { statusCode?: number; message?: string; error?: string } | null | undefined;

// Successful responses carry statusCode 200 in the envelope whatever the
// HTTP status was (ResponseInterceptor); 201 is accepted for older routes.
export function isApiOk(result: ApiResultLike): boolean {
  return result?.statusCode === 200 || result?.statusCode === 201;
}

export class ApiResultError extends Error {
  readonly statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'ApiResultError';
    this.statusCode = statusCode;
  }
}

export function assertOk<T extends ApiResultLike>(result: T, fallbackMessage: string): T {
  if (isApiOk(result)) return result;
  throw new ApiResultError(result?.message || fallbackMessage, result?.statusCode);
}
