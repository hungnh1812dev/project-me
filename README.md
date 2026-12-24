# Abyss: headless CMS and portfolio platform

A full-stack TypeScript monorepo: a headless CMS with its own content modeling engine, an admin console, and a public Next.js site for a CV and portfolio. I built it to show how I design a system where **access control, auditability and testability** are requirements from the start, not additions at the end.

![Node](https://img.shields.io/badge/Node-%3E%3D24-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![License](https://img.shields.io/badge/License-AGPL--3.0-blue)

**Author:** Hung Nguyen Huy ([@hungnh1812dev](https://github.com/hungnh1812dev))

---

## For reviewers: start here

| You have   | Do this                                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2 minutes  | Look at the [screenshots](#screenshots) and the [highlights](#highlights)                                                                           |
| 10 minutes | [Run it locally](#run-it-locally) with three commands and follow the [guided tour](#guided-tour)                                                    |
| 30 minutes | Read the [architecture](#architecture), a few [design decisions](#design-decisions) and the [access control module](docs/modules/access-control.md) |

The link to the live application is on my CV. To explore everything, including the admin console as its owner, run it on your machine with generated sample data.

## At a glance

| Area            | What is in the repository                                                                |
| --------------- | ---------------------------------------------------------------------------------------- |
| Applications    | REST + GraphQL API, admin console (SPA), public site, end-to-end test app                |
| Shared packages | Form component library, slider engine, lint / TypeScript base config                     |
| Tests           | About 6,900 unit and integration test cases, plus 114 Playwright spec files              |
| Documentation   | Specs per business flow, 37 architecture decision records, one page per module           |
| Delivery        | GitHub Actions with affected-app detection, container images to GHCR, deployment runbook |

## Screenshots

The admin console, with sample data. Click an image to see it full size.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-collection-list.png"><img src="docs/screenshots/admin-collection-list.png" alt="Collection list"></a>
      <br><b>Collection list</b><br>Drafts and published entries, filters, bulk actions and import.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-content-editor.png"><img src="docs/screenshots/admin-content-editor.png" alt="Content editor"></a>
      <br><b>Content editor</b><br>Typed fields and repeatable groups, with save and publish as separate steps.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <a href="docs/screenshots/admin-conflict-dialog.png"><img src="docs/screenshots/admin-conflict-dialog.png" alt="Conflict dialog"></a>
      <br><b>Conflict dialog</b><br>When someone else saved first, compare both versions word by word, choose per field, then save the merged draft.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-schema-builder.png"><img src="docs/screenshots/admin-schema-builder.png" alt="Schema builder"></a>
      <br><b>Schema builder</b><br>Design a content type by adding or dragging fields, then export its schema.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-media.png"><img src="docs/screenshots/admin-media.png" alt="File library"></a>
      <br><b>File library</b><br>Upload, search and filter; images are re-encoded and lose location data.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-api-tokens.png"><img src="docs/screenshots/admin-api-tokens.png" alt="API tokens"></a>
      <br><b>API tokens</b><br>Scoped tokens that never exceed the permissions of their creator.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-backups.png"><img src="docs/screenshots/admin-backups.png" alt="Backups"></a>
      <br><b>Backups</b><br>Nightly encrypted database backups, listed and downloadable by the owner only.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-reviewer-entry.png"><img src="docs/screenshots/admin-reviewer-entry.png" alt="Reviewer entry"></a>
      <br><b>Reviewer entry</b><br>A visitor explains the visit before getting a read-only session.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/admin-reviewer-sessions.png"><img src="docs/screenshots/admin-reviewer-sessions.png" alt="Reviewer sessions"></a>
      <br><b>Reviewer sessions</b><br>The owner switches reviewer access on or off and sees each visit.
    </td>
  </tr>
</table>

## Highlights

### Security

- **Hybrid RBAC with field-level permissions.** Roles have ranks, so an admin can only manage what is strictly below them. Fields a caller may not read come back masked, over both REST and GraphQL, and cannot be used to filter or sort. ([access control](docs/modules/access-control.md))
- **Authentication.** Argon2 password hashing, refresh token rotation with session revocation, TOTP or email-code two-factor with encrypted secrets, invitation and password reset flows. ([sign-in](docs/flows/sign-in/SPEC.md), [two-factor](docs/flows/two-factor-setup/SPEC.md))
- **Abuse protection.** Cloudflare Turnstile on public auth forms, rate limits per IP and per account, and a test that compares response timing for known and unknown emails.
- **Append-only audit log** of sign-ins and sensitive actions, with retention. ([security audit](docs/flows/security-audit/SPEC.md))
- **Read-only reviewer mode** for visitors: time-limited pass, limited seats, idle timeout, and no internal ids, emails or storage keys in any answer. ([reviewer](docs/flows/reviewer/SPEC.md), [ADR 0032](docs/adr/0032-reviewer-console-access.md))
- **Hardened delivery.** Content Security Policy and security headers, separate database roles for migrations and runtime ([ADR 0012](docs/adr/0012-database-role-separation.md)), and a configuration schema that stops the API from starting on unsafe production values.

### Content platform

- **Content types defined by JSON schemas,** with nested components up to three levels. The engine validates a schema and generates the SQL migration for it. ([content schema](docs/modules/content-schema.md))
- **Visual schema builder** with live validation against the same validator the API uses.
- **Editorial workflow:** drafts, publish and unpublish, bulk actions, version conflict detection with merge, and presence. ([content editing](docs/flows/content-editing/SPEC.md))
- **REST API and read-only GraphQL API** over the same permission model. ([GraphQL](docs/modules/graphql.md), [ADR 0003](docs/adr/0003-graphql-read-gateway.md))
- **Pluggable media storage:** local disk, Cloudinary, or any S3-compatible store.

### Engineering practice

- **Clean architecture layers in the API,** enforced by architecture tests instead of convention. ([ADR 0006](docs/adr/0006-cms-api-clean-architecture-layers.md))
- **Backend-for-frontend** on the public site: the browser only talks to the Next.js server, and API tokens never reach it. ([ADR 0018](docs/adr/0018-web-bff.md))
- **Contracts checked in CI:** the build fails when committed content migrations, the GraphQL schema or the shared public constants drift from the code.
- **Affected-only test runs:** a script selects the Playwright specs a change can affect. ([affected e2e](docs/flows/affected-e2e/SPEC.md))
- **Written decisions:** requirements, rules and trade-offs are recorded before and during the build.

## Architecture

```mermaid
flowchart LR
    visitor([Visitor / Owner]) --> web["web<br/>Next.js 16, SSR + BFF"]
    editor([Owner / Editor / Reviewer]) --> admin["cms-admin<br/>React 19 SPA"]
    web -->|GraphQL + REST| api["cms-api<br/>NestJS 11"]
    admin -->|REST| api
    api --> db[("PostgreSQL 17<br/>core + content schemas")]
    api --> media["Media storage<br/>local / Cloudinary / S3"]
    api --> mail["SMTP"]
    api --> turnstile["Cloudflare Turnstile"]
    job["Nightly backup job"] --> db
    job --> bucket[("S3-compatible bucket")]
    api -->|read-only| bucket
```

## Tech stack

| Layer    | Technology                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------ |
| API      | NestJS 11, Prisma (core tables), Kysely (dynamic content tables), PostgreSQL 17, Zod, GraphQL          |
| Admin    | React 19, Vite, Tailwind CSS, Redux Toolkit, TanStack Query, React Hook Form, Tiptap, CodeMirror       |
| Public   | Next.js 16 (App Router), React 19, TanStack Query                                                      |
| UI kit   | shadcn / Radix based components in `packages/form-commons`, GSAP slider engine in `packages/ab-slider` |
| Testing  | Jest with Testcontainers, Vitest, Testing Library, Playwright                                          |
| Tooling  | pnpm 11 workspaces, Turborepo, TypeScript, ESLint, oxlint, Prettier, husky                             |
| Delivery | Docker, GitHub Actions, GHCR, Traefik, Kubernetes deployment guides                                    |

## Run it locally

### Prerequisites

| Need                     | Notes                                                                             |
| ------------------------ | --------------------------------------------------------------------------------- |
| Docker, running          | Runs PostgreSQL and a local mail catcher                                          |
| Node.js 24 or newer      | The exact version used by CI is in [.nvmrc](.nvmrc)                               |
| pnpm 11                  | `corepack enable` picks the version pinned in `package.json`                      |
| A Chromium-based browser | Chrome, Edge or Brave resolve `*.localhost` names without editing your hosts file |
| Internet access          | The Turnstile widget on sign-in forms loads from Cloudflare                       |

The scripts are Bash and were verified on macOS. On Windows, use WSL2.

### Start

```bash
git clone https://github.com/hungnh1812dev/project-me.git
cd project-me
pnpm install
pnpm demo
```

You do not need to create any `.env` file (for fixed test logins, first see [Local settings file](#local-settings-file)). `pnpm demo` generates local-only secrets, starts the containers, migrates the database, creates the accounts, publishes sample content and runs the three apps in dev mode. With dependencies and images already downloaded it takes about 90 seconds. It ends with `Demo ready.`

| Service       | Address                            |
| ------------- | ---------------------------------- |
| Public site   | http://domain.localhost:5174       |
| Admin console | http://admin.domain.localhost:5173 |
| Mail inbox    | http://mail.domain.localhost:8125  |

### Sign in

Sign in with the owner account. Its email and password are in `.localEnv.agent`, the local settings file of the demo:

```bash
grep -E '^STACK_OWNER_(EMAIL|PASSWORD)=' .localEnv.agent
```

### Local settings file

`.localEnv.agent` is git-ignored, so a fresh clone does not have it. You have two options:

- **Do nothing (default).** The first `pnpm demo` creates it with random passwords and secrets.
- **Use fixed test values.** Create the file yourself **before** the first `pnpm demo`, so the logins are known in advance:

```bash
cat > .localEnv.agent <<'EOF'
# Ports
DB_PORT=55432
PORT=3100
DEV_STACK_ADMIN_PORT=5173
DEV_STACK_WEB_PORT=5174
DEV_STACK_MAILPIT_HTTP_PORT=8125
DEV_STACK_MAILPIT_SMTP_PORT=1125

# Local test secrets
DB_PASSWORD=local-test-db-password
JWT_ACCESS_SECRET=local-test-jwt-access-secret-0123456789
OTP_PEPPER=local-test-otp-pepper-0123456789abcdef
TOTP_ENC_KEY=local-test-totp-encryption-key-0123456789
WEB_SESSION_SECRET=local-test-web-session-secret-0123456789

# Test accounts
STACK_OWNER_EMAIL=owner@domain.localhost
STACK_OWNER_PASSWORD=Abyss-Owner-Local-2026!
STACK_EDITOR_EMAIL=e2e-editor@domain.localhost
STACK_EDITOR_PASSWORD=Abyss-Editor-Local-2026!
STACK_2FA_EMAIL=e2e-2fa@domain.localhost
STACK_2FA_PASSWORD=Abyss-TwoFactor-Local-2026!
STACK_READER_EMAIL=e2e-reader@domain.localhost
STACK_READER_PASSWORD=Abyss-Reader-Local-2026!
STACK_READER_2FA_EMAIL=e2e-reader-2fa@domain.localhost
STACK_READER_2FA_PASSWORD=Abyss-Reader2FA-Local-2026!
EOF
chmod 600 .localEnv.agent
```

| Account | Email                         | Password                      | Use                           |
| ------- | ----------------------------- | ----------------------------- | ----------------------------- |
| Owner   | `owner@domain.localhost`      | `Abyss-Owner-Local-2026!`     | Full access; use for the tour |
| Editor  | `e2e-editor@domain.localhost` | `Abyss-Editor-Local-2026!`    | Limited, editor role          |
| Admin   | `e2e-2fa@domain.localhost`    | `Abyss-TwoFactor-Local-2026!` | Used by the two-factor tests  |

Two more `guest` accounts (`STACK_READER_*`) exist for the test suite. The demo adds `STACK_APP_API_TOKEN` to the file by itself.

These values are public, so use them only on your own machine, never on a shared or deployed environment.

To change the passwords or secrets after a run: `pnpm dev:stack:stop` (removes the demo data), edit or delete the file, then `pnpm demo` again.

### Guided tour

All steps are in the admin console, signed in as the owner.

1. **Edit content:** open a document under _Content_, change a field, _Save_, then _Publish_. Drafts and published versions are separate.
2. **Schema builder:** see how a content type and its fields are designed and validated.
3. **File library:** upload a file, edit its alt text and search by type.
4. **API tokens:** create a scoped token for read access to the content API.
5. **Reviewers:** switch reviewer mode on or off and read the visitor session log.
6. **Audit log:** see your own actions recorded.

### Stop

```bash
pnpm dev:stack:stop
```

This stops the apps and removes the demo containers and their data.

### Troubleshooting

| Symptom                               | Fix                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Docker is not running.`              | Start Docker and run `pnpm demo` again                                                           |
| `Port ... is already in use`          | Free the port, or change it in `.localEnv.agent` (defaults: 55432, 3100, 5173, 5174, 8125, 1125) |
| A `*.localhost` address does not open | Use a Chromium-based browser                                                                     |
| The sign-in button stays unavailable  | The human check needs to reach Cloudflare: check your connection and ad blocker                  |

To run a single app with your own database, or the production-like stack behind Traefik (`pnpm smoke`), see the [local run guide](docs/guidelines/local-run.md).

## Tests and quality checks

```bash
APP_ENV=development pnpm typecheck   # the web app reads APP_ENV while generating route types
pnpm lint                            # ESLint, oxlint and the project structure check
APP_ENV=development pnpm test        # unit and integration tests; Docker must be running
pnpm format:check
pnpm smoke                           # production-like stack: routing, auth, mail, headers
SMOKE_E2E=1 pnpm smoke               # the same, plus the Playwright suite
```

Before the first Playwright run: `pnpm --filter @abyss/e2e browsers:install`.

CI runs type checks, lint, unit tests, formatting and contract drift checks, builds images for release tags, and audits production dependencies on tags. API integration tests run on release tags. Playwright runs locally, not in CI. Details: [CI/CD](docs/deployments/ci-cd.md).

A pre-commit hook formats staged files. Use `git commit --no-verify` to skip it once.

## Repository map

```text
apps/
  cms-api/      NestJS API: content engine, access control, identity, media, GraphQL
  cms-admin/    React admin console
  web/          Next.js public site
  e2e/          Playwright suite
packages/
  form-commons/ shared form and UI components
  ab-slider/    framework-agnostic slider engine
  base-config/  shared lint and TypeScript config
docs/
  flows/        requirements, process and rules per business flow
  apps/         what all flows of one app share
  modules/      one page per module
  adr/          architecture decision records
  deployments/  CI/CD, database, secrets, backups, Kubernetes, Traefik
scripts/        demo, dev stack, smoke stack, release
```

## Design decisions

A few records worth reading:

- [0003: GraphQL as a read-only gateway](docs/adr/0003-graphql-read-gateway.md)
- [0006: clean architecture layers in the API](docs/adr/0006-cms-api-clean-architecture-layers.md)
- [0012: separate database roles](docs/adr/0012-database-role-separation.md)
- [0018: backend-for-frontend on the public site](docs/adr/0018-web-bff.md)
- [0026: data steps in content migrations](docs/adr/0026-content-migration-data-steps.md)
- [0034: shared state and worker tiers in e2e runs](docs/adr/0034-e2e-shared-state-groups-and-worker-tiers.md)

The full list is in [docs/adr/](docs/adr).

## How it was built

I built this project with AI coding agents working in a pipeline I defined: planning, building, QA and security review are separate roles, each with written rules, checklists and approval gates. The specs, decisions, test results and process files are kept in the repository on purpose, so you can judge both the code and the way it was produced.

- [SPEC.md](SPEC.md): objective, threat model, scope and the index of all specs
- [.claude/](.claude): agent roles and skills
- [CHANGELOG.md](CHANGELOG.md): every release with its changes

## License

Copyright (C) 2026 AbyssOfTime Dev. Licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`); see [NOTICE](NOTICE).

You may use, change and share the code. If you distribute it, or run a modified version as a network service, you must share that version's complete source under the same license and keep the copyright notices.

If you use or build on this project, please let me know by opening an [issue](https://github.com/hungnh1812dev/project-me/issues). This is a request, not a license condition.
