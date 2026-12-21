# Environment and Infrastructure

No credentials, tokens, or connection strings containing credentials belong in this document. Status labels describe what was observed during environment preparation.

## VERIFIED

### Server and workspace

- Workspace: `/var/www/loykrathong`; shell account: `admin_es`; host: `metrabyte`.
- OS: Ubuntu 24.04.4 LTS; kernel: Linux `6.8.0-147-generic`, x86_64.
- At inspection the project had no application source and was not a Git repository. No application storage directory was created.
- Resources at inspection: 4 CPU cores, 5.8 GiB RAM, root filesystem 87 GiB total with 34 GiB available. These are a point-in-time snapshot.
- Node.js `v24.18.0`; npm `11.16.0`.

### MongoDB

- MongoDB `8.0.28` is running as PM2 process `aams-dev-mongodb`, bound to `127.0.0.1:27017`, replica set `aams-dev-rs`; `systemd` unit `mongod` is inactive because this runtime is PM2-managed.
- Loy Krathong uses logical database `loykrathong_db`. Authentication via `authSource=loykrathong_db` and the target database ping both passed using the dedicated application credentials stored only in `.env`.
- The authenticated application user has exactly one reported role: `readWrite` on `loykrathong_db`. No role on `AAMS_DEV_DB` or server-wide role was reported.
- Read/write verification passed: a uniquely named temporary collection was created, a test document was written and read back, the collection was dropped, and a follow-up check confirmed it was absent. No AAMS business collections were read or written.
- The restricted application user did not enumerate `loykrathong_db` in `listDatabases`; database-catalog visibility is not verified. Target database access itself was verified by authentication, ping, collection read, and write tests.
- `.env` is owned by `admin_es` with mode `600`; `.gitignore` excludes `.env` while allowing `.env.example`. The example contains placeholders only.
- Security limitation: the MongoDB server and replica set are shared with AAMS Dev. Application data and user role are separated at the logical database level; the credential was user-supplied and was not independently verified as randomly generated. Rotate it to a randomly generated secret before production.

### Web, process, Git, storage, and logs

- Nginx `1.24.0` is active. Reading its full configuration with `nginx -T` was blocked because the current account cannot read the configured TLS certificate. On 2026-12-01, public `/events` returned the AAMS page while `/loykrathong/` returned Loy Krathong; the final `/events` upstream remains `NOT VERIFIED`, and no Nginx file was changed.
- PM2 `7.0.3` is running AAMS Dev processes named `aams-dev-backend`, `aams-dev-frontend`, and `aams-dev-mongodb`. AAMS backend listens on `127.0.0.1:5001`; frontend on `0.0.0.0:5174`.
- GitHub CLI authentication is currently valid. SSH authentication to GitHub was denied; the SSH agent has no identities. The project's Git repository is not initialized. GitHub CLI credential storage details are not verified.
- AAMS Dev uses PM2-managed processes/logs and has separate backend storage directories. At the initial environment inspection, Loy Krathong had no process, log, or storage implementation; the current Loy service state is recorded under the Event portal path below.

## PLANNED

- MongoDB URI will use a dedicated Loy Krathong user and the `loykrathong_db` path while retaining the verified shared MongoDB host, port, `authSource`, and replica set as appropriate.
- Backend port candidate: `3210` was free at inspection. It is a plan only, not reserved; check again before starting a process.
- Desired application base path and public URL are `/events` and `https://aams.asia/events`. The active `.env` remains on `/loykrathong` until an authorized route cutover.
- Storage path: `/var/www/loykrathong/storage`; create and configure only when implementation requires it.
- Use a separate PM2 process name and application logs if PM2 is selected. Deployment and rollback approach remain to be designed.
- Recommended stack: React + Vite, PixiJS, Node.js + Express, Socket.IO, MongoDB, and Sharp. These are recommendations, not installed project dependencies.

## NOT VERIFIED / pending

- Whether the target URL is reachable or currently served from this host; exact Nginx routing, TLS deployment, and reverse-proxy upstream.
- Production MongoDB isolation and credential rotation policy. The current dedicated user and read/write role were verified for the Dev instance only.
- GitHub CLI credential storage backend and a repository for this project.
- Storage ownership/permissions, log rotation/retention, backups, deployment paths, and rollback procedures.
- Availability/versions of project-level libraries such as React, PixiJS, Express, Socket.IO, and Sharp.

Do not infer configuration from AAMS or the target URL. Verify pending items before implementation or deployment.

