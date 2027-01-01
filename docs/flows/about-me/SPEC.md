---
flow: about-me
replaces:
summary: Public About me page (hero, project slider, personal project, skills), a list and one page per project, and a long page about the personal project with a section menu and diagrams, with content of its own in cms-api and nothing read from a CV
---

# About me: spec

Part of the [project spec](../../../SPEC.md). Flow `about-me`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Source request (user 2026-12-29): "thiết kế page about-me trên web: Hero: Giới thiệu cơ bản; Skills; Personal Project; Projects: slider card có thể click để mở page con"; in English: design the about-me page on web: a hero with a basic introduction, skills, a personal project, and projects as a slider of cards that open a sub page.

`/about-me` is a public portfolio page: it shows what the owner has built, not a work history. A visitor meets the owner in the hero, moves through the projects in a slider, opens one to read what the owner did in it, and finds the personal project and the skills below. The owner writes all of it in cms-admin.

`/about-me/personal` tells how the personal project, this CMS, works: its features and flows with diagrams, and a menu that follows the reader. Source request (user 2026-12-29): "phần project cá nhân headless CMS cũng nên có một page riêng và mô tả chi tiết các phần cũng như chức năng, flow hoạt động có sơ đồ, nếu được thì nên có sidemenu để theo dõi luôn"; in English: the personal headless CMS project should have its own page describing its parts, features and flows in detail with diagrams, if possible with a side menu to keep track.

The CV stays private (public-site PS-10). This flow has no link to it and reads nothing from it.

## Requirements

New requirements of this flow have ids `AM-<n>`.

- **AM-1 Pages** (user 2026-12-29). Four public pages, all rendered on the server and built by web RULES "Page layout":

  | Path                              | View                  | Content                                                               |
  | --------------------------------- | --------------------- | --------------------------------------------------------------------- |
  | `/about-me`                       | `PageAboutMe`         | the sections of AM-3 to AM-6                                          |
  | `/about-me/projects`              | `PageProjects`        | every project (AM-20)                                                 |
  | `/about-me/projects/<documentId>` | `PageProject`         | one project (AM-7); the last part is the `documentId` of its document |
  | `/about-me/personal`              | `PageProjectPersonal` | the personal project (AM-13 to AM-16)                                 |

