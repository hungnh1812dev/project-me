import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';

import { PrismaService } from '../../../infrastructure/database/Prisma.service';
import { prismaTxOf } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { RowCondition } from '../../access';
import { ContentDbProvider } from '../../content-engine/adapters/ContentDatabase.adapter';
import type {
  EmbeddableFile,
  LiveMediaFile,
  MediaRepository,
  NewMediaFile,
  PurgeCandidate,
  ReadableFile,
  ReplacementFile,
  StoredMediaProvider,
} from '../application/Media.port';
import type { MediaPage, MediaRecord } from '../domain/Media.entity';

const MEDIA_TABLE = 'public.file_library';
const DELETED_AT_COLUMN = 'deleted_at';
const MEDIA_ORDER = { CREATED_AT: 'created_at', ID: 'id' } as const;

interface MediaRow {
  document_id: string;
  file_name: string;
  mime_type: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  url: string;
  thumbnail_url: string | null;
  provider: string;
  is_reviewer_preset: boolean;
  sha256: string;
  created_at: Date;
  updated_at: Date;
}

const MEDIA_COLUMNS = [
  'document_id',
  'file_name',
  'mime_type',
  'size',
  'width',
  'height',
  'alt',
  'url',
  'thumbnail_url',
  'provider',
  'is_reviewer_preset',
  'sha256',
  'created_at',
  'updated_at',
] as const;

/** What a document read embeds, plus the id the document stores. */
const EMBED_COLUMNS = [
  'id',
  'document_id',
  'file_name',
  'mime_type',
  'url',
  'thumbnail_url',
  'provider',
  'alt',
  'size',
  'width',
  'height',
  'sha256',
  'created_at',
  'updated_at',
] as const;

