/** Password input for `seed:account`. Nothing here ever echoes or logs the password. */

const TRAILING_NEWLINE = /\r?\n$/;

export class CliInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliInputError';
  }
}

/** Whole stdin as the password (`--password-stdin`); one trailing newline is dropped. */
export async function readPasswordFromStream(
  stream: AsyncIterable<Buffer | string>,
): Promise<string> {
  let text = '';
  for await (const chunk of stream) {
    text += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
  }
  return text.replace(TRAILING_NEWLINE, '');
}
