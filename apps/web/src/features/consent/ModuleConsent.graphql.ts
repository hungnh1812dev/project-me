export interface ModuleConsentText {
  message: string;
  accept: string;
  reject: string;
  settings: string;
}

/** The consent banner text. */
export const MODULE_CONSENT_QUERY = `query ModuleConsent {
  consentText: moduleConsent {
    message
    accept
    reject
    settings
  }
}`;

const TEXT_FIELDS = ['message', 'accept', 'reject', 'settings'] as const;

/** True when every text field is a non-empty string (no built-in fallback text exists). */
export function isCompleteConsentText(value: unknown): value is ModuleConsentText {
  if (typeof value !== 'object' || value === null) return false;
  const text = value as Record<string, unknown>;
  return TEXT_FIELDS.every((field) => typeof text[field] === 'string' && text[field].trim() !== '');
}
