import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  CMS_API_AUTH_ERROR_CODES,
  HUMAN_CHECK_ERROR_CODES,
  LOGIN_CODE_LENGTH,
  READ_ACTION,
} from '../auth/Auth.constants';
import {
  CLOUDINARY_IMAGE_ORIGIN,
  PAGE_METADATA_KEY_PATHS,
  PAGE_METADATA_LIMITS,
  PAGE_METADATA_TWITTER_CARDS,
  RICHTEXT_TEXT_ALIGNMENTS,
  RICHTEXT_TEXT_COLOR_HEXES,
  SITE_PATH_PATTERN,
} from '../security/Security.constants';

interface PublicConstants {
  otp: { digits: number };
  totp: { digits: number };
  errorCodes: {
    auth: Record<string, string>;
    humanCheck: Record<string, string>;
  };
  permissionActions: string[];
  richtextTextColors: { name: string; hex: string | null }[];
  richtextTextAlignments: string[];
  pageMetadataLimits: Record<string, number>;
  pageMetadataTwitterCards: string[];
  pageMetadataKeyPaths: string[];
  sitePathPattern: string;
}

const published: PublicConstants = JSON.parse(
  readFileSync(resolve(process.cwd(), '../cms-api/content/public-constants.json'), 'utf8'),
) as PublicConstants;

describe('web constants against the cms-api public constants', () => {
  it('uses the one login code length of the email and authenticator codes', () => {
    expect(LOGIN_CODE_LENGTH).toBe(published.otp.digits);
    expect(LOGIN_CODE_LENGTH).toBe(published.totp.digits);
  });

  it('uses published auth codes and the published read action', () => {
    const publishedAuth = Object.values(published.errorCodes.auth);
    for (const code of Object.values(CMS_API_AUTH_ERROR_CODES)) {
      expect(publishedAuth).toContain(code);
    }
    expect(published.permissionActions).toContain(READ_ACTION);
  });

  it('uses the published human check codes', () => {
    expect(HUMAN_CHECK_ERROR_CODES).toEqual(published.errorCodes.humanCheck);
  });

  it('pins the richtext palette and alignments in both directions', () => {
    const publishedHexes = published.richtextTextColors.flatMap(({ hex }) => (hex ? [hex] : []));
    expect([...RICHTEXT_TEXT_COLOR_HEXES]).toEqual(publishedHexes);
    expect([...RICHTEXT_TEXT_ALIGNMENTS]).toEqual(published.richtextTextAlignments);
  });

  it('serves richtext images from the one https delivery origin', () => {
    expect(new URL(CLOUDINARY_IMAGE_ORIGIN).origin).toBe(CLOUDINARY_IMAGE_ORIGIN);
    expect(CLOUDINARY_IMAGE_ORIGIN.startsWith('https://')).toBe(true);
  });

  it('pins the page metadata caps, cards, key paths and the site path pattern', () => {
    expect(PAGE_METADATA_LIMITS).toEqual(published.pageMetadataLimits);
    expect([...PAGE_METADATA_TWITTER_CARDS]).toEqual(published.pageMetadataTwitterCards);
    expect([...PAGE_METADATA_KEY_PATHS]).toEqual(published.pageMetadataKeyPaths);
    expect(SITE_PATH_PATTERN.source).toBe(published.sitePathPattern);
  });
});
