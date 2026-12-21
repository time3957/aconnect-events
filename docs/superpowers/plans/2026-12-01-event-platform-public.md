# Aconnect Event Platform Public Resolver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/events` resolve the database-selected Active Event without ever rendering stale festival content while resolving or failing.

**Architecture:** Keep one persisted `activeEventId` on the existing canonical festival configuration document to avoid a new collection. Migrate from the current `selectedLandingPage` value without changing or deleting that value or Festival Operational Status. Expose a small no-store Active Event API; load Loy Krathong data and start its festival-specific render/realtime lifecycle only when Loy Krathong is active. Keep the shared Active Event watcher and Admin/auth services alive across module changes. Xmas remains a placeholder module.

**Tech Stack:** Node.js, existing MongoDB `festivals` and `audit_logs` collections, vanilla JavaScript, existing HTTP/WebSocket/SSE/polling services, Selenium browser tests.

**Spec:** [/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt](/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt)

## Global Constraints

- Reuse Existing System, Minimal Changes, No Unnecessary Refactoring.
- `/events` stays the user URL; do not redirect users into per-festival URLs.
- Never display a default or stale festival while waiting for Active Event.
- On backend failure, show an error state with Retry; do not fall back to another event.
- Do not load Canvas or data for an inactive Festival Module unnecessarily.
- Festival lifecycle cleanup must not close shared Active Event monitoring, Admin authentication, or shared services.
- Do not delete or rewrite existing festival, release, template, or audit data.
- Do not deploy, restart services, or change Nginx without explicit approval.

## Review Focus

- Missing or unsupported Active Event: show an error state, never default to Loy Krathong.
- Delayed or failed backend response: retain neutral UI and offer Retry.
- Active Event changes during pending API work: discard stale responses and stop old timers/realtime subscriptions.
- Xmas active: do not fetch Loy Krathong templates/releases or start canvas/realtime work.
- Direct `/events` and `/events/` requests: same resolver, no redirect loop; `/events/admin` bypasses public resolution and uses Admin authentication.

---

### Task 1: Persist and expose Active Event

**Files:**
- Modify: `backend/src/services/eventPageService.js`
- Modify: `backend/src/routes/publicRoutes.js`
- Modify: `backend/src/routes/adminRoutes.js`
- Modify: `backend/src/server.js` or the existing startup path in `backend/src/db/seed.js`
- Test: `tests/event_page_selection_test.js`
- Test: `tests/event_page_public_route_test.js`
- Test: new `tests/active_event_admin_route_test.js`

**Interfaces:**
- `getActiveEventId() -> Promise<'loykrathong' | 'xmas-2027'>`
- `setActiveEventId(eventId, admin) -> Promise<saved config>`
- `GET /api/events/active -> { ok, activeEventId, events }`
- `PATCH /api/admin/global-settings` accepts `{ activeEventId }` and returns the persisted value.

- [x] Add an idempotent migration that sets `activeEventId` on the existing canonical festival document. Map the current `selectedLandingPage` (`loykrathong` or `xmas`) to the new ID, preserve that existing field unchanged, and default to `loykrathong` only when neither field has a valid saved value. Do not alter Festival Operational Status or festival settings.
- [x] Add the public Active Event read endpoint with `Cache-Control: no-store`; reject unsupported or missing persisted values rather than returning a festival default. Dispatch this endpoint before loading festival-specific public data.
- [x] Add an authenticated Admin write endpoint that validates the two supported IDs, persists only `activeEventId`, and broadcasts the previous and new values. Audit tagging and persistence are completed in the Audit Log set.
- [x] Add unit and route tests for legacy migration, persisted state across repeated service reads, invalid IDs, auth, no operational-status changes, and no writes on invalid input. Real MongoDB restart persistence remains NOT VERIFIED.
- [x] Run the focused Active Event tests and existing page-selection tests; expected result: all pass without a database write outside stubs.

### Task 2: Neutral public resolver and festival lifecycle

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/main.js`
- Modify: `backend/src/routes/publicRoutes.js`
- Modify: `backend/src/services/socketService.js` only where lifecycle cleanup requires it
- Test: `tests/event_page_switch_browser_test.py`
- Test: `tests/event_page_public_route_test.js`

**Interfaces:**
- `resolveActiveEvent() -> Promise<EventDescriptor>` reads only `/api/events/active`.
- `loadLoyKrathongModule(eventGeneration) -> Promise<void>` loads festival config/templates and starts render/realtime work only if the generation still matches.
- `showEventError(retry) -> void` keeps the neutral screen visible and retries the resolver.

- [x] Keep the app shell neutral until the Active Event response is validated; show the Aconnect logo, “กำลังเข้าสู่กิจกรรม...”, and a neutral loading indicator.
- [x] On resolver or module-load failure, show a neutral error and Retry control; remove the current implicit Loy Krathong fallback on API errors.
- [x] For `xmas-2027`, render only the placeholder; do not call `/api/festival`, `/api/templates`, release APIs, or initialize canvases or festival-specific realtime.
- [x] For `loykrathong`, load the existing data and activate the current page without changing its behavior. Full submission/authenticated browser UAT remains NOT VERIFIED.
- [x] On an Active Event change, enter neutral state, increment a generation token/abort pending requests, stop only festival-specific timers, polling, subscriptions, and canvas work, then load only the selected module. Keep shared Active Event monitoring and Admin/auth services alive; ignore stale responses.
- [x] Gate festival-specific public API reads and writes while the placeholder is active. Keep Admin APIs independent of Active Event so authenticated Admins can manage an unpublished festival; preserve existing Loy Krathong behavior.
- [x] Add browser coverage for repeated refresh, slow API, API failure/retry, switching while a request is pending, and no Xmas requests to Loy endpoints. Full existing Loy submission flow was not run because the local browser test dependency Pillow is unavailable.
- [x] Run focused browser/API checks; expected result: no stale festival appears and the address remains `/events`.

### Task 3: Routing compatibility

**Files:**
- Modify only if required: `backend/src/utils/eventRoutes.js`, `backend/src/server.js`, existing Nginx vhost
- Test: `tests/event_page_selection_test.js`
- Test: `tests/phase4_proxy_test.py`

- [x] Verify source routing and app behavior for `/events`; preserve legacy deep-link/query behavior where supported and ensure API/Admin paths do not loop. Live Nginx routing remains NOT VERIFIED and was not changed.
- [x] Add regression assertions for `/loykrathong/ -> /events/` and `/events` normalization.
- [x] Do not edit/reload Nginx or deploy as part of this plan without separate explicit approval.

