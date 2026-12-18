# Aconnect Event Management Platform — System Reference & Acceptance Baseline

[มาตรฐานสื่อกิจกรรม การคืนค่า และรายการตรวจรับ](EVENT_ASSET_POLICY.md)


| Field | Value |
|---|---|
| Document version | 1.1 — Architecture & Acceptance Baseline |
| Date | 1 December 2026 |
| Status | Approved architecture and acceptance direction; not an assertion that all features are implemented |
| Scope | Shared event platform and Christmas & New Year 2027; Songkran is a future concept only |
| Implementation principle | Reuse Existing System · Mobile First · Minimal Changes · No Unnecessary Refactoring |
| Revision | 1.1 adds the Event Architecture Contract and architecture acceptance criteria |

## Purpose and review method

This document is a stable comparison baseline for AI developers, reviewers, and UAT. For each criterion, report **PASS**, **FAIL**, **BLOCKED**, or **NOT IMPLEMENTED**, and attach evidence such as the file/function, test results, or browser/API evidence. Do not call a proposed feature implemented without inspecting the running code and testing it.

This is the single normative Architecture & Acceptance Baseline for future event development. The [source audit report](ACONNECT_EVENT_PLATFORM_SOURCE_AUDIT.md) is an evidence snapshot against the original v1.0 criteria; it does not replace or amend this baseline.

## Event Architecture Contract

### Contract principle: Shared Core, Independent Event Experience

Each event owns its experience. Events share platform capabilities and data services where the existing contracts fit, while each event controls its own presentation and gameplay. Shared backend infrastructure does not require a shared renderer or identical participant journey.

### 1. Independent Event Modules

- Each event MUST have an independently identifiable frontend module/renderer and own its UI, Canvas (if used), animation, assets, and gameplay.
- Event modules MUST be able to choose their own visual presentation, interaction model, and customization flow. Loy Krathong's Floating Objects flow is not a required template for other events.
- An event MUST load only its own event-specific assets, renderer, and activity data when active. Switching events MUST stop or dispose the previous event's timers, animation frames, subscriptions, and event-specific state without stopping shared platform services.
- A change to one event's renderer, styles, or assets MUST NOT change another event's experience or source assets. Keep shared behavior in explicit shared services/components; do not put festival-specific branches into one monolithic renderer.
- An event may use DOM, Canvas, or another already-approved frontend technique appropriate to its experience. Canvas is not mandatory when the event does not need it.

### 2. Shared Backend and Database

- Reuse the existing Release/Wish, Templates, Avatar, Guest Identity, Ownership, Reaction, Moderation, Audit Log, and Admin contracts wherever they meet the event's needs.
- Persist event activity against a stable **Event ID** and **event occurrence/edition** (for example, `xmas-2027`) so one event or year cannot mix with another. Use the actual IDs, schemas, and model mechanisms found in source; do not infer them from display names.
- Event-specific data fields or business logic MAY be added when needed by a distinct gameplay experience. Keep them scoped to that event, validate them at the existing contract boundary, and document why the shared contract cannot express them.
- Do not create a duplicate central user/guest, ownership, wish, reaction, moderation, audit, template, or Admin subsystem when an existing shared contract can serve the purpose. A separate event-specific data collection requires an evidenced data-model need and explicit design approval.
- Event selection and participation status are separate state. Selecting an event for display MUST NOT silently change whether that event accepts submissions.

### 3. Central Admin Panel

- The existing Admin Panel is the central event operations surface. It MUST support selecting the Active Event independently of the event currently selected for Admin management.
- From the shared Admin Panel, authorized Admins MUST be able to manage event-scoped Templates, preset wishes/content where supported, participant submissions, Moderation, and event-filtered Audit Logs using shared authorization and existing services wherever possible.
- Adding an event MUST NOT require a new Admin application or a parallel authentication system. Event-specific controls may be rendered within the shared Admin shell when the event needs them.
- Admin actions and Audit Log views MUST preserve Event ID context. Global platform actions remain distinguishable from event-specific and legacy unclassified records.

