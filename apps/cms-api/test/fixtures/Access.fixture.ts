import type { PermissionAction, PrismaClient } from '../../src/generated/prisma/client';
import { PrismaTransactionRunner } from '../../src/infrastructure/database/PrismaTransactionRunner.adapter';
import { NestAppLogger } from '../../src/infrastructure/logging/NestAppLogger.adapter';
import { roleSeedServiceOf } from '../../src/modules/access';
import type {
  PermissionGrant,
  RolePolicy,
} from '../../src/modules/access/domain/ActorContext.entity';
import { SubjectCatalog } from '../../src/modules/access/domain/SubjectCatalog.rules';
import {
  DEFAULT_ROLE_PERMISSIONS,
  SYSTEM_ROLES,
  type DefaultPermission,
  type SystemRoleSlug,
} from '../../src/modules/access/domain/SystemRoles.entity';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { PrismaAccountRepository } from '../../src/modules/identity/adapters/PrismaAccount.repository';
import { OwnerBootstrapService } from '../../src/modules/identity/application/owner-setup/OwnerBootstrap.service';
import {
  PrismaAuditLogRepository,
  SYSTEM_AUDIT_ROW_CONTEXT,
} from '../../src/modules/security-audit';

/** Two small content types: one with a nested component, one flat. */
export const ARTICLE_DEFINITION = {
  slug: 'article',
  displayName: 'Article',
  kind: 'collection',
  draftAndPublish: true,
  fields: [
    { name: 'title', type: 'string' },
    { name: 'body', type: 'richtext' },
    { name: 'priority', type: 'integer', width: '1/2', displayName: 'Priority level' },
    { name: 'score', type: 'decimal' },
    { name: 'featured', type: 'boolean' },
    { name: 'releaseDate', type: 'date' },
    { name: 'releasedAt', type: 'datetime' },
    { name: 'meta', type: 'json' },
    {
      name: 'reference',
      type: 'component',
      component: 'reference',
      fields: [
        { name: 'name', type: 'string' },
        { name: 'phone', type: 'string' },
      ],
    },
  ],
} as const;

export const NOTE_DEFINITION = {
  slug: 'note',
  displayName: 'Note',
  kind: 'collection',
  draftAndPublish: false,
  fields: [{ name: 'text', type: 'text' }],
} as const;

/** A type named like the first owner-only content type (PS-10), `linkOnly` as it is. */
export const OWNER_ONLY_DEFINITION = {
  slug: 'page-cv-b',
  displayName: 'Owner only',
  kind: 'collection',
  draftAndPublish: true,
  linkOnly: true,
  fields: [{ name: 'title', type: 'string' }],
} as const;

/** The other owner-only types (PS-10), declared like `OWNER_ONLY_DEFINITION`. */
export const OTHER_OWNER_ONLY_DEFINITIONS = ['cv-profile'].map((slug) => ({
  ...OWNER_ONLY_DEFINITION,
  slug,
}));

/** `testCatalog()` plus the owner-only types. */
export function ownerOnlyTestCatalog(): SubjectCatalog {
  return new SubjectCatalog(
    ContentTypeRegistry.fromDefinitions([
      ARTICLE_DEFINITION,
      NOTE_DEFINITION,
      OWNER_ONLY_DEFINITION,
      ...OTHER_OWNER_ONLY_DEFINITIONS,
    ]),
  );
}

export function testCatalog(): SubjectCatalog {
  return new SubjectCatalog(
    ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION, NOTE_DEFINITION]),
  );
}

export function grant(
  subject: string,
  action: PermissionAction,
  extra: Partial<PermissionGrant> = {},
): PermissionGrant {
  return {
    subject,
    action,
    readableFields: null,
    writableFields: null,
    conditions: null,
    ...extra,
  };
}

function expand(defaults: readonly DefaultPermission[]): PermissionGrant[] {
  return defaults.flatMap(({ subject, actions }) =>
    actions.map((action) => grant(subject, action)),
  );
}

/** A system role carrying its seeded default rows, or `permissions` when given. */
export function systemRole(slug: SystemRoleSlug, permissions?: PermissionGrant[]): RolePolicy {
  const index = SYSTEM_ROLES.findIndex((role) => role.slug === slug);
  const role = SYSTEM_ROLES[index];
  if (role === undefined) throw new Error(`no system role ${slug}`);
  return {
    id: index + 1,
    slug,
    rank: role.rank,
    isSystem: true,
    policyVersion: 1,
    permissions: permissions ?? expand(DEFAULT_ROLE_PERMISSIONS[slug]),
  };
}

export function customRole(rank: number, permissions: PermissionGrant[]): RolePolicy {
  return {
    id: 100 + rank,
    slug: `custom-${rank}`,
    rank,
    isSystem: false,
    policyVersion: 1,
    permissions,
  };
}

/** The `db:seed` steps on a test database; each returns the slugs it wrote. */
export const seedSystemRoles = (prisma: PrismaClient): Promise<string[]> =>
  roleSeedServiceOf(prisma).seedSystemRoles();

export const seedRolePermissions = (prisma: PrismaClient): Promise<string[]> =>
  roleSeedServiceOf(prisma).seedRolePermissions();

/** The owner creation use case wired on a test database, as the setup route runs it. */
export const ownerBootstrapOf = (prisma: PrismaClient): OwnerBootstrapService => {
  const auditLog = new PrismaAuditLogRepository(prisma);
  return new OwnerBootstrapService(
    new PrismaAccountRepository(prisma),
    new PrismaTransactionRunner(prisma, new NestAppLogger()),
    { record: (unit, entry) => auditLog.write(unit, entry, SYSTEM_AUDIT_ROW_CONTEXT) },
  );
};
