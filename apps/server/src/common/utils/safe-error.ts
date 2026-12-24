/**
 * Keeps database and runtime internals out of API responses.
 *
 * In drizzle 0.45 a failed query throws `Failed query: <sql>\nparams: <values>`,
 * and many catch blocks pass `error.message` straight into a response, either
 * by throwing `new BadRequestException(`...${error.message}`)` or by returning
 * `{ error: error.message }`. That handed clients table and column names, ids
 * and sometimes personal data from the bound values.
 *
 * Both the exception filter and the response interceptor run every outgoing
 * error string through `safeErrorText`, so one place covers all those call
 * sites. The full text still goes to the server log.
 *
 * The status code is left alone here. The mobile app decides from it whether to
 * send a record again, and `db-error.ts` picks it where the record is saved.
 */

// Text that only ever appears in a driver, database or runtime error.
const INTERNAL_MARKERS: RegExp[] = [
  /failed query/i,
  /\bparams:/i,
  // drizzle always quotes identifiers, which keeps these off plain English
  // such as "select a site from the list".
  /\bselect\s+(?:distinct\s+)?(?:"|\*|count\()/i,
  /\binsert into\s+"/i,
  /\bupdate\s+"[^"]+"\s+set\b/i,
  /\bdelete from\s+"/i,
  /relation "[^"]*"/i,
  /column "[^"]*"/i,
  /violates (?:foreign key|unique|not-null|check) constraint/i,
  /duplicate key value/i,
  /invalid input syntax/i,
  /null value in column/i,
  /syntax error at or near/i,
  /value too long for type/i,
  /out of range for type/i,
  /canceling statement due to/i,
  /connection terminated/i,
  /timeout exceeded when trying to connect/i,
  /\bECONN(?:REFUSED|RESET)\b/,
  /\bETIMEDOUT\b/,
  /\n\s+at\s/, // a stack trace
  /Cannot read propert(?:y|ies) of/i,
  /is not a function/i,
  /is not defined/i,
];

export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

export function looksInternal(text: unknown): boolean {
  if (typeof text !== 'string' || !text) return false;
  return INTERNAL_MARKERS.some((re) => re.test(text));
}

/** The text if it is safe to show, otherwise a fixed message. */
export function safeErrorText(text: unknown, fallback = GENERIC_ERROR_MESSAGE): unknown {
  if (Array.isArray(text)) return text.map((t) => safeErrorText(t, fallback));
  return looksInternal(text) ? fallback : text;
}
