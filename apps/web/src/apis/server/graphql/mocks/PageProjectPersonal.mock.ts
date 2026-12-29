/** Mock answer for the `page-project-personal` type: the band on `/about-me` and the personal project page. The smoke seed copies it as it is (ABM-11). */

/** One block of a section; a block that reads only `data` has no body, image or caption. */
function block(
  componentUid: string,
  kind: string,
  content: { body?: string; caption?: string; data?: unknown },
) {
  return {
    componentUid,
    kind,
    body: content.body ?? null,
    image: null,
    caption: content.caption ?? null,
    data: content.data ?? null,
  };
}

function section(
  anchor: string,
  menuGroup: string,
  menuTitle: string,
  title: string,
  blocks: ReturnType<typeof block>[],
) {
  return { componentUid: `section-${anchor}`, anchor, menuGroup, menuTitle, title, blocks };
}

const OWNER_ANSWER = [
  '{',
  '  "name": "Lan Pham",',
  '  "city": "Hue",',
  '  "phone": "+84 555 0199",',
  '  "draft": "Autumn notes"',
  '}',
].join('\n');
const EDITOR_ANSWER = [
  '{',
  '  "name": "Lan Pham",',
  '  "city": "Hue",',
  '  "phone": "***",',
  '  "draft": "Autumn notes"',
  '}',
].join('\n');
const MASKED_ANSWER = [
  '{',
  '  "name": "Lan Pham",',
  '  "city": "Hue",',
  '  "phone": "***"',
  '}',
].join('\n');

