import { randomUUID } from 'node:crypto';

import { sign } from 'jsonwebtoken';

import { Clock } from '../../../../common/time/Clock.service';
import { JWT_ALGORITHM, TOKEN_TYPES } from '../../domain/Identity.constants';
import { AccessTokenService } from './AccessToken.service';

const KID = 'test-kid';
const SECRET = 'a'.repeat(32);
const SUBJECT = { sub: randomUUID(), tv: 3 };

function build() {
  const config = { auth: { jwtAccessKid: KID }, secrets: { jwtAccessSecret: SECRET } };
  return new AccessTokenService(config as never, new Clock());
}

function rawTempToken(extra: Record<string, unknown>): string {
  return sign({ ...SUBJECT, typ: TOKEN_TYPES.TWO_FACTOR, kid: KID, ...extra }, SECRET, {
    algorithm: JWT_ALGORITHM,
    keyid: KID,
    expiresIn: 300,
    jwtid: randomUUID(),
  });
}

describe('AccessTokenService 2FA temp token remember-me claim (rm)', () => {
  it.each([true, false])('writes rm=%s and reads it back', (rememberMe) => {
    const service = build();
    const token = service.signTwoFactorTempToken({ ...SUBJECT, rememberMe });
    expect(service.verifyTwoFactorTempToken(token)?.rm).toBe(rememberMe);
  });

  it('reads a token without rm as false', () => {
    expect(build().verifyTwoFactorTempToken(rawTempToken({}))?.rm).toBe(false);
  });

  it.each([['true'], [1], [null]])('refuses a token whose rm is %p', (rm) => {
    expect(build().verifyTwoFactorTempToken(rawTempToken({ rm }))).toBeUndefined();
  });
});

describe('AccessTokenService.verifySignedReviewerToken', () => {
  const rawAccessToken = (extra: Record<string, unknown>, expiresIn = 900, secret = SECRET) =>
    sign({ ...SUBJECT, pv: 1, typ: TOKEN_TYPES.ACCESS, kid: KID, ...extra }, secret, {
      algorithm: JWT_ALGORITHM,
      keyid: KID,
      expiresIn,
    });

  const expMsOf = (token: string) =>
    (JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as { exp: number })
      .exp * 1000;

  it('reads the sub and expiry of a reviewer token', () => {
    const service = build();
    const token = service.signReviewerSessionToken({ ...SUBJECT, pv: 1 });
    expect(service.verifySignedReviewerToken(token)).toMatchObject({
      sub: SUBJECT.sub,
      expiresAtMs: expMsOf(token),
      claims: { sub: SUBJECT.sub, tv: SUBJECT.tv, pv: 1 },
    });
  });

  it('still reads an expired reviewer token', () => {
    const token = rawAccessToken({ rev: true }, -60);
    expect(build().verifySignedReviewerToken(token)).toMatchObject({
      sub: SUBJECT.sub,
      expiresAtMs: expMsOf(token),
      claims: { sub: SUBJECT.sub, tv: SUBJECT.tv, pv: 1 },
    });
  });

  // jws JSON.parses the payload of a `typ: JWT` header without a try (AL-B-security#1).
  const TYP_JWT_NON_JSON_PAYLOAD = `${Buffer.from('{"typ":"JWT"}').toString('base64url')}.${Buffer.from('notjson').toString('base64url')}.x`;

  it('refuses, without throwing, a typ-JWT token whose payload is not JSON', () => {
    const service = build();
    expect(() => service.verifySignedReviewerToken(TYP_JWT_NON_JSON_PAYLOAD)).not.toThrow();
    expect(service.verifySignedReviewerToken(TYP_JWT_NON_JSON_PAYLOAD)).toBeUndefined();
    expect(service.keyFor(TYP_JWT_NON_JSON_PAYLOAD)).toBeUndefined();
  });

  it('refuses an ordinary access token, even one the service signed', () => {
    const service = build();
    expect(
      service.verifySignedReviewerToken(service.signAccessToken({ ...SUBJECT, pv: 1 })),
    ).toBeUndefined();
  });

  it('refuses a reviewer token signed with another key and garbage', () => {
    const forged = rawAccessToken({ rev: true }, 900, 'b'.repeat(32));
    expect(build().verifySignedReviewerToken(forged)).toBeUndefined();
    expect(build().verifySignedReviewerToken('not-a-token')).toBeUndefined();
  });
});
