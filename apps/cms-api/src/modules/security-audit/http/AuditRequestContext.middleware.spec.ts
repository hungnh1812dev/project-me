import type { Response } from 'express';

import { UNKNOWN_CLIENT_IP } from '../../../common/constants/Limits.constants';
import type { ClientIpResolver } from '../../../common/http/ClientIp.resolver';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import type { IAppConfig } from '../../../config/AppConfig.setup';
import { AuditRequestContextStore } from '../adapters/AuditRequestContext.store';
import type { SecurityAuditService } from '../application/SecurityAudit.service';
import type { AuditRequestSnapshot } from '../domain/AuditActor.rules';
import {
  AUDIT_USER_AGENT_MAX_LENGTH,
  WEB_BFF_PROOF_HEADER,
} from '../domain/SecurityAudit.constants';
import { AuditRequestContextMiddleware } from './AuditRequestContext.middleware';

const ADMIN_ORIGIN = 'https://admin.example.test';
const PROOF = 'p'.repeat(32);

interface Options {
  readonly headers?: Record<string, string>;
  readonly requestId?: string;
  readonly ip?: string;
  readonly proofSecret?: string | undefined;
  readonly adminOrigins?: readonly string[] | undefined;
}

function snapshotOf(options: Options = {}): AuditRequestSnapshot | undefined {
  const headers = options.headers ?? {};
  const config = {
    secrets: { webBffProofSecret: options.proofSecret },
    cors: { allowedOrigins: options.adminOrigins ?? [ADMIN_ORIGIN] },
  } as unknown as IAppConfig;
  const store = new AuditRequestContextStore();
  const middleware = new AuditRequestContextMiddleware(
    store,
    { ipHashOf: (ip: string) => `hash:${ip}` } as unknown as SecurityAuditService,
    { resolve: () => options.ip ?? '203.0.113.9' } as unknown as ClientIpResolver,
    config,
  );
  const req = {
    requestId: options.requestId,
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as RequestWithId;
  let seen: AuditRequestSnapshot | undefined;
  middleware.use(req, {} as Response, () => {
    seen = store.current();
  });
  return seen;
}

describe('AuditRequestContextMiddleware (SA-8)', () => {
  it('keeps the request id, the ip hash and no raw ip', () => {
    const snapshot = snapshotOf({ requestId: 'req-1' });
    expect(snapshot).toMatchObject({ requestId: 'req-1', ipHash: 'hash:203.0.113.9' });
    expect(JSON.stringify(snapshot)).not.toContain('"203.0.113.9"');
  });

  it('has a null request id, user agent and ip hash when none is known', () => {
    expect(snapshotOf({ ip: UNKNOWN_CLIENT_IP })).toMatchObject({
      requestId: null,
      userAgent: null,
      ipHash: null,
    });
  });

  it('removes control characters from the user agent and cuts it to the limit', () => {
    const long = `Agent\u0000\u001f\u007f${'x'.repeat(AUDIT_USER_AGENT_MAX_LENGTH * 2)}`;
    const snapshot = snapshotOf({ headers: { 'user-agent': long } });
    expect(snapshot?.userAgent).toBe(`Agent${'x'.repeat(AUDIT_USER_AGENT_MAX_LENGTH - 5)}`);
  });

  it('detects the web proof only on a matching value', () => {
    const proof = (value: string | undefined, secret: string | undefined) =>
      snapshotOf({
        headers: value === undefined ? {} : { [WEB_BFF_PROOF_HEADER]: value },
        proofSecret: secret,
      })?.hasWebBffProof;
    expect(proof(PROOF, PROOF)).toBe(true);
    expect(proof('q'.repeat(32), PROOF)).toBe(false);
    expect(proof(PROOF.slice(1), PROOF)).toBe(false);
    expect(proof(undefined, PROOF)).toBe(false);
    expect(proof(PROOF, undefined)).toBe(false);
  });

  it('detects the admin Origin header only when it equals the admin origin', () => {
    const admin = (origin: string | undefined, adminOrigins?: readonly string[]) =>
      snapshotOf({ headers: origin === undefined ? {} : { origin }, adminOrigins })
        ?.isAdminOriginHeader;
    expect(admin(ADMIN_ORIGIN)).toBe(true);
    expect(admin('https://other.example.test')).toBe(false);
    expect(admin(undefined)).toBe(false);
    expect(admin(ADMIN_ORIGIN, [])).toBe(false);
  });

  it('keeps the proof out of the snapshot and keeps concurrent requests apart', async () => {
    const store = new AuditRequestContextStore();
    const seen: Record<string, string | undefined> = {};
    const request = (id: string, delayMs: number) =>
      store.run(
        {
          requestId: id,
          userAgent: null,
          ipHash: null,
          hasWebBffProof: true,
          isAdminOriginHeader: false,
        },
        async () => {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          seen[id] = store.current()?.requestId ?? undefined;
          expect(JSON.stringify(store.current())).not.toContain(PROOF);
        },
      );
    await Promise.all([request('a', 20), request('b', 1)]);
    expect(seen).toEqual({ a: 'a', b: 'b' });
    expect(store.current()).toBeUndefined();
  });

  it('bind keeps the context for a function that runs after the request', async () => {
    const store = new AuditRequestContextStore();
    const bound = store.run(
      {
        requestId: 'late',
        userAgent: null,
        ipHash: null,
        hasWebBffProof: false,
        isAdminOriginHeader: false,
      },
      () => store.bind(() => store.current()?.requestId),
    );
    await Promise.resolve();
    expect(bound()).toBe('late');
    expect(store.current()).toBeUndefined();
  });
});
