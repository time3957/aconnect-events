# Avatar WebP Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Normalize new avatar uploads into the existing 128px and 256px WebP derivatives at quality 82, and render permitted avatars in My Wishes and Souvenir PNGs without changing privacy or storage contracts.

**Architecture:** Reuse the installed Pillow image processor, private local-file storage, MongoDB asset references and current thumbnail URLs. Keep old files readable; update only new processing outputs and the existing canvas souvenir renderer. Protected avatar URLs remain `private, no-store`.

**Tech Stack:** Python 3, Pillow, Node.js, browser JavaScript Canvas, existing Selenium/Chrome tests.

**Spec:** `docs/superpowers/specs/2026-11-06-avatar-webp-design.md`

## Global Constraints

- Accept JPG, PNG and WebP; validate contents; preserve the 5 MB upload and 4,000,000-pixel limits.
- Crop using existing pan/zoom values, apply EXIF orientation, strip metadata, preserve alpha and do not upscale.
- Store only 128px/256px WebP outputs at quality 82; each output remains at or below 512×512.
- Keep current asset IDs, filenames, API URLs and MongoDB references; do not migrate existing avatars.
- Do not expose personal avatars beyond existing explicit consent, Public visibility and avatar moderation rules.
- Do not add dependencies, change AAMS/Nginx, alter audio/rotation, or restart UAT before tests pass.
- Use only disposable test images and remove only test-owned records/files; never clear existing UAT data.

## Review Focus

- EXIF rotation changes which square is cropped — verify orientation is applied before crop.
- Small, transparent inputs lose detail/alpha or get enlarged — assert dimensions, alpha and no-upscale behavior.
- Malformed/oversized input consumes resources or leaves files — assert rejection and cleanup.
- Projection hides the URL but Souvenir could fetch or embed a personal avatar — test permitted and hidden modes.
- Legacy file references break after new output settings — assert existing 128/256 URLs remain unchanged and readable.

---

### Task 1: Image processing normalization

**Files:**
- Modify: `backend/scripts/image_processor.py`
- Create: `tests/image_processor_test.py`

**Interfaces:** Keep `process_image(input_path, out_128, out_256, offset_x=0.0, offset_y=0.0, zoom=1.0)` and the JSON CLI contract unchanged.

- [ ] Add stdlib `unittest` coverage using generated temporary JPG, PNG and WebP fixtures for valid WebP output, quality setting 82, target dimensions, no-upscale, crop, EXIF orientation/removal, transparency, metadata removal, invalid signature, oversized bytes and pixel-limit rejection.
- [ ] Run `python3 tests/image_processor_test.py`; confirm the new behavior fails before implementation.
- [ ] Set a shared WebP quality constant to 82 and resize each crop to `min(crop_side, target_size)` while preserving the existing 128/256 filenames and LANCZOS resampling.
- [ ] Run the focused Python test and confirm all generated outputs are valid WebP within limits.

### Task 2: Avatar rendering in My Wishes and Souvenir PNG

**Files:**
- Modify: `frontend/src/main.js`
- Modify: `tests/phase4_uat_test.py`

**Interfaces:** Preserve `openSouvenirModal(release)`, `renderSouvenirCanvas(release)`, the 720×900 canvas and PNG download contract.

- [ ] Extend browser regression coverage to assert owner My Wishes shows the projected avatar URL, a permitted Public release draws its avatar into the Souvenir canvas, and the downloaded file remains a valid 720×900 PNG; assert Avatar Only/Anonymous projections do not draw the personal avatar.
- [ ] Add a generated image with distinguishable regions and verify the upload uses the original image plus crop parameters so the server applies the selected crop once; keep the existing browser-cropped preview.
- [ ] Run the focused browser case to confirm the avatar assertion fails with the current renderer.
- [ ] Reuse `AppState.avatarImageCache`; render the circular avatar in My Wishes and Souvenir only when the release projection includes an allowed custom-avatar URL, and ensure PNG export waits for that image to load. Keep fallback artwork and layout otherwise unchanged.
- [ ] Run focused browser checks for 1440px and 390px viewports and verify no repeated image request during canvas animation.

### Task 3: Upload/storage/privacy regressions

**Files:**
- Modify: `tests/api_and_ac_tests.js`
- Modify: `tests/phase3_security_test.js`
- Verify: `tests/avatar_privacy_cache_test.js`

**Interfaces:** Use existing public API routes and test-run-owned fixtures; do not alter production API or MongoDB schemas.

- [ ] Assert API upload records owner/reference metadata only, stores WebP thumbnails in test-owned private storage, removes the temporary original, and cleans partial files on persistence failure.
- [ ] Assert Guest B can fetch Public approved WebP, cannot fetch owner preview, and receives no avatar URL/bytes for Avatar Only, Anonymous or Private; assert hidden/deleted and lookup access remain blocked.
- [ ] Assert existing file references resolve without migration and protected responses keep `private, no-store`.
- [ ] Reconnect/restart the test backend and assert the stored avatar URL remains readable from its persistent file path.
- [ ] Run focused tests. If the Mongo safety preflight rejects existing untagged UAT records, stop without bypassing it; report that boundary and rely only on safe isolated tests.

### Task 4: Acceptance and deployment gate

**Files:**
- No additional source files.

- [ ] Record representative generated JPG/PNG/WebP source sizes and resulting 128/256 WebP sizes and compression percentages.
- [ ] Run focused Python, API, browser and syntax checks; remove only test-owned temporary records/files and verify their IDs are absent.
- [ ] Confirm UAT currently serves the intended application and that the patched source is newer than the active process before considering restart.
- [ ] If all focused tests pass, attempt only `loykrathong-uat.service` restart; if privileges are unavailable, leave UAT activation pending and report `sudo systemctl restart loykrathong-uat.service`.
- [ ] After any authorized restart, verify public UAT upload/visibility/rendering and cache headers; do not claim deployment from local tests alone.
