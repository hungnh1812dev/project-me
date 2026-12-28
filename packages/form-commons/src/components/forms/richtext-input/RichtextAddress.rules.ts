import { RICHTEXT_LINK_PROTOCOLS, RICHTEXT_URL_MAX_LENGTH } from '@/constants/Richtext.constants';

export type LinkAddressErrorKind = 'empty' | 'too-long' | 'not-accepted';

export type LinkAddressCheck =
  { ok: true; address: string; schemeAdded: boolean } | { ok: false; error: LinkAddressErrorKind };

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const LAST_C0_CONTROL = 0x1f;
const FIRST_C1_CONTROL = 0x7f;
const LAST_C1_CONTROL = 0x9f;
const WHITESPACE = /\s/;
const DEFAULT_SCHEME = 'https://';

const hasControlCharacter = (text: string) =>
  [...text].some((character) => {
    const code = character.charCodeAt(0);
    return code <= LAST_C0_CONTROL || (code >= FIRST_C1_CONTROL && code <= LAST_C1_CONTROL);
  });

const isAcceptedScheme = (scheme: string) => RICHTEXT_LINK_PROTOCOLS.includes(scheme.toLowerCase());

/**
 * The address a link stores for what the user typed (RT-1): accepted schemes as written, `https://`
 * put in front of a bare host or path, anything else an error kind the dialog turns into its message.
 */
export function checkLinkAddress(input: string): LinkAddressCheck {
  const address = input.trim();
  if (address === '') return { ok: false, error: 'empty' };
  if (address.length > RICHTEXT_URL_MAX_LENGTH) return { ok: false, error: 'too-long' };
  if (hasControlCharacter(address)) return { ok: false, error: 'not-accepted' };

  const scheme = SCHEME.exec(address)?.[1];
  if (scheme) {
    return isAcceptedScheme(scheme)
      ? { ok: true, address, schemeAdded: false }
      : { ok: false, error: 'not-accepted' };
  }
  if (address.startsWith('//') || WHITESPACE.test(address)) {
    return { ok: false, error: 'not-accepted' };
  }
  return { ok: true, address: `${DEFAULT_SCHEME}${address}`, schemeAdded: true };
}
