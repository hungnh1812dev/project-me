### FX1 Reviewer single-type page loads forever when revisited (cache hit)

Request (verbatim): Kiểm tra lỗi trên cms-admin live: Reviewer Mode - single-type document - published
  - Vô trang header => fetch data
  - vô trang footer => fetch data
  - về header => infinity loading

Goal: A reviewer who opens a single-type page again (header, footer, header) is redirected to the document, or sees the "nothing published" message, with no endless skeleton.

Repro: Reviewer session, single type with draft-and-publish (published read).
1. Open header: list fetched, redirect works.
2. Open footer: same.
3. Back to header: skeleton never ends.

Suspected cause (validator, from code; not reproduced live):
- Reviewer session sets staleTime and gcTime to REVIEWER_READ_CACHE_MS (features/auth/reviewer-session/ReviewerReadCache.rules.ts:17-25).
- Second visit reads the list from cache, no refetch.
- SingleTypeRedirect.tsx:27-31 requires `documents.isFetchedAfterMount` before redirecting; stays false when the mount makes no fetch.
- Component keeps rendering TableSkeleton (SingleTypeRedirect.tsx:64).

Type: BugFixed. Urgency: normal. Builder: ui-builder. Verify tier: 1. Branch: fixed/reviewer-single-type-redirect.

Acceptance:
1. Reviewer session, cached list: remount redirects to the edit path of the cached document; empty cached list shows the "nothing published" alert.
2. First visit with no cache still shows the skeleton until data arrives.
3. Non-reviewer session still refetches on mount and never redirects from stale placeholder data (isFetchedAfterMount guard stays unless a spec or test check shows it is unneeded).
4. Error still shows LoadError or the forbidden message.

Verify: pnpm --filter cms-admin test (collection-list tests plus new regression test); reviewer check by hand: header, footer, header.

Files: apps/cms-admin/src/views/collection-list/SingleTypeRedirect.tsx; apps/cms-admin/src/views/collection-list/CollectionListPage.test.tsx (or a new SingleTypeRedirect test).

Avoid: changing the shared reviewer cache (affects every reviewer screen).

Status: QUEUED. Waiting for a clean git tree (uncommitted: .agent-state/features.md, .claude, .gitignore; user will commit them).