### 4. Example gameplay models and extensibility

These examples illustrate independent experiences; they do not limit future event designs:

| Event | Example gameplay model |
|---|---|
| Loy Krathong | Floating Objects |
| Christmas & New Year 2027 | Ornament Placement + Wish Fireworks |
| Songkran | Avatar Customization + Automatic Water Splash |

A future event MAY use another gameplay model. Implement only the event module and event-specific data/logic required for that experience; keep shared platform services reusable and avoid broad refactors to existing event modules.

### 5. Christmas assets and Aconnii replacement contract

- Christmas MAY initially use existing Aconnii artwork as a placeholder.
- Every Christmas use MUST have a stable Christmas-specific Asset Slot/path, such as `events/xmas-2027/mascot/welcome`, `events/xmas-2027/mascot/ornament`, or `events/xmas-2027/mascot/souvenir`. Final paths MUST follow the repository's actual asset conventions.
- Christmas components MUST resolve those Christmas-specific slots. They MUST NOT hard-code the Loy Krathong source asset path in a way that couples future replacements to Loy Krathong.
- If a distinct target file is required, copy the existing image into a Christmas-specific path and preserve the original Loy Krathong file. Replacing the Christmas target asset MUST update only the intended Christmas slot, without business-logic or schema changes (cache/version handling may be needed).
- Track placeholders in the developer asset inventory as `PLACEHOLDER — replace later`; do not present them as finished art in public UI.

## Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 December 2026 | Initial concept and acceptance baseline |
| 1.1 | 1 December 2026 | Added Shared Core / Independent Event Experience contract, Admin responsibilities, extensible gameplay examples, and architecture acceptance criteria |

## 1. Product vision and boundaries

One website serves different seasonal experiences while sharing the existing Loy Krathong backend, MongoDB, Admin Panel, identity and ownership, releases and wishes, templates, avatars, moderation, reactions, rotation, My Wish Code, souvenir generation, and auditing where existing contracts permit. A festival can look and behave completely differently in the browser.

- Public entry URL: `https://aams.asia/events`. Keep the public URL at `/events`; do not redirect to festival-specific public URLs.
- Admin controls the current active event. Only one event renderer is active on the public entry at a time.
- The client resolves `activeEventId` from authoritative settings. Avoid a flash of the wrong festival on initial load, refresh, loading, failure/retry, or switching.
- Do not load another event's private/activity content or Canvas while that event is inactive. Preserve tested API isolation and cache semantics.
- Event selection for display is distinct from participation status. `CLOSED` means do not accept new submissions, even when that event is the active public page.
- Separate data by event and, where applicable, event occurrence/year so successive years do not merge submissions. Reuse actual ID and model mechanisms already in source; do not invent a parallel event system.
- Prefer an independent frontend module/renderer per event over a giant renderer with festival-specific conditionals. Event UI is not required to have two zones; Christmas does so by its own design.

### 1.1 Festival catalog

| Event | Role | Frontend interaction | Status in this document |
|---|---|---|---|
| Loy Krathong Online | Legacy / existing event | Floating krathongs and sky lanterns | Existing app; preserve behavior |
| Christmas & New Year 2027 (`xmas-2027`) | Current design target | Christmas ornaments and wish fireworks | Specification for implementation |
| Songkran Festival | Future extension example | Dress-up avatar, automatic water play, “ปะแป้ง” reaction | Concept only; outside Xmas implementation scope |

The event IDs above are descriptive; `xmas-2027` is observed in UAT. Do not assume a specific Loy Krathong ID or new Songkran ID without reading the code/database.

## 2. Shared core — same data processing, different experiences

Reuse by default:

1. Existing MongoDB database, main schemas/collections, APIs, release/wish persistence, template catalog, and configuration.
2. Guest Cookie identity and backend-verified ownership. My Wish Code is lookup-only; it is not a security credential or permission to delete.
3. Avatar handling, owner preview, moderation, reporting, reaction controls, and existing rate limits.
4. Fair Rotation and new-submission Live Priority (90 seconds) where the event uses visible submissions.
5. Souvenir card export flow, adapting artwork and copy for the specific event.
6. Admin authentication, event management, event-filtered audit logs, and operational controls.

