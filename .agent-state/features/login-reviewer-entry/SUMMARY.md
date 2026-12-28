# login-reviewer-entry summary

Base: 8c72cd6d · Head: 678bfc11 · Branch: feature/login-reviewer-entry · Type: Feature · Size: small

## Overview

On the cms-admin sign-in page, "Explore as a reviewer" now sits above the sign-in form, under the title, so it stays on the first screen on short viewports (RV-1 placement). Its divider sits below it. The shared auth layout is unchanged.

The feature also carried one direct request (DR1): on the cv-type-b CV page, a work experience with no company shows no company bar and no location, on screen and in print.

## Structure

- cms-admin: `apps/cms-admin/src/views/login/LoginPage.tsx` (entry block moved, divider below), `LoginPage.test.tsx` (order case), `docs/modules/cms-admin/login.md`
- web: `apps/web/src/views/cv-type-b/work-experiences/WorkExperienceSection.tsx` and its test; `docs/modules/web/cv-type-b.md`
- spec: `docs/flows/public-site/SPEC.md` (PS-13 work experience)
- e2e: `apps/e2e/tests/ReviewerConsole.e2e.spec.ts` (short-screen case), `apps/e2e/tests/CvB.e2e.spec.ts` (company-less case)

## Commits

- 1a46ea29 fix(web): hide the cv-type-b company bar when an experience has no company
- c2028973 feat(cms-admin): show the reviewer entry above the sign-in form
- ce7cde8b test(e2e): reviewer entry stays visible and uncovered on a short screen
- 678bfc11 test(e2e): cv-type-b company-less experience shows no bar

## Resolved issues

None (no major issues).

## Open gaps

- The owner-setup prompt above the form was not shown in the browser check (owner exists, setup closed on the dev stack).
- The two-factor modal and the toast were not exercised (need a 2FA account).
- The cv-type-b check ran through the e2e spec, not by eye in the browser.
- Tier 3 ran only the two changed specs; the smoke and focus specs were not run by the user's choice.
