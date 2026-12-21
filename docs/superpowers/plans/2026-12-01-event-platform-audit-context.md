# Aconnect Event Platform Audit and Context Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve existing audit history while adding Global and event-specific views and reliable event context for new actions.

**Architecture:** Reuse the existing `audit_logs` collection. Tag new records with a scope and optional event ID; global Active Event changes use global scope with no event ID. Filter views through an Admin-only API. Keep legacy untagged records unchanged and classify them only when their action and target provide verifiable event evidence; otherwise show them as Unclassified Legacy Logs.

**Tech Stack:** Existing Node.js Admin routes, MongoDB `audit_logs`, current Admin UI and test stubs.

**Spec:** [/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt](/home/admin_es/.codex/attachments/14e46730-e2e6-456a-b7ee-3711d16ca6a9/ข้อความที่วาง.txt)

## Global Constraints

- Use the existing Audit Log collection; do not create per-festival collections.
- Do not delete, rewrite, or lose existing audit rows.
- Global active-event changes record actor, timestamp, and before/after values.
- Preserve Admin authorization and sensitive-field filtering.
- Do not deploy or restart without explicit approval.

## Review Focus

- Legacy logs have no `eventId`: classify only from a verified action/target reference; otherwise keep them unclassified.
- Global logs have no festival scope: keep them distinct from untagged legacy records.
- All Logs view: include both tagged and legacy records exactly once.
- Xmas Placeholder: show no fabricated activity or template history.
- Unauthorized requests: return the existing Admin authentication response.

---

### Task 1: Add event context to new Admin audit records

**Files:**
- Modify: `backend/src/routes/adminRoutes.js`
- Test: new `tests/admin_audit_event_context_test.js`

**Interfaces:**
- `recordAuditLog(admin, action, targetType, targetId, details, context = { scope, eventId }) -> Promise<void>`
- Festival operations use `{ scope: 'festival', eventId: 'loykrathong' }`.
- Global event selection uses `{ scope: 'global', eventId: null }`.
- Legacy classification is read-only: login/logout with `targetType: admin` is Global; a festival target with a verified canonical ID is that festival; a release target is classified only through its existing `festivalId`; a template target is classified only if its stored owner can be proven. Everything else is Unclassified Legacy.

- [x] Inspect each existing action and target type before assigning event scope. Tag new Loy Krathong Admin actions with explicit Loy context; do not backfill old rows.
- [x] Tag Active Event changes with global scope and before/after/actor/time details.
- [x] Preserve the existing fields and current test-run ownership metadata.
- [x] Test new global/festival records and verify preexisting untagged rows are untouched.

### Task 2: Add scoped audit API and Admin views

**Files:**
- Modify: `backend/src/routes/adminRoutes.js`
- Modify: `frontend/index.html`
- Modify: `frontend/src/main.js`
- Test: new `tests/admin_audit_filter_test.js`
- Test: `tests/event_page_admin_route_test.js`

**Interfaces:**
- `GET /api/admin/audit-logs?scope=global|all|event&eventId=loykrathong|xmas-2027`
- `scope=all` returns all rows; `scope=global` returns explicit global rows; Loy filter includes explicit Loy rows plus legacy rows where `eventId` is absent.

- [x] Implement authenticated filters and bounded pagination using the existing `createdAt` ordering. Use evidence-based read-time classification for legacy rows and do not assign ambiguous rows to an event.
- [x] Add Global, Loy Krathong, Xmas, Unclassified Legacy, and All Logs views; Xmas remains empty until real Xmas actions exist.
- [x] Keep audit details projected through the existing safe Admin surface; do not expose secrets or raw credentials.
- [x] Test evidence-based legacy classification, unclassified rows, sorting, pagination, authorization, and preservation of legacy rows.

