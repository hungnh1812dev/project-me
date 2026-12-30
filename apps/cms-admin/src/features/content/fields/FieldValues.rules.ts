import { PAGE_METADATA_LIMITS, SITE_PATH_PATTERN } from '../Content.constants';

const DATETIME_LOCAL_LENGTH = 16;
const PAD_WIDTH = 2;

const pad = (value: number) => String(value).padStart(PAD_WIDTH, '0');

/** A stored text-like value as form text; null becomes ''. */
export function textToForm(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Form text back to the API; '' means "no value" (null). */
export function textToApi(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** A number as text; decimals already arrive as strings. */
export function numberToForm(value: unknown): string {
  return typeof value === 'number' || typeof value === 'string' ? String(value) : '';
}

/** Integer, float and double go to the API as JS numbers (biginteger stays a digit string). */
export function numberToApi(value: unknown): number | null {
  const text = textToApi(value);
  return text === null ? null : Number(text);
}

export function booleanToForm(value: unknown): boolean {
  return value === true;
}

/** ISO instant -> the local `YYYY-MM-DDTHH:mm` a datetime-local input shows. */
export function datetimeToForm(value: unknown): string {
  if (typeof value !== 'string' || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local =
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return local.slice(0, DATETIME_LOCAL_LENGTH);
}

/** Local `YYYY-MM-DDTHH:mm` -> ISO instant with the browser's offset applied. */
export function datetimeToApi(value: unknown): string | null {
  const text = textToApi(value);
  if (text === null) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const JSON_INDENT = 2;

export function jsonToForm(value: unknown): string {
  return value === null || value === undefined ? '' : JSON.stringify(value, null, JSON_INDENT);
}

/** Form JSON text -> value; blank or unparsable text is null (validation runs first). */
export function jsonToApi(value: unknown): unknown {
  const text = textToApi(value);
  if (text === null || text.trim() === '') return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** The inputs of a `metadata` field (CE-24), flat: the stored `image` and `openGraph` groups are two keys each. */
export interface PageMetadataForm {
  title: string;
  description: string;
  shareTitle: string;
  shareDescription: string;
  imageUrl: string;
  imageAlt: string;
  canonical: string;
  isHiddenFromSearch: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A stored page metadata value as the form's inputs; a missing key is an empty input. */
export function pageMetadataToForm(value: unknown): PageMetadataForm {
  const stored = isRecord(value) ? value : {};
  const image = isRecord(stored.image) ? stored.image : {};
  const openGraph = isRecord(stored.openGraph) ? stored.openGraph : {};
  return {
    title: textToForm(stored.title),
    description: textToForm(stored.description),
    shareTitle: textToForm(openGraph.title),
    shareDescription: textToForm(openGraph.description),
    imageUrl: textToForm(image.url),
    imageAlt: textToForm(image.alt),
    canonical: textToForm(stored.canonical),
    isHiddenFromSearch: stored.noindex === true,
  };
}

const keptText = (value: unknown): string | undefined => {
  const text = textToForm(value).trim();
  return text === '' ? undefined : text;
};

/** An object holding only the keys that have a value, or `undefined` when none has. */
function presentKeysOf(entries: Record<string, unknown>): Record<string, unknown> | undefined {
  const kept = Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined));
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/** The inputs back to the stored value: an empty input or a switch off sends no key; nothing left is `null`. */
export function pageMetadataToApi(value: unknown): Record<string, unknown> | null {
  const form = isRecord(value) ? value : {};
  return (
    presentKeysOf({
      title: keptText(form.title),
      description: keptText(form.description),
      image: presentKeysOf({ url: keptText(form.imageUrl), alt: keptText(form.imageAlt) }),
      openGraph: presentKeysOf({
        title: keptText(form.shareTitle),
        description: keptText(form.shareDescription),
      }),
      canonical: keptText(form.canonical),
      noindex: form.isHiddenFromSearch === true ? true : undefined,
    }) ?? null
  );
}

/** Why the form refuses a page metadata text (CM-18); the same rules cms-api checks. */
export type PageMetadataProblem = 'tooLong' | 'lineBreak' | 'notImageAddress' | 'notSitePath';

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

/** Characters of a text as cms-api counts them: trimmed, by code point. */
export const pageMetadataLengthOf = (text: string): number => [...text.trim()].length;

/** The first rule a text breaks, or `null`. An empty text is fine: it sends no key. */
export function pageMetadataTextProblem(
  text: string,
  maxLength: number,
): PageMetadataProblem | null {
  const trimmed = text.trim();
  if (hasControlCharacter(trimmed)) return 'lineBreak';
  return pageMetadataLengthOf(trimmed) > maxLength ? 'tooLong' : null;
}

/** As the text problem, then the address rule: `isAddress` decides the problem an address of the wrong shape gets. */
function addressProblem(
  text: string,
  isAddress: (trimmed: string) => boolean,
  problem: PageMetadataProblem,
): PageMetadataProblem | null {
  const trimmed = text.trim();
  const textProblem = pageMetadataTextProblem(trimmed, PAGE_METADATA_LIMITS.addressMaxLength);
  if (textProblem !== null) return textProblem;
  return trimmed === '' || isAddress(trimmed) ? null : problem;
}

const isSitePath = (text: string) => SITE_PATH_PATTERN.test(text);

export const pageMetadataImageAddressProblem = (text: string) =>
  addressProblem(text, (trimmed) => isHttpsUrl(trimmed) || isSitePath(trimmed), 'notImageAddress');

export const pageMetadataCanonicalProblem = (text: string) =>
  addressProblem(text, isSitePath, 'notSitePath');
