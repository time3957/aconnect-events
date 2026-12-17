# Aconnect Event Platform — Source Audit Report

| Field | Value |
|---|---|
| Report version | 1.0 |
| Audit date | 1 December 2026 |
| Compared against | [Architecture & Acceptance Baseline](ACONNECT_EVENT_REFERENCE_V1.md), version 1.0 snapshot (before v1.1 architecture criteria) |
| Review mode | Read-only source inspection and documentation only |
| Implementation status | No source, runtime, database, service, or deployment changes made |

## 1. Executive summary

The current source contains the **Phase 1 event-selection foundation**: an `activeEventId` stored on the existing canonical festival configuration, public event resolution, API gating for the inactive module, Admin selection/publication separation, event-scoped audit projection, and a Christmas placeholder view. The event registry itself labels Christmas `PLACEHOLDER` (`backend/src/services/eventPageService.js:9-12`).

Christmas Phase 2 is **NOT IMPLEMENTED** in the current source. There is no Christmas ornament/tree or wish-fireworks renderer, submission experience, Christmas-specific Aconnii asset path, mobile creator sheet, or event-specific display/rotation behavior. The Christmas public page is a centered placeholder (`frontend/index.html:673-680`).

The audit found two decisions to resolve before implementation:

1. **Event/year data separation:** Active Event is currently a field on the canonical Loy Krathong festival document; public APIs reject all non-Loy events; and the current release model associates records through `festivalId`. The source does not yet show how `xmas-2027` receives a distinct event/occurrence association while reusing existing collections.
2. **Christmas item types:** Current release validation accepts only `KRATHONG` and `LANTERN`, and its customization allowlist has Loy-specific fields. Christmas ornaments/fireworks cannot be submitted through the current contract as specified without an additive, validated event-presentation contract.

The proposed direction is to keep the existing `festivals`, `releases`, `reactions`, and `audit_logs` collections and existing identity/ownership/moderation flows; add no parallel wish/log subsystem; and resolve the two contracts above within those existing models/routes before Phase 2. This report does not authorize or implement those changes.

## 2. Status definitions and review limits

- **PASS** — source directly supports the criterion at the reviewed layer. It does not claim browser/runtime acceptance unless stated.
- **FAIL** — a concrete contradiction was observed in the reviewed source or an explicitly identified reported result is repeated as reported.
- **BLOCKED** — source is insufficient to establish the full criterion, or required dynamic/database evidence was not collected.
- **NOT IMPLEMENTED** — the required Christmas feature is absent from the current source.

This was a source-only review. No test suites, browser sessions, public URL, service, or database were accessed in this turn. Existing tests and prior UAT notes were not treated as freshly executed evidence. This snapshot covers the 19 v1.0 criteria and predates the nine architecture criteria added in baseline v1.1. In particular, current production `activeEventId`, operational status, stored records, deployed source, and public routing remain **NOT VERIFIED** by this report.

### Source foundations already present

These are **PASS at source-inspection level only**; they do not imply browser, database, or deployed-runtime acceptance.

| Capability | Status | Evidence |
|---|---|---|
| Active Event registry and persistence on the existing festival configuration | PASS | `backend/src/services/eventPageService.js:3-12,38-42,63-103` |
| No-store Active Event API and inactive-event gate | PASS | `backend/src/server.js:31-39`; `backend/src/routes/publicRoutes.js:66-84` |
| Separate Admin publication state and management selection | PASS | `frontend/src/main.js:318,3085-3112`; `backend/src/routes/adminRoutes.js:256-285` |
| Reuse of existing event audit log flow | PASS | `backend/src/routes/adminRoutes.js:124-196,267-285` |
| Xmas placeholder avoids loading the Loy module/API path | PASS | `frontend/src/main.js:663-702,718-731`; `frontend/index.html:673-680` |
| Existing Loy Canvas, priority behavior, mobile object cap, safe area, and reduced-motion foundations | PASS | `frontend/src/main.js:1334-1339,2699-2727`; `frontend/src/styles.css:17-20,343-397,555-561` |

## 3. Acceptance comparison

