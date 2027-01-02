import { Readable } from 'node:stream';

import { BadRequestException } from '@nestjs/common';
import type { Request, Response } from 'express';

import { INVALID_JSON_BODY_MESSAGE } from '../http/DescribeHttpException.rules';
import { jsonParser } from './JsonBodyParser.middleware';

function jsonRequest(rawBody: string): Request {
  const stream = Readable.from([Buffer.from(rawBody)]) as unknown as Request;
  stream.headers = {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(rawBody)),
  };
  stream.is = () => 'json';
  return stream;
}

function run(rawBody: string): Promise<{ error?: unknown; req: Request }> {
  const req = jsonRequest(rawBody);
  return new Promise((resolve) => {
    jsonParser(req, {} as Response, (error?: unknown) => resolve({ error, req }));
  });
}

describe('jsonParser', () => {
  it('parses a valid body', async () => {
    const { error, req } = await run('{"a":1}');
    expect(error).toBeUndefined();
    expect(req.body).toEqual({ a: 1 });
  });

  it('answers a malformed body with a fixed 400 that never quotes the body', async () => {
    const { error } = await run('abc-SECRET-value');
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).message).toBe(INVALID_JSON_BODY_MESSAGE);
    expect(JSON.stringify((error as BadRequestException).getResponse())).not.toContain('SECRET');
  });
});
