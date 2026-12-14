import { Readable } from 'node:stream';

import { readPasswordFromStream } from './PasswordInput.client';

describe('readPasswordFromStream', () => {
  it.each([
    ['secret value\n', 'secret value'],
    ['secret value\r\n', 'secret value'],
    ['secret value', 'secret value'],
    ['  spaced  \n\n', '  spaced  \n'],
  ])('reads %j as %j', async (input, expected) => {
    await expect(readPasswordFromStream(Readable.from([input]))).resolves.toBe(expected);
  });
});