| ID | Status | Source evidence and finding |
|---|---|---|
| EVT-01 | BLOCKED | `frontend/src/main.js:703-761` resolves `/api/events/active`, keeps a neutral loading/error state, and maps `xmas-2027` to the placeholder. `backend/src/server.js:31-39` sets `Cache-Control: no-store` for JSON; `backend/src/routes/publicRoutes.js:66-83` serves the resolver before event-gated routes. Browser evidence is required to establish no flash, reload behavior, and public URL behavior. |
| EVT-02 | BLOCKED | `backend/src/routes/publicRoutes.js:76-84` returns `409 EVENT_MODULE_INACTIVE` unless Loy Krathong is active. `frontend/src/main.js:718-731` switches to Xmas without loading the Loy module. Browser/network/API isolation was not exercised in this audit. |
| EVT-03 | BLOCKED | Active selection is stored separately as `activeEventId` (`backend/src/services/eventPageService.js:88-103`); the release route checks `festival.status !== 'OPEN'` before submission (`backend/src/routes/publicRoutes.js:281-286`). This establishes the source-level split, but no live status/submission test was run. |
| EVT-04 | NOT IMPLEMENTED | Existing shared collections/contracts are present, but Xmas has no active public APIs or release experience. `backend/src/models/schemas.js:1-5,53-63,112-139` only accepts Loy item types and customization fields; Xmas cannot yet demonstrate reuse of those contracts. |
| EVT-05 | BLOCKED | Existing Loy renderer, artwork, and live flow remain in `frontend/src/main.js` and `frontend/src/assets/templates.js`; Xmas activation clears Loy module state before showing its placeholder (`frontend/src/main.js:635-661,712-722`). No regression suite or runtime comparison was run. |
| EVT-06 | BLOCKED | Event-scoped audit and global publication handling use the existing `audit_logs` path (`backend/src/routes/adminRoutes.js:124-196,267-285`). The supplied baseline reports a historical Dashboard 500. Current source calls `projectAuditLog(log)` with its default `Map` (`backend/src/routes/adminRoutes.js:152-153,306-309`), while `cache.has` is used on that map at lines 118-121; static inspection does not reproduce the reported runtime error or establish Dashboard/browser success. |
| XMS-01 | NOT IMPLEMENTED | Christmas public content is only a text/emoji placeholder (`frontend/index.html:673-680`). No winter scene, tree, ornament experience, or fireworks renderer exists. |
| XMS-02 | NOT IMPLEMENTED | No Xmas template catalog, color/pattern/ribbon controls, or ornament preview exists. Current frontend template/customization UI is for Loy Krathong and lanterns (`frontend/src/main.js:816-835,904-960`; `frontend/src/assets/templates.js:1-5`). |
| XMS-03 | NOT IMPLEMENTED | No tree anchors, overlap/clipping logic, or Xmas fairness rotation exists. Current scene renderer moves Loy krathongs/lanterns (`frontend/src/main.js:2699-2753`). |
| XMS-04 | NOT IMPLEMENTED | A 90-second priority value/behavior exists for the existing Loy item flow (`backend/src/routes/publicRoutes.js:114-117`; `frontend/src/main.js:2711-2727`), but no Christmas ornament priority/highlight path exists. |
| XMS-05 | NOT IMPLEMENTED | Xmas has no selectable ornaments or item detail/reaction/report interaction. Existing Loy Canvas hit-testing opens the existing release detail (`frontend/src/main.js:3257-3280`). |
| XMS-06 | NOT IMPLEMENTED | No 3–5 second wish-firework animation or fireworks presentation exists. |
| XMS-07 | NOT IMPLEMENTED | No fireworks display queue, idle replay, or Christmas wish-card flow exists. The public route blocks Xmas from all festival APIs (`backend/src/routes/publicRoutes.js:76-84`). |
| XMS-08 | NOT IMPLEMENTED | Shared Loy lookup, release, and souvenir flows exist, but there is no Xmas submission/My Wish Code/souvenir integration. The current Xmas placeholder has no activity controls (`frontend/index.html:673-680`). |
| MOB-01 | NOT IMPLEMENTED | Xmas has no creator UI or Canvas to assess for portrait phone, bottom sheet, touch targets, or hit testing. Loy has mobile-specific limits and responsive layout (`frontend/src/main.js:1334-1339`; `frontend/src/styles.css:343-397`) and generic reduced-motion styling (`frontend/src/styles.css:555-561`), but that does not satisfy Christmas mobile acceptance. |
| ART-01 | NOT IMPLEMENTED | Existing Aconnii file is `frontend/src/assets/mascot_cutout.webp`; current page binds it via shared `data-festival-src` references (`frontend/index.html:35-36,111`; loader in `frontend/src/main.js:663-670`). No Xmas-only asset identifier/path is present. |
| ART-02 | NOT IMPLEMENTED | No Xmas placeholder copies/mappings or replacement smoke test exist. The current asset inventory contains only the shared mascot file (`frontend/src/assets/mascot_cutout.webp`). |
| OPS-01 | BLOCKED | Source uses the existing collection registry and has no Christmas-specific collection declaration (`backend/src/db/database.js:1-16`). This supports the no-new-subsystem direction in code; database schema/record diff and cross-event data isolation were not inspected. |
| OPS-02 | BLOCKED | This audit made no database or runtime changes, but it did not inspect current database counts, test fixtures, or settings. Current cleanup/restoration and record preservation cannot be confirmed from source alone. |

