import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { NotFoundText } from './NotFoundPage.graphql';

const DESCRIPTION_CLASS =
  'text-muted-foreground mt-2 max-w-prose text-sm [&_a]:underline [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5';

/** The built-in text: plain, never parsed as HTML. */
export const LAST_RESORT_NOT_FOUND_TEXT: NotFoundText = {
  isPlainText: true,
  title: LAST_RESORT_TEXT.notFoundTitle,
  description: LAST_RESORT_TEXT.notFoundDescription,
};

export function NotFoundMessage({ text }: { text: NotFoundText }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{text.title}</h1>
      {text.isPlainText ? (
        <p className="text-muted-foreground mt-2 max-w-prose text-sm">{text.description}</p>
      ) : (
        <HTMLParser content={text.description} className={DESCRIPTION_CLASS} />
      )}
    </>
  );
}