export const PAGE_PROJECT_PERSONAL_MOCK = {
  pageProjectPersonal: {
    cardTitle: 'Personal project: Abyss, a CMS I wrote from scratch',
    cardDescription:
      '<p>This page runs on it. I wanted to fix a typo without a deploy, and then I wanted to know how the hard parts of a CMS work, so I kept going: permissions on single fields, two people editing one page, new content types without losing data.</p>',
    pageButton: 'See how it works',
    steps: [
      {
        componentUid: 'step-1',
        title: 'Define',
        description: 'Drag the fields an article needs.',
        image: null,
      },
      {
        componentUid: 'step-2',
        title: 'Write and publish',
        description: 'Fill them in. Drafts stay private.',
        image: null,
      },
      {
        componentUid: 'step-3',
        title: 'Read',
        description: 'The site shows the article.',
        image: null,
      },
    ],
    highlights: [
      {
        componentUid: 'highlight-1',
        title: 'Access by field',
        description: 'A role can open a document and still not see one value in it.',
      },
      {
        componentUid: 'highlight-2',
        title: 'Admin app',
        description: 'Media library, rich text, backups and two-factor sign-in.',
      },
      {
        componentUid: 'highlight-3',
        title: 'Public site',
        description: 'Next.js, rendered from the API, with light and dark themes.',
      },
      {
        componentUid: 'highlight-4',
        title: 'ab-slider',
        description: 'My own slider engine on GSAP.',
      },
    ],
    title: 'Abyss',
    introduction:
      '<p>A headless CMS with field-level permissions, safe publishing and a schema builder. It runs the site you are on.</p>',
    repositoryLabel: 'View repository',
    repositoryLink: 'https://example.com/abyss',
    backLabel: 'About me',
    menuLabel: 'On this page',
    sections: [
      section('abyss-idea', 'Overview', 'What it is', 'What it is', [
        block('block-idea-text', 'text', {
          body: '<p>Abyss is a headless CMS and the site that runs on it. I wanted one place to write my content, and a reason to solve the problems a real CMS has: who may see which field, what happens when two people edit the same page, how a new content type reaches the database safely.</p><p>It is three apps in one repository. The API owns every rule. The console and the site are clients of it, and neither talks to the database.</p>',
        }),
        block('block-idea-apps', 'points', {
          data: {
            items: [
              {
                title: 'cms-api',
                text: 'Stores the content, decides who may do what, and answers over REST and read-only GraphQL.',
              },
              {
                title: 'cms-admin',
                text: 'The console: content, files, accounts, roles, schema builder.',
              },
              {
                title: 'web',
                text: 'The public site. It reads published content and holds no secrets in the browser.',
              },
            ],
          },
        }),
      ]),
      section('abyss-architecture', 'Overview', 'Architecture', 'Architecture', [
        block('block-architecture-text', 'text', {
          body: '<p>Every request ends at the API, so a permission is checked in one place and not three.</p>',
        }),
        block('block-architecture-layers', 'layers', {
          data: {
            rows: [
              {
                boxes: [
                  { title: 'Visitor', text: 'Reads the public site' },
                  { title: 'Owner and editors', text: 'Write the content' },
                ],
                arrowsBelow: ['Pages', 'Console'],
              },
              {
                boxes: [
                  {
                    title: 'web',
                    text: 'Next.js. Renders pages and keeps the session on the server',
                  },
                  { title: 'cms-admin', text: 'React and Vite. The editing console' },
                ],
                arrowsBelow: ['GraphQL reads, REST for sign-in', 'REST'],
              },
              {
                boxes: [
                  {
                    title: 'cms-api, NestJS',
                    text: 'Content engine',
                    items: [
                      'Documents',
                      'Access',
                      'Identity',
                      'Media',
                      'GraphQL',
                      'Reviewer',
                      'Security log',
                      'Backups',
                    ],
                  },
                ],
                arrowsBelow: ['SQL', 'Files', 'Download links'],
              },
              {
                boxes: [
                  { title: 'PostgreSQL', text: 'Content and accounts' },
                  { title: 'File storage', text: 'Images, PDF, audio, video' },
                  { title: 'Backup store', text: 'Encrypted, filled by a nightly job' },
                ],
              },
            ],
          },
        }),
        block('block-architecture-note', 'text', {
          body: '<p>Inside the API each module has its own domain, use cases and adapters, and may import only the modules its rules allow. A test fails when an import crosses a layer it should not.</p>',
        }),
      ]),
      section('abyss-content', 'How it works', 'Content types', 'Content types', [
        block('block-content-text', 'text', {
          body: '<p>A content type is a JSON file: fields, and components nested inside each other. The schema builder writes that file by drag and drop and shows the validator’s errors while I work.</p><p>From there the type travels like code. It becomes a SQL migration that I read before it is committed, so the database never changes behind my back.</p>',
        }),
        block('block-content-flow', 'flow', {
          data: {
            steps: [
              { title: 'Schema', text: 'JSON file, from the builder or by hand' },
              { title: 'Generate', text: 'Validate, compare with the last snapshot, write SQL' },
              { title: 'Review', text: 'Read the migration, commit' },
              { title: 'Deploy', text: 'Migrate first, then start the new version' },
            ],
          },
        }),
        block('block-content-note', 'text', {
          body: '<p>A change that drops data is refused until I allow it on purpose. The same step writes the GraphQL schema.</p>',
        }),
      ]),
      section('abyss-editing', 'How it works', 'Editing and publishing', 'Editing and publishing', [
        block('block-editing-text', 'text', {
          body: '<p>Saving changes a draft. Publishing copies the whole draft, components included, over the live version in one transaction, so a visitor never sees half a page. Unpublish takes a document off the site and keeps its draft.</p>',
        }),
        block('block-editing-flow', 'flow', {
          data: {
            steps: [
              { title: 'Draft', text: 'Save as often as needed' },
              { title: 'Publish', text: 'Only the version you looked at' },
              { title: 'Published', text: 'What the site reads' },
            ],
          },
        }),
        block('block-editing-conflict-text', 'text', {
          body: '<p>Two people can open the same document. Each save says which version it started from. If someone saved in between, the API refuses the save and answers with the differences.</p>',
        }),
        block('block-editing-conflict', 'sequence', {
          data: {
            lanes: ['Editor A', 'cms-api', 'Editor B'],
            messages: [
              { from: 'Editor A', to: 'cms-api', text: 'Opens version 7' },
              { from: 'Editor B', to: 'cms-api', text: 'Opens version 7' },
              { from: 'Editor A', to: 'cms-api', text: 'Saves, based on 7. Now version 8' },
              { from: 'Editor B', to: 'cms-api', text: 'Saves, based on 7' },
              { from: 'cms-api', to: 'Editor B', text: 'Refused: conflict and differences' },
              {
                from: 'Editor B',
                to: 'cms-api',
                text: 'Saves the merge, based on 8. Now version 9',
              },
            ],
          },
        }),
        block('block-editing-note', 'text', {
          body: '<p>Nothing is overwritten in silence. Editor B decides, field by field.</p>',
        }),
      ]),
      section('abyss-access', 'How it works', 'Who sees what', 'Who sees what', [
        block('block-access-text', 'text', {
          body: '<p>Permissions go down to the field. A role may read a document and still not see one value in it. The API leaves that column out of the database query and sends *** in its place, so the value never leaves the server.</p>',
        }),
        block('block-access-roles', 'roles', {
          data: {
            document: OWNER_ANSWER,
            roles: [
              {
                name: 'Owner',
                note: 'Sees every value, drafts included.',
                answer: OWNER_ANSWER,
              },
              {
                name: 'Editor',
                note: 'Works on the document. The protected value stays hidden unless the role is granted it.',
                answer: EDITOR_ANSWER,
              },
              {
                name: 'Reviewer',
                note: 'Looks around the console and changes nothing.',
                answer: MASKED_ANSWER,
              },
              {
                name: 'Visitor',
                note: 'Anyone on the public site. Published content only.',
                answer: MASKED_ANSWER,
              },
            ],
          },
        }),
        block('block-access-rules', 'points', {
          data: {
            items: [
              {
                title: 'Ranks',
                text: 'Nobody can manage an account or role at their own level or above.',
              },
              {
                title: 'API tokens',
                text: 'A token can never do more than the person who made it can do today.',
              },
              {
                title: 'Same rule everywhere',
                text: 'Lists, details, conflicts and GraphQL all pass through the same serializer.',
              },
            ],
          },
        }),
      ]),
      section('abyss-signin', 'How it works', 'Sign-in and sessions', 'Sign-in and sessions', [
        block('block-signin-text', 'text', {
          body: '<p>Passwords are checked together with a human check, then a second factor when the account has one: an authenticator app or an e-mail code. On the public site the browser never receives a token. The Next.js server keeps it in a sealed cookie that page scripts cannot read.</p>',
        }),
        block('block-signin-sequence', 'sequence', {
          data: {
            lanes: ['Browser', 'web server', 'cms-api'],
            messages: [
              { from: 'Browser', to: 'web server', text: 'E-mail and password' },
              { from: 'web server', to: 'cms-api', text: 'Forwards the sign-in' },
              { from: 'cms-api', to: 'web server', text: 'Second factor needed' },
              { from: 'web server', to: 'Browser', text: 'Asks for the code' },
              { from: 'Browser', to: 'web server', text: 'Code' },
              { from: 'web server', to: 'cms-api', text: 'Verifies the code' },
              { from: 'cms-api', to: 'web server', text: 'Tokens' },
              { from: 'web server', to: 'Browser', text: 'Seals the tokens: sealed cookie only' },
            ],
          },
        }),
        block('block-signin-note', 'text', {
          body: '<p>Sessions renew themselves with one-time tokens. If a used one shows up again, someone copied it, and the whole session ends.</p>',
        }),
      ]),
      section('abyss-media', 'How it works', 'Files and rich text', 'Files and rich text', [
        block('block-media-text', 'text', {
          body: '<p>An upload is judged by its content, not its name. Images are re-encoded, which also removes the location a phone puts in a photo.</p>',
        }),
        block('block-media-flow', 'flow', {
          data: {
            steps: [
              { title: 'Upload', text: 'With progress' },
              { title: 'Check', text: 'Size and real file type' },
              { title: 'Clean', text: 'Re-encode images, name by content' },
              { title: 'Store', text: 'Cloud storage and the file library' },
            ],
          },
        }),
        block('block-media-note', 'text', {
          body: '<p>A file that a document uses cannot be deleted. The rich text editor takes links, library or external images and galleries. Its HTML is sanitized when it is saved and again when it is shown.</p>',
        }),
      ]),
      section('abyss-site', 'How it works', 'Console to page', 'From the console to this page', [
        block('block-site-text', 'text', {
          body: '<p>The site asks for exactly the fields a page needs in one GraphQL query and keeps the answer for a short time. A published change shows up soon, with no build and no deploy.</p>',
        }),
        block('block-site-flow', 'flow', {
          data: {
            steps: [
              { title: 'Publish', text: 'In the console' },
              { title: 'GraphQL', text: 'One read-only query per page' },
              { title: 'Cache', text: 'Kept briefly on the server' },
              { title: 'Page', text: 'HTML, ready to read' },
            ],
          },
        }),
        block('block-site-note', 'text', {
          body: '<p>GraphQL uses the same permission check as REST. It is not a second way in.</p>',
        }),
      ]),
      section('abyss-reviewer', 'How it works', 'Reviewer mode', 'A door for reviewers', [
        block('block-reviewer-text', 'text', {
          body: '<p>A CMS is hard to judge from pictures, so the console has a visitor mode. Pass a human check, say what you do, and look around the real thing.</p>',
        }),
        block('block-reviewer-points', 'points', {
          data: {
            items: [
              {
                title: 'Read only',
                text: 'Every action is gone from the screen, and the API refuses it too.',
              },
              {
                title: 'Nothing private',
                text: 'Protected values stay masked and files are placeholders.',
              },
              {
                title: 'Limited in time',
                text: 'A pass ends by itself, sooner when it is not used.',
              },
              {
                title: 'Under control',
                text: 'I can switch the mode off, which ends every open visit.',
              },
            ],
          },
        }),
      ]),
      section('abyss-release', 'Behind it', 'Testing and release', 'Testing, release and backups', [
        block('block-release-text', 'text', {
          body: '<p>I work alone on this, so the safety net has to be automatic.</p>',
        }),
        block('block-release-points', 'points', {
          data: {
            items: [
              {
                title: 'Tests by level',
                text: 'Unit tests next to the code, integration tests on a real PostgreSQL, browser tests with Playwright.',
              },
              {
                title: 'Only what changed',
                text: 'A script maps changed files to modules and flows, and picks the browser tests they can affect.',
              },
              {
                title: 'Security log',
                text: 'Sign-ins, permission changes and refused attempts are written down for the owner.',
              },
            ],
          },
        }),
        block('block-release-flow', 'flow', {
          data: {
            steps: [
              { title: 'Tag', text: 'One version per app' },
              { title: 'Pipeline', text: 'Types, lint, tests, build' },
              { title: 'Image', text: 'Built and pushed' },
              { title: 'Rollout', text: 'Migrate, then swap with no gap' },
            ],
          },
        }),
        block('block-release-note', 'text', {
          body: '<p>Each app has its own version and is released on its own. Every night the database is dumped and encrypted before it is stored. Downloading a copy asks for the password and a code again.</p>',
        }),
      ]),
      section('abyss-stack', 'Behind it', 'Built with', 'Built with', [
        block('block-stack-table', 'table', {
          data: {
            rows: [
              ['API', 'NestJS, TypeScript, Prisma, Kysely, PostgreSQL, GraphQL'],
              ['Console', 'React, Vite, Redux Toolkit, TanStack Query, Tiptap'],
              ['Site', 'Next.js App Router, Tailwind CSS, GSAP'],
              ['Shared', 'A component library and ab-slider, my own slider engine'],
              ['Tests', 'Jest, Testcontainers, Vitest, Playwright'],
              ['Delivery', 'pnpm and Turborepo, Docker, GitHub Actions, Kubernetes'],
            ],
          },
        }),
      ]),
    ],
  },
} as const;
