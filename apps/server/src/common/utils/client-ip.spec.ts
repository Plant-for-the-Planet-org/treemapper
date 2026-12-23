import { isInternalCall } from './client-ip';

const req = (remoteAddress: string, headers: Record<string, string> = {}) => ({ headers, socket: { remoteAddress } });

describe('isInternalCall', () => {
  it('is true for a direct call from this machine', () => {
    expect(isInternalCall(req('127.0.0.1'))).toBe(true);
    expect(isInternalCall(req('::1'))).toBe(true);
    expect(isInternalCall(req('::ffff:127.0.0.1'))).toBe(true);
  });

  it('is false for a visitor whose request came through the Next rewrite', () => {
    expect(isInternalCall(req('127.0.0.1', { 'x-forwarded-for': '203.0.113.9' }))).toBe(false);
    // Even when the visitor claims to be localhost.
    expect(isInternalCall(req('127.0.0.1', { 'x-forwarded-for': '127.0.0.1' }))).toBe(false);
  });

  it('is false for any other address', () => {
    expect(isInternalCall(req('10.1.2.3'))).toBe(false);
    expect(isInternalCall(req('203.0.113.9'))).toBe(false);
  });
});
