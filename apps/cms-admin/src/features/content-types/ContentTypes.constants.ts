/** Quiet time after the last edit before a definition is sent to the validate endpoint (D24). */
export const SCHEMA_VALIDATE_DEBOUNCE_MS = 400;

/** What the owner chooses for a destructive save: drop now, or leave the database alone. */
export const DESTRUCTIVE_SAVE_ACTION = {
  APPLY: 'apply',
  SCHEMA_ONLY: 'schema-only',
} as const;

export const DESTRUCTIVE_SAVE_ACTIONS = Object.values(DESTRUCTIVE_SAVE_ACTION);

export type DestructiveSaveAction =
  (typeof DESTRUCTIVE_SAVE_ACTION)[keyof typeof DESTRUCTIVE_SAVE_ACTION];
