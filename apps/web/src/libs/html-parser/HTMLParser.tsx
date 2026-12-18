'use client';

import { createContext, createElement, useContext, type ReactNode } from 'react';
import parse from 'html-react-parser';

import { sanitizeHtml } from './HTMLParser.rules';

const ImageOriginsContext = createContext<readonly string[]>([]);

/** Gives every `HTMLParser` below it the image origins the server allows (the browser never reads them from env). */
export function HTMLParserProvider({
  imageOrigins,
  children,
}: {
  imageOrigins: readonly string[];
  children: ReactNode;
}) {
  return <ImageOriginsContext value={imageOrigins}>{children}</ImageOriginsContext>;
}

/** The one place HTML becomes React elements (D34): sanitized with the D13 allowlist, never `dangerouslySetInnerHTML`. */
export function HTMLParser({
  content,
  component = 'div',
  className,
}: {
  content: string | null | undefined;
  component?: keyof React.JSX.IntrinsicElements;
  className?: string;
}) {
  const imageOrigins = useContext(ImageOriginsContext);
  if (!content) return null;
  return createElement(component, { className }, parse(sanitizeHtml(content, imageOrigins)));
}
