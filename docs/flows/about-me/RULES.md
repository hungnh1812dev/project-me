# About me: rules

Part of the [project spec](../../../SPEC.md). Flow `about-me`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Everything these pages show comes from the four types of AM-2; the header and footer keep their own types. Not met by the `roles` block (AM-15): its headings "Sample document", "Role" and "What the API answers", and the "to" a screen reader hears in a sequence diagram, are words in web source.
2. The types, their mocks, seeds and views have no field or place for a figure of a company project (users, traffic, growth, performance), a team size or a company name. Free text cannot be checked by the system: the owner keeps such facts, and infrastructure details, out of it (Q-AM8).
3. Texts in `string` and `text` fields and in block `data` show as plain text, never as HTML; every `richtext` field renders only through `HTMLParser` (WEB-15); links from content pass the web's safe-link check (AM-5, AM-7).
4. Sample content in the repo is fictional: no real name, employer, product, address or photo.
5. The Abyss page says what the product does and why, and only what is true of the released version. It never gives values an attacker could use: limits, durations, seat counts, hosts, env keys, admin routes, or a known gap (AM-16). A change to a flow it describes checks its text.

## Must never

1. Read `page-cv-b` or `cv-profile`, or link to `/cv`, from this flow (AM-1, public-site PS-10).
2. Show a phone number, a street address or an e-mail address in the content, metadata or structured data of these pages. The one e-mail link is the site footer's (Q-AM11); the hero and the quick-links button repeat it from there.
3. Make a project reachable by drag or hover only (AM-4).
4. Hide a text in the server's HTML or CSS so that it needs a script to show, or let two animation libraries move the same element (AM-17).

## Also follows

- [global/RULES.md](../../global/RULES.md): boundaries, design tokens and themes.
- [apps/web/RULES.md](../../apps/web/RULES.md): layers, web rules, page layout, site theme (WEB-14), mock fallback (WEB-5), CSP (D17).
- [public-site/RULES.md](../public-site/RULES.md): the GraphQL read path (D18) and the privacy of the CV.
- [content-modeling/RULES.md](../content-modeling/RULES.md): a new content type and its migration.
