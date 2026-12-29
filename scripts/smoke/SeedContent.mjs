// Writes the create bodies of the published content types of the smoke stack into <out dir>: a single type
// as <out dir>/single/<slug>.json, a collection type as <out dir>/collection/<slug>/<nn>.json (one file per
// document, in the order of the mock list); the kind is the one the type's schema file declares.
// The text comes from the web mocks (the same data as WEB_COPY in apps/e2e), so the staging web
// renders on the stack the text the @web specs look for. Run by scripts/smoke/content.sh.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.join(import.meta.dirname, '../..');
const MOCKS_DIR = path.join(ROOT_DIR, 'apps/web/src/apis/server/graphql/mocks');
const SCHEMAS_DIR = path.join(ROOT_DIR, 'apps/cms-api/content/schemas');
const MEDIA_FIELD_TYPE = 'media';
const COMPONENT_FIELD_TYPE = 'component';
const COLLECTION_KIND = 'collection';
const COLLECTION_FILE_DIGITS = 2;
/** Mock keys that are not content fields: the API adds them to its answers. */
const ANSWER_ONLY_KEYS = new Set(['documentId', 'componentUid', '_maskedFields']);

const { SITE_HEADER_MOCK } = await import(path.join(MOCKS_DIR, 'SiteHeader.mock.ts'));
const { NOT_FOUND_PAGE_MOCK } = await import(path.join(MOCKS_DIR, 'NotFoundPage.mock.ts'));
const { SIGN_IN_MOCK } = await import(path.join(MOCKS_DIR, 'SignIn.mock.ts'));
const { MODULE_STATUS_MOCK } = await import(path.join(MOCKS_DIR, 'ModuleStatus.mock.ts'));
const { MODULE_CONSENT_MOCK } = await import(path.join(MOCKS_DIR, 'ModuleConsent.mock.ts'));
const { FOOTER_MOCK } = await import(path.join(MOCKS_DIR, 'Footer.mock.ts'));
const { PAGE_CV_MOCK } = await import(path.join(MOCKS_DIR, 'PageCv.mock.ts'));
const { PAGE_CV_B_MOCK } = await import(path.join(MOCKS_DIR, 'PageCvB.mock.ts'));
const { PAGE_ABOUT_ME_MOCK } = await import(path.join(MOCKS_DIR, 'PageAboutMe.mock.ts'));
const { PAGE_PROJECTS_MOCK } = await import(path.join(MOCKS_DIR, 'PageProjects.mock.ts'));
const { PAGE_PROJECT_MOCK } = await import(path.join(MOCKS_DIR, 'PageProject.mock.ts'));
const { PAGE_PROJECT_PERSONAL_MOCK } = await import(
  path.join(MOCKS_DIR, 'PageProjectPersonal.mock.ts')
);

/** One entry per content type: the schema slug, the mock data (a list for a collection type) and the values the mock lacks. */
const SEEDS = [
  { slug: 'header', data: SITE_HEADER_MOCK.header },
  { slug: 'page-not-found', data: NOT_FOUND_PAGE_MOCK.notFoundText },
  { slug: 'module-auth', data: SIGN_IN_MOCK.signInText },
  { slug: 'page-status', data: MODULE_STATUS_MOCK.statusText },
  { slug: 'module-consent', data: MODULE_CONSENT_MOCK.consentText },
  { slug: 'footer', data: FOOTER_MOCK.footerText },
  { slug: 'cv-common-text', data: PAGE_CV_MOCK.cvCommonText },
  { slug: 'cv-profile', data: PAGE_CV_MOCK.cvProfile },
  { slug: 'page-cv-a', data: { ...PAGE_CV_MOCK.pageCvA, isMain: true } },
  { slug: 'page-cv-b', data: PAGE_CV_B_MOCK.pageCvB },
  { slug: 'page-about-me', data: PAGE_ABOUT_ME_MOCK.pageAboutMe },
  { slug: 'page-projects', data: PAGE_PROJECTS_MOCK.pageProjects },
  { slug: 'page-project', data: PAGE_PROJECT_MOCK.pageProjectList.data },
  { slug: 'page-project-personal', data: PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal },
];

function toTree(fields, data, where) {
  const known = new Map(fields.map((field) => [field.name, field]));
  for (const key of Object.keys(data)) {
    if (!known.has(key) && !ANSWER_ONLY_KEYS.has(key)) {
      throw new Error(`${where}: mock field "${key}" is not in the content type`);
    }
  }
  const values = {};
  const components = {};
  for (const field of fields) {
    const value = data[field.name];
    if (value === undefined || value === null || field.type === MEDIA_FIELD_TYPE) continue;
    if (field.type === COMPONENT_FIELD_TYPE) {
      const items = Array.isArray(value) ? value : [value];
      components[field.name] = items.map((item) =>
        toTree(field.fields, item, `${where}.${field.name}`),
      );
    } else {
      values[field.name] = value;
    }
  }
  return Object.keys(components).length > 0 ? { values, components } : { values };
}

const outDir = process.argv[2];
if (!outDir) throw new Error('Usage: SeedContent.mjs <out dir>');
mkdirSync(outDir, { recursive: true });
for (const { slug, data } of SEEDS) {
  const schemaFile = path.join(SCHEMAS_DIR, slug, 'schema.json');
  // The owner may delete a type; the pages built from it are then broken, not the seed.
  if (!existsSync(schemaFile)) continue;
  const schema = JSON.parse(readFileSync(schemaFile, 'utf8'));
  if (schema.kind === COLLECTION_KIND) {
    const typeDir = path.join(outDir, COLLECTION_KIND, slug);
    mkdirSync(typeDir, { recursive: true });
    [data].flat().forEach((item, index) => {
      const fileName = `${String(index + 1).padStart(COLLECTION_FILE_DIGITS, '0')}.json`;
      writeFileSync(
        path.join(typeDir, fileName),
        JSON.stringify(toTree(schema.fields, item, `${slug}[${index}]`)),
      );
    });
    continue;
  }
  const kindDir = path.join(outDir, schema.kind);
  mkdirSync(kindDir, { recursive: true });
  writeFileSync(
    path.join(kindDir, `${slug}.json`),
    JSON.stringify(toTree(schema.fields, data, slug)),
  );
}
