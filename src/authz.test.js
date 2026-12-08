import { describe, it, expect } from 'vitest';
import { isAllowedEmail, parseAllowlist, describePolicy, normalizeDomain } from './authz';

const policy = { domain: 'studio-ksp.com', allowlist: ['watershed.heritage@gmail.com'] };

describe('isAllowedEmail', () => {
  it('allows the company domain', () => {
    expect(isAllowedEmail('staff@studio-ksp.com', policy)).toBe(true);
    expect(isAllowedEmail('Staff@Studio-KSP.com', policy)).toBe(true);
  });

  it('allows a whitelisted address on another domain', () => {
    expect(isAllowedEmail('watershed.heritage@gmail.com', policy)).toBe(true);
    expect(isAllowedEmail('  Watershed.Heritage@Gmail.com ', policy)).toBe(true);
  });

  it('rejects other gmail accounts', () => {
    expect(isAllowedEmail('someone.else@gmail.com', policy)).toBe(false);
  });

  it('rejects look-alike domains', () => {
    expect(isAllowedEmail('x@evil-studio-ksp.com', policy)).toBe(false);
    expect(isAllowedEmail('x@studio-ksp.com.evil.com', policy)).toBe(false);
    expect(isAllowedEmail('x@sub.studio-ksp.com', policy)).toBe(false);
  });

  it('rejects empty input', () => {
    expect(isAllowedEmail('', policy)).toBe(false);
    expect(isAllowedEmail(null, policy)).toBe(false);
  });

  it('accepts an allowlist given as a comma separated string', () => {
    expect(isAllowedEmail('a@gmail.com', { allowlist: 'a@gmail.com, b@gmail.com' })).toBe(true);
    expect(isAllowedEmail('c@gmail.com', { allowlist: 'a@gmail.com, b@gmail.com' })).toBe(false);
  });

  it('keeps the old behaviour when nothing is configured', () => {
    expect(isAllowedEmail('anyone@gmail.com', {})).toBe(true);
    expect(isAllowedEmail('anyone@gmail.com', { domain: '', allowlist: [] })).toBe(true);
  });

  it('accepts a domain written with a leading @', () => {
    expect(isAllowedEmail('staff@studio-ksp.com', { domain: '@studio-ksp.com' })).toBe(true);
  });
});

describe('helpers', () => {
  it('normalizes domains', () => {
    expect(normalizeDomain(' @Studio-KSP.com ')).toBe('studio-ksp.com');
  });

  it('parses allowlists', () => {
    expect(parseAllowlist(' A@x.com , ,b@y.com ')).toEqual(['a@x.com', 'b@y.com']);
  });

  it('describes the policy for error messages', () => {
    expect(describePolicy(policy)).toBe('@studio-ksp.com ドメイン または 許可済みアカウント 1件');
    expect(describePolicy({ domain: 'studio-ksp.com' })).toBe('@studio-ksp.com ドメイン');
    expect(describePolicy({ allowlist: ['a@b.com'] })).toBe('許可済みアカウント 1件');
  });
});
