import 'server-only';

import { TURNSTILE_TOKEN_FIELD, TURNSTILE_TOKEN_MAX_LENGTH } from '@abyss/form-commons/human-check';
import { z } from 'zod';

import { BffError } from '@/apis/server/bff/Bff.errors';
import { BffContext } from '@/apis/server/bff/BffRoute.server';
import type { Visitor } from '@/apis/server/bff/ClientIp.rules';
import { cmsApiClient, IssuedTokens } from '@/apis/server/restful/CmsApi.client';
import {
  BFF_ERROR_CODES,
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  TWO_FACTOR_CODE_MAX_LENGTH,
  TWO_FACTOR_METHODS,
} from '@/config/auth/Auth.constants';
import { HTTP_STATUS } from '@/config/http/Http.constants';

import {
  clearSessionCookie,
  clearTwoFactorCookie,
  readSessionCookie,
  readTwoFactorCookie,
  withSetCookies,
  writeSessionCookie,
  writeTwoFactorCookie,
} from '../cookie/SealedCookie.server';
import { accessExpiryOf, isRefusedOnWeb, publicUserOf } from '../state/WebSession.server';

const turnstileToken = z.string().min(1).max(TURNSTILE_TOKEN_MAX_LENGTH);

export const loginBodySchema = z.object({
  email: z.string().min(1).max(EMAIL_MAX_LENGTH),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  rememberMe: z.boolean().default(false),
  [TURNSTILE_TOKEN_FIELD]: turnstileToken,
});
export const emailCodeBodySchema = z.object({ [TURNSTILE_TOKEN_FIELD]: turnstileToken });
export const verifyBodySchema = z.object({
  code: z.string().min(1).max(TWO_FACTOR_CODE_MAX_LENGTH),
  [TURNSTILE_TOKEN_FIELD]: turnstileToken,
});

/** Only the methods the sign-in dialog knows leave the server. */
function knownMethodsOf(methods: string[]) {
  return TWO_FACTOR_METHODS.filter((method) => methods.includes(method));
}

/** No readable challenge cookie: the step expired, and an unreadable cookie is cleared. */
function requireTwoFactorChallenge(request: Request) {
  const challenge = readTwoFactorCookie(request);
  if (challenge.value === null) {
    throw new BffError(
      BFF_ERROR_CODES.TWO_FACTOR_EXPIRED,
      {},
      challenge.isPresent ? [clearTwoFactorCookie()] : [],
    );
  }
  return challenge.value;
}

async function withExpiredChallengeCleared<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    if (error instanceof BffError && error.errorCode === BFF_ERROR_CODES.TWO_FACTOR_EXPIRED) {
      throw new BffError(error.errorCode, error.headers, [clearTwoFactorCookie()]);
    }
    throw error;
  }
}

/** The session cookie for the tokens cms-api issued, unless the account is privileged and not the owner's (logged out again, cookies cleared). */
async function sealSession(issued: IssuedTokens, rememberMe: boolean, visitor: Visitor) {
  const accessExpiresAt = accessExpiryOf(issued.accessToken);
  if (issued.refreshToken === undefined || accessExpiresAt === null) {
    throw new BffError(BFF_ERROR_CODES.UPSTREAM_FAILED);
  }
  const account = await cmsApiClient.readCurrentAccount(issued.accessToken, visitor);
  if (account === null) throw new BffError(BFF_ERROR_CODES.UPSTREAM_FAILED);
  if (isRefusedOnWeb(account)) {
    await cmsApiClient.logOut(issued.refreshToken, visitor).catch(() => undefined);
    throw new BffError(BFF_ERROR_CODES.PRIVILEGED_ACCOUNT, {}, [
      clearSessionCookie(),
      clearTwoFactorCookie(),
    ]);
  }
  const session = {
    refreshToken: issued.refreshToken,
    accessToken: issued.accessToken,
    accessExpiresAt,
    rememberMe,
    role: account.role,
  };
  return {
    user: publicUserOf(account),
    setCookies: [writeSessionCookie(session), clearTwoFactorCookie()],
  };
}

export async function logInVisitor({
  body,
  visitor,
}: BffContext<z.output<typeof loginBodySchema>>): Promise<Response> {
  const result = await cmsApiClient.logIn(
    {
      email: body.email,
      password: body.password,
      rememberMe: body.rememberMe,
      turnstileToken: body.turnstileToken,
    },
    visitor,
  );
  if (result.kind === 'signed-in') {
    const { user, setCookies } = await sealSession(result, body.rememberMe, visitor);
    return withSetCookies(Response.json({ status: 'signed-in', user }), setCookies);
  }
  const methods = knownMethodsOf(result.methods);
  return withSetCookies(Response.json({ status: 'two-factor-required', methods }), [
    writeTwoFactorCookie({ tempToken: result.tempToken, methods, rememberMe: body.rememberMe }),
  ]);
}

export async function sendTwoFactorEmailCode({
  request,
  body,
  visitor,
}: BffContext<z.output<typeof emailCodeBodySchema>>): Promise<Response> {
  const { tempToken } = requireTwoFactorChallenge(request);
  await withExpiredChallengeCleared(() =>
    cmsApiClient.sendEmailChallenge({ tempToken, turnstileToken: body.turnstileToken }, visitor),
  );
  return new Response(null, { status: HTTP_STATUS.ACCEPTED });
}

export async function verifyTwoFactorCode({
  request,
  body,
  visitor,
}: BffContext<z.output<typeof verifyBodySchema>>): Promise<Response> {
  const { tempToken, rememberMe } = requireTwoFactorChallenge(request);
  const issued = await withExpiredChallengeCleared(() =>
    cmsApiClient.verifyTwoFactor(
      { tempToken, code: body.code, turnstileToken: body.turnstileToken },
      visitor,
    ),
  );
  const { user, setCookies } = await sealSession(issued, rememberMe, visitor);
  return withSetCookies(Response.json({ user }), setCookies);
}

/** Both cookies go whatever cms-api answers: a failed call must not keep the visitor signed in. */
export async function logOutVisitor({ request, visitor }: BffContext<unknown>): Promise<Response> {
  const session = readSessionCookie(request).value;
  if (session !== null) {
    await cmsApiClient.logOut(session.refreshToken, visitor).catch(() => undefined);
  }
  return withSetCookies(new Response(null, { status: HTTP_STATUS.NO_CONTENT }), [
    clearSessionCookie(),
    clearTwoFactorCookie(),
  ]);
}