**Data contract:** Do not create independent wishes, activity/audit log, reaction, or user/guest systems for Christmas. Use existing contracts and event association. Event-specific appearance/settings may use an optional structured payload only when needed and only after verifying the real schema and validation. Never assume all ornament types share identical customization attributes.

A shared database model does not require every festival to use the same canvas, input controls, animation, positions, or screen structure. The visible renderer owns those behaviors.

## 3. Public Christmas concept

**Title:** Tree & Sky — Christmas Wishes 2027  
**Visual:** Cozy Christmas / Winter Wonderland; snowy nighttime village, large glowing Christmas tree, winter sky, soft falling snow, subtle fairy lights, red/green/gold with cool blue night highlights.

Two experiences share the scene:

### 3.1 Christmas Tree — ornament creator

**User journey:** Enter the event → choose decorate tree → select ornament template → customize available properties → preview → nickname/wish (existing flow) → submit → ornament highlighted on the tree → receive My Wish Code and souvenir card where supported.

**Candidate ornament templates (target catalog):**

1. Christmas bauble
2. Jingle bell
3. Gingerbread figure
4. Christmas stocking
5. Gift box
6. Aconnii Santa mascot special ornament

**Customization, intentionally small and mobile friendly:**

- Ornament shape/template.
- Primary color (proposed palette: red, green, gold, silver, blue, pink; only where appropriate to the template).
- Pattern (plain, star, snowflake, stripe, dots; applicable template subsets).
- Ribbon/bow (color or none; applicable template subsets).
- Optional existing Avatar, nickname, and wish/preset-wish content.
- Do not add user-controlled particles or multiple complex effects in V1. Highlight and sparkle are system behaviors.

**On-tree display:**

- Display a subset, not all historical records at once. Use Fair Rotation to avoid overcrowding.
- Place each visible ornament at an available predefined tree anchor (randomized at the display layer); avoid harmful overlap, edge clipping, and impossible touch areas.
- Rotating an ornament can free its display anchor. In V1, an ornament is not promised a permanent physical location across view reloads or rotation; there is no need to write a permanent x/y coordinate to DB.
- Conspicuously highlight new submissions using the inherited 90-second Live Priority contract; do not invent a separate backend priority clock.
- Tap/click an ornament to open the existing record detail/owner/wish/reaction interface adapted to Christmas.
- My Wish Code retrieves the recorded item but does not grant ownership or deletion rights.
- Indicative display density goals, not hard quotas: approximately 12–20 visible ornaments on portrait phones; approximately 30–50 on desktop if spacing permits. Actual count depends on viewport and touch targets. Confirm through device/browser testing.

### 3.2 New Year — Wish Fireworks

**User journey:** Select wish fireworks → choose a simple fireworks color/style → enter wish (existing message flow) → submit → short firework animation → receipt / My Wish Code / souvenir where supported.

- Each firework animation lasts roughly 3–5 seconds (design target; tune for performance and accessibility).
- Do not render long wishes in the sky; they would overlap and clutter the scene.
- During the visual effect, a small nickname/avatar label may appear unobtrusively.
- The actual wish remains stored in the normal release/wish record and can be viewed in a card/detail/history, respecting existing policies.
- Use existing fairness rotation to replay prior approved fireworks when idle. Handle submission bursts with a display queue so animations do not excessively overlap.
- This is an ephemeral visual effect, not a permanently floating object or permanent sky marker.
- Do not require a second bespoke backend “fireworks messages” collection.

### 3.3 Reactions and participant interaction

- Christmas keeps the original heart/reaction behavior unless an event-level presentation change is specifically approved.
- Each item/card uses the existing reporting/moderation rules.
- Event `CLOSED` prevents submissions, but public view and allowed lookup behavior should follow existing Festival policy.

### 3.4 Aconnii art and replaceable placeholders — explicit requirement

