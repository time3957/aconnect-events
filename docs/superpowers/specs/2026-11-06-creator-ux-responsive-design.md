# Creator UX and Responsive Layout — Design

## Intent

Make personal details and the required wish easy to discover before template work, while keeping the existing live Canvas preview visible during creation on desktop, tablet, and mobile.

## Scope and constraints

- Reorder the shared Krathong/Lantern form to Personalize → Template → Customize → Review and Release.
- Keep the existing single Canvas, customization state, avatar upload/crop, privacy options, and release/idempotency handlers.
- Nickname, Employee ID, and avatar remain optional. The current contract requires a wish, so show it empty with guidance instead of pre-submitting example text.
- Do not change backend rules, schemas, storage, or unrelated features.

## Approach

Use the existing page and Canvas with semantic section wrappers and responsive CSS. On wide screens the preview is sticky in a two-column layout; on smaller screens it becomes a compact sticky card with a user-controlled expanded view. The existing preview action becomes a guidance button that scrolls to personalization, while one final action at the end opens the current release confirmation. This reuses the existing renderer and canonical submission path without duplicating Canvas or release logic.

## Verification

Use a local API fixture only for frontend behavior, with Chrome at the six requested viewports. Verify both creator types, Canvas inputs, avatar/privacy preview, guidance and final actions, value retention, no duplicate release calls, sticky geometry, keyboard focus behavior, and horizontal overflow. Public UAT status is reported separately.
