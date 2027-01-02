/** The hostile values of D28 point 6 and the ways a request body can carry them. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonPath = readonly (string | number)[];

/** Part of every hostile text, so an answer that echoes one is found. */
export const PROBE_MARKER = 'pr0be-mark';

const RAW_PROTO_KEY = '@@proto@@';
const RAW_HUGE_NUMBER = '@@1e400@@';
const OVER_CAP_LENGTH = 9_000;
const DEEP_LEVELS = 2_000;

const nestedArray = (levels: number): Json => {
  let value: Json = [];
  for (let level = 1; level < levels; level += 1) value = [value];
  return value;
};

export const HOSTILE_TEXTS: Readonly<Record<string, string>> = {
  'sql quote': `${PROBE_MARKER}'); DROP TABLE accounts; --`,
  'sql always true': `${PROBE_MARKER}' OR '1'='1' /* x */`,
  'like wildcards': `%_\\${PROBE_MARKER}%`,
  'script tag': `<script>alert('${PROBE_MARKER}')</script>`,
  'event handler': `<img src=x onerror="alert('${PROBE_MARKER}')">`,
  'active tags': `<a href="javascript:${PROBE_MARKER}">a</a><svg onload=${PROBE_MARKER}><iframe src="data:text/html,${PROBE_MARKER}"></iframe>`,
  'javascript link': `javascript:alert('${PROBE_MARKER}')`,
  'data link': `data:text/html,<script>${PROBE_MARKER}</script>`,
  'line break in an email': `a@example.test\r\nBcc: ${PROBE_MARKER}@example.test`,
  'line break in a name': `${PROBE_MARKER}\r\nX-Injected: 1`,
  'path traversal': `../../${PROBE_MARKER}/etc/passwd`,
  'template markers': `\${7*7}{{7*7}}%s%n${PROBE_MARKER}`,
  'nul character': `${PROBE_MARKER}\u0000`,
  'lone surrogate': `${PROBE_MARKER}\ud800`,
  'over-cap text': PROBE_MARKER + 'x'.repeat(OVER_CAP_LENGTH),
};

/** Texts no route may take, in any field. */
export const NEVER_STORED_TEXTS: readonly string[] = ['nul character', 'lone surrogate'];

export const HOSTILE_TYPES: Readonly<Record<string, Json>> = {
  'empty text': '',
  'negative number': -1,
  fraction: 1.5,
  'number over int8': Number.MAX_VALUE,
  'number over a double': RAW_HUGE_NUMBER,
  boolean: true,
  null: null,
  'empty list': [],
  'list with a text': [PROBE_MARKER],
  'list with a text twice': [PROBE_MARKER, PROBE_MARKER],
  'empty object': {},
  'object like a query operator': { $ne: PROBE_MARKER },
  'object with a prototype': { [RAW_PROTO_KEY]: { polluted: true } },
  'deep list': nestedArray(DEEP_LEVELS),
};

/** Whole bodies that are not the object a route asks for, as raw text. */
export const HOSTILE_BODIES: Readonly<Record<string, string>> = {
  'a list': `["${PROBE_MARKER}"]`,
  'a text': `"${PROBE_MARKER}"`,
  null: 'null',
  'cut JSON': `{"a":"${PROBE_MARKER}`,
  'not JSON': `<xml>${PROBE_MARKER}</xml>`,
  'a prototype key': `{"__proto__":{"polluted":"${PROBE_MARKER}"}}`,
  'a constructor key': `{"constructor":{"prototype":{"polluted":"${PROBE_MARKER}"}}}`,
};

/** Every place a value can be replaced: each leaf, list and object under the root. */
export function pathsIn(body: Json, base: JsonPath = []): JsonPath[] {
  if (typeof body !== 'object' || body === null) return base.length === 0 ? [] : [base];
  const inside = Array.isArray(body)
    ? body.flatMap((item, index) => pathsIn(item, [...base, index]))
    : Object.entries(body).flatMap(([key, value]) => pathsIn(value, [...base, key]));
  return base.length === 0 ? inside : [base, ...inside];
}

export function withValueAt(body: Json, [key, ...rest]: JsonPath, value: Json): Json {
  if (key === undefined) return value;
  if (Array.isArray(body)) {
    return body.map((item, index) => (index === key ? withValueAt(item, rest, value) : item));
  }
  const source = (body ?? {}) as Record<string, Json>;
  return { ...source, [key]: withValueAt(source[key] ?? null, rest, value) };
}

/** The text that is sent: it can hold a `__proto__` key and a number no double holds. */
export function toRawJson(body: Json): string {
  return JSON.stringify(body)
    .replaceAll(`"${RAW_PROTO_KEY}"`, '"__proto__"')
    .replaceAll(`"${RAW_HUGE_NUMBER}"`, '1e400');
}