Aconnii is the company's chibi headset-wearing mascot. In Xmas, the art direction includes a round, cute 2D Aconnii Santa (headset, microphone, recognizable face, brand mark, Santa hat/outfit) for appropriate areas such as a decorative ornament, welcome illustration, or souvenir stamp.

For now, all other Aconnii assets may reuse existing old image files as placeholders. Treat each placeholder as a logically new, Xmas-specific asset slot that will later be overwritten by a new image without changing business logic.

**Implementation rules:**

- Define stable Xmas-specific asset identifiers/paths, for example `xmas/mascot/welcome`, `xmas/mascot/ornament`, and `xmas/mascot/card`, initially mapping to copies/references of existing images. These are proposed examples; follow actual repository asset conventions.
- Do not hard-code the old Loy mascot filename in Christmas rendering components if that would cause a later replacement to also change Loy Krathong.
- Where copying existing assets is required, create a distinct Xmas-target file and point the Xmas frontend to it. A future replacement should only replace that Xmas file/asset mapping; preserve Loy originals.
- Keep aspect ratio, transparencies/alpha, safe rendering dimensions, and responsive layout. Avoid redesigning or regenerating unrelated mascot art during this phase.
- Do not describe placeholder images as finalized new design. Label them `PLACEHOLDER — replace later` in the developer asset inventory, not as intrusive public UI text.
- **Replacement acceptance:** Replacing the target Xmas image file (and handling cache/versioning as needed) updates only the intended Xmas view, with no code change, schema change, or effect on Loy art.

**Asset inventory to maintain during implementation (fill actual paths from source):**

| Slot | Current file | Planned replacement | Usage | Placeholder? |
|---|---|---|---|---|
| Xmas mascot welcome | TBD from code | New Xmas artwork | Greeting / page | Yes initially |
| Xmas mascot ornament | TBD from code | New ornament-ready artwork | Tree | Yes initially |
| Xmas mascot souvenir | TBD from code | New souvenir-ready artwork | Card | Yes initially |
| Xmas other Aconnii placements | TBD from code | New event-specific artwork | As discovered | Yes initially |

## 4. Mobile-first browser experience

- One responsive web app; portrait smartphone is the primary reference. It must work without forced landscape, including in mobile in-app browsers.
- **Phone:** large readable tree in the main frame, limited ornament density, primary actions near bottom, accessible touch targets (approximately 44–48 CSS px), bottom sheet for ornament creator, live preview reasonably visible, minimal typing.
- **Desktop:** wider winter village/sky view and optional side panel for customization, with equivalent core functionality.
- Canvas handles DPR and responsive scaling without distortion. Hit testing must match visible tree anchors on touch and mouse.
- Respect safe areas, reduced-motion preferences, battery/performance considerations, and scaling for smaller devices. Constrain snow particles, simultaneous fireworks, images, and active ornaments.
- Desired tap flow: enter → pick activity → customize → wish → send → clear result and find-my-item/receipt.

## 5. Admin and event operation

- Admin selects the active festival using the existing global settings contract and `activeEventId`; the frontend reflects the authoritative selected event.
- Keep festival participation status independent from selection (for example, `xmas-2027` selected while `CLOSED`). Do not silently open it in production.
- Maintain event isolation in public APIs and Admin audit filtering (Global / event / legacy unclassified / All as already tested).
- Christmas should reuse existing moderation tools, not create a parallel admin application.
- Support future event instances/years in the architecture, but do not build an unrequested full event builder in Phase 2.

## 6. Phase boundaries and reported UAT baseline

Phase 1 is reported **PARTIAL** as of 1 December 2026. The following are user-provided UAT reports, not fresh independent verification by this document.

**PASS reported:**

- Migration had `activeEventId=xmas-2027`; `selectedLandingPage=xmas`; status `CLOSED`.
- Auth protected settings and logs.
- Xmas ↔ Loy switching and 3-client state reads.
- `Cache-Control: no-store`.
- Inactive event API returns `409 EVENT_MODULE_INACTIVE`.
- Audit scopes.
- 13 templates and avatar owner preview.
- Restoration/cleanup with 58 existing releases preserved.
- 14 local regression tests.

