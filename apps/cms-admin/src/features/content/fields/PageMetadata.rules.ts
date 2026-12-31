import { z } from 'zod';

import {
  PAGE_METADATA_LIMITS,
  PAGE_METADATA_TWITTER_CARDS,
  SITE_PATH_PATTERN,
} from '../Content.constants';

/** What the check found wrong with a `metadata` value (CM-18); the copy turns it into a sentence. */
export type PageMetadataProblemKind =
  | 'notObject'
  | 'unknownKey'
  | 'tooLong'
  | 'tooMany'
  | 'lineBreak'
  | 'notImageAddress'
  | 'notSitePath'
  | 'notAllowed'
  | 'notValid';

export interface PageMetadataProblem {
  /** Where the first failing value sits, e.g. `openGraph.images[0].url`; empty for the whole value. */
  path: string;
  kind: PageMetadataProblemKind;
  /** The cap broken, for `tooLong` and `tooMany`. */
  limit?: number | undefined;
}

const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;
const HTTPS_START = /^https:\/\/[^/\\\s]/;

function hasControlCharacter(text: string): boolean {
  return [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= LAST_C0_CONTROL_CODE || code === DELETE_CODE;
  });
}

function isHttpsUrl(text: string): boolean {
  if (!HTTPS_START.test(text)) return false;
  try {
    const url = new URL(text);
    return (
      url.protocol === 'https:' && url.hostname !== '' && url.username === '' && url.password === ''
    );
  } catch {
    return false;
  }
}

const isSitePath = (text: string) => SITE_PATH_PATTERN.test(text);
const isImageAddress = (text: string) => isHttpsUrl(text) || isSitePath(text);

/** A text as cms-api reads it: trimmed, counted by code point, no control character; an empty text is absent. */
function textOf(
  maxLength: number,
  address?: { isValid: (text: string) => boolean; problem: PageMetadataProblemKind },
) {
  return z.string().superRefine((raw, ctx) => {
    const text = raw.trim();
    const fail = (message: PageMetadataProblemKind) =>
      ctx.addIssue({ code: 'custom', message, params: { limit: maxLength } });
    if (hasControlCharacter(text)) return fail('lineBreak');
    if ([...text].length > maxLength) return fail('tooLong');
    if (address && text !== '' && !address.isValid(text)) return fail(address.problem);
  });
}

const imageAddress = textOf(PAGE_METADATA_LIMITS.addressMaxLength, {
  isValid: isImageAddress,
  problem: 'notImageAddress',
});

const imageSchema = z.union([
  imageAddress,
  z.strictObject({
    url: imageAddress,
    alt: textOf(PAGE_METADATA_LIMITS.imageAltMaxLength).optional(),
  }),
]);

const imagesSchema = z.union([
  imageSchema,
  z.array(imageSchema).max(PAGE_METADATA_LIMITS.imagesMaxEntries),
]);

const keywordSchema = textOf(PAGE_METADATA_LIMITS.keywordMaxLength);
const titleSchema = textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional();
const descriptionSchema = textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional();

const pageMetadataSchema = z.strictObject({
  title: titleSchema,
  description: descriptionSchema,
  keywords: z
    .union([keywordSchema, z.array(keywordSchema).max(PAGE_METADATA_LIMITS.keywordsMaxEntries)])
    .optional(),
  openGraph: z
    .strictObject({
      title: titleSchema,
      description: descriptionSchema,
      images: imagesSchema.optional(),
    })
    .optional(),
  twitter: z
    .strictObject({
      card: z.enum(PAGE_METADATA_TWITTER_CARDS).optional(),
      title: titleSchema,
      description: descriptionSchema,
      images: imagesSchema.optional(),
    })
    .optional(),
  alternates: z
    .strictObject({
      canonical: textOf(PAGE_METADATA_LIMITS.addressMaxLength, {
        isValid: isSitePath,
        problem: 'notSitePath',
      }).optional(),
    })
    .optional(),
});

type Issue = z.core.$ZodIssue;

/** An issue with its path from the root of the value. */
interface LocatedIssue {
  issue: Issue;
  path: readonly PropertyKey[];
}

const pathText = (segments: readonly PropertyKey[]): string =>
  segments.reduce<string>((text, segment) => {
    if (typeof segment === 'number') return `${text}[${segment}]`;
    return text === '' ? String(segment) : `${text}.${String(segment)}`;
  }, '');

/**
 * A union reports one issue list per branch, with paths relative to the union; the branch that
 * matches the value's shape names the real problem, so a branch that only says "wrong type" loses.
 */
function leafOf({ issue, path }: LocatedIssue): LocatedIssue {
  const own = { issue, path: [...path, ...issue.path] };
  if (issue.code !== 'invalid_union') return own;
  const leaves = issue.errors.flatMap((branch) =>
    branch[0] ? [leafOf({ issue: branch[0], path: own.path })] : [],
  );
  const isShapeMismatch = (leaf: LocatedIssue) =>
    (leaf.issue.code === 'invalid_type' || leaf.issue.code === 'invalid_union') &&
    leaf.path.length === own.path.length;
  return leaves.find((leaf) => !isShapeMismatch(leaf)) ?? own;
}

function problemOf({ issue, path: segments }: LocatedIssue): PageMetadataProblem {
  const path = pathText(segments);
  switch (issue.code) {
    case 'unrecognized_keys':
      return { path: pathText([...segments, issue.keys[0] ?? '']), kind: 'unknownKey' };
    case 'custom': {
      const limit = (issue.params as { limit?: number } | undefined)?.limit;
      return { path, kind: issue.message as PageMetadataProblemKind, limit };
    }
    case 'too_big':
      return { path, kind: 'tooMany', limit: Number(issue.maximum) };
    case 'invalid_value':
      return { path, kind: 'notAllowed' };
    case 'invalid_type':
      return { path, kind: path === '' ? 'notObject' : 'notValid' };
    default:
      return { path, kind: 'notValid' };
  }
}

/**
 * The first rule the form text of a `metadata` field breaks (CM-18), or `null`. Blank text and text
 * that is not JSON give `null`: the JSON input reports the second, a blank editor sends `null`.
 */
export function pageMetadataProblemOf(text: string): PageMetadataProblem | null {
  if (text.trim() === '') return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (value === null) return null;
  const parsed = pageMetadataSchema.safeParse(value);
  const first = parsed.success ? undefined : parsed.error.issues[0];
  return first === undefined ? null : problemOf(leafOf({ issue: first, path: [] }));
}