### Prior URL naming correction — 2026-11-05 (historical)

- At that time, `/loykrathong/` was the intended path. `APP_BASE_PATH` in `.env` controls backend routing and is injected into the frontend base-path metadata; Phase 4 artifacts retain the path verified in that run.
- The readable AAMS site configuration has its existing `/api/`, `/uploads/`, and `/` routes and no Loy Krathong location. The full effective configuration and privileged `nginx -t` remain `NOT VERIFIED`; no shared Nginx configuration was changed.

### Event portal path — 2026-12-01

- **VERIFIED (workspace):** `.env.example` uses `APP_BASE_PATH=/events`; the protected runtime `.env` remains on `/loykrathong` and mode `600` to preserve the active service before cutover. The frontend persists the Admin-selected page identifier on the existing Loy Krathong festival document, defaulting to `loykrathong` for older records.
- **VERIFIED (current runtime before deployment):** The active service still answers `/loykrathong/api/festival`; `/events/api/festival` returns HTML, and public `/events` returns the AAMS page. No service restart or deployment was performed.
- **NOT VERIFIED:** Nginx routing for `/events`, the old-path redirect in the deployed process, and public multi-user page switching. The candidate snippet is a workspace artifact only and has not been installed or reloaded.

## Phase 2B test-environment preflight — 2026-11-05

### VERIFIED (read-only)

- The configured Loy Krathong application account authenticated to `loykrathong_db` and returned exactly one role: `readWrite` on `loykrathong_db`.
- MongoDB reported version `8.0.28`, replica set `aams-dev-rs`, logical sessions enabled, and `maxWireVersion=25`. These server capabilities support transactions; no transaction was started against the application database.
- A read-only collection listing against `loykrathong_test_v1` returned `Unauthorized` for the application account.
- `.env` remains mode `600`. `MONGO_TEST_URI` and `MONGO_TEST_DB_NAME` are absent from `.env` and the current process environment.

### Superseded by the pre-launch verification decision

The project owner authorized Phase 2B checks against the existing `loykrathong_db` using its existing `loykrathong_app` account. No test database or user was created, and `.env` credentials were not changed.

### VERIFIED — Phase 2B API and MongoDB checks — 2026-11-05

- Before test writes, the target database had no collections. Read-only preflight verified the authenticated identity was exactly `loykrathong_app` with only `readWrite` on `loykrathong_db`, and the server was replica set `aams-dev-rs` with logical sessions and transaction-capable wire version.
- Explicit `LK_MONGO_TEST_MODE=loykrathong_db_prelaunch` opt-in and strict fixture ownership checks were added to the test entry points. Test cleanup uses run, guest, release, and quota identifiers; no database or collection reset is used.
- `npm test`: all 24 acceptance/load checks passed against MongoDB, including real CRUD, transaction rollback, reaction uniqueness/counter consistency, quota concurrency, idempotency, privacy, moderation, audit persistence, backend reconnect persistence, and refusal to fall back when MongoDB is unavailable.
- Cleanup and postflight passed. Final records: `festivals=1`, `templates=13`; `releases`, `reactions`, `reports`, `avatars`, `audit_logs`, and `release_quotas` were all zero. The test Admin record was removed (`admins=0`). Seed/config records matched the post-seed baseline; no existing indexes were removed or changed, and required application indexes were created and verified.
- `.env` remained mode `600`; the MongoDB URI and credentials were not changed. No AAMS database or service was written to or restarted; read-only PM2 status showed all three AAMS Dev processes online.

### NOT VERIFIED — Browser E2E

- `npm run test:e2e` was attempted with explicit test opt-in but exited before starting the application because Python package `selenium` is not installed (`ModuleNotFoundError`). Chrome is present. No dependency was installed, so Browser Regression and visual/UI acceptance remain unverified.

## Phase 2B test-data retention policy — 2026-11-05

The pre-launch test harness uses the existing `loykrathong_db` / `loykrathong_app`; it does not provision another database or user. Each run gets an ID shaped like `run_<timestamp>_<12 hex chars>`.

