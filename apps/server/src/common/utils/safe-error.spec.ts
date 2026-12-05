import { GENERIC_ERROR_MESSAGE, looksInternal, safeErrorText } from './safe-error';

describe('safeErrorText', () => {
  it('hides a drizzle query error with its bound values', () => {
    const msg =
      'Failed to create intervention: Failed query: insert into "intervention" ("uid", "user_id") values ($1, $2)\nparams: int_abc,42';
    expect(looksInternal(msg)).toBe(true);
    expect(safeErrorText(msg)).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('hides Postgres constraint and connection errors', () => {
    expect(looksInternal('duplicate key value violates unique constraint "user_email_unique"')).toBe(true);
    expect(looksInternal('timeout exceeded when trying to connect')).toBe(true);
    expect(looksInternal("Cannot read properties of undefined (reading 'id')")).toBe(true);
  });

  it('keeps ordinary messages', () => {
    for (const ok of [
      'Project not found',
      'Please select a site from the list',
      'You do not have access to this site.',
      'name must be shorter than or equal to 200 characters',
    ]) {
      expect(safeErrorText(ok)).toBe(ok);
    }
  });

  it('cleans each entry of a validation array', () => {
    expect(safeErrorText(['name is required', 'column "x" does not exist'])).toEqual([
      'name is required',
      GENERIC_ERROR_MESSAGE,
    ]);
  });
});
