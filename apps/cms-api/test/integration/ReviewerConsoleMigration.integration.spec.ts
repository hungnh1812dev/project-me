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
  '20261211090000_reviewer_console',
  'migration.sql',
);
const DOWN_PREFIX = '-- down: ';

describe('reviewer console migration on develop-era rows (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let db: PrismaHandle;
  let client: Client;
  let upSql: string;
  let downSql: string;

  beforeAll(async () => {
    const source = await readFile(MIGRATION_SQL, 'utf8');
    upSql = source;
    downSql = source
      .split('\n')
      .filter((line) => line.startsWith(DOWN_PREFIX))
      .map((line) => line.slice(DOWN_PREFIX.length))
      .join('\n');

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

  it('documents a down path that restores the develop-era table', async () => {
    expect(downSql).not.toBe('');
    await client.query(downSql);
    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'reviewer_sessions'`,
    );
    expect(columns.rows.map((row) => row.column_name)).not.toContain('note_html');
  });

  it('keeps old notes, roles and tags readable after the migration is applied', async () => {
    const account = await db.prisma.account.create({
      data: {
        email: 'old-reviewer@example.test',
        displayName: 'Reviewer',
        status: 'active',
        role: { connect: { slug: 'reviewer' } },
      },
    });
    await client.query(
      `INSERT INTO reviewer_sessions (account_id, visitor_role, purpose_tags, notes, ip_hmac, expires_at)
       VALUES ($1, 'Recruiter', '["hiring","review"]', 'old plain note', 'ip-hmac', now() + interval '1 hour')`,
      [account.id],
    );

    await client.query(upSql);

    const row = await db.prisma.reviewerSession.findFirstOrThrow({
      where: { accountId: account.id },
    });
    expect(row).toMatchObject({
      visitorRole: 'Recruiter',
      purposeTags: ['hiring', 'review'],
      notes: 'old plain note',
      noteHtml: null,
      passHash: null,
      endedAt: null,
    });
  });
});