**FAIL reported:**

- Admin Dashboard 500 with `cache.has is not a function` around `backend/src/routes/adminRoutes.js` `recentLogs.map(projectAuditLog)` (reported line 309). Check the actual file before diagnosing or fixing.

**BLOCKED reported:**

- Successful Creator release flow while festival is `CLOSED`.
- Actual Browser/DOM/Canvas behavior and reload/multi-session checks. HTTP 200 alone does not prove browser rendering correctness.

### Phase 1 closure gate

- Dashboard returns 200 without runtime error.
- Controlled creator workflow completes successful create/read/ownership/cleanup with festival state restored.
- Real-browser mobile/desktop event switching, isolation, and rendering are verified.
- Relevant regression tests pass; no real releases are touched.
- Active event is back to `xmas-2027`, participation is `CLOSED`, and baseline release count is preserved, subject to independent verification of current data.

### Phase 2 — Christmas & New Year 2027

Implement the Xmas frontend and Christmas-specific assets/animations while reusing existing backend/database/log workflows. No forced Songkran, full multiplayer, unrelated site refactors, or redesign of Loy Krathong.

### Later phase — future event extensions

Songkran: dress-up avatar (few outfit/accessory/water-tool choices), automatically wandering/water-splashing 2D figures, and existing reactions relabeled as “ปะแป้ง” by event presentation if approved; separate renderer on the same shared platform. Do not implement within Xmas scope.

## 7. Implementation sequence and checks

1. Inspect actual code first: locate current resolver, event records, API, schema, customization/template format, avatar assets, rotation, priority, audit, moderation, and souvenir. Record exact paths and functions in the implementation note.
2. Close Phase 1 defects/blocked tests as a distinct acceptance gate; avoid mixing them with Christmas UI feature work.
3. Add an Xmas-only renderer and assets. Define stable Xmas-only asset slots with current old-image placeholder mappings.
4. Adapt existing template customization/release/wish flows to ornament and fireworks metadata; extend schema only when essential and supported by tests.
5. Implement tree anchor placement + rotation + 90-second highlighting; implement fireworks queue/animation and readable record cards.
6. Validate touch/mobile UX first, then desktop parity, large record counts, limited CPU/memory, and slow network.
7. Produce UAT evidence and an updated asset map; do not mark implementation complete based solely on a concept mockup.

## 8. Architecture and implementation acceptance checklist

All architecture criteria below are **Pending** until supported by the required evidence. A source-level design or placeholder does not establish browser, API, or data-isolation acceptance.