function recordOfRow(row: MediaRow): MediaRecord {
  return {
    documentId: row.document_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    size: row.size,
    width: row.width,
    height: row.height,
    alt: row.alt,
    url: row.url,
    thumbnailUrl: row.thumbnail_url,
    provider: row.provider,
    isReviewerPreset: row.is_reviewer_preset,
    sha256: row.sha256,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * The row condition is a Kysely expression, so reads and the alt write go
 * through the content database handle; the other writes use Prisma.
 * Statements that must commit together run on the unit's Prisma transaction.
 */
@Injectable()
export class PrismaMediaRepository implements MediaRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentDbProvider,
  ) {}

  create(file: NewMediaFile): Promise<MediaRecord> {
    return this.prisma.fileLibrary.create({
      data: {
        ...file,
        updatedById: file.createdById,
      },
    });
  }

  async list(selection: {
    rowCondition: RowCondition | null;
    page: number;
    pageSize: number;
    escapedSearch?: string | undefined;
    mimeTypes?: readonly string[] | undefined;
  }): Promise<MediaPage> {
    const { rowCondition, page, pageSize, escapedSearch, mimeTypes } = selection;
    const base = this.content.db
      .selectFrom(MEDIA_TABLE)
      .where(DELETED_AT_COLUMN, 'is', null)
      .$if(rowCondition !== null, (qb) =>
        qb.where(rowCondition as NonNullable<typeof rowCondition>),
      )
      .$if(escapedSearch !== undefined, (qb) =>
        qb.where('file_name', 'ilike', `%${escapedSearch}%`),
      )
      .$if(mimeTypes !== undefined, (qb) =>
        qb.where('mime_type', 'in', [...(mimeTypes as readonly string[])]),
      );
    const [rows, counted] = await Promise.all([
      base
        .select([...MEDIA_COLUMNS])
        .orderBy(MEDIA_ORDER.CREATED_AT, 'desc')
        .orderBy(MEDIA_ORDER.ID, 'desc')
        .limit(pageSize)
        .offset((page - 1) * pageSize)
        .execute(),
      base.select((eb) => eb.fn.countAll().as('total')).executeTakeFirst(),
    ]);
    return {
      data: (rows as unknown as MediaRow[]).map(recordOfRow),
      meta: { page, pageSize, total: Number(counted?.['total'] ?? 0) },
    };
  }

  async findLiveId(
    documentId: string,
    rowCondition: RowCondition | null,
  ): Promise<number | undefined> {
    const row = await this.content.db
      .selectFrom(MEDIA_TABLE)
      .select('id')
      .where('document_id', '=', documentId)
      .where(DELETED_AT_COLUMN, 'is', null)
      .$if(rowCondition !== null, (qb) =>
        qb.where(rowCondition as NonNullable<typeof rowCondition>),
      )
      .executeTakeFirst();
    return row === undefined ? undefined : Number((row as { id: number }).id);
  }

  async findLiveTarget(
    documentId: string,
    rowCondition: RowCondition | null,
  ): Promise<{ id: number; mimeType: string } | undefined> {
    const row = await this.content.db
      .selectFrom(MEDIA_TABLE)
      .select(['id', 'mime_type'])
      .where('document_id', '=', documentId)
      .where(DELETED_AT_COLUMN, 'is', null)
      .$if(rowCondition !== null, (qb) =>
        qb.where(rowCondition as NonNullable<typeof rowCondition>),
      )
      .executeTakeFirst();
    return row === undefined
      ? undefined
      : { id: Number(row.id), mimeType: row.mime_type as string };
  }

  async replaceFile(
    unit: UnitOfWork,
    change: { mediaId: number; file: ReplacementFile; replacedAt: Date; updatedById: number },
  ): Promise<{ record: MediaRecord; previousSha256: string }> {
    const tx = prismaTxOf(unit);
    const { mediaId, file, replacedAt, updatedById } = change;
    const previous = await tx.fileLibrary.findUniqueOrThrow({ where: { id: mediaId } });
    // The new key goes first: storage_key is unique and the tombstone takes the old one.
    const record = await tx.fileLibrary.update({
      where: { id: mediaId },
      data: { ...file, updatedById },
    });
    await tx.fileLibrary.create({
      data: {
        fileName: previous.fileName,
        mimeType: previous.mimeType,
        size: previous.size,
        width: previous.width,
        height: previous.height,
        storageKey: previous.storageKey,
        sha256: previous.sha256,
        url: previous.url,
        thumbnailUrl: previous.thumbnailUrl,
        provider: previous.provider,
        createdById: previous.createdById,
        updatedById,
        deletedAt: replacedAt,
      },
    });
    return { record, previousSha256: previous.sha256 };
  }

  async updateAlt(change: {
    documentId: string;
    alt: string | null;
    updatedById: number;
    rowCondition: RowCondition | null;
  }): Promise<MediaRecord | undefined> {
    const { documentId, alt, updatedById, rowCondition } = change;
    const row = await this.content.db
      .updateTable(MEDIA_TABLE)
      .set({ alt, updated_by: updatedById, updated_at: sql`now()` })
      .where('document_id', '=', documentId)
      .where(DELETED_AT_COLUMN, 'is', null)
      .$if(rowCondition !== null, (qb) =>
        qb.where(rowCondition as NonNullable<typeof rowCondition>),
      )
      .returning([...MEDIA_COLUMNS])
      .executeTakeFirst();
    return row === undefined ? undefined : recordOfRow(row as unknown as MediaRow);
  }

  async lockLive(unit: UnitOfWork, mediaId: number): Promise<boolean> {
    const locked = await prismaTxOf(unit).$queryRaw<{ id: number }[]>`
      select id from public.file_library
      where id = ${mediaId} and deleted_at is null for update`;
    return locked.length > 0;
  }

  softDelete(
    unit: UnitOfWork,
    change: { mediaId: number; deletedAt: Date; updatedById: number },
  ): Promise<{ documentId: string; mimeType: string }> {
    return prismaTxOf(unit).fileLibrary.update({
      where: { id: change.mediaId },
      data: { deletedAt: change.deletedAt, updatedById: change.updatedById },
      select: { documentId: true, mimeType: true },
    });
  }

  async findReadableFiles(
    documentIds: readonly string[],
    rowCondition: RowCondition | null,
  ): Promise<ReadonlyMap<string, ReadableFile>> {
    const rows = await this.content.db
      .selectFrom(MEDIA_TABLE)
      .select(['id', 'document_id', 'mime_type'])
      .where('document_id', '=', sql<string>`any(${[...documentIds]}::uuid[])`)
      .where(DELETED_AT_COLUMN, 'is', null)
      .$if(rowCondition !== null, (qb) =>
        qb.where(rowCondition as NonNullable<typeof rowCondition>),
      )
      .execute();
    return new Map(
      rows.map((row) => [
        row.document_id as string,
        { id: row.id as number, mimeType: row.mime_type as string },
      ]),
    );
  }

  async findEmbeddable(ids: {
    internalIds: readonly number[];
    documentIds: readonly string[];
  }): Promise<EmbeddableFile[]> {
    const base = () =>
      this.content.db
        .selectFrom(MEDIA_TABLE)
        .select([...EMBED_COLUMNS])
        .where(DELETED_AT_COLUMN, 'is', null);
    const found = [
      ...(ids.internalIds.length > 0
        ? await base()
            .where('id', '=', sql<number>`any(${[...ids.internalIds]}::int[])`)
            .execute()
        : []),
      ...(ids.documentIds.length > 0
        ? await base()
            .where('document_id', '=', sql<string>`any(${[...ids.documentIds]}::uuid[])`)
            .execute()
        : []),
    ];
    return found.map((row) => ({
      internalId: row.id as number,
      file: {
        id: row.document_id as string,
        fileName: row.file_name as string,
        mimeType: row.mime_type as string,
        url: row.url as string,
        thumbnailUrl: (row.thumbnail_url as string | null) ?? null,
        provider: row.provider as string,
        alt: (row.alt as string | null) ?? null,
        size: row.size as number,
        width: (row.width as number | null) ?? null,
        height: (row.height as number | null) ?? null,
        sha256: row.sha256 as string,
        createdAt: (row.created_at as Date).toISOString(),
        updatedAt: (row.updated_at as Date).toISOString(),
      },
    }));
  }

  findPurgeBatch(cutoff: Date, afterId: number, limit: number): Promise<PurgeCandidate[]> {
    return this.prisma.fileLibrary.findMany({
      where: { deletedAt: { lt: cutoff }, id: { gt: afterId } },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true, storageKey: true, mimeType: true, provider: true },
    });
  }

  async deleteRow(mediaId: number): Promise<void> {
    await this.prisma.fileLibrary.delete({ where: { id: mediaId } });
  }

  async hasLiveFiles(provider: StoredMediaProvider): Promise<boolean> {
    const row = await this.prisma.fileLibrary.findFirst({
      where: { provider, deletedAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  async findLiveOfMimeTypes(
    mediaId: number,
    mimeTypes: readonly string[],
    unit?: UnitOfWork,
  ): Promise<LiveMediaFile | undefined> {
    const runner = unit === undefined ? this.prisma : prismaTxOf(unit);
    const row = await runner.fileLibrary.findFirst({
      where: { id: mediaId, deletedAt: null, mimeType: { in: [...mimeTypes] } },
      select: { id: true, documentId: true, url: true, thumbnailUrl: true },
    });
    return row ?? undefined;
  }
}
