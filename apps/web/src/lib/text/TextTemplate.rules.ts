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
