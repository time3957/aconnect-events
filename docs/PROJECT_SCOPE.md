# Project Scope — V1

## Objective and users

Build an interactive 2D online Loy Krathong festival website for an internal company event with approximately 1,000 expected participants. Support desktop and mobile. Participants create and release a Krathong or sky lantern; administrators manage content and moderation in an independent Admin Dashboard.

Canonical URL: `https://aams.asia/loykrathong/` (not yet activated).

## Main participant flow

1. Create and customize a Krathong or sky lantern.
2. Upload a photo/avatar, enter a nickname and wish, and configure privacy.
3. Release the object with an animation.
4. See the successful release immediately highlighted in the shared Live Festival scene with the participant's avatar nearby.
5. View release details, send heart reactions, revisit My Wishes, and create a souvenir image.

## V1 features

- Create and customize Krathongs and sky lanterns.
- Participant avatar upload, nickname, wish message, and privacy settings.
- Animated release and a combined Live Festival scene for both object types.
- Real-time updates and immediate display/highlighting of the participant's own release.
- Keep the participant's own release visible for at least 90 seconds.
- Rotate previous releases using “New First + Fair Rotation.”
- Release details, heart reactions, My Wishes, and souvenir image creation.
- Independent Admin Dashboard and content moderation.
- Responsive mobile and desktop support.

Exact rotation rules, capacity limits, retention, privacy options/defaults, and real-time delivery behavior need definition during development planning.

## Privacy and security

- Keep Loy Krathong data, credentials, storage, runtime, and deployment independent from AAMS.
- Define privacy settings, content validation, access, retention, and moderation behavior before implementation.
- Use a dedicated least-privilege database user; do not put AAMS credentials in this application's configuration.
- Keep secrets out of source control, documentation, logs, and frontend bundles.

## In scope

Only the V1 participant experience, responsive support, and independent Admin Dashboard/moderation described above.

## Out of scope

- Reusing AAMS authentication, models, business logic, or internal APIs.
- AAMS workflows or conventions such as QA scoring, KPI calculations, `seg_`, `grp_`, `itm_`, or AAMS permission structures.
- Unrelated features unless explicitly requested.
- Application implementation, infrastructure changes, deployment, or service operations outside the task's explicit authorization.

## Recommended stack (not confirmed installed)

React + Vite, PixiJS, Node.js + Express, Socket.IO, MongoDB, and Sharp. These remain recommendations pending implementation planning and environment verification.
