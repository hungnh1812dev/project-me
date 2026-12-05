import { DomainError } from '../../../common/errors/Domain.errors';
import type { IAppConfig } from '../../../config/AppConfig.setup';
import type { AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import type { AccountActor } from '../../access';
import type {
  ContentTypeFilesService,
  SaveDefinitionOutcome,
  SchemaFileEntry,
  SchemaFileText,
} from '../../content-engine';
import { SCHEMA_SAVE_ERROR_CODES } from '../domain/SchemaSave.rules';
import { SchemaSaveService, type SchemaSaveInput } from './SchemaSave.service';

const OWNER = { kind: 'account', accountId: 7 } as unknown as AccountActor;
const DEFAULT_NOW_MS = Date.UTC(2026, 11, 1, 12, 0);
const INPUT = { definition: { slug: 'page' }, mode: 'create' } as const;

function serviceWith(options: {
  enabled?: boolean;
  now?: number;
  save?: () => Promise<SaveDefinitionOutcome>;
  list?: () => Promise<SchemaFileEntry[]>;
  read?: () => Promise<SchemaFileText | null>;
}) {
  const info = jest.fn();
  const error = jest.fn();
  const logger: AppLogger = { info, warn: jest.fn(), error };
  const clock = { now: jest.fn(() => options.now ?? DEFAULT_NOW_MS) };
  const files = {
    saveDefinition: jest.fn(options.save ?? (() => Promise.reject(new Error()))),
    listSchemaFiles: jest.fn(options.list ?? (() => Promise.resolve([]))),
    readSchemaFile: jest.fn(options.read ?? (() => Promise.resolve(null))),
  };
  const service = new SchemaSaveService(
    files as unknown as ContentTypeFilesService,
    { schemaSave: { isEnabled: options.enabled ?? true } } as IAppConfig,
    logger,
    [],
    clock,
  );
  return { service, files, logger, info, logError: error };
}

const refusalOf = async (promise: Promise<unknown>): Promise<DomainError> => {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(DomainError);
  return error as DomainError;
};

describe('SchemaSaveService', () => {
  it('reports the switch', () => {
    expect(
      serviceWith({ enabled: false, save: () => Promise.reject(new Error()) }).service.status(),
    ).toEqual({ enabled: false });
  });

  it('refuses with SCHEMA_SAVE_OFF and writes nothing while the switch is off', async () => {
    const { service, files } = serviceWith({
      enabled: false,
      save: () => Promise.reject(new Error()),
    });
    const error = await refusalOf(service.save(OWNER, INPUT));
    expect(error.errorCode).toBe(SCHEMA_SAVE_ERROR_CODES.OFF);
    expect(files.saveDefinition).not.toHaveBeenCalled();
  });

  it('answers the files and migration and logs one line', async () => {
    const { service, info } = serviceWith({
      save: () => Promise.resolve({ status: 'saved', files: ['a'], migration: '0002_page.sql' }),
    });
    await expect(service.save(OWNER, INPUT)).resolves.toEqual({
      files: ['a'],
      migration: '0002_page.sql',
    });
    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining('slug=page mode=create migration=0002_page.sql'),
      expect.any(String),
    );
  });

  it.each([
    [{ status: 'invalid', errors: [] }, SCHEMA_SAVE_ERROR_CODES.INVALID, 'unprocessable'],
    [{ status: 'folder-pending' }, SCHEMA_SAVE_ERROR_CODES.FOLDER_PENDING, 'conflict'],
    [{ status: 'file-exists' }, SCHEMA_SAVE_ERROR_CODES.FILE_EXISTS, 'conflict'],
    [{ status: 'file-not-found' }, SCHEMA_SAVE_ERROR_CODES.FILE_NOT_FOUND, 'not_found'],
    [
      {
        status: 'destructive',
        changes: [{ target: 't', description: 'drops t', kind: 'drop-table' }],
        schemaOnlyAllowed: true,
      },
      SCHEMA_SAVE_ERROR_CODES.DESTRUCTIVE,
      'conflict',
    ],
  ] as [SaveDefinitionOutcome, string, string][])('maps %j', async (outcome, code, kind) => {
    const { service, info } = serviceWith({ save: () => Promise.resolve(outcome) });
    const error = await refusalOf(service.save(OWNER, INPUT));
    expect([error.errorCode, error.kind]).toEqual([code, kind]);
    expect(info).not.toHaveBeenCalled();
  });

  it('lists destructive changes with target, description and kind, and the schema-only flag', async () => {
    const { service } = serviceWith({
      save: () =>
        Promise.resolve({
          status: 'destructive',
          changes: [{ target: 'x', description: 'drops x', kind: 'drop-table' }],
          schemaOnlyAllowed: true,
        }),
    });
    expect((await refusalOf(service.save(OWNER, INPUT))).details).toEqual({
      changes: [{ target: 'x', description: 'drops x', kind: 'drop-table' }],
      schemaOnlyAllowed: true,
    });
  });

  describe('destructive confirmation (SB-22)', () => {
    const CONFIRMED: SchemaSaveInput = {
      ...INPUT,
      destructive: { action: 'apply', targets: ['page.old', 'page_gone'] },
    };
    const saved = () =>
      Promise.resolve<SaveDefinitionOutcome>({ status: 'saved', files: [], migration: null });

    it.each([
      ['23:30 UTC', Date.UTC(2026, 11, 1, 23, 30), '2026-12-01'],
      ['00:30 UTC the next day', Date.UTC(2026, 11, 2, 0, 30), '2026-12-02'],
    ])('passes the actor id and the UTC date at %s', async (_label, now, decidedOn) => {
      const { service, files } = serviceWith({ now, save: saved });
      await service.save(OWNER, CONFIRMED);
      expect(files.saveDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          destructive: {
            action: 'apply',
            targets: ['page.old', 'page_gone'],
            decidedBy: 7,
            decidedOn,
          },
        }),
      );
    });

    it('sends no decision when the body had none', async () => {
      const { service, files } = serviceWith({ save: saved });
      await service.save(OWNER, INPUT);
      expect((files.saveDefinition.mock.calls as unknown[][])[0]?.[0]).not.toHaveProperty(
        'destructive',
      );
    });

    it('logs the action and targets of a confirmed save, and not of a plain one', async () => {
      const confirmed = serviceWith({ save: saved });
      await confirmed.service.save(OWNER, CONFIRMED);
      expect(confirmed.info).toHaveBeenCalledWith(
        expect.stringContaining('destructive=apply targets=page.old,page_gone'),
        expect.any(String),
      );
      const plain = serviceWith({ save: saved });
      await plain.service.save(OWNER, INPUT);
      expect((plain.info.mock.calls as string[][])[0]?.[0]).not.toContain('destructive=');
    });
  });

  it('answers SCHEMA_SAVE_FAILED (internal) for a thrown error and keeps its message out', async () => {
    const { service } = serviceWith({ save: () => Promise.reject(new Error('/abs/path boom')) });
    const error = await refusalOf(service.save(OWNER, INPUT));
    expect([error.errorCode, error.kind]).toEqual([SCHEMA_SAVE_ERROR_CODES.FAILED, 'internal']);
    expect(JSON.stringify(error.details ?? null)).not.toContain('/abs/path');
    expect(error.message).not.toContain('/abs/path');
  });

  it('refuses a second save with SCHEMA_SAVE_BUSY and frees the lock after any end', async () => {
    let release: (outcome: SaveDefinitionOutcome) => void = () => undefined;
    const pending = new Promise<SaveDefinitionOutcome>((resolve) => (release = resolve));
    const { service, files } = serviceWith({ save: () => pending });
    const first = service.save(OWNER, INPUT);
    const busy = await refusalOf(service.save(OWNER, INPUT));
    expect(busy.errorCode).toBe(SCHEMA_SAVE_ERROR_CODES.BUSY);
    release({ status: 'file-exists' });
    await refusalOf(first);
    files.saveDefinition.mockImplementationOnce(() =>
      Promise.resolve({ status: 'saved', files: [], migration: null }),
    );
    await expect(service.save(OWNER, INPUT)).resolves.toEqual({ files: [], migration: null });
  });

  describe('reads of the schema folder (SB-21)', () => {
    it('answers the list and logs nothing on success', async () => {
      const entry = { slug: 'page', displayName: 'Page' };
      const { service, info } = serviceWith({ list: () => Promise.resolve([entry]) });
      await expect(service.listFiles()).resolves.toEqual({ schemas: [entry] });
      expect(info).not.toHaveBeenCalled();
    });

    it('answers one file', async () => {
      const text = { slug: 'page', json: '{}\n' };
      const { service } = serviceWith({ read: () => Promise.resolve(text) });
      await expect(service.readFile('page')).resolves.toEqual(text);
    });

    it('answers SCHEMA_FILE_NOT_FOUND for a missing file', async () => {
      const { service } = serviceWith({ read: () => Promise.resolve(null) });
      const error = await refusalOf(service.readFile('page'));
      expect([error.errorCode, error.kind]).toEqual([
        SCHEMA_SAVE_ERROR_CODES.FILE_NOT_FOUND,
        'not_found',
      ]);
    });

    it('refuses both reads with SCHEMA_SAVE_OFF while the switch is off, touching nothing', async () => {
      const { service, files } = serviceWith({ enabled: false });
      expect((await refusalOf(service.listFiles())).errorCode).toBe(SCHEMA_SAVE_ERROR_CODES.OFF);
      expect((await refusalOf(service.readFile('page'))).errorCode).toBe(
        SCHEMA_SAVE_ERROR_CODES.OFF,
      );
      expect(files.listSchemaFiles).not.toHaveBeenCalled();
      expect(files.readSchemaFile).not.toHaveBeenCalled();
    });

    it('answers SCHEMA_READ_FAILED with no path and logs the error name only', async () => {
      const { service, logError } = serviceWith({
        list: () => Promise.reject(new TypeError('/abs/path boom')),
      });
      const error = await refusalOf(service.listFiles());
      expect([error.errorCode, error.kind]).toEqual([
        SCHEMA_SAVE_ERROR_CODES.READ_FAILED,
        'internal',
      ]);
      expect(error.message).not.toContain('/abs/path');
      expect(logError).toHaveBeenCalledWith('schema read failed: TypeError', expect.any(String));
    });
  });
});
