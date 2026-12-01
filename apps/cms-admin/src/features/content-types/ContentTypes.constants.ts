/** Quiet time after the last edit before a definition is sent to the validate endpoint (D24). */
export const SCHEMA_VALIDATE_DEBOUNCE_MS = 400;

/** What the owner chooses for a destructive save: drop now, or leave the database alone. */
export const DESTRUCTIVE_SAVE_ACTIONS = ['apply', 'schema-only'] as const;

export type DestructiveSaveAction = (typeof DESTRUCTIVE_SAVE_ACTIONS)[number];
