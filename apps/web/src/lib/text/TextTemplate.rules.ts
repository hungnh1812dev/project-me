const PLACEHOLDER = /\{(\w+)\}/g;

export type TextValues = Readonly<Record<string, string | number>>;

/** Fills `{name}` placeholders; a placeholder with no value stays as written. */
export function formatText(template: string, values: TextValues): string {
  return template.replace(PLACEHOLDER, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder,
  );
}

export interface PluralForms {
  one: string;
  other: string;
}

/** English plural: `one` for exactly 1, `other` for every other count. */
export function pickPlural(count: number, forms: PluralForms): string {
  return count === 1 ? forms.one : forms.other;
}

/** True when a text field holds something other than blanks: an empty field leaves its part out. */
export function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** The names of a JSON list field (a tech stack, a skill group): its non-blank strings, in order. */
export function namesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(hasText) : [];
}

const TAG = /<[^>]*>/g;
const BLOCK_END = /<\/(?:p|div|li|h[1-6]|blockquote|pre|ul|ol)>|<br\s*\/?>|<hr\s*\/?>/gi;
const WHITESPACE = /\s+/g;
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi;
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const DECIMAL_RADIX = 10;
const HEX_RADIX = 16;
const MAX_CODE_POINT = 0x10ffff;

function decodeEntity(entity: string, decimal?: string, hex?: string, name?: string): string {
  if (name !== undefined) return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
  const code =
    decimal !== undefined ? parseInt(decimal, DECIMAL_RADIX) : parseInt(hex ?? '', HEX_RADIX);
  return code > 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : entity;
}

/**
 * The text of a richtext value without tags, for a page description or structured data (AM-2, AM-19).
 * Block ends become a space, entities are decoded once (after the tags are gone, so `&lt;b&gt;`
 * stays the text "<b>"), and runs of white space collapse to one space.
 */
export function plainTextOf(html: string | null | undefined): string {
  if (typeof html !== 'string') return '';
  return html
    .replace(BLOCK_END, ' ')
    .replace(TAG, '')
    .replace(ENTITY, decodeEntity)
    .replace(WHITESPACE, ' ')
    .trim();
}
