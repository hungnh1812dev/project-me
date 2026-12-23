import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { decode, sign, verify, type Jwt } from 'jsonwebtoken';
import { z } from 'zod';

import { MS_PER_SECOND } from '../../../../common/constants/Time.constants';
import { Clock } from '../../../../common/time/Clock.service';
import { type IAppConfig } from '../../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../../config/Config.constants';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_ERROR_MESSAGES,
  JWT_ALGORITHM,
  REVIEWER_ACCESS_TOKEN_TTL_SECONDS,
  TOKEN_TYPES,
  TWO_FACTOR_TEMP_TOKEN_TTL_SECONDS,
} from '../../domain/Identity.constants';

/** D9 access-token claims (plus the `typ` discriminator and JWT `iat`/`exp`). */
export const accessTokenClaimsSchema = z.object({
  sub: z.uuid(),
  tv: z.int(),
  pv: z.int(),
  kid: z.string(),
  typ: z.literal(TOKEN_TYPES.ACCESS),
});

export type AccessTokenClaims = z.infer<typeof accessTokenClaimsSchema>;

/** A reviewer token carries the extra `rev` claim, so it can be told apart without a database read. */
const reviewerTokenClaimsSchema = accessTokenClaimsSchema.extend({
  rev: z.literal(true),
  exp: z.int(),
});

/** A reviewer token this service signed, whether or not it still authenticates. */
export interface SignedReviewerToken {
  readonly sub: string;
  /** Epoch ms of the token's `exp`. */
  readonly expiresAtMs: number;
  /** The verified claims, for the account checks of `AccessSessionService.isReviewerTokenCurrent`. */
  readonly claims: AccessTokenClaims;
}

/** 2FA temp token claims. `jti` keys the attempt counter. */
const twoFactorTempTokenClaimsSchema = z.object({
  sub: z.uuid(),
  tv: z.int(),
  /** Remember-me choice made at login; absent in older tokens = false. */
  rm: z.boolean().default(false),
  jti: z.uuid(),
  kid: z.string(),
  typ: z.literal(TOKEN_TYPES.TWO_FACTOR),
  exp: z.int(),
});

export type TwoFactorTempTokenClaims = z.infer<typeof twoFactorTempTokenClaimsSchema>;

/** Who a temp token is for: the account and its token_version at login. */
export interface TwoFactorTempTokenSubject {
  readonly sub: string;
  readonly tv: number;
  readonly rememberMe: boolean;
}

export interface AccessTokenSubject {
  /** `accounts.document_id` (never the sequential id). */
  readonly sub: string;
  /** `accounts.token_version`. */
  readonly tv: number;
  /** `roles.policy_version`. */
  readonly pv: number;
}

/**
 * `jsonwebtoken.decode`, but null instead of a throw: jws parses the payload of a
 * `typ: JWT` header without a try, so a non-JSON payload would throw.
 */
function decodeOrNull(rawToken: string): Jwt | null {
  try {
    return decode(rawToken, { complete: true });
  } catch {
    return null;
  }
}

/**
 * Signs HS256 JWTs with the key named by `kid` and resolves the verification
 * key for an incoming token from its `kid`. Verification itself (alg pinning,
 * expiry) runs in passport-jwt, see `http/Jwt.strategy.ts`.
 */
@Injectable()
export class AccessTokenService {
  private readonly kid: string;
  /** kid -> secret. One entry today; more kids would allow key rotation. */
  private readonly keys: ReadonlyMap<string, string>;

  constructor(
    @Inject(APP_CONFIG) config: IAppConfig,
    private readonly clock: Clock,
  ) {
    this.kid = config.auth.jwtAccessKid;
    const secret = config.secrets.jwtAccessSecret;
    this.keys = new Map(secret === undefined ? [] : [[this.kid, secret]]);
  }

  /** The 15 min access token. */
  signAccessToken(subject: AccessTokenSubject): string {
    return this.sign({ ...subject, typ: TOKEN_TYPES.ACCESS }, ACCESS_TOKEN_TTL_SECONDS);
  }

  /** The 15-minute access token of a reviewer pass; same claims and `typ` as any access token. */
  signReviewerSessionToken(subject: AccessTokenSubject): string {
    return this.sign(
      { ...subject, typ: TOKEN_TYPES.ACCESS, rev: true },
      REVIEWER_ACCESS_TOKEN_TTL_SECONDS,
    );
  }

  /**
   * The `sub` and expiry of a token this service signed as a reviewer token (HS256,
   * kid-matched key; an expired one still counts), or undefined for a forged or any
   * other token. Only for recording activity: it grants nothing.
   */
  verifySignedReviewerToken(rawToken: string): SignedReviewerToken | undefined {
    const key = this.keyFor(rawToken);
    if (key === undefined) return undefined;
    try {
      const payload = verify(rawToken, key, {
        algorithms: [JWT_ALGORITHM],
        ignoreExpiration: true,
      });
      const parsed = reviewerTokenClaimsSchema.safeParse(payload);
      return parsed.success
        ? {
            sub: parsed.data.sub,
            expiresAtMs: parsed.data.exp * MS_PER_SECOND,
            claims: parsed.data,
          }
        : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * The short-lived `typ: 2fa` token of a password-checked login (SPEC §6:
   * 300 s). Its `jti` keys the 5-attempt counter (TwoFactorChallengeStore).
   */
  signTwoFactorTempToken(subject: TwoFactorTempTokenSubject): string {
    // `iat` (and so `exp`) from Clock, so tests can move past the 300 s.
    return this.sign(
      {
        sub: subject.sub,
        tv: subject.tv,
        rm: subject.rememberMe,
        typ: TOKEN_TYPES.TWO_FACTOR,
        iat: this.nowSeconds(),
      },
      TWO_FACTOR_TEMP_TOKEN_TTL_SECONDS,
      randomUUID(),
    );
  }

  /**
   * Verifies a temp token (HS256 only, kid-matched key, not expired) and
   * returns its claims, or undefined. Access tokens fail on `typ`.
   */
  verifyTwoFactorTempToken(rawToken: string): TwoFactorTempTokenClaims | undefined {
    const key = this.keyFor(rawToken);
    if (key === undefined) return undefined;
    try {
      const payload = verify(rawToken, key, {
        algorithms: [JWT_ALGORITHM],
        clockTimestamp: this.nowSeconds(),
      });
      const parsed = twoFactorTempTokenClaimsSchema.safeParse(payload);
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Verification key for a raw token: its header `kid` must name a configured
   * key and match the `kid` claim. Undefined = reject without verifying. Never throws:
   * callers run it from passport and from a response `finish` listener.
   */
  keyFor(rawToken: string): string | undefined {
    const decoded = decodeOrNull(rawToken);
    if (decoded === null || typeof decoded.payload === 'string') {
      return undefined;
    }
    const headerKid = decoded.header.kid;
    if (headerKid === undefined || decoded.payload['kid'] !== headerKid) {
      return undefined;
    }
    return this.keys.get(headerKid);
  }

  private nowSeconds(): number {
    return Math.floor(this.clock.now() / MS_PER_SECOND);
  }

  private sign(payload: Record<string, unknown>, ttlSeconds: number, jwtId?: string): string {
    const secret = this.keys.get(this.kid);
    if (secret === undefined) {
      throw new Error(AUTH_ERROR_MESSAGES.JWT_NOT_CONFIGURED);
    }
    return sign({ ...payload, kid: this.kid }, secret, {
      algorithm: JWT_ALGORITHM,
      keyid: this.kid,
      expiresIn: ttlSeconds,
      ...(jwtId === undefined ? {} : { jwtid: jwtId }),
    });
  }
}
