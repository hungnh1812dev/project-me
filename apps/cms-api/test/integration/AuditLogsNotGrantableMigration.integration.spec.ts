import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Client } from 'pg';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const MIGRATION_SQL = join(
  __dirname,
  '..',
  '..',
  'prisma',
  'migrations',
  '20261214090000_audit_logs_not_grantable',
  'migration.sql',
);

describe('audit_logs not grantable migration (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let db: PrismaHandle;
  let client: Client;
  let upSql: string;

  beforeAll(async () => {
    upSql = await readFile(MIGRATION_SQL, 'utf8');
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
    await db?.close();
    await postgres?.stop();
  });

  it('drops audit_logs grants and scope entries, keeps the rest, and is idempotent', async () => {
    const role = await db.prisma.role.create({
      data: { slug: 'al1-auditors', name: 'Auditors', rank: 15 },
    });
    await db.prisma.permission.createMany({
      data: [
        { roleId: role.id, subject: 'audit_logs', action: 'read' },
        { roleId: role.id, subject: 'backups', action: 'read' },
      ],
    });
    const creator = await db.prisma.account.create({
      data: {
        email: 'al1-creator@example.test',
        displayName: 'Creator',
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const scope = {
      permissions: [
        { subject: 'audit_logs', action: 'read' },
        { subject: 'article', action: 'read' },
      ],
    };
    const token = await db.prisma.apiToken.create({
      data: {
        name: 'al1',
        tokenPrefix: 'al1',
        tokenHash: 'al1-hash',
        createdById: creator.id,
        scope,
      },
    });

    await client.query(upSql);
    const afterFirst = await snapshot(role.id, token.id);
    await client.query(upSql);
    const afterSecond = await snapshot(role.id, token.id);

    expect(afterFirst.subjects).toEqual(['backups']);
    expect(afterFirst.scope).toEqual({ permissions: [{ subject: 'article', action: 'read' }] });
    expect(afterFirst.policyVersion).toBe(role.policyVersion + 1);
    expect(afterSecond).toEqual(afterFirst);
  });

  async function snapshot(roleId: number, tokenId: number) {
    const permissions = await db.prisma.permission.findMany({ where: { roleId } });
    const role = await db.prisma.role.findUniqueOrThrow({ where: { id: roleId } });
    const token = await db.prisma.apiToken.findUniqueOrThrow({ where: { id: tokenId } });
    return {
      subjects: permissions.map((row) => row.subject),
      policyVersion: role.policyVersion,
      scope: token.scope,
    };
  }
});
