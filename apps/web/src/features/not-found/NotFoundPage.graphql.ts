export interface NotFoundText {
  title: string;
  /** Sanitized HTML from the server, or plain text when `isPlainText` is set (the last-resort text). */
  description: string;
  isPlainText?: boolean;
}

export interface NotFoundPage {
  notFoundText: NotFoundText;
}

/** The not-found page text; `notFoundText` is a GraphQL alias of the cms-api root field `pageNotFound`. */
export const NOT_FOUND_PAGE_QUERY = `query NotFoundPage {
notFoundText: pageNotFound {
    title
    description
  }
}`;
