# Homepage UX Redesign — Design

## Intent

Make the festival title and the two creator actions the first things people see, while reducing header and welcome-card height on desktop, tablet, and mobile. Keep the current navy/gold look, Aconnect logo, festival artwork, Aconnii mascot, routes, sound control, and role-based Admin visibility.

## Goals

- At 1200px and wider, fit branding, primary navigation, More, and sound on one header row.
- Below 1200px, show a compact brand/sound/hamburger row; opening the menu expands it in document flow and exposes every existing navigation action.
- Keep the existing navigation button IDs and listeners so route and authorization behavior stay intact.
- Put `คืนแห่งคำอธิษฐาน`, a short welcome line, and the existing Krathong/Lantern creator actions at the top of the Hero.
- Use the requested CTA labels `🌸 เริ่มลอยกระทง` and `🏮 ปล่อยโคมลอย` on the existing Creator buttons.
- Keep the existing Live CTA as a secondary action.
- Move Aconnii below the Hero actions into a short, compact welcome card using the current mascot asset.
- Use the current animated background and existing Canvas code unchanged.
- Keep touch targets, focus states, Escape/outside-click close, reduced-motion behavior, and no horizontal page overflow.

## Non-goals and constraints

- No backend, API, MongoDB, event, privacy, release, Admin, MP3/SoundEngine, or Live Rotation behavior changes.
- No new image generation or replacement of existing artwork/assets.
- No new dependency, database write, service restart, Nginx change, Git initialization, commit, or push.
- Do not submit releases or generate participant records during verification.

## Approaches

1. **Adaptive header (selected):** one compact row at 1200px+, with Home/Krathong/Lantern/Live as primary actions, a More dropdown for My Wishes/Lookup/Admin, and Sound. Below 1200px, use a hamburger that expands the same navigation controls in-flow. This satisfies the desktop density, small-screen access, and no-obscuring requirements while retaining existing button IDs.
2. Keep all navigation items in a horizontal scrolling row at every size. This is the smallest code change, but important mobile destinations remain off-screen and it does not meet the requested hamburger behavior.
3. Keep a two-row header at every size. This avoids overlap, but preserves excessive header height and conflicts with the compact desktop target.

The user approved approach 1. The 1200px breakpoint is the starting point and may be adjusted only if viewport verification shows a fit problem.

## Layout and behavior

- Header remains sticky. The desktop More popup is anchored to its trigger. The small-screen menu expands in-flow so it does not cover Hero content.
- The menu closes after navigation, on Escape, and on outside click. `aria-expanded` and focus visibility track menu state. Audio uses the existing button and SoundEngine listener.
- Existing Admin visibility rules remain authoritative; no second Admin control is introduced.
- At mobile widths, keep the existing sound toggle compact and icon-only while its `aria-label` states whether it will turn sound on or off.
- Hero sequence: title, concise description, two primary Creator buttons, existing Live action as secondary, compact Aconnii welcome, then persisted statistics.
- Aconnii welcome copy: `น้อง Aconnii ยินดีต้อนรับ!` and `เลือกกระทงหรือโคมที่ชอบ เพิ่มรูปและคำอธิษฐาน แล้วส่งความสุขไปด้วยกัน`.
- Desktop keeps the two creator actions side by side. Mobile stacks them vertically with touch-sized controls. Existing background artwork and Home Canvas are unchanged.

## Files and verification

- Modify `frontend/index.html` for the header/menu DOM and Home content order/copy.
- Modify `frontend/src/styles.css` for compact responsive layout and non-obscuring menu states.
- Modify `frontend/src/main.js` only for menu open/close, keyboard/outside-click behavior, and closing after route changes; preserve existing navigation and SoundEngine handlers.
- No schema or API files are in scope.
- Mandatory original backup and rollback script: `/var/www/loykrathong/backups/homepage-ui/20261106-172206/`.
- Before screenshots for 1440×900, 768×1024, and 390×844 are in that backup directory.
- After verification will cover all six requested viewports, menu behavior, destination navigation, sound control, CTA visibility, no overflow/overlap, keyboard controls, and severe console errors without submitting a release.
