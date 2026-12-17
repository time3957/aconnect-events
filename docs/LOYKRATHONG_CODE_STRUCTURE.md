# Loy Krathong Code Structure

อัปเดต 17 ธันวาคม 2026

## Before

```text
frontend/platform/main.js
  Platform resolver, navigation, Admin, Guest, realtime
  Loy Krathong artwork metadata and fallback templates
  Loy Krathong name labels
  Loy Krathong renderer and event behavior
frontend/src/loykrathong/templates.js
  Canvas drawing for Krathong, Lantern, and avatars
frontend/src/xmas/
  independent Christmas modules
```

## After

```text
frontend/platform/main.js
  Platform resolver, navigation, Admin, Guest, realtime
  API and lazy loading via loadLoyCode(generation)
frontend/src/loykrathong/
  audio.js     music, chimes and audio controls
  creator.js   creator form, avatar crop, release stage and submission
  scene.js     canvas loop, live objects, focus and rendering
  souvenir.js  PNG drawing, download and share
frontend/src/loykrathong/templates.js
  Canvas drawing for Krathong, Lantern, and avatars
  special display labels and fallback template definitions
frontend/src/xmas/
  independent Christmas modules
```

The resolver loads the four ES modules alongside the existing artwork script when Loy is selected. Each factory receives the shared AppState. The platform checks the event generation before binding controls and stops the canvas loop and music on exit.

## Paths and compatibility

No public URL, asset URL, database, service setting, or active event changed. The existing script path /events/src/loykrathong/templates.js?v=event-resolver-1 remains unchanged. Asset paths retain their existing compatibility links.

## Verification

- JavaScript syntax and static imports PASS.
- Regression PASS 134/134.
- Loy Admin login and authentication guard PASS on isolated Test Server.
- KRATHONG and LANTERN creation, Guest ownership, Wish Code, denial of another Guest deletion, privacy, and realtime PASS on isolated Test Server.
- Christmas Event Resolver and integration tests PASS in the regression suite.
- Fixed-time visual comparison PASS at 1440×900, 1280×720, 1200×800, 1199×800, 1024×768, 768×1024, 390×844, and 360×800.
- Rollback verified on a disposable copy using the script in the backup folder.
- UAT Active Event remains xmas-2027. UAT serves the independent Christmas module, so Loy interaction verification used isolated fixtures.

- Chrome created both release types and opened both souvenir dialogs on the isolated server.
- UAT served all five changed scripts and templates.js byte-for-byte.

Logs, baseline screenshots and rollback script are in backups/loy-modules-20261216-232014/. From the project root run `bash backups/loy-modules-20261216-232014/rollback.sh` to restore the previous main.js and remove the four modules after checksum validation. Earlier template alignment evidence remains in evidence/loy-code-structure/.
