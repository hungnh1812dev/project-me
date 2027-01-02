import { z } from 'zod';

import {
  MAX_ENUM_OPTION_LENGTH,
  MAX_ENUM_OPTIONS,
  MEDIA_FIELD_KINDS,
} from '../ContentEngine.constants';

const optionSchema = z
  .string()
  .refine((option) => option !== '' && option === option.trim(), {
    message: 'An option must be a non-blank string without leading or trailing whitespace.',
  })
  .refine((option) => [...option].length <= MAX_ENUM_OPTION_LENGTH, {
    message: `An option may have at most ${MAX_ENUM_OPTION_LENGTH} characters.`,
  });

/** The `options` key of an `enumeration` field. */
export const optionsSchema = z
  .array(optionSchema)
  .min(1)
  .max(MAX_ENUM_OPTIONS)
  .refine((options) => new Set(options).size === options.length, {
    message: 'Options must be unique.',
  });

/** The `allowedKinds` key of a `media` field. */
export const allowedKindsSchema = z
  .array(z.enum(MEDIA_FIELD_KINDS))
  .min(1)
  .refine((kinds) => new Set(kinds).size === kinds.length, {
    message: 'Allowed kinds must be unique.',
  });
