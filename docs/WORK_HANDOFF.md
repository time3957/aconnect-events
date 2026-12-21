# Work Handoff Summary

Update this page when a task or workday ends. Keep it concise and current so a maintainer can quickly learn what the system does, why recent changes exist, and what needs attention. Replace superseded status instead of appending a daily transcript.

## Current state

- **Date updated:** 2026-12-21
- **Project:** ACONNECT Events with Loy Krathong and Christmas event modules.
- **Source of truth:** This repository. Read [AGENTS.md](../AGENTS.md), [environment notes](ENVIRONMENT.md), [project scope](PROJECT_SCOPE.md), and the relevant [reference documents](reference/).
- **Runtime status:** NOT VERIFIED by this handoff. Check service, database target, routing, and active event before operational work.

## Recent work and decisions

- Added Christmas guest participation and event-season configuration, shared-tree display, scene management, fireworks, wish presets, avatar upload handling, and PNG greeting-card export. See [Christmas progress](../CHRISTMAS_2027_PROGRESS.md), [acceptance matrix](../CHRISTMAS_2027_ACCEPTANCE_MATRIX.md), and [final report](../CHRISTMAS_2027_REPORT.md) for scope and evidence.
- Christmas wish presets can be selected and edited in the message field. `{year}` follows the configured event year. Current preset content is also stored in the festival settings in MongoDB, so verify the target database and current settings before migration or reset.
- The greeting card uses the artwork in `frontend/assets/events/xmas/cards/`. `christmas-village.png` is an ASCII symlink alias for a Thai-named source image because the static server may resolve the encoded Thai path incorrectly.
- Keep documents that provide project instructions, setup context, design rationale, recovery steps, or acceptance evidence in Git. Keep `.env`, uploaded participant data, storage, and transient artifacts out of Git.

## Open checks

- Verify UAT and public HTTPS independently before claiming runtime deployment or acceptance.
- Review environment and infrastructure notes for stale machine-specific facts before using them on a replacement server.
- At task close, replace this section with the latest decisions, additions/removals, errors or bugs, test evidence, and blockers. Remove stale status claims and retain only useful handoff context.