## 4. Requested implementation constraints — source findings

### 4.1 Aconnii placeholder with replaceable Christmas path

**Status: NOT IMPLEMENTED.** The only mascot asset is the shared Loy file `frontend/src/assets/mascot_cutout.webp`. The current Loy loader attaches `data-festival-src` assets when that module loads, and module cleanup removes those `src` attributes (`frontend/src/main.js:635-670`). There is no isolated Christmas mapping.

**Proposed Phase 2 asset slots (proposal only; no files created):**

| Stable slot | Suggested path | Initial placeholder source |
|---|---|---|
| Welcome | `frontend/src/assets/events/xmas-2027/mascot/welcome.webp` | Copy of existing `frontend/src/assets/mascot_cutout.webp` |
| Ornament | `frontend/src/assets/events/xmas-2027/mascot/ornament.webp` | Copy of existing `frontend/src/assets/mascot_cutout.webp` |
| Souvenir | `frontend/src/assets/events/xmas-2027/mascot/souvenir.webp` | Copy of existing `frontend/src/assets/mascot_cutout.webp` |

Use the Xmas-specific files/mapping from the Xmas renderer only. Replacing one of these files later should affect only its Xmas slot; keep the original Loy file untouched. Mark these entries `PLACEHOLDER — replace later` in the implementation asset inventory, not in public UI copy.

### 4.2 Reuse backend/database/wish/log systems

**Status: PARTIAL foundation; Christmas data path NOT IMPLEMENTED.** The canonical config lookup uses `festivals` (`backend/src/services/eventPageService.js:38-42`); shared persistence includes existing `releases`, `reactions`, and `audit_logs` collections (`backend/src/db/database.js:1-16`). No Xmas-specific collection was found in the reviewed registry. Active-event changes are written through the existing audit path (`backend/src/routes/adminRoutes.js:267-285`).

However, `activeEventId` is currently saved on the canonical Loy Krathong festival document (`backend/src/services/eventPageService.js:38-42,88-103`), and public release APIs select the existing festival then reject requests while another module is active (`backend/src/routes/publicRoutes.js:76-86`). Releases carry a `festivalId` association, but the current code does not define an Xmas occurrence record or resolve releases against one. Reusing the same Loy `festivalId` for Xmas would not meet the baseline's event/year isolation requirement.

**Proposed minimal direction before Phase 2:** reuse the existing `festivals` and `releases` collections, with an explicit stable Xmas occurrence/festival association resolved from the active event. Keep guest identity, ownership, reactions, moderation, reporting, lookup, and audit on the existing services. Do not add a parallel wishes collection, event-specific log collection, or new user system. Confirm whether an additional festival document in the existing `festivals` collection is the intended representation before changing the public API path.

### 4.3 Release-type/schema mismatch

**Status: BLOCKED pending contract decision.** `backend/src/models/schemas.js:1,53-63` restricts release `type` to `KRATHONG`/`LANTERN`; `schemas.js:112-139` whitelists only current Loy customization properties. The current UI and renderer use these fields (`frontend/src/main.js:816-835,2664-2671`). Christmas ornaments and fireworks are not represented by this release contract.

**Proposed minimal direction before Phase 2:** preserve existing release/wish records and add only an optional, validated event-presentation payload to the existing release contract if required (for example, Xmas item presentation kind and allowed ornament/firework choices). Do not create another wish collection. Define the event association and validation rules first; then add focused regression coverage while ensuring existing Loy payloads continue to validate unchanged. This is a recommendation for review, not an implementation in this audit.

### 4.4 Renderer boundary and Loy Krathong preservation

**Status: PARTIAL.** Public selection dispatches to a distinct `view-xmas` section, while the existing Loy renderer is started only through `loadLoyKrathongModule` (`frontend/src/main.js:663-702,718-731`; `frontend/index.html:673-680`). This protects the placeholder from loading Loy data/canvas by design. However, there is no Xmas renderer/module yet; event state and shared navigation remain in the single `frontend/src/main.js` application.

**Proposed minimal direction:** add an Xmas-only renderer/module and its lifecycle hooks while leaving existing Loy functions and assets in place. Avoid broad renderer refactoring. Run the existing Loy regression suite and mobile/desktop browser checks when implementation is separately authorized.

### 4.5 Mobile-first

**Status for Xmas: NOT IMPLEMENTED.** The placeholder currently provides only centered copy and an Admin button. No portrait layout, action dock, ornament bottom sheet, preview, touch hit areas, DPR scaling, or Christmas reduced-motion/performance behavior is present (`frontend/index.html:673-680`).

