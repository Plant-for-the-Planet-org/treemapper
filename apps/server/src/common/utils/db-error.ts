import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';

/**
 * Tells a fault of ours (database down, deadlock, failover, a missing
 * migration) from a record the database refused.
 *
 * The mobile app decides what to do with a record from the status alone. Any
 * 4xx other than 401/408/429 means "this record is wrong": it leaves the sync
 * queue as "Fix Required" and waits for a person. A 5xx stays in the queue and
 * goes up with the next sync. So a short database fault answered with a 400
 * parks good field data.
 */

// SQLSTATE classes that are about the values sent: data exception, constraint
// violation, view check, raised in SQL. Sending the same values again fails
// again.
const RECORD_FAULT_CLASSES = new Set(['22', '23', '44', 'P0']);

const NETWORK_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE',
  'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH',
]);

// pg and pg-pool throw these as plain errors without any code.
const CONNECTION_MESSAGE =
  /connection terminated|timeout exceeded when trying to connect|client has encountered a connection error|client was closed|query read timeout/i;

const isSqlState = (code: unknown): code is string =>
  typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) && /\d/.test(code);

export function isTemporaryDbError(error: unknown): boolean {
  // drizzle wraps the driver error, so the code sits on `cause`.
  let current: any = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const code = current.code;
    if (isSqlState(code)) {
      // A random id that was already taken. The next try makes a new one.
      if (code === '23505') return true;
      // PostGIS reports a geometry it cannot read as an internal error.
      if (code === 'XX000') return false;
      return !RECORD_FAULT_CLASSES.has(code.slice(0, 2));
    }
    if (NETWORK_CODES.has(code)) return true;
    if (typeof current.message === 'string' && CONNECTION_MESSAGE.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}

/**
 * The exception to throw from a write the mobile app syncs: our own exceptions
 * as they are, 503 for a temporary fault, 400 for everything else.
 */
export function toSyncException(error: any, action: string): HttpException {
  if (error instanceof HttpException) return error;
  if (isTemporaryDbError(error)) {
    return new ServiceUnavailableException({
      message: 'The server could not save this right now. Please try again.',
      code: 'temporarily_unavailable',
    });
  }
  return new BadRequestException(`${action}: ${error?.message || String(error)}`);
}
