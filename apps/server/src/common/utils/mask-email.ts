/** "jane.doe@example.org" -> "j***@example.org". For log lines only. */
export function maskEmail(email: string | null | undefined): string {
  if (!email || typeof email !== 'string') return 'unknown';
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
}