- In test mode, test-generated documents in `releases`, `reactions`, `reports`, `avatars`, `audit_logs`, and `release_quotas` carry `testRunId`. Test Admin documents use `admin_<testRunId>`; the temporary CRUD template uses `test_template_<testRunId>` and is inactive.
- Files created by the API run are stored under `storage/test-runs/<testRunId>/`; Browser E2E uses the same directory convention for uploads, local test input, screenshots, server log, and `manifest.json`. The manifest lists the run ID, database, result, retained document counts, and file paths. `.gitignore` excludes `/storage/`.
- Safety preflight accepts only the known permanent festival/template records and test records with a valid matching run ID. Unknown collections, unowned records, or an invalid test database/user still stop the run. Postflight checks permanent seed/config records and indexes while allowing run-tagged test records to accumulate.
- The harness has no post-run database or file cleanup. CRUD DELETE acceptance cases intentionally exercise deletion of their own dedicated fixture as the feature under test; this is not a teardown sweep.

### Future pre-launch cleanup procedure — NOT EXECUTED

1. Run read-only inventory grouped by `testRunId` for the six tagged data collections, test Admin/template IDs, and `storage/test-runs/<testRunId>/manifest.json`; reconcile every database run with its files and inspect the exact candidate run IDs.
2. Produce a reviewed deletion list limited to explicitly approved run IDs and associated files. Do not use wildcard database resets or broad collection deletes.
3. Require explicit owner approval of that exact list before any deletion. Exclude all `festivals` and `templates`, configuration, indexes, and all Admin accounts from cleanup; retain any administrator account that may be required.
4. After approved cleanup, re-run read-only inventory and verify permanent seed/config records, required indexes, required admins, and the unapproved run IDs remain unchanged.

No cleanup was performed under this retention update. At that time Browser verification remained blocked until Selenium was available; see the later VERIFIED result below.

### VERIFIED — retention behavior and repeated API runs — 2026-11-05

- Two consecutive `npm test` runs passed all 25 checks each. The second pass ran with the first run's records present; its assertions still passed while Live Festival contained accumulated records.
- Each run retained 1,055 `releases`, one `reaction`, one `report`, one `avatar`, three `audit_logs`, four `release_quotas`, and one test Admin. Run IDs: `run_mw2znyky_fda7291a3b7b` and `run_mw2zoixi_b6aab7a3e805`. Both have run-specific manifests and avatar files under `storage/test-runs/<testRunId>/`.
- After both runs the database contained 2,110 releases, 2 reactions, 2 reports, 2 avatars, 6 audit records, 8 quota records, 13 permanent templates, 1 festival, and 2 test Admins. Every transient record was attributed to one of the two run IDs; preflight found no unowned records.
- Festival configuration remained unchanged (`maxReleasesPerTypePerGuest=1`, `autoApproveAvatar=false`, and original `updatedAt` preserved). `.env` remained mode `600`; missing test opt-in was rejected by the startup guard.
- Browser E2E was attempted again and exited before app startup because `selenium` remains unavailable. No Browser test records were created.

### VERIFIED — Phase 2B Browser E2E — 2026-11-05

- Selenium `4.52.0` was installed only in `/tmp/loykrathong-phase2b-browser-venv`; global Python packages were not changed. Chrome `147.0.7727.101` ran with Selenium Manager ChromeDriver `147.0.7727.117`.
- Browser E2E passed against a temporary localhost backend connected to the existing `loykrathong_db`. It verified Krathong and Lantern creation, avatar upload/display, all privacy choices, wish, release detail, heart reaction, own-release priority, combined Live Festival, and desktop/mobile layout. Browser requests stayed on the local API; no fallback, failed network requests, HTTP errors, or severe console errors were observed.
- Customizations were read back from MongoDB before and after a real backend process restart (`338504` → `338839`) and rendered through both artwork canvas functions after restart.
- Successful run ID: `run_1a1a9d5fdec_cd5f803dabb7`; it retained 2 releases, 1 reaction, 2 avatar records, and 2 quota records. The run manifest lists associated files and the 12 retained avatar image files staged from prior run manifests into its isolated server storage. Original files were not changed.
- Screenshots and machine-readable results are under `docs/verification/phase2b/run_1a1a9d5fdec_cd5f803dabb7/`. One failed Browser run created 2 retained releases, 1 reaction, 2 avatar records, and 2 quota records in `run_1a1a9d43637_bc3f9c067da1`; the harness-only failures created no database records. No test records or uploaded files were deleted.
- Postflight totals: `releases=2116`, `reactions=5`, `reports=2`, `avatars=8`, `audit_logs=6`, `release_quotas=14`; permanent `templates=13` and `festivals=1` remain. `.env` remained mode `600`. AAMS Dev backend, frontend, and MongoDB PM2 processes remained online; no AAMS changes were made.
- Temporary Browser E2E backend and Chrome processes exited after the run. The complete `npm test` suite was not rerun; its two prior 25/25 MongoDB runs remain the API evidence.