| ID | Criterion | Required evidence | Result |
|---|---|---|---|
| ARCH-01 | Each event has its own identifiable frontend module/renderer and event-owned UI, Canvas where used, animation, assets, and gameplay | Source/module map + event browser evidence | Pending |
| ARCH-02 | Switching events loads only the active event experience and stops the prior event's timers, frames, subscriptions, and event-specific state without stopping shared services | Browser/network + lifecycle tests | Pending |
| ARCH-03 | Each event can use its own interaction and customization flow; no event is forced to use Loy Krathong presentation or steps | Per-event browser review on phone and desktop | Pending |
| ARCH-04 | Existing shared Release/Wish, Templates, Avatar, Guest Identity, Ownership, Reaction, Moderation, Audit Log, and Admin contracts are reused where suitable; no duplicate central subsystem is introduced | Source/schema/API review + integration tests | Pending |
| ARCH-05 | Activity records are associated with a stable Event ID and occurrence/edition; event/year data, ownership, quotas, and views do not mix | Schema/API/DB isolation tests | Pending |
| ARCH-06 | Any event-specific fields or business logic are necessary, scoped to the event, and validated at the existing contract boundary | Source/schema validation + focused tests | Pending |
| ARCH-07 | The shared Admin Panel manages Active Event, event Templates/preset content, participants, Moderation, and event-scoped Audit Logs with existing authorization | Admin API + authenticated browser evidence | Pending |
| ARCH-08 | A new event can be added through the existing Admin shell and shared authentication without a parallel Admin application | Source/auth review + authenticated browser evidence | Pending |
| ARCH-09 | Christmas Aconnii slots use Christmas-specific asset paths; replacing a target image changes only the intended Christmas view and leaves Loy Krathong source assets unchanged | Asset inventory + replacement smoke test | Pending |
| EVT-01 | `/events` resolves selected active event without redirect or wrong-event flash | Browser + code | Pending |
| EVT-02 | Only active event module/API content is served; public isolation intact | API + browser | Pending |
| EVT-03 | Event selection vs open/closed submission policy is preserved | API + UI | Pending |
| EVT-04 | Data/reactions/logging/ownership reuse real existing core | Source + DB tests | Pending |
| EVT-05 | Prior Loy Krathong content/functionality unaffected | Regression | Pending |
| EVT-06 | Audit and Admin context filters correct; Dashboard 500 resolved | API + browser + tests | Pending |
| XMS-01 | Xmas has its own mobile-first winter scene and tree/fireworks experiences | Mobile browser | Pending |
| XMS-02 | Ornament templates + applicable colors/patterns/ribbons + preview work | Browser | Pending |
| XMS-03 | Ornament placements avoid overlap/clipping and rotate fairly | Browser + logic tests | Pending |
| XMS-04 | New ornament Live Priority 90 sec behaves per existing policy | Timed test | Pending |
| XMS-05 | Tapping ornament shows owner/wish/reaction/report as allowed | Browser + API | Pending |
| XMS-06 | Firework animation lasts approximately 3–5 seconds without long sky text | Browser/visual | Pending |
| XMS-07 | Firework queue, idle rotation, and reading saved wishes behave correctly | Browser + API | Pending |
| XMS-08 | Submission, My Wish Code lookup, permission, and souvenir flow preserve shared contract | E2E | Pending |
| MOB-01 | Portrait phone and desktop both usable; touch targets, bottom sheet, Canvas hit areas verified | Real browser | Pending |
| ART-01 | Christmas art slots are independent of Loy asset files | Source + file map | Pending |
| ART-02 | Existing images are valid placeholders, tracked explicitly; replacing Xmas target alone works | Replacement smoke test | Pending |
| OPS-01 | No unintended new DB collections/admin/log subsystem or cross-event records | Schema/DB diff | Pending |
| OPS-02 | Test fixtures removed, settings restored, old records preserved | DB diff | Pending |

**Result terms:** `PASS` is supported by evidence; `FAIL` is an observed defect; `BLOCKED` means proper testing could not run; `NOT IMPLEMENTED` means expected work is not coded. `Pending` is the starting state of this document, not a failure.

## 9. Change control and unresolved questions

- This is an acceptance reference, not an instruction to deploy immediately.
- Change the specification only when a design decision is agreed; log the reason, version, and affected acceptance IDs.
- Final asset filenames, routes/functions, event ID conventions, template metadata schema, and priority implementation must be copied from real source, not inferred from this document.
- Verify whether Christmas can use all six ornament types in V1 or needs a smaller launch set; the target design catalog is six, while actual delivery may be phased with explicit approval.
- Exact fireworks pattern set, Christmas-specific visual layout, preset wish texts, and final mascot artwork remain content/art details to finalize without widening core system scope.

## Short contract

**Shared Core, Independent Event Experience.** Reuse the platform's identity, ownership, release/wish, template, avatar, reaction, moderation, audit, and Admin services where suitable. Keep each event's renderer, assets, interaction, and gameplay independent; associate records with the right event and occurrence. Loy Krathong uses Floating Objects, Christmas uses Ornament Placement + Wish Fireworks, Songkran may use Avatar Customization + Automatic Water Splash, and future events may use other gameplay models. Christmas may use Aconnii placeholders only through replaceable Christmas-specific asset slots that preserve the original Loy Krathong artwork. Design mobile first.
