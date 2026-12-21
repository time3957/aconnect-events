# Homepage UX Responsive Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve Homepage first-screen clarity and responsive navigation while preserving all existing destinations and controls.

**Architecture:** Keep the existing single-page DOM, button IDs, routes, SoundEngine, Home Canvas, persisted statistics, and assets. Recompose only header and Home markup, add a small menu-state handler in `main.js`, and use responsive CSS for Desktop More and the in-flow Tablet/Mobile hamburger panel.

**Tech Stack:** Existing HTML, CSS, vanilla JavaScript, Node.js, Chrome DevTools Protocol; no new packages.

**Spec:** `docs/superpowers/specs/2026-11-06-homepage-ux-design.md`

## Global Constraints

- Desktop is 1200px and above; Tablet/Mobile is below 1200px unless viewport checks require a small adjustment.
- Preserve exact requested Home CTA labels: `🌸 เริ่มลอยกระทง`, `🏮 ปล่อยโคมลอย`.
- Preserve the secondary Live CTA, existing route IDs/listeners, sound toggle, admin authorization visibility, Aconnect logo, Aconnii asset, and festival background/Canvas.
- No backend, MongoDB, AAMS, Nginx, MP3, Live Rotation, avatar, report, schema, dependency, deployment, service restart, Git, or release data changes.
- Original source backup, before screenshots, checksums, and rollback script are in `/var/www/loykrathong/backups/homepage-ui/20261106-172206/`.

## Review Focus

- At 1200px, the brand, primary links, More, and audio must fit one row; verify 1200px and 1280px.
- Desktop More and the small-screen menu must preserve every existing button and must not duplicate IDs or bypass Admin visibility.
- Mobile menu expansion must stay in document flow and not cover Hero content.
- Navigating to Creator, Live, My Wishes, Lookup, or Admin closes the open menu without changing destination behavior.
- Hero title/actions and Aconnii card must not overlap the Home Canvas or be obscured at short desktop/mobile heights.

---

### Task 1: Header navigation and browser regression coverage

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/main.js`
- Modify: `frontend/src/styles.css`
- Create: `tests/homepage_responsive_browser_test.js`

**Interfaces:**
- Keep current IDs for Home, Krathong, Lantern, Live, My Wishes, Lookup, Admin, and audio buttons.
- Add unique IDs only for hamburger, More, and their menu containers.
- Menu state is DOM-local; no API, storage, or backend contract.

- [x] **Step 1: Add browser checks for current routes and desired layout**

The browser script launches an isolated Chrome profile and attaches through Node's built-in WebSocket/CDP. It performs read-only UI navigation only, does not submit forms or create participant records, and checks all six required viewport sizes, one-row Desktop header, menu state and close behavior, route destinations, sound toggle, focus, and console errors. Capture after screenshots under `/tmp/loykrathong-homepage-after/`.

- [x] **Step 2: Run the browser checks against the untouched UI**

Expected RED: the current header has no hamburger/More and the current Home welcome banner precedes the title.

- [x] **Step 3: Implement the adaptive header**

Use a compact one-row layout at 1200px+ with Home/Krathong/Lantern/Live, More for My Wishes/Lookup/Admin, and the existing sound button. Below 1200px, show brand/sound/hamburger; opening it displays all existing navigation buttons in-flow. Add `aria-expanded`, keyboard focus, Escape, outside click, and close-after-navigation behavior. Reuse current navigation controls and authorization behavior.

- [x] **Step 4: Run the header checks**

Expected GREEN: destinations work once each; no duplicate IDs; desktop More and mobile menu open/close correctly; audio can be toggled and restored; no page overflow or severe console errors.

### Task 2: Hero and Aconnii arrangement

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/src/styles.css`
- Test: `tests/homepage_responsive_browser_test.js`

**Interfaces:**
- Preserve `home-hero-canvas`, the current festival background asset, statistics IDs, and CTA IDs.
- Existing CTA handlers remain the only Creator/Live navigation implementations.

- [x] **Step 1: Add/enable browser assertions for Hero order and visibility**

Check that the title and two primary actions fit the initial viewport, with the Aconnii welcome card after the CTAs, and that mobile stacks the buttons with comfortable touch targets.

- [x] **Step 2: Implement compact Hero content**

Move Aconnii below the Hero actions; use the supplied copy and current mascot asset. Keep title/description readable, reduce top padding, retain the Live CTA as secondary, and keep persisted stats after the welcome card. Do not change Canvas code or statistics sources.

- [x] **Step 3: Run the full browser check at 1440×900, 1280×720, 1024×768, 768×1024, 390×844, and 360×800**

Expected GREEN: CTA visibility, no overlap/horizontal page overflow, navigation and sound behavior preserved, keyboard/Escape/outside-click behavior passes, and no severe browser console errors.

### Task 3: Backup, UAT, and post-change evidence

**Files:**
- Update: `backups/homepage-ui/20261106-172206/manifest.txt`
- Screenshots: `backups/homepage-ui/20261106-172206/screenshots/` and `/tmp/loykrathong-homepage-after/`

- [x] **Step 1: Verify the final rollback script still passes `bash -n` and the original backups remain unchanged**
- [x] **Step 2: Confirm public UAT serves the updated frontend and new resources without restart**
- [x] **Step 3: Record after screenshot paths, viewport results, and any exact limitation in the backup manifest**

No release submissions, backend restart, deploy action, or Git operation is part of this plan.
