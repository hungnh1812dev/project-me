/** Caps of a content value (D28 point 2, canonical-values "Input caps"); lengths in Unicode code points. */
export const VALUE_CAPS = {
  textMaxLength: 1_000,
  stringMaxLength: 20_000,
  /** Counted before sanitizing. */
  richtextMaxLength: 200_000,
  /** Serialized as JSON. */
  jsonMaxBytes: 64 * 1024,
  /** Arrays and objects inside one another; a scalar is at level 0. */
  jsonMaxDepth: 20,
} as const;

/** Length in Unicode code points, as the caps of D28 point 2 count it; UTF-16 units bound it from above. */
function isLongerThan(text: string, maxLength: number): boolean {
  return text.length > maxLength && Array.from(text).length > maxLength;
}

/** The cap rule of a text type; a value that is not a string is left to the type check. */
export function textCap(maxLength: number): (value: unknown) => string | undefined {
  return (value) =>
    typeof value === 'string' && isLongerThan(value, maxLength)
      ? `is longer than ${maxLength} characters`
      : undefined;
}

/** Levels are counted with an own stack: a body may hold more of them than the call stack. */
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

/** Depth first: serializing a value nested too deep would overflow the call stack. */
export function jsonCap(value: unknown): string | undefined {
  if (isDeeperThan(value, VALUE_CAPS.jsonMaxDepth)) {
    return `is nested deeper than ${VALUE_CAPS.jsonMaxDepth} levels`;
  }
  return Buffer.byteLength(JSON.stringify(value)) > VALUE_CAPS.jsonMaxBytes
    ? `is larger than ${VALUE_CAPS.jsonMaxBytes} bytes`
    : undefined;
}
