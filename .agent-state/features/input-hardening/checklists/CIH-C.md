# Checklist - CIH-C
Base: 8651ab3d · Updated: 2027-01-02 · Run by the lead (the user is away) from the security-qc reports on IH-5
Test scope: 8651ab3d..HEAD · selector: full suite (final run)

| ID | Description | Input | Expected output | Checker | Method | Source | Status | Note |
|---|---|---|---|---|---|---|---|---|
| CIHC-1 | A probe is not passed by an earlier refusal | every probe | the same prepared request without the hostile value is accepted before and after | security-qc | T1 integration | plan | pass | 62 of 62; the BFF probes pin the status of the valid request and need a call to cms-api |
| CIHC-2 | The probes fail when a check is missing | Turnstile, API token name and setup email caps removed; body cap broken; GraphQL filter fix reverted; access echoes restored | the probe of each route fails | security-qc | T1 mutation | plan | pass | 9 and 56 tests fail; the others fail on their route |
| CIHC-3 | A new route without a probe fails the test | `POST /media/cih-c-new-route` in cms-api, `api/v1/cih-c/route.ts` in web | the route list test fails and names the route | qc | T1 mutation | plan | pass | both named; the mutations are removed |
| CIHC-4 | Every row of the input inventory names real routes, schemas and constants | `input-inventory.md` | routes in the route snapshot, names in the code | qc | T1 cli | criterion 32 | pass | script check, no unknown name |
| CIHC-5 | Product changes of IH-5 | access messages, GraphQL error filter, setup email cap | no server error shown or hidden from the log | security-qc | T1 static | security-qc | pass | unit test for a GraphQLError thrown by a resolver |
| CIHC-6 | Gate e2e set green on the full stack | the whole suite at 7ac34ea4 | no failure | qc | T3 e2e | test-tiers | pass | full run 834 passed, 13 failed: the Mac slept during the run. Rerun of the 12 files awake: 11 failures gone; 2 stale tests fixed (home page layout of SA-21, table frame read before it was measured again), then 35 of 35 |