## Phase 3 security and reliability verification — 2026-11-05

### VERIFIED

- Guest ownership now uses only the signed `HttpOnly` cookie. The API no longer returns the signed guest credential in a response header or JSON. The frontend has no local-storage release/admin fallback; unconfirmed statistics remain `—` until received from the backend.
- Admin sessions are server-issued, expiring, `HttpOnly`, `SameSite=Lax` cookies; HTTPS requests receive `Secure`. Admin API writes reject missing or expired sessions. Login, logout, and moderation retain audit records. Private release changes do not appear in realtime event history.
- First-admin seeding now ignores run-tagged test Admins when checking whether a permanent account exists, so an owner-supplied bootstrap password can initialize `admin_primary` without deleting retained test data.
- Public write limits use both guest and request-IP buckets. WebSocket upgrades require same-origin and a signed guest cookie, and frame payloads are bounded. Avatar upload checks declared MIME against file signatures and rejects images above the decoded pixel limit before processing.
- Focused Phase 3 security checks passed against MongoDB (`run_mw31wxia_8964e8c3cffd`). They verified cookie-only guest identity, private read/reaction/delete ownership, XSS input rejection, protected/expired Admin sessions, Admin moderation and audit persistence, private realtime suppression, request rate limits, actual upload MIME mismatch rejection, decoded-pixel bounds, cross-origin WebSocket rejection, and first-admin seeding with retained test admins present.
- Browser E2E passed against a temporary backend using the existing MongoDB and final source. Chrome `147.0.7727.101` and ChromeDriver `147.0.7727.117` verified Krathong/Lantern creation, avatar, privacy, wish, detail, heart reaction, combined Live Festival, desktop/mobile layout, customization persistence and rendering after a real process restart. An intentional backend outage returned a Thai error, preserved the wish, used no localStorage fallback, and succeeded after restart with one stored release. No unexpected browser network errors, HTTP errors, or severe console errors remained. Final screenshots and machine-readable results are in `docs/verification/phase3/run_1a1a9fd6769_5977ecf0fad5/`.
- Test runs retain their uniquely tagged records and files. No test data was deleted. `.env` remains mode `600`; AAMS credentials, database, and services were not used for test writes.

### NOT VERIFIED / launch blocker

- At the time of the initial Phase 3 checks there was no permanent `admin_primary` account or bootstrap `ADMIN_PASSWORD`. The subsequent Admin finalization below supersedes that account blocker.
- HTTPS termination/proxy behavior and production cookie delivery are not verified because Nginx/deployment was out of scope. Full `npm test` was not rerun; the focused security suite and Browser E2E were run instead.

### Retained Phase 3 test data

- Final Browser run `run_1a1a9fd6769_5977ecf0fad5`: 2 releases, 1 reaction, 2 avatar records, and 2 quota records; files are listed in its manifest under `storage/test-runs/`.
- Earlier Browser runs `run_1a1a9f14d56_3f0c7586b750`, `run_1a1a9f548be_6178ce8cb958`, and `run_1a1a9fa0d63_534d989e5a74` also retained 2 releases, 1 reaction, 2 avatar records, and 2 quota records each. The failed outage-check iteration `run_1a1a9f9706a_516588e8cfa5` retained the same records for diagnosis.
- Final focused security run `run_mw31wxia_8964e8c3cffd`: 1 private release, 1 test Admin, 3 audit records, and 1 quota record. Earlier focused runs and failed iterations retained their tagged fixtures and manifests for diagnosis. No run was cleaned up.
- Final read-only postflight snapshot: `releases=2135`, `reactions=10`, `reports=2`, `avatars=18`, `audit_logs=33`, `release_quotas=33`. All transient records were assigned a recognized test run ID; permanent templates, festival settings, and indexes passed safety checks.

## Phase 3 Admin finalization — 2026-11-05

### VERIFIED

