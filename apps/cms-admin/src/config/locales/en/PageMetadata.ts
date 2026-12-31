/** Text of the page metadata JSON input shown inside a content type's form. */
export const PAGE_METADATA_COPY = {
  refusedByServer: 'The server refused this value. Check each key, text, address and length.',
  keysHelp: 'Keys you can use:',
  spreadHelp:
    'A key you leave out keeps the page default. A key you give replaces that default whole: an openGraph without images drops the page share picture.',
  imagesHelp:
    'images takes one image or a list of up to 4. An image is an https address, a path on this site, or an object with url and alt.',
  placeholder: '{ "title": "About me", "alternates": { "canonical": "/about-me" } }',
  problems: {
    notObject: 'Enter one JSON object, for example {"title": "About me"}.',
    unknownKey: (path: string) => `${path} is not a key you can use.`,
    tooLong: (path: string, max: number) => `${path} must be at most ${max} characters.`,
    tooMany: (path: string, max: number) => `${path} takes at most ${max} entries.`,
    lineBreak: (path: string) => `${path} must be one line, with no line break.`,
    notImageAddress: (path: string) =>
      `${path} must be a full https address or a path that starts with /.`,
    notSitePath: (path: string) =>
      `${path} must be a path on this site that starts with a single /, for example /about-me.`,
    notAllowed: (path: string) => `${path} is not one of the values you can use.`,
    notValid: (path: string) => `${path} does not have the shape the key expects.`,
  },
} as const;
