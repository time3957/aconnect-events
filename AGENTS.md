# Loy Krathong Online — Agent Instructions

## Project identity and source of truth

- Project: Loy Krathong Online, an internal company festival website for approximately 1,000 participants.
- Workspace: `/var/www/loykrathong`; target URL: `https://aams.asia/events` (source configured; public routing and deployment are not verified).
- This is an independent application, even when it shares host-level infrastructure with AAMS.
- Read this file and relevant project documentation before work. The active workspace is the source of truth; inspect existing code and callers before changes.
- Make only requested, task-related changes. Preserve established structure and behavior. Do not apply AAMS business rules or conventions such as QA, KPI, `seg_`, `grp_`, `itm_`, or AAMS permission rules.

## Architecture and isolation

**Shared infrastructure, isolated application.** The host, Nginx, MongoDB server, or domain may be shared, but keep Loy Krathong's source/frontend/backend, logical database, credentials, storage, environment, process/logs, Git repository, and deployment/rollback independent.

- Use this project's `.env` as its runtime configuration source; `.env.example` contains placeholders only. Keep secrets out of source control, documentation, frontend bundles, and logs.
- Read AAMS configuration only when necessary and only read-only. Never copy AAMS application secrets. Never modify AAMS files, database, services, or configuration without explicit authorization.
- Use a dedicated least-privilege MongoDB user for Loy Krathong. Any temporary shared credential must be explicitly documented with its scope and must not be used if it cannot access only the intended database. A dedicated user is required before production.
- Do not reuse AAMS authentication, models, business logic, or internal APIs. Do not use mock data as production data.

## Development and verification

- Recommended stack only: React + Vite, PixiJS, Node.js + Express, Socket.IO, MongoDB, and Sharp. Verify installed software and current infrastructure before choosing implementation details.
- Inspect environment, configuration, security, data impact, and rollback options before consequential work. Never assume ports, credentials, services, or deployment paths.
- Run relevant checks for implementation changes and report exact results and limits. Do not claim unverified behavior.
- Record environment facts as `VERIFIED`; label intentions `PLANNED` and unknowns `NOT VERIFIED`. Never record credentials in docs.
- Communicate and summarize in Thai; keep code, identifiers, and technical terms in their original form.

## Operational limits

- Do not commit, push, initialize Git, create databases/users/collections/indexes, install dependencies, deploy, restart services, or modify Nginx unless the task explicitly authorizes that action.
- Never modify permissions outside this workspace. Follow the task's scope and safety boundaries; do not start application development during environment-preparation tasks.