- **AM-2 Content types** (user 2026-12-29). Four new types, draft and publish on, added by one content migration; no other type changes. Each also holds a `metadata` field, added later by its own migration (AM-21). The web reads them with `APP_API_TOKEN`, with the default revalidate seconds (WEB-4) and one mock key per type (WEB-5).

  | Type                    | Kind       | Display name          | Holds                                                                   |
  | ----------------------- | ---------- | --------------------- | ----------------------------------------------------------------------- |
  | `page-about-me`         | single     | Page About Me         | hero, headings, skills and labels of `/about-me`                        |
  | `page-project`          | collection | Page Project          | one document per project: its card and its page                         |
  | `page-project-personal` | single     | Page Personal Project | the band on `/about-me` and the whole page `/about-me/personal` (AM-13) |
  | `page-projects`         | single     | Page Project List     | heading and lead of `/about-me/projects`                                |

  Each fact has one home: what a project card shows, here and on the list, comes from that project's `page-project` document, and what the personal project band shows comes from `page-project-personal`. `page-about-me` never repeats either.

  `page-about-me`:

  | Field                                                                 | Type                 | Holds                                                                                                                                                                              |
  | --------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `hero`                                                                | component            | `name`, `headline` (text), `introduction` (richtext), `portrait` (media, image), `projectsButton` (text)                                                                           |
  | `projectsTitle`, `moreProjectsTitle`, `readMore`, `allProjectsButton` | text                 | headings and links of the Projects section                                                                                                                                         |
  | `skillsTitle`                                                         | text                 | heading of the Skills section                                                                                                                                                      |
  | `skillGroups`                                                         | repeatable component | `name` (text), `description` (string), `skills` (json, a list of names)                                                                                                            |
  | `labels`                                                              | component            | `role`, `technologies`, `challenge`, `approach`, `outcome`, `work`, `openLiveSite`, `allProjects`, `nextProject`, `previousCard`, `nextCard` (text), used on the project pages too |

  `page-project`:

  | Field                              | Type                  | Holds                                                                                    |
  | ---------------------------------- | --------------------- | ---------------------------------------------------------------------------------------- |
  | `name`                             | text, required        | the project's name                                                                       |
  | `sortOrder`                        | integer, required     | its place in the slider and the list, lowest first; a collection has no order of its own |
  | `summary`                          | string                | the line on the card                                                                     |
  | `introduction`                     | richtext              | the lead of the project page                                                             |
  | `role`, `liveLink`                 | text                  | role, address of the live site                                                           |
  | `cover`                            | media, image          | picture of the card and the page                                                         |
  | `techStack`                        | json, a list of names | technologies                                                                             |
  | `challenge`, `approach`, `outcome` | richtext              | what was hard, what was chosen and why, how it turned out; no figures                    |
  | `images`                           | repeatable component  | `image` (media, image), `caption` (string): more screenshots                             |
  | `work`                             | repeatable component  | `title` (text), `description` (richtext)                                                 |

  `page-projects`: `title` (text), `introduction` (string), `backLabel` (text).

  A paragraph is `richtext` and renders through `HTMLParser` (WEB-15); a line of one or two sentences is `string` and stays plain text. The `summary` is one of those lines because the whole card is a link, and a link cannot hold another. Where a richtext field also feeds a page description or structured data (AM-11, AM-19), only its text is used, without tags.

  No type has a field for a figure, a team size or a company name (RULES "Must" 2). Work items and skill groups keep their stored order. No field is named after a Postgres reserved word (`identifier.reserved` of the content-engine module): a project's place is `sortOrder` and a section's menu heading `menuGroup` (AM-13) (user 2026-12-29).

  Queries: `PageAboutMe` reads `page-about-me`, the first twelve projects, the band fields of `page-project-personal` and whether `page-projects` is published, together (the footer comes from its own query); `PageProjects` reads `page-projects` and all projects (at most 100, the API's page size cap); `PageProject` reads one document by id, the labels, the title of `page-projects`, and the ids, names and `sortOrder` for "next project"; `PageProjectPersonal` reads its own type; `ProjectPages` reads the project addresses for the sitemap (AM-11).

- **AM-3 Hero.** The name as the page's one `h1`, the headline, the introduction, the portrait, one button that moves to the Projects section, and the footer's links (e-mail, LinkedIn, GitHub) as text links, so a recruiter finds them without scrolling. They come from `footer.links`, never from a second field. No career timeline, no CV button, no decoration. With no portrait the text takes the full width.
- **AM-4 Projects.** The first section after the hero, in two parts by `sortOrder`:
  - _Selected work_: the first two projects, each a large screenshot with name, summary, `challenge`, role and technologies beside it (below it under `lg`). They carry the page, so the owner puts the best work first.
  - _More projects_: a slider with the next ten at most (user 2026-12-29), one card per project with cover, name and summary. With two projects or fewer this part is left out.
  - Under them a link leads to `/about-me/projects` and says how many projects there are; it is left out while `page-projects` is not published or `allProjectsButton` is empty. Not implemented with two projects or fewer: the link is part of More projects and is left out with it.
  - A project is one link to its page, the whole card or row: it opens in a new tab with the usual keys, and a drag never opens it.
  - The slider is `@abyss/ab-slider`. It moves by drag, swipe, wheel or trackpad, the previous and next buttons and the keyboard; it does not play by itself or loop. A button is disabled at its end, and the position names the cards in view, as `1-3 / 10`.
  - Three cards fit from `lg`, two from `md`, one below, and the next one always shows at the edge.
  - A card moves softly: it starts without a jolt, slows into place without overshooting, and takes about 0.9 s. A release carries on at the speed of the hand and settles on a card, at most one further than where the drag began; pulling past an end gives a little and eases back. A press during a move continues from where the cards are. The values are set through the options of ab-slider; what they cannot give is added there as an option, with today's behaviour as the default.
  - All cards are in the server HTML. When every card fits, the buttons and the position are left out.
  - A project shows only with a `name`. Of two with the same `sortOrder` the older one comes first (not implemented: the one whose latest publish is earlier comes first, because publishing writes a new published row and ties are ordered by row id).
- **AM-5 Personal project.** All its content comes from `page-project-personal`. A full-width band on the site navy, in both themes: title, description, a link to `/about-me/personal`, a second link when `repositoryLink` passes the web's safe-link check (D28 point 4), the steps, and the highlights in a grid. The steps are numbered pictures side by side with an arrow between each two, one below the other with the arrows pointing down below `lg`; the first content has three that follow one article: define its fields, write and publish it, read it on the site. It holds one project, Abyss (Q-AM6). The site's quick-links button has the band's colour, so it gets a 2 px ring in the card colour on every page and stays visible over the band.
- **AM-6 Skills.** One row per skill group: name and description on the left, the skills on the right as text. The section is compact: the type size falls gently from 22 px in the first group to 16 px in the fourth and stays there, so no skill competes with a heading. The first content has four groups: Proficient, Intermediate, Infrastructure (Kubernetes, k3s, Docker, Traefik, GitHub Actions, GitLab CI/CD) and Others, the skills the owner knows but has not used, or has used little, in company projects (Node.js, NestJS, Redux, Zustand, MySQL, PostgreSQL, Prisma, Playwright). No bars, percentages or years.
- **AM-7 Project page.** A link to `/about-me/projects`, the name as `h1`, the introduction, the cover, then `challenge`, `approach` and `outcome` under their labels, the images with their captions, the work items, the role, the technologies, the live link when it passes the safe-link check, and a link to the next project in stored order (by `sortOrder`; after the last comes the first; none with only one project).
  - The browser's Back button returns to the slider or the list at the place the visitor left.
  - A live link opens as PS-17 links do: same tab, `rel="noopener noreferrer"`.
- **AM-8 Covers.** `cover`, `portrait` and `image` come from the File Library and show with their stored alt text. The cover is a screenshot of the product itself. A project with no cover, or one that fails to load, shows its name on a plain panel; no drawn pattern stands in for a product. Every image has its space reserved, so nothing moves when it loads.
- **AM-9 Empty and failed** (user 2026-12-29: "các section không có data sẽ không hiện"; a section with no data does not show). On all four pages:
  - An empty field leaves its part out. A section with no data is left out whole: heading, spacing, dividing line, and every link or menu entry that leads to it. A section that has only its heading counts as empty.
  - On `/about-me`: no published project leaves out the slider section and the hero's button; `page-project-personal` not published leaves out the band; no skill in any group leaves out Skills, and a group without skills leaves out its row.
  - On a project page: no work item leaves out that section, no role, technology or live link leaves out that line, and with none of them the side column.
  - The page of a type that is not published is the not-found page (HTTP 404); so is a `documentId` that is unknown, malformed or not published. `/about-me/projects` with no published project is one too.
  - A failed read is the error page with its retry, never a page with half its sections; outside production WEB-5 answers with the mock.
- **AM-10 Look.** The reviewed demo `demo/about-me.html` is the reference for layout, type scale and motion; its texts are samples. Fonts are the site's own (WEB-14). The page uses the site's own colours only, no accent of its own: the colour comes from the screenshots. An arrow marks a direction (slider, back, steps, another site), never a plain button. The two parts of Projects, the band and Skills each have a layout of their own.
  - Motion is AM-17.
  - Content is as wide as the header and footer (`max-w-5xl`), so their edges line up.
- **AM-11 Finding the page.** Titles and descriptions come from: the hero's `name`, `headline` and `introduction` for `/about-me`; `title` and `introduction` of its type for the list and the personal project; `name` and `summary` for a project (`headline` and `introduction` stand in for an empty `introduction` and `summary`). All may be indexed where the site may (PS-4). What they tell search engines and social sites is AM-19.
  - **In the sitemap only while published** (user 2026-12-30, Q-AM21). The sitemap lists an About me page only while that page answers 200, decided by the same check the page itself makes for its not-found answer (AM-9), never by a second rule: `/about-me`, `/about-me/projects` and `/about-me/personal`, and `/about-me/projects/<documentId>` for each published project, in `sortOrder`, whether or not the list page is published (Q-AM3). A page that answers 404 is never listed, nor one whose `hideSearchEngine` is true (PS-20). How a failed read is answered and where the list stands: PS-4.
- **AM-12 Header and footer content.** The header and footer are the site's own components, unchanged. The header menu gets the entry "About me" before "Status", the only entry of the live site today (2026-12-29); in the mock it replaces "Portfolio". The footer keeps its description and copyright, its e-mail link stays, and LinkedIn and GitHub are added after it. Both are content the owner changes in cms-admin (`header.navs`, `footer.links`), not code. The footer list also feeds the quick-links button (PS-18), so all three show there too. The entry is marked as current on the pages below `/about-me` too (PS-12). The web keeps no `/portfolio` page and no redirect: none was ever built.
- **AM-13 Content type `page-project-personal`** (single, AM-2). Its first group of fields fills the band on `/about-me`, the second the page.

  | Field                                                         | Type                 | Holds                                                                                                     |
  | ------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------- |
  | `cardTitle`, `cardDescription`, `pageButton`                  | text, richtext, text | the band's title, text and link to the page                                                               |
  | `steps`                                                       | repeatable component | `title` (text), `description` (string), `image` (media, image)                                            |
  | `highlights`                                                  | repeatable component | `title` (text), `description` (string)                                                                    |
  | `title`, `introduction`                                       | text, richtext       | page heading and lead                                                                                     |
  | `repositoryLabel`, `repositoryLink`, `backLabel`, `menuLabel` | text                 | the repository link (band and page), the way back, the name of the section menu                           |
  | `sections`                                                    | repeatable component | `anchor` (text, required), `menuGroup` (text, the menu heading), `menuTitle`, `title` (text), `blocks`    |
  | `sections.blocks`                                             | repeatable component | `kind` (enumeration, AM-15), `body` (richtext), `image` (media, image), `caption` (string), `data` (json) |

- **AM-14 Section menu.** The menu lists every section in stored order, under its `menuGroup` heading.
  - From `lg` it stands at the left and stays in view while the page scrolls. Below `lg` it is a bar under the site header that names the current section and opens the list; choosing a section closes it.
  - The section being read is marked by `aria-current="location"` and a visible style, never colour alone; at the end of the page the last section is marked.
  - Each entry is a link to `#<anchor>`: it can be shared, works without script, and never lands under the header. An `anchor` is lower-case letters, digits and single hyphens; a section without a valid or unique one shows in the page but not in the menu. A menu entry reads `menuTitle`, else `title` (with neither there is no entry), and a section with no title and no block is left out.
  - A menu taller than the window scrolls on its own.
- **AM-15 Section blocks.** A section is a list of blocks. `kind` says how one is drawn:
  - `text`: `body` through `HTMLParser` (WEB-15).
  - `image`: `image` with `caption`.
  - `points`: short items of title and text, in a grid.
  - `flow`: steps in a row joined by arrows; one below the other on a phone.
  - `sequence`: up to four lanes and the messages between them, in order.
  - `layers`: rows of boxes with labelled arrows between them, for the architecture.
  - `roles`: one sample document and a button per role; choosing a role shows what the API answers for it.
  - `table`: rows of a name and a value, for the tech stack.

  The last six read `data`, checked against one schema per kind. Data that does not pass leaves the block out and logs the section and kind. Diagrams are HTML text, not pictures: readable by a screen reader in reading order, selectable, in both themes, and never scrolling sideways at 320 px.

  `data` of each kind (planner DESIGN 2026-12-29). `data` is one JSON object; keys not named here are ignored. Every text is plain (never HTML), trimmed and not empty; `?` marks an optional key; `n-m` a count, `≤n` a length in characters. Data outside a count or length does not pass.

  | Kind       | `data`                                                                                                                                                                                                                        | Counts and lengths                                                                           |
  | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
  | `points`   | `{ "items": [{ "title", "text" }] }`                                                                                                                                                                                          | items 1-12; title ≤80, text ≤300                                                             |
  | `table`    | `{ "rows": [["<name>", "<value>"]] }`, each row a pair                                                                                                                                                                        | rows 1-20; name ≤40, value ≤200                                                              |
  | `flow`     | `{ "steps": [{ "title", "text"? }] }`, in order                                                                                                                                                                               | steps 2-8; title ≤60, text ≤200                                                              |
  | `sequence` | `{ "lanes": ["<name>"], "messages": [{ "from", "to", "text" }] }`; `from` and `to` each name a lane; lane names unique                                                                                                        | lanes 2-4, name ≤30; messages 1-16, text ≤120                                                |
  | `layers`   | `{ "rows": [{ "boxes": [{ "title", "text"?, "items"?: ["<name>"] }], "arrowsBelow"?: ["<label>"] }] }`, top to bottom; `arrowsBelow` labels the arrows to the next row, ignored on the last row                               | rows 1-6; boxes 1-4 per row, title ≤40, text ≤160, items 0-12 of ≤30; arrowsBelow 0-4 of ≤60 |
  | `roles`    | `{ "document": "<sample document>", "roles": [{ "name", "note", "answer" }] }`; `document` and `answer` keep their line breaks and show as preformatted text; the first role is chosen when the page opens; role names unique | document ≤1200; roles 2-6, name ≤30, note ≤200, answer ≤1200                                 |

- **AM-16 What the Abyss page covers.** The first content has these sections; the demo holds a draft of each, written from the project's own docs:
  - _Overview_: what it is; architecture (`layers`).
  - _How it works_: content types and the schema builder (`flow`); editing, publishing and version conflicts (`flow`, `sequence`); field-level access (`roles`); sign-in and sessions (`sequence`); files and rich text (`flow`); from the console to the page (`flow`); reviewer mode.
  - _Behind it_: testing, release and backups (`flow`); built with (`table`).

  Screenshots are of the current console with seed content only.

- **AM-17 Motion** (user 2026-12-29). Three libraries, each with one job; none does the work of another:

  | Library                                            | Job                                                                                                                                                                                              |
  | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | framer-motion (package `motion`, its current name) | light effects: text and cards rising into view, hover and press, the section menu opening on a phone (built for the rise only: hover and press are CSS, and the menu opens without an animation) |
  | GSAP                                               | heavy effects: the three steps of AM-5 building in order, the diagrams of AM-15 drawing step by step; also the slider (ab-slider)                                                                |
  | Lenis                                              | smooth page scroll by wheel, and to a section by link                                                                                                                                            |
  - **Text.** Each text block below the first screen fades from clear to full and rises about 28 px when it scrolls into view, neighbours one shortly after another. It runs once: scrolling back, or coming back to the page in the same visit, shows it still. Not implemented for every block: the head of the personal project band, the More projects part, the Skills heading, and the side column and next link of a project page do not rise.
  - The first screen's text shows at once, without a fade, so the largest paint is not delayed.
  - The HTML from the server holds every text visible. Only a script that runs hides what is still below the screen, so with no script, a failed script or a crawler, everything shows.
  - Steps and diagrams also play once. Nothing loops, and nothing pins or takes over the scroll.
  - The effects come from shared wrappers (web RULES "Motion"): `Reveal` for one text or card, `RevealGroup` for neighbours that follow one another, `DrawSteps` for the steps and the diagrams.
  - Under `prefers-reduced-motion` nothing moves: Lenis and the GSAP effects (the steps and diagrams of `DrawSteps`) are not loaded, jumps are instant and all text is there. The slider is the one exception: it still loads GSAP, which its drag needs, and its moves jump (AM-4). So GSAP may load only on a page that shows the slider (`/about-me`, with more than two projects, or a page whose richtext holds an image gallery of two or more, WEB-15), and only for it.
  - Smooth scroll is on these pages only (the back-to-top glide of PS-18 is its own) and ends on leaving them; touch scrolling stays native, and the menu list, dialogs and the slider keep their own scroll. This is an exception to ADR 0030 decision 5, which refused it for the whole site.
  - The libraries load after the first paint, in chunks of these pages only. No CSP change (D17).

- **AM-18 Accessibility.** WCAG 2.2 level AA on the four pages:
  - A "Skip to content" link is the first stop of the Tab key (a built-in word, WEB-3), one `main`, one `h1`, headings in order, and each menu named. This holds while the consent banner (PS-15) shows too: its buttons come right after the skip link and before the header.
  - Opening a page puts the focus on its start and announces its title; a section link moves the focus to that section too. The focus is visible on everything that can be used, and never under the header; a heading that only receives the focus shows no ring.
  - The slider is a named region with named buttons and tells its position; each card is one link named by its project. Controls are at least 44 px.
  - Every image has alternative text or is marked decorative; a diagram is read as text in order (AM-15). A hidden, not yet risen text is still read by a screen reader, and focusing something in it shows it.
  - Works at 200 % zoom and 320 px width.
- **AM-19 Search and sharing.** Each page sends its own title, description, canonical address, Open Graph and Twitter card (`summary_large_image`) tags, from the same content (AM-11), with absolute addresses on `WEB_ORIGIN`. These are the page's code defaults; the owner's stored values win over them key by key (AM-21, web WEB-16).
  - Share picture, 1200 by 630: drawn by the web from the name, headline and portrait for `/about-me`, from the title for the list and the personal project (the first skill group's skills are drawn too on `/about-me`); a project page uses its cover, or, without a cover, one drawn from its name, role and technologies. It has alternative text (Q-AM14). `demo/share-card.png` is the reference.
    - Each page's drawn picture answers at `<page>/opengraph-image` (a project with an unknown id: 404) and is drawn from the live content on request, never at build time, and may be cached for 5 minutes. A portrait that is not PNG or JPEG, is over 2 MB or takes over 3 s to read is left off. `og:image` and `twitter:image` name that address, or the cover's own address on a project with a cover.
    - Its text is set in the site's two faces (display and body, web "Site theme"), Vietnamese included. The font files ship with the web app; drawing the picture downloads nothing but the portrait, and that only from an allowed image origin (D17).
  - Structured data (JSON-LD): `ProfilePage` with a `Person` (name, job title, the footer's LinkedIn and GitHub links, the first skill group) on `/about-me`, `BreadcrumbList` on the other three. Its values are escaped for HTML. No e-mail, phone, address, employer or birth date.
    - A project's breadcrumb names the list by the list page's `title`; while the list is not published, the breadcrumb leaves that step out.
    - The block is a data `<script type="application/ld+json">` whose JSON is its React child (D34: no `dangerouslySetInnerHTML`). It runs no code, so it needs no CSP nonce.
  - Where the site may not be indexed (PS-4), the tags for sharing stay and the page stays out of search.
- **AM-20 Project list** (user 2026-12-29). `/about-me/projects`: a link back to `/about-me`, the title as `h1`, the lead, and every published project by `sortOrder`. One row per project: cover, name, summary, role and technologies; the whole row is one link. On a phone the cover stands at the left of the text. It is a list to scan, not a second set of cards, so it holds no slider, filter or search.

- **AM-21 Editable metadata** (user 2026-12-30; changed 2026-12-31, feature `page-metadata-json`; requests verbatim under content-modeling CM-18). `page-about-me`, `page-projects`, `page-project-personal` and `page-project` each get one `metadata` field (CM-18), by one additive content migration that also adds it to `header` and `page-status` (PS-20); for `page-project` each project has its own. Each of the four also gets `hideSearchEngine`, as `header` and `page-status` do (PS-20 "Fields", Q-PMJ5). Each page spreads its type's value over its AM-19 tags and takes its robots from `hideSearchEngine` (web WEB-16), and the owner edits both in cms-admin (CE-24).
  - **Code defaults** are the AM-11 and AM-19 values as built: the title and description from the content, the canonical the page's own address, the drawn share picture or, on a project page, its cover.
  - **A stored `openGraph`** replaces the default one whole (Q-PMJ1): its `images` take the place of the drawn picture or the cover in `og:image`, and an `openGraph` without `images` leaves the page with no share image; the drawn picture keeps answering at `<page>/opengraph-image` for a page that links it no longer. The stored title does not change what the drawn picture shows: it is drawn from the content (AM-19).
  - **Not from `metadata`:** the visible page, the `h1`, the JSON-LD of AM-19 and the breadcrumb names. "Must never" 2 holds for the stored values too: no phone, street address or e-mail in them.
  - The smoke seed and the four mocks store no `metadata` and no `hideSearchEngine`, so the pages keep their tags until the owner writes a value.

## Acceptance

Each item is checked at its lowest tier by the phase checklists of the feature that builds it.

1. `/about-me` shows hero, projects, personal project and skills in that order, at 375, 768 and 1280 px in both themes, with no sideways page scroll.
2. Every card opens its project page by click, tap and Enter; a drag moves the slider and opens nothing.
3. The slider works by keyboard only, and its position and disabled buttons are right at both ends.
4. A change published in cms-admin shows on the site within the revalidate time, with no deploy.
5. An unknown, malformed or unpublished `documentId`, and each page with nothing published, answer HTTP 404; a missing cover shows the name panel.
6. The HTML of the four pages, and every request they cause, hold no CV or `cv-profile` data and no link to `/cv`.
7. The four types have no field for figures, team size or company name, and the mock and the smoke seed hold none.
8. Contrast is at least 4.5:1 for text in both themes, focus is always visible, and with reduced motion nothing animates.
9. LCP is under 2.5 s and CLS under 0.1 on `/about-me` in a mobile Lighthouse run of the production build.
10. On `/about-me/personal` every menu entry brings its heading into view below the header and marks itself, by click and by scroll, at 390 and 1280 px; an address with `#<anchor>` opens at that section.
11. Every diagram kind reads in the right order without CSS, fits at 320 px, and broken `data` leaves out that block only.
12. The Abyss page names no limit, duration, host, key, path of an admin route or known gap (RULES "Must" 5).
13. Each text below the first screen fades and rises once at 390 and 1280 px; scrolling up and down again, or returning to the page, does not replay it. After a full scroll nothing is left hidden.
14. With script off, and with a blocked animation chunk, every text of the four pages is visible. Under reduced motion no request loads Lenis or the GSAP effects; only the slider may load GSAP (AM-17).
15. On other pages the wheel scrolls natively, also after leaving `/about-me` by a link.
16. An automated accessibility check finds no violation on the four pages in both themes, and all of them work by keyboard only, the skip link first, with the consent banner shown or not.
17. The HTML of each page holds its title, description, canonical, Open Graph, Twitter and JSON-LD tags; the share picture answers 200 as a 1200 by 630 image; the JSON-LD passes a schema validator and holds nothing that AM-19 forbids.
18. The slider starts and stops without a jump at 390 and 1280 px, by button, drag, swipe and trackpad; two quick presses move two cards; under reduced motion it jumps.
19. Only the wrappers of web RULES "Motion", ab-slider and `lib/page` import an animation library, and every richtext field of the four types renders through `HTMLParser`.
20. With 13 published projects the first two by `sortOrder` are the selected work, the slider holds the next ten and the list all 13; changing a `sortOrder` moves the project in both.
21. Emptying each section's data in turn removes that section with its heading, its spacing and every link to it, on all four pages; no page ever shows a heading over nothing.
22. A new project published in cms-admin shows in the slider, in the list and at its own address with no code change.
23. On each of the four pages, with no `metadata` stored the tags are those of criterion 17; storing `title`, `description`, `keywords`, `openGraph` (with `images`), `twitter` and `alternates.canonical` in its type (one project for the project page) puts each value in its tag with absolute addresses on `WEB_ORIGIN`, and removing one brings its default back with no deploy.
24. A stored value that breaks a CM-18 rule never reaches the head: sent to the API it answers 400; an image address off the allowed image origins, or a value made invalid after it was stored, leaves that tag at its default and the page answers 200.
25. Off the production stack every page stays `noindex, nofollow` whatever `hideSearchEngine` says; on the production build `hideSearchEngine` true makes the page `noindex, follow`; on every stack it leaves the page out of the sitemap (PS-20); stored text in every tag is escaped (`</title>`, `"><script>` and quotes stay text).

Global success criterion that still holds ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 30 (WEB-12, no cms-admin link on web).

## Decisions

The user's answers of 2026-12-29 under "Answered questions".

## Out of scope

A work history or timeline; a public CV; figures of company projects; a contact form; filters or search over projects; a diagram editor in cms-admin; more than one personal project; blog and knowledge pages; Vietnamese texts (the site is English only, WEB-3); changes to the homepage.

## Open questions

Each holds a recommended answer, which the requirements above follow until the user answers.

| ID     | Question                                             | Recommended answer and trade-off                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q-AM2  | The three step pictures in the Personal project band | Images from the File Library, with their alternative text. The demo draws them in code; keeping that would put visitor text in web source (WEB-3). Trade-off: the owner makes three images, they do not follow the theme, and they are made again when cms-admin changes its look                                                                                                                                                            |
| Q-AM13 | The repository link                                  | Show it only once the repository is public; until then `repositoryLink` stays empty and the button is left out                                                                                                                                                                                                                                                                                                                               |
| Q-AM14 | The share picture                                    | Drawn by the web from the content, so it always matches the page. Trade-off: a fixed layout. An image field would allow any picture, but someone has to remake it when the text changes                                                                                                                                                                                                                                                      |
| Q-AM3  | Project pages in the sitemap                         | Yes, each published project page (AM-11), now that the sitemap reads cms-api for the other About me pages (Q-AM21): it needs one more small read, and a new project is found without waiting for a crawler to follow the list. Trade-off: the sitemap names each project's `documentId`, which the list's links already show; leaving them out keeps the sitemap at three About me entries and makes crawlers find projects through the list |
| Q-AM4  | Product names and live links of company projects     | Show them only for products that are already public and that the company allows to be named; the owner decides for each. `liveLink` may stay empty                                                                                                                                                                                                                                                                                           |

## Answered questions

| ID     | Question                                                                | Answer (user 2026-12-29)                                                                                                                                                                                            |
| ------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q-AM1  | One type for all, or a collection                                       | A collection: `page-project`, one document per project, each published alone                                                                                                                                        |
| Q-AM12 | Where the personal project lives                                        | In cms-api, in its own single type `page-project-personal`, which also feeds the band                                                                                                                               |
| Q-AM18 | Addresses                                                               | `/about-me/personal`, `/about-me/projects` and `/about-me/projects/<documentId>`                                                                                                                                    |
| Q-AM19 | How many projects the slider holds                                      | At most ten; the list page `page-projects` shows all                                                                                                                                                                |
| Q-AM20 | Findings of the design review                                           | Fixed as proposed: real screenshots instead of drawn shapes, two projects shown large, the story of each project, compact skills, contact links in the hero, fewer arrows, the site's own colours                   |
| Q-AM5  | A career timeline as in a CV                                            | No; projects come right after the hero, and skills keep the two strongest levels, plus an infrastructure group with Kubernetes and k3s and an Others group for skills used little or not at all in company projects |
| Q-AM6  | Personal project                                                        | Abyss only, with a detailed page of its own: features, flows with diagrams, a side menu                                                                                                                             |
| Q-AM7  | A link to the CV                                                        | None: the CV holds personal data and is not public                                                                                                                                                                  |
| Q-AM8  | Figures, company name, team size and infrastructure of company projects | Not shown; infrastructure is named only as the owner's own skill (AM-6) and for Abyss                                                                                                                               |
| Q-AM9  | "Portfolio" and "About me" in the menu                                  | One entry, "About me"                                                                                                                                                                                               |
| Q-AM10 | Source of the content                                                   | Its own type in cms-api, never the CV                                                                                                                                                                               |
| Q-AM15 | Animation libraries                                                     | framer-motion for light effects, GSAP for heavy ones, Lenis for smooth scroll; text rises and fades in on scroll, once                                                                                              |
| Q-AM16 | Accessibility and sharing                                               | Both are requirements of the pages (AM-18, AM-19)                                                                                                                                                                   |
| Q-AM17 | Code structure, shared animation, long texts, slider feel               | Small components in subfolders; an animation used in several places is one named wrapper; paragraphs render through `HTMLParser`; the slider moves more softly (AM-4)                                               |
| Q-AM11 | Contact in the footer                                                   | The e-mail link of the live site stays; LinkedIn and GitHub are added                                                                                                                                               |
| Q-AM21 | Which About me pages the sitemap lists (user 2026-12-30)                | Only the published ones: a page that answers 404 is never listed (AM-11, PS-4)                                                                                                                                      |
