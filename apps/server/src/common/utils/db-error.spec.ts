import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { isRecordFault, isTemporaryDbError, toSyncException } from './db-error';

const pgError = (code: string) => Object.assign(new Error('x'), { code });
// drizzle wraps the driver error
const wrapped = (cause: Error) => Object.assign(new Error('Failed query: select 1'), { cause });

describe('isTemporaryDbError', () => {
  it.each(['57P01', '08006', '40P01', '53300', '55P03', '42703', '25006', '23505'])('%s is ours: try again', (code) => {
    expect(isTemporaryDbError(wrapped(pgError(code)))).toBe(true);
  });

  it.each(['23514', '23503', '22P02', '22023', 'XX000'])('%s is about the record: do not', (code) => {
    expect(isTemporaryDbError(wrapped(pgError(code)))).toBe(false);
  });

  it('knows a lost connection without a database code', () => {
    expect(isTemporaryDbError(pgError('ECONNREFUSED'))).toBe(true);
    expect(isTemporaryDbError(pgError('EPIPE'))).toBe(true);
    expect(isTemporaryDbError(wrapped(new Error('Connection terminated unexpectedly')))).toBe(true);
    expect(isTemporaryDbError(new Error('timeout exceeded when trying to connect'))).toBe(true);
  });

  it('leaves everything else alone', () => {
    expect(isTemporaryDbError(new TypeError('x is undefined'))).toBe(false);
    expect(isTemporaryDbError(undefined)).toBe(false);
    expect(isTemporaryDbError('Location issue')).toBe(false);
  });
});

describe('toSyncException', () => {
  it('keeps our own exceptions, and picks 503 or 400 for the rest', () => {
    const own = new NotFoundException('Site not found');
    expect(toSyncException(own, 'Failed')).toBe(own);
    expect(toSyncException(wrapped(pgError('57P01')), 'Failed').getStatus()).toBe(503);
    expect(toSyncException(wrapped(pgError('23514')), 'Failed')).toBeInstanceOf(BadRequestException);
  });

  // The phone parks a record that gets a 400, until somebody edits it.
  it('answers 500 for a bug of ours, so the phone keeps the record in its queue', () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const bug = new TypeError("Cannot read properties of undefined (reading 'id')");
    const answer = toSyncException(bug, 'Failed');
    expect(answer.getStatus()).toBe(500);
    expect(answer.message).not.toContain('undefined');
    expect(log).toHaveBeenCalledWith(expect.stringContaining(bug.message), bug.stack);
    expect(toSyncException(new Error('Failed to save'), 'Failed').getStatus()).toBe(500);
    expect(toSyncException(undefined, 'Failed').getStatus()).toBe(500);
    log.mockRestore();
  });

  it('answers 400 for a date that does not exist', () => {
    let error: unknown;
    try { new Date('no date').toISOString(); } catch (e) { error = e; }
    expect(isRecordFault(error)).toBe(true);
    expect(isRecordFault(wrapped(error as Error))).toBe(true);
    expect(toSyncException(error, 'Failed').getStatus()).toBe(400);
  });
});
