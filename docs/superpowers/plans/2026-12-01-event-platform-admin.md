# Aconnect Event Platform Admin Restructure Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide `/events/admin` with separate Global Event Management and Festival Management while retaining the existing Loy Krathong Admin functions.

**Architecture:** Reuse the existing Admin authentication, API, and Loy Krathong admin panels. Add a global selection surface backed by the Active Event API, and a separate selected management event state. Xmas management is explicitly a placeholder and cannot mutate Active Event or Loy Krathong settings.

**Tech Stack:** Existing Node.js HTTP routes, MongoDB wrapper, vanilla JavaScript, existing Admin session/authentication, Selenium browser tests.

**Spec:** [/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt](/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt)

## Global Constraints

- Reuse Existing System, Minimal Changes, No Unnecessary Refactoring.
- Keep existing Admin authentication and permissions; do not create authentication.
- Separate Active Event, Selected Admin Event, and Festival Operational Status.
- Preserve Loy Krathong settings, reports, templates, moderation, and historic data.
- Xmas stays a placeholder; do not create real activity/template management.
- Do not deploy or restart without explicit approval.

## Review Focus

- Admin chooses Xmas for management while Loy Krathong remains publicly active: Active Event must not change.
- Admin changes Active Event while managing Loy Krathong: Loy settings/status remain unchanged.
- Direct `/events/admin` navigation and refresh: bypass Public Active Event resolution, then use the same Admin authentication gate and selected management view.
- Unauthenticated or expired Admin session: no global/festival settings are disclosed or changed.
- Existing Loy Krathong Admin functions: same endpoints, permissions, and report results.

---

### Task 1: Add `/events/admin` route and Admin shell

**Files:**
- Modify: `frontend/src/main.js`
- Modify: `frontend/index.html`
- Test: new `tests/event_admin_route_browser_test.py`

**Interfaces:**
- `isAdminPath(pathname) -> boolean`
- `navigateAdmin(managementEventId?) -> void`
- `navigateEventsHome() -> void`

- [x] Resolve direct `/events/admin` before the public Active Event resolver. It must not call or depend on `/api/events/active`; show the existing Admin authentication gate and never briefly display festival content.
- [x] Update Admin heading to “Aconnect Event Management Console”.
- [x] Keep the existing Admin entry point and add browser history handling so direct navigation, refresh, Back, and Home work.
- [x] Test unauthenticated direct entry, authenticated entry, refresh, and return to `/events`.

### Task 2: Separate Global Event Management and Festival Management

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/main.js`
- Modify: `backend/src/routes/adminRoutes.js` only for context validation where required
- Test: `tests/event_page_admin_route_test.js`
- Test: new `tests/event_admin_management_browser_test.py`

**Interfaces:**
- `AdminState.activeEventId` is read/written only through Global Settings API.
- `AdminState.selectedManagementEventId` is independent UI state (`loykrathong` or `xmas-2027`).
- Existing Loy Krathong management calls resolve only to canonical festival ID `fest_loy_krathong_v1`.

- [x] Add Global Event Management with supported-event list, current publication state, Active Event selector, and Global Audit Log entry point. Its API calls use the global-settings endpoint and remain independent of selected festival management state.
- [x] Add Festival Management selector. Loy Krathong opens the current Dashboard, Settings, Templates, Moderation, Reports, and Audit Log panels.
- [x] Xmas opens only Placeholder Management information and must not call or mutate Loy Krathong settings/APIs.
- [x] Keep selected management event separate from Active Event; selecting a management event cannot publish it.
- [x] Keep Public API Active Event gates separate from authenticated Admin API routing. The server dispatches `/api/admin/*` before public API gates; Admin APIs continue to manage Loy Krathong when Xmas is published, and the Xmas placeholder must not call Loy management endpoints.
- [x] No management event context is sent to the existing canonical Loy Krathong Admin APIs; those APIs remain fixed to that module and retain existing Admin authorization.
- [x] Test the two directions of separation, persistence of Active Event, Admin refresh, and unchanged Loy operational settings.

