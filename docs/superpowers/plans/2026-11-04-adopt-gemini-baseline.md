# Adopt Gemini Source as Loy Krathong Baseline — Implementation Plan

> **For agentic workers:** Phase 1 only. Keep the Gemini reference under `docs/Demo/` unchanged.

**Goal:** Adopt the reviewed frontend/backend/tests at project root while preserving existing instructions and runtime configuration.

**Architecture:** Copy only `package.json`, `backend/`, `frontend/`, and `tests/`. Make the existing `.env` usable by the app's start scripts and map its current Mongo/storage variable names without replacing the JSON `DocumentStore`.

**Tech Stack:** Node.js 24, native HTTP server, Vanilla JavaScript, Canvas 2D, Python Pillow; no new dependencies.

**Spec:** `docs/Loy_Krathong_online.md`; execution boundary: approved Phase 1 task attachment.

## Global Constraints

- Do not modify `.env`, MongoDB data, AAMS, Nginx, or running services.
- Do not replace `DocumentStore`; MongoDB integration is Phase 2.
- Keep `/loykrathong/` routing work deferred; do not deploy.
- Do not initialize Git, commit, or push.

## Review Focus

- Runtime config must load the project `.env` while tests can override values before app imports.
- The current `MONGO_URI` and `STORAGE_PATH` names must map to the source config without exposing values.
- Startup and API tests must write only under isolated temporary paths.
- The imported tree must match the reviewed archive and leave `docs/Demo/` unchanged.
- Browser E2E uses a sandbox-only absolute path and is not a valid checkout smoke test.

### Task 1: Adopt and configure the reviewed baseline

**Files:** Copy `package.json`, `backend/`, `frontend/`, and `tests/`; modify root `.gitignore` and `backend/src/config/index.js`.

- [x] Copy only application/runtime/test files into the empty project root.
- [x] Load `.env` in `start`/`dev` scripts using Node's built-in `--env-file`; declare its Node version floor.
- [x] Map `MONGO_URI`, `MONGO_DB_NAME`, and `STORAGE_PATH` in backend config without connecting or writing to MongoDB.
- [x] Ignore `docs/Demo/` and backend JSON/runtime storage paths.
- [x] Run syntax checks, isolated API tests, and localhost smoke checks with temporary DB/storage paths.
- [x] Confirm the source archive/reference and existing `.env` are unchanged; do not run the sandbox-only browser E2E.
