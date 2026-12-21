# Employee ID and Participation Reports Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` and TDD to complete each task.

**Goal:** Add optional Employee ID capture and private, server-filtered Admin participation reports with safe CSV exports.

**Architecture:** Store a validated optional string on new releases. Keep public projection allowlists unchanged. Add Admin-authenticated Mongo query/aggregation endpoints and stream filtered CSV cursors; render them in the current Admin console.

**Tech Stack:** Existing Node.js, MongoDB driver, browser JavaScript/HTML, Python Selenium test environment.

**Spec:** `docs/superpowers/specs/2026-11-06-employee-id-participation-design.md`

## Global Constraints

- Employee ID is optional, trimmed, string-preserved and never an ownership credential.
- Only the dedicated Admin participation-report endpoints may return Employee ID.
- Scope queries to the active festival; use Asia/Bangkok date boundaries.
- Use Mongo-side filters, pagination and aggregation; CSV must stream and handle formula injection.
- Do not add dependencies, modify historical releases, reset data, initialize Git, or change unrelated systems.

## Review Focus

- A guest/public projection accidentally inherits Employee ID — regression-test every projection path.
- Date-only range endpoints cross Bangkok midnight incorrectly — test inclusive start/end days.
- Employee grouping merges guest ownership or groups empty IDs — assert independent aggregation behavior.
- CSV formula prefixes and Excel leading zeros conflict — test both and document text-import limitation.
- Report search and export diverge or load all rows — test shared filter builder and cursor pagination/streaming.

### Task 1: Creator field, validation and release storage

**Files:** `frontend/index.html`, `frontend/src/main.js`, `backend/src/models/schemas.js`, `backend/src/routes/publicRoutes.js`, focused validation/projection tests.

- [ ] Add failing tests for omission, trim, leading zeros, 50-character bound, non-string/control input, and absence from guest projections.
- [ ] Add the field below nickname in the shared creator, retain it across type/template changes, include it in submission/idempotency payload.
- [ ] Validate and persist optional string on new Release documents; leave public and realtime projection allowlists unchanged.
- [ ] Run focused tests and confirm old releases without the field remain valid.

### Task 2: Admin server-side reporting queries

**Files:** `backend/src/routes/adminRoutes.js`, optional focused report helper, Admin API tests.

- [ ] Test unauthenticated denial, filter validation, Bangkok bounds, pagination, aggregate counts and both grouping modes.
- [ ] Build one active-festival filter; use Mongo find/count/aggregate with projection, stable sort and bounded pagination.
- [ ] Add filtered summary, submission-list and participant-group endpoints; return only safe report allowlist fields and HMAC guest references.
- [ ] Verify unique guest/Employee ID counts, missing IDs, Private/Anonymous inclusion, testRunId availability, and totals across pages.

### Task 3: Bounded secure CSV exports

**Files:** report routes/helper, CSV tests.

- [ ] Test BOM/Thai headers, quotes/commas/newlines, formula prefixes, leading zeros, empty sets and filter parity.
- [ ] Stream Mongo cursors for detail and group exports; use safe filenames, Bangkok time, no secrets/wishes/avatar data and Admin auth.
- [ ] Confirm large exports do not materialize all rows in memory.

### Task 4: Responsive Admin report and browser acceptance

**Files:** `frontend/index.html`, `frontend/src/main.js`, browser regression.

- [ ] Add report menu/section, summary cards, filters, detailed/grouped tabs, paginated table and CSV actions using existing styles.
- [ ] Test loading, empty and error states; report search/pagination and CSV downloads in desktop and mobile browser.
- [ ] Verify Employee ID is absent from public/detail/lookup/realtime/Souvenir responses; run focused suites and inspect public UAT state.
- [ ] Restart only the Loy Krathong UAT service after tests pass, if permissions permit; otherwise report the exact command and keep deployment pending.