The Loy interface has some reusable mobile foundations: safe-area padding (`frontend/src/styles.css:17-20`), minimum-size controls and responsive navigation (`styles.css:64-81`), a compact creator preview (`styles.css:375-397`), reduced-motion CSS (`styles.css:555-561`), and separate mobile object limits (`frontend/src/main.js:1334-1339`). These are evidence about Loy only; verify reuse against Xmas design rather than assuming acceptance.

## 5. Conflicts and recommendations before implementation

| Conflict / gap | Why it matters | Recommendation for review |
|---|---|---|
| The baseline requires records separated by event/occurrence, while current `activeEventId` is only a selector on the canonical Loy config and public APIs currently support only Loy operations. | Using the same `festivalId` can mix Christmas submissions with Loy records and quotas. | Decide how a Christmas occurrence is represented using the existing `festivals`/`releases` collections before opening Xmas write APIs. Avoid a new collection. |
| Christmas has ornament/firework concepts, but release `type` and customization validation accept only Loy item types/fields. | Xmas cannot safely submit its intended presentation through current validation. | Agree an additive, allowlisted event-presentation payload on the existing release path; keep legacy records and payload validation unchanged. |
| Baseline prefers independent festival renderers; current source has a separate Xmas placeholder view but a shared `main.js` and no Xmas renderer. | Implementing Xmas inside Loy's existing renderer risks cross-event conditionals and regressions. | Add one isolated Xmas renderer/lifecycle boundary in Phase 2; leave Loy renderer stable. No broad refactor is required. |
| Baseline requires replaceable Xmas Aconnii placeholders; only the shared Loy asset exists. | Reusing its path would let later Christmas art replacement affect Loy. | Copy/reference the existing image into stable Xmas-only asset slots and wire only Xmas components to those slots. |

These are design/contract decisions to settle before Phase 2. They do not require restructuring during this documentation audit.

## 6. Relevant source and document inventory

### Backend

- `backend/src/services/eventPageService.js` — event catalog, active-event mapping, canonical festival config lookup, and selection persistence.
- `backend/src/routes/publicRoutes.js` — public resolver, inactive-event gate, current festival APIs and release submission gate.
- `backend/src/routes/adminRoutes.js` — Admin authentication boundary, global active-event update, audit projection, and Dashboard recent-log projection.
- `backend/src/models/schemas.js` — current release type and customization validation.
- `backend/src/db/database.js` — current Mongo collection registry and persistence operations.
- `backend/src/server.js` — JSON cache headers and Admin-before-public API dispatch.
- `backend/src/db/seed.js` — existing festival and template defaults.

### Frontend and assets

- `frontend/index.html` — current Loy application views, Admin event selector/placeholders, and Xmas public placeholder.
- `frontend/src/main.js` — Active Event resolver/lifecycle, Admin event state, Loy public flows, Canvas rendering, and mobile item caps.
- `frontend/src/styles.css` — existing responsive Loy styles, safe-area use, and reduced-motion CSS.
- `frontend/src/assets/templates.js` — existing Loy krathong/lantern art renderer and avatar metadata.
- `frontend/src/assets/mascot_cutout.webp` — current shared Aconnii mascot file; no Xmas copy/mapping exists.
- `frontend/src/assets/festival_bg.jpg`, `frontend/src/assets/aconnect-logo.png`, `frontend/src/assets/audio/loykrathong-bgm.mp3` — existing shared/current-event assets; not evidence of Xmas asset slots.

### Existing plans and relevant test files (not run in this audit)

- `docs/superpowers/plans/2026-12-01-event-platform-public.md`
- `docs/superpowers/plans/2026-12-01-event-platform-admin.md`
- `docs/superpowers/plans/2026-12-01-event-platform-audit-context.md`
- `tests/active_event_service_test.js`
- `tests/active_event_public_route_test.js`
- `tests/active_event_admin_route_test.js`
- `tests/event_page_selection_test.js`
- `tests/event_page_public_route_test.js`
- `tests/event_page_admin_route_test.js`
- `tests/event_admin_route_browser_test.py`
- `tests/event_page_switch_browser_test.py`
- `tests/event_resolver_lifecycle_browser_test.py`
- `tests/admin_audit_event_context_test.js`
- `tests/admin_dashboard_audit_projection_test.js`
- `tests/homepage_responsive_browser_test.js`
- `tests/creator_responsive_browser_test.py`

## 7. Verification record and scope boundary

- Read the current baseline, project instructions, project scope/environment notes, implementation plans, and relevant backend/frontend source files listed above.
- Compared the current source to all 19 criteria in the v1.0 baseline acceptance table.
- Did not run tests or browsers, access the active service/database, inspect production routing, or modify source/assets/data.
- This audit report is an evidence snapshot; [ACONNECT_EVENT_REFERENCE_V1.md](ACONNECT_EVENT_REFERENCE_V1.md) is the single current Architecture & Acceptance Baseline. No commit/push was performed; this workspace is not initialized as a Git repository.
