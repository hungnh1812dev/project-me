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

### Admin console: content editor

![Admin content editor on a CV document](docs/screenshots/admin-content-editor.png)

Draft and publish are separate steps, with rich text and repeatable nested groups.

### Public site: CV page

![Server-rendered CV page on the public site](docs/screenshots/web-cv.png)

A CV page that only the signed-in owner can open, with print to PDF. The person shown is sample data.

### Field-level permissions

![Admin role editor with per-field read permissions](docs/screenshots/admin-role-permissions.png)

A role can read a content type while specific fields stay hidden. Sensitive fields are flagged.

<details>
<summary>More screenshots: schema builder, file library, backups</summary>

![Admin schema builder](docs/screenshots/admin-schema-builder.png)

Design a content type and its fields, then save the schema files or export them.

![Admin file library](docs/screenshots/admin-media.png)

Search, type filter and upload for images, PDFs, video and audio.

![Admin backups page](docs/screenshots/admin-backups.png)

Nightly database backups, listed and downloadable by the owner only.

</details>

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

You do not need to create any `.env` file. `pnpm demo` generates local-only secrets, starts the containers, migrates the database, creates the accounts, publishes sample content and runs the three apps in dev mode. With dependencies and images already downloaded it takes about 90 seconds. It ends with `Demo ready.`

| Service       | Address                            |
| ------------- | ---------------------------------- |
| Public site   | http://domain.localhost:5174       |
| Admin console | http://admin.domain.localhost:5173 |
| Mail inbox    | http://mail.domain.localhost:8125  |

### Sign in

The owner account is generated on the first run. Print its email and password:

```bash
grep -E '^STACK_OWNER_(EMAIL|PASSWORD)=' .localEnv.agent
```

The file is git-ignored and stays on your machine.

### Guided tour

1. **Sign in to the admin console** with the owner account.
2. **Edit content:** open _Page CV (Type B)_, open a document, change a field, _Save_, then _Publish_.
3. **See it on the public site:** copy the document id from the end of the admin URL, sign in on the public site with the same account, and open `http://domain.localhost:5174/cv/b/<documentId>`. Type A documents are at `/cv/<documentId>`.
4. **Permissions:** open _Roles and permissions_ and set which fields a role may read.
5. **Schema builder:** open _Schema builder_ to see how a content type is designed and validated.
6. **Audit log:** open _Audit log_ to see your own actions recorded.
7. **Reviewer mode:** grant the `reviewer` role read access to some content types, sign out, and choose _Explore as a reviewer_ on the admin sign-in page. The role starts with no permissions, so without this step the reviewer sees only the welcome screen.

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
