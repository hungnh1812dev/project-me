import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

import {
  E2E_VISITOR_ROLE,
  NOTES_MAX_LENGTH,
  OTP_DIGITS,
  OTP_IN_MAIL,
  REFRESH_COOKIE_NAME,
  REVIEWER_ERROR_CODES,
  REVIEWER_READABLE_SYSTEM_SUBJECTS,
  TOTP_PERIOD_SECONDS,
} from '../src/E2e.constants';

interface PublicConstants {
  otp: { digits: number };
  totp: { periodSeconds: number };
  refreshCookieName: string;
  reviewerNoteLimits: { TEXT_MAX_LENGTH: number };
  reviewerVisitorRoles: string[];
  errorCodes: {
    reviewer: { PASS_INVALID: string };
    access: { REVIEWER_READ_ONLY: string };
  };
  systemSubjects: Record<string, string[]>;
}

const PUBLIC_CONSTANTS_PATH = '../cms-api/content/public-constants.json';

const published = JSON.parse(
  readFileSync(resolve(process.cwd(), PUBLIC_CONSTANTS_PATH), 'utf8'),
) as PublicConstants;

/** R3-24c: e2e constants mirror the cms-api public contract snapshot. */
test.describe('e2e constants match the cms-api public constants', () => {
  test('refresh cookie name', () => {
    expect(REFRESH_COOKIE_NAME).toBe(published.refreshCookieName);
  });

  test('reviewer notes limit', () => {
    expect(NOTES_MAX_LENGTH).toBe(published.reviewerNoteLimits.TEXT_MAX_LENGTH);
  });

  test('reviewer visitor role', () => {
    expect(published.reviewerVisitorRoles).toContain(E2E_VISITOR_ROLE);
  });

  test('reviewer error codes', () => {
    expect(REVIEWER_ERROR_CODES.PASS_INVALID).toBe(published.errorCodes.reviewer.PASS_INVALID);
    expect(REVIEWER_ERROR_CODES.READ_ONLY).toBe(published.errorCodes.access.REVIEWER_READ_ONLY);
  });

  test('backups is a read-only system subject and every reviewer-readable subject is published', () => {
    expect(published.systemSubjects.backups).toEqual(['read']);
    for (const subject of REVIEWER_READABLE_SYSTEM_SUBJECTS) {
      expect(published.systemSubjects[subject]).toContain('read');
    }
  });

  test('TOTP period', () => {
    expect(TOTP_PERIOD_SECONDS).toBe(published.totp.periodSeconds);
  });

  test('email code length', () => {
    expect(OTP_DIGITS).toBe(published.otp.digits);
    const code = '1'.repeat(published.otp.digits);
    expect(OTP_IN_MAIL.exec(`Your code\n${code}\n`)?.[1]).toBe(code);
    expect(OTP_IN_MAIL.exec(`${code}1`)).toBeNull();
  });
});
