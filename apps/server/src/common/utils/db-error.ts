import {
  BadRequestException, HttpException, InternalServerErrorException, Logger, ServiceUnavailableException,
} from '@nestjs/common';

/**
 * Tells a fault of ours (database down, deadlock, failover, a missing
 * migration, a bug in our code) from a record the database refused.
 *
 * The mobile app decides what to do with a record from the status alone. Any
 * 4xx other than 401/408/429 means "this record is wrong": it leaves the sync
 * queue as "Fix Required" and waits for a person. A 5xx stays in the queue and
 * goes up with the next sync. So a fault of ours answered with a 400 parks good
 * field data, and what we cannot name is a fault of ours.
 */

// SQLSTATE classes that are about the values sent: data exception, constraint
// violation, view check, raised in SQL. Sending the same values again fails
// again.
const RECORD_FAULT_CLASSES = new Set(['22', '23', '44', 'P0']);

const logger = new Logger('SyncUpload');

const NETWORK_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE',
  'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH',
]);

// pg and pg-pool throw these as plain errors without any code.
const CONNECTION_MESSAGE =
  /connection terminated|timeout exceeded when trying to connect|client has encountered a connection error|client was closed|query read timeout/i;

const isSqlState = (code: unknown): code is string =>
  typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) && /\d/.test(code);

const isRecordState = (code: string) =>
  // A random id that was already taken. The next try makes a new one.
  code !== '23505' &&
  // PostGIS reports a geometry it cannot read as an internal error (XX000).
  (code === 'XX000' || RECORD_FAULT_CLASSES.has(code.slice(0, 2)));

/** The record itself is wrong, so sending it again fails again. */
export function isRecordFault(error: unknown): boolean {
  let current: any = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (isSqlState(current.code)) return isRecordState(current.code);
    // A date that does not exist. It never reaches the database, and only the
    // dates that were sent can be wrong.
    if (current.name === 'RangeError' && /invalid time value/i.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}

export function isTemporaryDbError(error: unknown): boolean {
  // drizzle wraps the driver error, so the code sits on `cause`.
  let current: any = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const code = current.code;
    if (isSqlState(code)) return !isRecordState(code);
    if (NETWORK_CODES.has(code)) return true;
    if (typeof current.message === 'string' && CONNECTION_MESSAGE.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}

/**
 * The exception to throw from a write the mobile app syncs: our own exceptions
 * as they are, 400 for a record that was refused, 503 for a temporary fault, and
 * 500 for everything else, which is a bug of ours. Check what a phone sends and
 * throw a BadRequestException for it; an error that just happens is not a refusal.
 */
export function toSyncException(error: any, action: string): HttpException {
  if (error instanceof HttpException) return error;
  if (isRecordFault(error)) {
    return new BadRequestException(`${action}: ${error?.message || String(error)}`);
  }
  if (isTemporaryDbError(error)) {
    return new ServiceUnavailableException({
      message: 'The server could not save this right now. Please try again.',
      code: 'temporarily_unavailable',
    });
  }
  logger.error(`${action}: ${error?.message || String(error)}`, error?.stack);
  return new InternalServerErrorException({
    message: 'Something went wrong on the server. Please try again later.',
    code: 'internal_error',
  });
}
