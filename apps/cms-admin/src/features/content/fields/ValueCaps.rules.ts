import { FIELD_TYPE, VALUE_CAPS } from '../Content.constants';

/** Why a value is over its cap; lengths in code points, sizes in bytes. */
export type ValueCapProblem =
  | { kind: 'tooLong'; limit: number; actual: number }
  | { kind: 'tooLarge'; limit: number }
  | { kind: 'tooDeep'; limit: number };

type CapRule = (formText: string) => ValueCapProblem | null;

/** UTF-16 units bound the code points from above, so short text needs no count. */
const textCap =
  (limit: number): CapRule =>
  (text) => {
    if (text.length <= limit) return null;
    const actual = Array.from(text).length;
    return actual > limit ? { kind: 'tooLong', limit, actual } : null;
  };

function isDeeperThan(root: unknown, maxDepth: number): boolean {
  const pending = [{ value: root, depth: 0 }];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    const { value, depth } = current;
    if (typeof value !== 'object' || value === null) continue;
    if (depth === maxDepth) return true;
    for (const child of Object.values(value) as unknown[]) {
      pending.push({ value: child, depth: depth + 1 });
    }
  }
  return false;
}

/** Measures the value as it is sent; text that is not JSON is left to the JSON check. */
const jsonCap: CapRule = (text) => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const { jsonMaxDepth, jsonMaxBytes } = VALUE_CAPS;
  if (isDeeperThan(value, jsonMaxDepth)) return { kind: 'tooDeep', limit: jsonMaxDepth };
  return new TextEncoder().encode(JSON.stringify(value)).length > jsonMaxBytes
    ? { kind: 'tooLarge', limit: jsonMaxBytes }
    : null;
};

const CAP_RULES: Readonly<Record<string, CapRule>> = {
  [FIELD_TYPE.TEXT]: textCap(VALUE_CAPS.textMaxLength),
  [FIELD_TYPE.STRING]: textCap(VALUE_CAPS.stringMaxLength),
  [FIELD_TYPE.RICHTEXT]: textCap(VALUE_CAPS.richtextMaxLength),
  [FIELD_TYPE.JSON]: jsonCap,
};

/** The cap of D28 point 2 a form value breaks, counted as cms-api counts it; null when there is none. */
export function valueCapProblemOf(type: string, formValue: unknown): ValueCapProblem | null {
  return typeof formValue === 'string' ? (CAP_RULES[type]?.(formValue) ?? null) : null;
}
