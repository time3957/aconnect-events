# Creator UX and Responsive Layout Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task.

**Goal:** Make personalization and the wish clear before release while keeping the single live preview useful across desktop, tablet, and mobile.

**Architecture:** Reorder the existing creator DOM, retain its shared state and Canvas renderer, and use CSS breakpoints for sticky/compact preview behavior. Keep the existing release confirmation and submission handler.

**Tech Stack:** Existing HTML, Tailwind utility classes, CSS, vanilla JavaScript, Selenium/Chrome fixture test.

**Spec:** `docs/superpowers/specs/2026-11-06-creator-ux-responsive-design.md`

## Global Constraints

- Preserve privacy, avatar processing, customization behavior, and submission/idempotency flow.
- Keep nickname, Employee ID, and avatar optional; preserve the currently required wish.
- Do not add dependencies or change backend rules, data, AAMS, Nginx, or UAT configuration.
- Use one existing preview Canvas and CSS rather than scroll handlers.

## Review Focus

- Empty wish must remain empty and fail existing client validation until entered.
- Preview guidance must scroll/focus without opening release confirmation or changing entered values.
- Both CTA buttons must share the existing confirmation and submission path; double clicks produce one request.
- Sticky preview must clear the header, stop at its container, and disable sticky behavior while an input has focus on small screens.
- All requested viewport widths remain free of horizontal overflow.

### Task 1: Responsive Creator browser regression

**Files:** Create `tests/creator_responsive_browser_test.py`; screenshot output under `/tmp/loykrathong-creator-ux/`.

- [ ] Add a local fixture server for the current frontend and API calls required to load the Creator.
- [ ] Assert section order, empty wish, guidance focus, field retention, both types, preview changes, avatar/privacy, final release, and one release request after repeated submit clicks.
- [ ] Measure sticky position and document width at 1440×900, 1280×720, 1024×768, 768×1024, 390×844, and 360×800; capture screenshots.
- [ ] Run the test against current source to observe expected failures.

### Task 2: Creator flow and CTA

**Files:** Modify `frontend/index.html`, `frontend/src/main.js`.

- [ ] Move the existing personal details, avatar, wish, and privacy controls before template selection; set clear step headings and exact helper copy.
- [ ] Make the initial wish empty with a useful placeholder and a non-submitted preview hint; preserve required-wish validation.
- [ ] Change the preview action into a guidance button that scrolls to and focuses nickname; place the final release opener after customization and route both openers to the same confirmation handler.
- [ ] Keep all current IDs for existing controls and preserve input/state values across type/template changes.

### Task 3: Responsive preview and final verification

**Files:** Modify `frontend/index.html`, `frontend/src/styles.css`, `frontend/src/main.js`, and the focused browser test as needed.

- [ ] Add a single compact mobile/tablet preview layout with a toggle that reuses the same Canvas; disable stickiness while an input is focused on small screens.
- [ ] Add CSS sticky behavior for sufficiently wide layouts and a stack below that width, respecting header and parent bounds.
- [ ] Verify reduced-motion scrolling, focus visibility, release validation/double-submit behavior, and the six viewport results.
- [ ] Run the focused existing frontend regressions available without Mongo writes; state that public UAT remains unverified unless the updated frontend is observed there.
