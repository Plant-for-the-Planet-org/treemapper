import {
  emailDomainOf,
  isEligibleForDomainJoin,
  isPublicEmailDomain,
  normalizeJoinDomain,
} from './join-domain.util';

describe('normalizeJoinDomain', () => {
  it('lowercases and trims', () => {
    expect(normalizeJoinDomain('  BeaconHouse.EDU.pk ')).toEqual({ ok: true, domain: 'beaconhouse.edu.pk' });
  });

  it('drops a leading @ and a trailing dot', () => {
    expect(normalizeJoinDomain('@school.org.')).toEqual({ ok: true, domain: 'school.org' });
  });

  it('keeps only the domain of a pasted address', () => {
    expect(normalizeJoinDomain('student@student.school.org')).toEqual({ ok: true, domain: 'student.school.org' });
  });

  it('accepts punycode top-level domains', () => {
    expect(normalizeJoinDomain('schule.xn--p1ai')).toEqual({ ok: true, domain: 'schule.xn--p1ai' });
  });

  it.each([
    [''],
    ['   '],
    ['localhost'],
    ['school'],
    ['school.'],
    ['-school.org'],
    ['school-.org'],
    ['sch ool.org'],
    ['school..org'],
    ['school.o'],
    ['school.123'],
    ['https://school.org'],
    ['school.org/path'],
    [`${'a'.repeat(64)}.org`],
  ])('rejects %p as invalid', (input) => {
    expect(normalizeJoinDomain(input)).toEqual({ ok: false, reason: 'invalid_domain' });
  });

  it('rejects anything that is not a string', () => {
    expect(normalizeJoinDomain(undefined)).toEqual({ ok: false, reason: 'invalid_domain' });
    expect(normalizeJoinDomain(42)).toEqual({ ok: false, reason: 'invalid_domain' });
  });

  it.each([
    ['gmail.com'],
    ['GMAIL.COM'],
    ['@outlook.com'],
    ['privaterelay.appleid.com'],
    ['yahoo.co.uk'],
    ['hotmail.fr'],
    ['outlook.com.br'],
  ])('rejects the public provider %p', (input) => {
    expect(normalizeJoinDomain(input)).toEqual({ ok: false, reason: 'public_email_domain' });
  });
});

describe('isPublicEmailDomain', () => {
  it('does not flag an organization that merely starts with a provider word', () => {
    expect(isPublicEmailDomain('live.school.edu')).toBe(false);
    expect(isPublicEmailDomain('outlook-academy.org')).toBe(false);
  });

  it('does not flag a subdomain of an organization', () => {
    expect(isPublicEmailDomain('student.beaconhouse.edu.pk')).toBe(false);
  });
});

describe('emailDomainOf', () => {
  it('returns the lowercase domain', () => {
    expect(emailDomainOf('Ali.Khan@BeaconHouse.edu.pk')).toBe('beaconhouse.edu.pk');
  });

  it('uses the last @', () => {
    expect(emailDomainOf('"odd@name"@school.org')).toBe('school.org');
  });

  it('matches exactly, so a subdomain stays a subdomain', () => {
    expect(emailDomainOf('a@student.school.org')).toBe('student.school.org');
  });

  it('returns null without a domain part', () => {
    expect(emailDomainOf('no-at-sign')).toBeNull();
    expect(emailDomainOf('trailing@')).toBeNull();
    expect(emailDomainOf(null)).toBeNull();
  });
});

describe('isEligibleForDomainJoin', () => {
  it('is true for someone in no real project who runs no workspace', () => {
    expect(isEligibleForDomainJoin({ realProjectCount: 0, managesWorkspace: false })).toBe(true);
  });

  it('is false once the user is in a real project', () => {
    expect(isEligibleForDomainJoin({ realProjectCount: 1, managesWorkspace: false })).toBe(false);
  });

  it('is false for a workspace owner or admin, who needs no project row', () => {
    expect(isEligibleForDomainJoin({ realProjectCount: 0, managesWorkspace: true })).toBe(false);
  });
});
