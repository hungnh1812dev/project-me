import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable } from '@nestjs/common';

import type { AuditRequestContext } from '../application/SecurityAudit.service';
import type { AuditRequestSnapshot } from '../domain/AuditActor.rules';

/**
 * The request context of the running request, on one `AsyncLocalStorage` (SA-8).
 * One instance per app, so the middleware that fills it and the service that
 * reads it share the same storage.
 */
@Injectable()
export class AuditRequestContextStore implements AuditRequestContext {
  private readonly storage = new AsyncLocalStorage<AuditRequestSnapshot>();

  /** Runs `next` and everything it starts inside `snapshot`. */
  run<T>(snapshot: AuditRequestSnapshot, next: () => T): T {
    return this.storage.run(snapshot, next);
  }

  /** The running request's snapshot; undefined in a job, a CLI or a listener that was not bound. */
  current(): AuditRequestSnapshot | undefined {
    return this.storage.getStore();
  }

  /** The same function, tied to the context that is current now, for code that runs after the request. */
  bind<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
    return AsyncLocalStorage.bind(fn);
  }
}
