export interface Browser {
  readonly name: string;
  readonly version: string | null;
  readonly os: string;
}

const OTHER = 'Other';

interface BrowserRule {
  readonly name: string;
  readonly pattern: RegExp;
}

interface OsRule {
  readonly name: string;
  readonly pattern: RegExp;
}

/** First match wins: a browser built on another engine names itself before the engine's name (Edge before Chrome, Chrome before Safari). */
const BROWSER_RULES: readonly BrowserRule[] = [
  { name: 'Edge', pattern: /\bEdg(?:e|A|iOS)?\/(\d+(?:\.\d+)*)/ },
  { name: 'Opera', pattern: /\b(?:OPR|Opera)\/(\d+(?:\.\d+)*)/ },
  { name: 'Firefox', pattern: /\b(?:Firefox|FxiOS)\/(\d+(?:\.\d+)*)/ },
  { name: 'Chrome', pattern: /\b(?:Chrome|CriOS)\/(\d+(?:\.\d+)*)/ },
  { name: 'Safari', pattern: /\bVersion\/(\d+(?:\.\d+)*).*\bSafari\// },
];

/** iOS and Android before the desktop systems their user agents also name (iPhone says "like Mac OS X"; Android says "Linux"). */
const OS_RULES: readonly OsRule[] = [
  { name: 'iOS', pattern: /\b(?:iPhone|iPad|iPod)\b/ },
  { name: 'Android', pattern: /\bAndroid\b/ },
  { name: 'Windows', pattern: /\bWindows\b/ },
  { name: 'macOS', pattern: /\bMacintosh\b|\bMac OS X\b/ },
  { name: 'Linux', pattern: /\bLinux\b|\bX11\b/ },
];

/** SA-14: the browser and OS families by name, read from the stored user agent at read time; no library. */
export function browserOf(userAgent: string | null): Browser | null {
  if (userAgent === null || userAgent === '') return null;
  const os = OS_RULES.find((rule) => rule.pattern.test(userAgent))?.name ?? OTHER;
  for (const rule of BROWSER_RULES) {
    const match = rule.pattern.exec(userAgent);
    if (match !== null) return { name: rule.name, version: match[1] ?? null, os };
  }
  return { name: OTHER, version: null, os };
}
