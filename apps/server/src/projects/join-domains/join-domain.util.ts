// Rules for project join domains. No DI, no database, so the spec can cover
// them directly.

// The most join domains one project may hold (pending and approved together).
// A school or organization with more than this is better split by hand.
export const MAX_JOIN_DOMAINS_PER_PROJECT = 20;

// Free mail providers. Anyone can get an address on these, so an address there
// proves nothing about belonging to an organization. Never accepted as a join
// domain, whatever a superadmin decides. `privaterelay.appleid.com` is Apple's
// "Hide My Email" relay: thousands of unrelated people share it.
const PUBLIC_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com', 'googlemail.com',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'passport.com',
  'yahoo.com', 'ymail.com', 'rocketmail.com',
  'icloud.com', 'me.com', 'mac.com', 'privaterelay.appleid.com',
  'aol.com', 'aim.com',
  'protonmail.com', 'protonmail.ch', 'proton.me', 'pm.me',
  'tutanota.com', 'tutanota.de', 'tuta.io', 'tuta.com',
  'gmx.com', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'web.de', 't-online.de',
  'freenet.de', 'posteo.de', 'mailbox.org',
  'mail.com', 'email.com', 'inbox.com', 'zoho.com', 'zohomail.com',
  'fastmail.com', 'fastmail.fm', 'hey.com', 'duck.com', 'hushmail.com',
  'yandex.com', 'yandex.ru', 'ya.ru', 'mail.ru', 'bk.ru', 'list.ru', 'inbox.ru', 'rambler.ru',
  'qq.com', '163.com', '126.com', 'yeah.net', 'sina.com', 'sohu.com', 'aliyun.com',
  'naver.com', 'daum.net', 'hanmail.net',
  'rediffmail.com',
  'libero.it', 'virgilio.it', 'tiscali.it',
  'orange.fr', 'free.fr', 'laposte.net', 'wanadoo.fr', 'sfr.fr',
  'bol.com.br', 'uol.com.br', 'terra.com.br', 'ig.com.br',
  'seznam.cz', 'wp.pl', 'o2.pl', 'interia.pl', 'onet.pl',
  'btinternet.com', 'sky.com', 'virginmedia.com',
  'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'cox.net',
]);

// Providers that also run a country-code copy of themselves (yahoo.co.uk,
// hotmail.fr, outlook.com.br, ...). Listing every one is hopeless, so a domain
// whose first label is one of these and whose remaining labels are all short
// country / second-level parts ("co", "uk", "com", "br") counts as public too.
// "live.school.edu" stays allowed: "school" is not a short label.
const PUBLIC_PROVIDER_LABELS: ReadonlySet<string> = new Set([
  'gmail', 'googlemail', 'yahoo', 'ymail', 'hotmail', 'outlook', 'live', 'msn',
  'aol', 'icloud', 'gmx', 'yandex', 'protonmail', 'proton', 'zoho',
]);

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TLD = /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

export type NormalizedJoinDomain =
  | { ok: true; domain: string }
  | { ok: false; reason: 'invalid_domain' | 'public_email_domain' };

/**
 * Turn whatever an admin typed into the stored form: lowercase, no "@", no
 * trailing dot. A pasted address ("student@school.edu") keeps only its domain,
 * since that is plainly what was meant. Rejects anything that is not a real
 * multi-label domain, and every public mail provider.
 */
export function normalizeJoinDomain(input: unknown): NormalizedJoinDomain {
  if (typeof input !== 'string') return { ok: false, reason: 'invalid_domain' };

  let domain = input.trim().toLowerCase();
  const at = domain.lastIndexOf('@');
  if (at !== -1) domain = domain.slice(at + 1);
  domain = domain.replace(/\.+$/, '');

  if (!domain || domain.length > 253) return { ok: false, reason: 'invalid_domain' };

  const labels = domain.split('.');
  if (labels.length < 2) return { ok: false, reason: 'invalid_domain' };
  if (!labels.every((l) => LABEL.test(l))) return { ok: false, reason: 'invalid_domain' };
  if (!TLD.test(labels[labels.length - 1])) return { ok: false, reason: 'invalid_domain' };

  if (isPublicEmailDomain(domain)) return { ok: false, reason: 'public_email_domain' };

  return { ok: true, domain };
}

export function isPublicEmailDomain(domain: string): boolean {
  if (PUBLIC_EMAIL_DOMAINS.has(domain)) return true;
  const [first, ...rest] = domain.split('.');
  return PUBLIC_PROVIDER_LABELS.has(first) && rest.length <= 2 && rest.every((l) => l.length <= 3);
}

/**
 * The domain of a user's email, in the same form `normalizeJoinDomain` stores.
 * Matching is exact on purpose: `student.school.edu` does not match a project
 * that listed `school.edu`. Returns null for anything without a domain part.
 */
export function emailDomainOf(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const at = email.lastIndexOf('@');
  if (at === -1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase().replace(/\.+$/, '');
  return domain || null;
}

/**
 * Domain join is for people who are not on a team yet. A user qualifies while
 * they are a member of no real project and run no workspace.
 *
 * A personal project does not count. The mobile app creates one on its own the
 * first time it syncs field data that has no project, and it also sets the
 * user's primary workspace, so neither of those says anything about whether
 * the user belongs to an organization. Workspace owners and admins are left out
 * because they can reach projects without any `project_member` row.
 */
export function isEligibleForDomainJoin(input: {
  realProjectCount: number;
  managesWorkspace: boolean;
}): boolean {
  return input.realProjectCount === 0 && !input.managesWorkspace;
}
