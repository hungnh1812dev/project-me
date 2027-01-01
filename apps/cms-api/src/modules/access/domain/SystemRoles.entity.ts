import {
  CONTENT_WILDCARD_SUBJECT,
  PERMISSION_ACTIONS,
  PermissionAction,
  SYSTEM_SUBJECT_ACTIONS,
} from './Access.constants';
import type { FieldList } from './field-access/FieldPaths.rules';

export interface DefaultPermission {
  subject: string;
  actions: readonly PermissionAction[];
}

interface SystemRoleDefinition {
  slug: string;
  name: string;
  rank: number;
  /**
   * False for roles never given to an invited account: `public` is the
   * anonymous visitor and `reviewer` belongs to ephemeral reviewer sessions
   * (D2). `owner` is out of reach anyway (no rank is above it, D6).
   */
  assignable: boolean;
  /**
   * Rows seeded only into a role that has none yet. `owner`
   * needs none: the evaluator grants it everything on known subjects. Fields
   * are all (null) and there are no conditions.
   */
  defaultPermissions: readonly DefaultPermission[];
}

/**
 * The one table of system roles (SPEC §6). Slug and rank are immutable; the
 * migration pins the same pairs in a CHECK constraint and a trigger, so keep
 * both in sync.
 */
export const SYSTEM_ROLES = [
  {
    slug: 'public',
    name: 'Public',
    rank: 0,
    assignable: false,
    defaultPermissions: [{ subject: CONTENT_WILDCARD_SUBJECT, actions: [PermissionAction.read] }],
  },
  {
    slug: 'guest',
    name: 'Guest',
    rank: 10,
    assignable: true,
    defaultPermissions: [{ subject: CONTENT_WILDCARD_SUBJECT, actions: [PermissionAction.read] }],
  },
  {
    slug: 'reviewer',
    name: 'Reviewer',
    rank: 20,
    assignable: false,
    // Starts empty: the Owner grants what reviewers may read (RV-6).
    defaultPermissions: [],
  },
  {
    slug: 'editor',
    name: 'Editor',
    rank: 30,
    assignable: true,
    defaultPermissions: [
      {
        subject: CONTENT_WILDCARD_SUBJECT,
        actions: [
          PermissionAction.read,
          PermissionAction.create,
          PermissionAction.update,
          PermissionAction.publish,
          PermissionAction.unpublish,
        ],
      },
      {
        subject: 'media',
        actions: [PermissionAction.read, PermissionAction.create, PermissionAction.update],
      },
    ],
  },
  {
    slug: 'admin',
    name: 'Admin',
    rank: 40,
    assignable: true,
    defaultPermissions: [
      { subject: CONTENT_WILDCARD_SUBJECT, actions: PERMISSION_ACTIONS },
      { subject: 'accounts', actions: SYSTEM_SUBJECT_ACTIONS.accounts },
      { subject: 'roles', actions: SYSTEM_SUBJECT_ACTIONS.roles },
      { subject: 'api_tokens', actions: SYSTEM_SUBJECT_ACTIONS.api_tokens },
      { subject: 'media', actions: SYSTEM_SUBJECT_ACTIONS.media },
    ],
  },
  {
    slug: 'owner',
    name: 'Owner',
    rank: 100,
    assignable: true,
    defaultPermissions: [],
  },
] as const satisfies readonly SystemRoleDefinition[];

export type SystemRoleSlug = (typeof SYSTEM_ROLES)[number]['slug'];

export const OWNER_ROLE_SLUG = 'owner' satisfies SystemRoleSlug;

export const ADMIN_ROLE_SLUG = 'admin' satisfies SystemRoleSlug;

export const EDITOR_ROLE_SLUG = 'editor' satisfies SystemRoleSlug;

export const GUEST_ROLE_SLUG = 'guest' satisfies SystemRoleSlug;

/** The role of ephemeral reviewer accounts (D2). */
export const REVIEWER_ROLE_SLUG = 'reviewer' satisfies SystemRoleSlug;

/** System subjects the Owner may let the reviewer role read; everything else is refused at save (RV-6). */
export const REVIEWER_READABLE_SYSTEM_SUBJECTS: readonly string[] = [
  'media',
  'roles',
  'accounts',
  'backups',
  'activity_stats',
];

/** The role of requests without credentials (SPEC §1). */
export const PUBLIC_ROLE_SLUG = 'public' satisfies SystemRoleSlug;

/**
 * System roles whose `read` grant without a field list (wildcard `*` or
 * type-specific) does not cover fields marked `sensitive` (SPEC D2). Only a
 * field list naming the field unmasks it, so the Owner unmasks in the role editor.
 */
export const SENSITIVE_MASKED_ROLE_SLUGS: readonly SystemRoleSlug[] = [
  PUBLIC_ROLE_SLUG,
  GUEST_ROLE_SLUG,
  REVIEWER_ROLE_SLUG,
];

export function masksSensitiveFields(roleSlug: string | undefined): boolean {
  return (SENSITIVE_MASKED_ROLE_SLUGS as readonly string[]).includes(roleSlug ?? '');
}

/** A `null` read list of a masked role means "all but sensitive"; anything else is returned as is. */
export function readableFieldsForRole(
  roleSlug: string | undefined,
  readableFields: FieldList,
  nonSensitiveFields: FieldList,
): FieldList {
  return readableFields === null && masksSensitiveFields(roleSlug)
    ? nonSensitiveFields
    : readableFields;
}

/**
 * Signed-in system roles that, like anonymous visitors and reviewers, never
 * see `createdBy` / `updatedBy` (read-only readers, user decision 2026-10-27).
 */
export const ACCOUNT_REFERENCES_HIDDEN_ROLE_SLUGS: readonly SystemRoleSlug[] = [GUEST_ROLE_SLUG];

/**
 * Content types the `*` subject never covers (PS-10): only the
 * Owner, or a permission row naming the slug, reaches them. A later
 * owner-only type is one more entry here.
 */
export const OWNER_ONLY_CONTENT_TYPES: readonly string[] = ['page-cv-b', 'cv-profile'];

/** False for an owner-only type: a `*` row or scope entry then grants nothing on it. */
export function isCoveredByWildcard(subject: string): boolean {
  return !OWNER_ONLY_CONTENT_TYPES.includes(subject);
}

/** System roles an invited account may never hold. */
export const UNASSIGNABLE_ROLE_SLUGS: readonly SystemRoleSlug[] = SYSTEM_ROLES.filter(
  (role) => !role.assignable,
).map((role) => role.slug);

/** Default rows per system role, seeded by `seedRolePermissions`. */
export const DEFAULT_ROLE_PERMISSIONS = Object.fromEntries(
  SYSTEM_ROLES.map((role) => [role.slug, role.defaultPermissions]),
) as unknown as Readonly<Record<SystemRoleSlug, readonly DefaultPermission[]>>;

/** SPEC §6: rank range for custom roles. */
export const CUSTOM_ROLE_RANK = { min: 11, max: 39 } as const;

/** Shape of a role slug, system or custom (kebab-case, starts with a letter). */
export const ROLE_SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
