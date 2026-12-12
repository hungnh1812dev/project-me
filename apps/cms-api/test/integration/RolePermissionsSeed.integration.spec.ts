import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Client } from 'pg';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import {
  DEFAULT_ROLE_PERMISSIONS,
  OWNER_ONLY_CONTENT_TYPES,
  SYSTEM_ROLES,
} from '../../src/modules/access/domain/SystemRoles.entity';
import { seedRolePermissions, seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const CONCURRENT_RUNS = 4;

describe('default role permissions seed (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let template: Awaited<ReturnType<typeof createCoreTemplate>>;
  const handles: PrismaHandle[] = [];

  beforeAll(async () => {
    postgres = await startPostgres();
    template = await createCoreTemplate(postgres.getConnectionUri());
  });

  afterAll(async () => {
    await Promise.all(handles.map((handle) => handle.close()));
    await postgres?.stop();
  });

  let databaseUrl = '';

  async function database() {
    databaseUrl = await template.fresh();
    const handle = openPrisma(databaseUrl);
    handles.push(handle);
    await seedSystemRoles(handle.prisma);
    return handle.prisma;
  }

  async function rowsBySlug(prisma: PrismaHandle['prisma']) {
    const rows = await prisma.permission.findMany({
      select: { subject: true, action: true, role: { select: { slug: true } } },
    });
    const result = new Map<string, string[]>();
    for (const row of rows) {
      const list = result.get(row.role.slug) ?? [];
      list.push(`${row.subject}:${row.action}`);
      result.set(row.role.slug, list);
    }
    return result;
  }

  function expected(slug: (typeof SYSTEM_ROLES)[number]['slug']): string[] {
    return DEFAULT_ROLE_PERMISSIONS[slug]
      .flatMap(({ subject, actions }) => actions.map((a) => `${subject}:${a}`))
      .sort();
  }

  it('seeds the decided matrix with all fields and no conditions', async () => {
    const prisma = await database();
    expect((await seedRolePermissions(prisma)).sort()).toEqual(
      ['admin', 'editor', 'guest', 'public'].sort(),
    );
    const bySlug = await rowsBySlug(prisma);
    for (const { slug } of SYSTEM_ROLES) {
      expect([slug, (bySlug.get(slug) ?? []).sort()]).toEqual([slug, expected(slug)]);
    }
    const owned = await prisma.permission.count({
      where: { subject: { in: [...OWNER_ONLY_CONTENT_TYPES] } },
    });
    expect(owned).toBe(0);
    const lists = await prisma.permission.findMany({
      select: { readableFields: true, writableFields: true, conditions: true },
    });
    expect(lists.length).toBeGreaterThan(0);
    for (const row of lists) {
      expect(row).toEqual({
        readableFields: null,
        writableFields: null,
        conditions: null,
      });
    }
  });

  it('seeds once: a role the Owner emptied or edited is never refilled', async () => {
    const prisma = await database();
    await seedRolePermissions(prisma);
    const editor = await prisma.role.findUniqueOrThrow({
      where: { slug: 'editor' },
    });
    await prisma.permission.deleteMany({ where: { roleId: editor.id } });
    const admin = await prisma.role.findUniqueOrThrow({
      where: { slug: 'admin' },
    });
    await prisma.permission.deleteMany({
      where: { roleId: admin.id, subject: { not: 'media' } },
    });
    expect(await seedRolePermissions(prisma)).toEqual([]);
    const bySlug = await rowsBySlug(prisma);
    expect(bySlug.get('editor')).toBeUndefined();
    expect(bySlug.get('admin')?.every((row) => row.startsWith('media:'))).toBe(true);
  });

  it('never touches a role that already has rows and is not marked yet', async () => {
    const prisma = await database();
    const guest = await prisma.role.findUniqueOrThrow({
      where: { slug: 'guest' },
    });
    await prisma.permission.create({
      data: { roleId: guest.id, subject: 'media', action: 'read' },
    });
    await prisma.role.update({
      where: { id: guest.id },
      data: { defaultPermissionsSeededAt: new Date() },
    });
    await seedRolePermissions(prisma);
    expect((await rowsBySlug(prisma)).get('guest')).toEqual(['media:read']);
  });

  it('concurrent runs seed each role once', async () => {
    const prisma = await database();
    await Promise.all(Array.from({ length: CONCURRENT_RUNS }, () => seedRolePermissions(prisma)));
    const bySlug = await rowsBySlug(prisma);
    expect(bySlug.get('admin')?.sort()).toEqual(expected('admin'));
  });

  it('seeds the reviewer role with no rows, and the migration empties an old one and bumps its policy version (RV-6)', async () => {
    const prisma = await database();
    await seedRolePermissions(prisma);
    expect((await rowsBySlug(prisma)).get('reviewer')).toBeUndefined();

    const reviewer = await prisma.role.findUniqueOrThrow({ where: { slug: 'reviewer' } });
    const guest = await prisma.role.findUniqueOrThrow({ where: { slug: 'guest' } });
    await prisma.permission.createMany({
      data: [
        { roleId: reviewer.id, subject: '*', action: 'read' },
        { roleId: reviewer.id, subject: 'media', action: 'read' },
        { roleId: guest.id, subject: 'media', action: 'read' },
      ],
    });
    const guestBefore = guest.policyVersion;

    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      readFileSync(
        join(__dirname, '../../prisma/migrations/20261212090000_reviewer_role_empty/migration.sql'),
        'utf8',
      ),
    );
    await client.end();

    const bySlug = await rowsBySlug(prisma);
    expect(bySlug.get('reviewer')).toBeUndefined();
    expect(bySlug.get('guest')).toContain('media:read');
    const after = await prisma.role.findUniqueOrThrow({ where: { slug: 'reviewer' } });
    expect(after.policyVersion).toBe(reviewer.policyVersion + 1);
    expect(after.defaultPermissionsSeededAt).not.toBeNull();
    expect((await prisma.role.findUniqueOrThrow({ where: { slug: 'guest' } })).policyVersion).toBe(
      guestBefore,
    );
  });
});
