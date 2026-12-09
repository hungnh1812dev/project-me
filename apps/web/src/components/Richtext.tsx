/**
 * The one sink for CMS richtext (D13): `html` must already be sanitized on the server with
 * `sanitizeRichtextOnServer`; never pass anything else.
 */
export function Richtext({ html, className }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