- The existing `loykrathong_app` account had only `readWrite` on `loykrathong_db`. Bootstrap created permanent Admin ID and username `admin_primary` while preserving the 11 existing run-owned test Admins. The existing implementation stored a salted PBKDF2-HMAC-SHA512 hash with 10,000 iterations, a 16-byte salt, and a 64-byte hash; the password verified against it and plaintext was absent from the document.
- Bootstrap used a temporary process environment. `.env` was byte-for-byte unchanged, remained mode `600`, and contains no bootstrap `ADMIN_PASSWORD`; the account, login, and an existing session survived a real temporary backend process restart without that environment variable.
- The Admin API rejected an incorrect password, unauthenticated access, and a correctly signed expired token. A request simulating HTTPS through `X-Forwarded-Proto` received a `Secure`, `HttpOnly`, `SameSite=Lax` cookie. This is not a test of the actual TLS proxy.
- Browser verification used the real Admin account to log in, reload the Admin workspace, and log out. The browser cookie was removed. API moderation hid and restored a newly created run-owned public release, and public Live reflected both changes. Login, logout, and both moderation audit entries persisted.
- Run `run_1a1aa10e55d_e28029b0bb01` retained one approved test release, one quota record, and eight tagged audit records. Fingerprints of pre-existing records, festival settings, templates and indexes matched their pre-run state. No record was deleted. Results and screenshot are under `docs/verification/phase3/run_1a1aa10e55d_e28029b0bb01/`.

### PARTIAL — session revocation

- At the time of Admin finalization, logout cleared the browser cookie but replaying that same cookie returned `200` (`run_1a1aa128e19_dec56d94a18e`). The subsequent session-revocation fix and verification below supersede this finding.
- The owner must transfer the generated bootstrap credential from the protected local file to an approved secret store and remove that file after confirming access. The credential itself is not recorded here.

## Phase 3 Admin session revocation — 2026-11-05

### VERIFIED

- Admin login now creates a MongoDB `admin_sessions` record keyed by a SHA-256 hash of a random session identifier. No raw token or session identifier is stored. Each authenticated request requires a matching unrevoked record and checks both the signed expiration and the stored expiration. MongoDB verification errors fail closed.
- Logout revokes the authenticated session in MongoDB before clearing the cookie. When both different Bearer and cookie credentials are supplied, both associated sessions are revoked. Other sessions remain valid. Tokens issued before this change lack the required session identifier and are rejected; their users must log in again.
- Real MongoDB verification `run_1a1aa3987c5_fe5f57cac016` passed: logout replay returned `401` before and after backend restart, another Admin session remained usable, new login succeeded, invalid/expired/legacy tokens and expired session records were rejected, moderation and audit worked, and Browser login/reload/logout passed. Logout also revoked the cookie session when an invalid Bearer credential was supplied alongside it. A fault-injected session lookup failure returned `500` for protected API and logout rather than granting access or falsely reporting revocation (`run_mw349bzj_69e6b9bd38ae`).
- Test records and fixtures were retained under their run IDs. The bootstrap credential file was preserved at mode `600`; its contents and `.env` were unchanged. Results and a dashboard screenshot are under `docs/verification/phase3/run_1a1aa3987c5_fe5f57cac016/`.

### Remaining operational action

- Revoked and expired `admin_sessions` records are retained and will accumulate. Any future cleanup must follow the existing reviewed retention procedure. The owner must transfer the bootstrap credential to an approved secret store and remove the local file only after confirming access.

## Internal UAT activation preflight — 2026-11-05

- **BLOCKED:** Sudoers permits `admin_es` to perform privileged provisioning after authentication, but passwordless sudo is unavailable for provisioning, service installation and `nginx -T`; successful interactive authentication is not yet verified. The owner has authorized activation; no further owner approval is implied by this privilege blocker.
- **VERIFIED at the 2026-11-05 preflight:** `.env` used port `3210` and `/loykrathong`, was mode `600`, and the dedicated MongoDB user had only `readWrite` on `loykrathong_db`. The port was free during preflight. Privileged `nginx -t` passed on the unchanged configuration at that time.
- **VERIFIED:** Thirteen run-owned test Admin accounts were disabled transactionally, with their old hash/salt retained in disabled fields and an audit record added. Their existing sessions were already revoked. A fresh loopback backend rejected 13 login probes; the primary Admin login/dashboard/logout and session replay rejection passed. Details and the protected backup/rollback plan are in [UAT activation preflight](verification/phase4/uat-activation-preflight.md).
- **VERIFIED:** The festival is `OPEN` and `requireEventCode=false`. The owner selected an unrestricted URL for UAT; no festival or firewall setting was changed. UFW is active, but its rules and independent external-network access were not verified.
- **NOT VERIFIED:** The proposed [systemd unit](verification/phase4/loykrathong-uat.service) has passed syntax verification only. The service identity, storage ACLs, service startup/reboot, full effective Nginx configuration, changed-config `nginx -t`, public HTTPS routing, and post-activation AAMS behavior remain unverified. No Nginx reload or UAT activation occurred.
