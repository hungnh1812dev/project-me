import 'server-only';

import { BffError } from '@/apis/server/bff/Bff.errors';
import type { BffContext } from '@/apis/server/bff/BffRoute.server';
import { visitorIpOf } from '@/apis/server/bff/ClientIp.rules';
import { cmsApiClient, type CurrentAccount } from '@/apis/server/restful/CmsApi.client';
import {
  ACCESS_REFRESH_LEAD_MS,
  BFF_ERROR_CODES,
  OWNER_ROLE_SLUG,
  PERMISSION_STRING_SEPARATOR,
  READ_ACTION,
  REFRESH_RESULT_SHARE_MS,
} from '@/config/auth/Auth.constants';
import { allowedImageOrigins, getServerEnv } from '@/config/env/Server.env';

import {
  clearSessionCookie,
  clearTwoFactorCookie,
  readSessionCookie,
  withSetCookies,
  writeSessionCookie,
  type SealedWebSession,
} from '../cookie/SealedCookie.server';

const MS_PER_SECOND = 1000;

export type WebSessionRead =
  | { status: 'signed-out'; setCookies: string[] }
  | {
      status: 'signed-in';
      account: CurrentAccount;
      accessToken: string;
      /** A rotated cookie the answer must carry; empty when nothing changed. */
      setCookies: string[];
    };

interface SharedRefresh {
  /** Null when cms-api refused the refresh token. */
  result: Promise<SealedWebSession | null>;
  settledAt?: number;
}

/** In-process, single replica (D16): one refresh call per refresh token. */
const refreshes = new Map<string, SharedRefresh>();

/** The `exp` claim in ms, read without a signature check: it only times the refresh. */
export function accessExpiryOf(accessToken: string): number | null {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
    return typeof claims.exp === 'number' && Number.isFinite(claims.exp)
      ? claims.exp * MS_PER_SECOND
      : null;
  } catch {
    return null;
  }
}

export function isPrivilegedAccount(account: CurrentAccount): boolean {
  return account.permissions.some(
    (permission) => permission.split(PERMISSION_STRING_SEPARATOR).pop() !== READ_ACTION,
  );
}

export function isOwnerAccount(account: CurrentAccount): boolean {
  return account.role === OWNER_ROLE_SLUG;
}

/** A privileged account holds no web session, except the owner's (PS-10). */
export function isRefusedOnWeb(account: CurrentAccount): boolean {
  return isPrivilegedAccount(account) && !isOwnerAccount(account);
}

function dropExpiredRefreshes(now: number): void {
  for (const [token, entry] of refreshes) {
    if (entry.settledAt !== undefined && now - entry.settledAt >= REFRESH_RESULT_SHARE_MS) {
      refreshes.delete(token);
    }
  }
}

async function refreshOnce(
  presented: Pick<SealedWebSession, 'refreshToken' | 'rememberMe' | 'role'>,
  visitorIp: string | undefined,
): Promise<SealedWebSession | null> {
  const issued = await cmsApiClient.refreshSession(presented.refreshToken, visitorIp);
  if (issued === null) return null;
  const accessExpiresAt = accessExpiryOf(issued.accessToken);
  if (accessExpiresAt === null) throw new BffError(BFF_ERROR_CODES.UPSTREAM_FAILED);
  return {
    refreshToken: issued.refreshToken ?? presented.refreshToken,
    accessToken: issued.accessToken,
    accessExpiresAt,
    rememberMe: presented.rememberMe,
    role: presented.role,
  };
}

/** Concurrent reads of one refresh token share one call; its result is kept briefly after it settles. */
function refreshShared(
  presented: Pick<SealedWebSession, 'refreshToken' | 'rememberMe' | 'role'>,
  visitorIp: string | undefined,
): Promise<SealedWebSession | null> {
  const { refreshToken } = presented;
  dropExpiredRefreshes(Date.now());
  const shared = refreshes.get(refreshToken);
  if (shared) return shared.result;
  const entry: SharedRefresh = { result: refreshOnce(presented, visitorIp) };
  refreshes.set(refreshToken, entry);
  entry.result.then(
    () => {
      entry.settledAt = Date.now();
    },
    () => {
      // A failed call is not shared: the next read tries again.
      refreshes.delete(refreshToken);
    },
  );
  return entry.result;
}

async function refuseDueToPrivilege(
  refreshToken: string,
  visitorIp: string | undefined,
): Promise<never> {
  await cmsApiClient.logOut(refreshToken, visitorIp).catch(() => undefined);
  throw new BffError(BFF_ERROR_CODES.PRIVILEGED_ACCOUNT, {}, [
    clearSessionCookie(),
    clearTwoFactorCookie(),
  ]);
}

/**
 * Who the request is signed in as. An unreadable cookie reads as signed out
 * and is cleared; a due access token is refreshed; a privileged account is
 * logged out at cms-api and refused (the owner passes); the sealed role follows `GET /auth/me` with `BFF_PRIVILEGED_ACCOUNT`.
 */
export async function readWebSession(request: Request): Promise<WebSessionRead> {
  const cookie = readSessionCookie(request);
  if (cookie.value === null) {
    return { status: 'signed-out', setCookies: cookie.isPresent ? [clearSessionCookie()] : [] };
  }
  const visitorIp = visitorIpOf(request.headers, getServerEnv());
  let session = cookie.value;
  const setCookies: string[] = [];
  let isCookieStale = false;

  if (session.accessExpiresAt - Date.now() < ACCESS_REFRESH_LEAD_MS) {
    const refreshed = await refreshShared(session, visitorIp);
    if (refreshed === null) return { status: 'signed-out', setCookies: [clearSessionCookie()] };
    session = refreshed;
    isCookieStale = true;
  }

  const account = await cmsApiClient.readCurrentAccount(session.accessToken, visitorIp);
  if (account === null) return { status: 'signed-out', setCookies: [clearSessionCookie()] };
  if (isRefusedOnWeb(account)) return refuseDueToPrivilege(session.refreshToken, visitorIp);
  if (isCookieStale || session.role !== account.role) {
    setCookies.push(writeSessionCookie({ ...session, role: account.role }));
  }
  return { status: 'signed-in', account, accessToken: session.accessToken, setCookies };
}

function isOnAllowedImageOrigin(src: string): boolean {
  try {
    return allowedImageOrigins().includes(new URL(src).origin);
  } catch {
    return false;
  }
}

/** The avatar leaves the server only when both its URLs sit on an allowed image origin (AP-6). */
function avatarOf({ avatar }: CurrentAccount): CurrentAccount['avatar'] {
  if (avatar === null) return null;
  return isOnAllowedImageOrigin(avatar.url) && isOnAllowedImageOrigin(avatar.thumbnailUrl)
    ? avatar
    : null;
}

/** The only account fields that leave the server (api-contract "Web BFF"). */
export function publicUserOf(account: CurrentAccount) {
  const { id, email, displayName, role } = account;
  return { id, email, displayName, role, avatar: avatarOf(account) };
}

/** `GET /api/v1/session`: the signed-in visitor or `null`, carrying a rotated or cleared cookie. */
export async function answerSessionRead({ request }: BffContext<unknown>): Promise<Response> {
  const read = await readWebSession(request);
  const user = read.status === 'signed-in' ? publicUserOf(read.account) : null;
  return withSetCookies(Response.json({ user }), read.setCookies);
}
