import { DomainError } from '../../../common/errors/Domain.errors';
import type { IAppConfig } from '../../../config/AppConfig.setup';
import type { AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import type { AccountActor } from '../../access';
import type { ContentTypeFilesService, SaveDefinitionOutcome } from '../../content-engine';
import { SCHEMA_SAVE_ERROR_CODES } from '../domain/SchemaSave.rules';
import { SchemaSaveService } from './SchemaSave.service';

const OWNER = { kind: 'account', accountId: 7 } as unknown as AccountActor;
const INPUT = { definition: { slug: 'page' }, mode: 'create' } as const;

function serviceWith(options: { enabled?: boolean; save: () => Promise<SaveDefinitionOutcome> }) {
  const info = jest.fn();
  const logger: AppLogger = { info, warn: jest.fn(), error: jest.fn() };
  const files = { saveDefinition: jest.fn(options.save) };
  const service = new SchemaSaveService(
    files as unknown as ContentTypeFilesService,
    { schemaSave: { isEnabled: options.enabled ?? true } } as IAppConfig,
    logger,
    [],
  );
  return { service, files, logger, info };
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
      { status: 'destructive', changes: [{ target: 't', description: 'drops t' }] },
      SCHEMA_SAVE_ERROR_CODES.DESTRUCTIVE,
      'conflict',
    ],
  ] as [SaveDefinitionOutcome, string, string][])('maps %j', async (outcome, code, kind) => {
    const { service, info } = serviceWith({ save: () => Promise.resolve(outcome) });
    const error = await refusalOf(service.save(OWNER, INPUT));
    expect([error.errorCode, error.kind]).toEqual([code, kind]);
    expect(info).not.toHaveBeenCalled();
  });

  it('lists destructive changes as descriptions only', async () => {
    const { service } = serviceWith({
      save: () =>
        Promise.resolve({
          status: 'destructive',
          changes: [{ target: 'x', description: 'drops x' }],
        }),
    });
    expect((await refusalOf(service.save(OWNER, INPUT))).details).toEqual({
      changes: ['drops x'],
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
});
