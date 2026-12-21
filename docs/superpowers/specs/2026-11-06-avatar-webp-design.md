# Avatar WebP Optimization — Design

## Intent and boundaries

Optimize newly uploaded avatars and complete the existing consent-based My Wishes and Souvenir rendering paths while preserving current storage, API references, privacy projection and UI structure. Do not migrate old avatars, add an image size or provider, change privacy semantics, or alter unrelated features.

## Existing behavior

The server validates JPG/PNG/WebP signatures and upload size, then Pillow applies EXIF orientation, crops using the existing pan/zoom values, strips metadata and stores 128px/256px WebP files. Those files are currently encoded at qualities 86 and 88 and small inputs are upscaled. The browser currently sends already-cropped canvas pixels and the same crop parameters, so the server applies the selected crop a second time. MongoDB stores file metadata and an asset reference. My Wishes shows an activity symbol instead of the permitted avatar, and the Souvenir PNG omits the permitted avatar, although the project specification calls for the participant image in both.

## Approaches

1. **Keep existing 128px/256px derivatives (selected):** encode both at quality 82, do not upscale either derivative, preserve their filenames/URLs and enforce the 512px ceiling. Reuse the existing Pillow processor and avatar image cache. This matches V1's existing thumbnail contract and avoids another stored file.
2. Add a 512px derivative alongside the two existing thumbnails. This provides no current caller benefit and increases storage, cleanup paths and regression surface.
3. Replace existing derivatives with a 512px file and resize in browsers. This changes the storage/URL contract and increases Live bandwidth.

## Implementation decisions

- Keep current upload limits, decoded-pixel limit, signature checks, crop inputs, EXIF orientation correction, metadata removal, private file storage and MongoDB references.
- Send the original selected image data URI to the upload API while retaining the cropped WebP preview; apply the chosen crop once, on the server.
- For new uploads only, write 128px and 256px WebP at quality 82, preserve alpha, and cap each output dimension at its corresponding target without upscaling.
- Keep existing releases and their existing WebP files readable without migration.
- Draw an avatar in My Wishes and on the 720×900 Souvenir PNG only when the projected release exposes a custom avatar; wait for that image before Souvenir export. Reuse the existing cache and fallback behavior.
- Keep protected avatar responses `private, no-store`; UAT activation remains separate and requires tests to pass first.

## Verification

Add focused Pillow tests for JPG/PNG/WebP conversion, output format/size/quality setting, crop, EXIF orientation and stripping, alpha, no-upscale behavior, rejection limits, and original-file cleanup. Extend focused browser/API coverage for ownership, privacy, old file references, and Souvenir rendering where the existing safe test setup permits. Do not run large load tests or reset/delete existing UAT records.

## Risks and limits

Quality 82 must be judged on the small avatar derivatives. Old avatars remain untouched. The current UAT MongoDB contains untagged records, so test harnesses that require all transient records to be run-tagged may stop before testing; do not bypass those guards. Restart UAT only after focused tests pass and only if privileges are available.
