#!/usr/bin/env python3
"""Image processing helper for Loy Krathong Online Festival V1.

Validates real file signature (magic bytes) for JPG, PNG, WebP (<= 5MB), strips
all EXIF/metadata, performs 1:1 square crop with pan/zoom offsets, and writes
128x128 and 256x256 WebP thumbnails into private storage.
"""
import io
import json
import os
import sys
import warnings
from PIL import Image, ImageOps

ALLOWED_FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 4_000_000
WEBP_QUALITY = 82
Image.MAX_IMAGE_PIXELS = MAX_PIXELS * 2
warnings.simplefilter("error", Image.DecompressionBombWarning)


def validate_magic_bytes(raw: bytes) -> str:
  if len(raw) < 12:
    raise ValueError("File too small to be a valid image")
  if raw[:3] == b"\xff\xd8\xff":
    return "image/jpeg"
  if raw[:8] == b"\x89PNG\r\n\x1a\n":
    return "image/png"
  if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
    return "image/webp"
  raise ValueError("Unsupported file signature (must be JPG, PNG, or WebP)")


def process_image(
    input_path: str,
    out_128: str,
    out_256: str,
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    zoom: float = 1.0,
):
  if not os.path.exists(input_path):
    raise FileNotFoundError(f"Input file not found: {input_path}")
  size = os.path.getsize(input_path)
  if size > MAX_BYTES:
    raise ValueError(f"File exceeds 5MB limit ({size} bytes)")
  with open(input_path, "rb") as f:
    raw = f.read()

  detected_mime = validate_magic_bytes(raw)
  img = Image.open(io.BytesIO(raw))
  w, h = img.size
  if w < 16 or h < 16 or w > 8192 or h > 8192 or w * h > MAX_PIXELS:
    raise ValueError(f"Invalid image dimensions: {w}x{h}")
  img.verify()

  # Re-open after verify and apply EXIF orientation before stripping metadata
  img = Image.open(io.BytesIO(raw))
  orig_fmt = (img.format or "").upper()
  if orig_fmt and orig_fmt not in ALLOWED_FORMATS:
    raise ValueError(f"Unsupported PIL format: {orig_fmt}")
  img = ImageOps.exif_transpose(img)

  # Convert to RGBA/RGB cleanly without copying EXIF/ICC metadata
  if img.mode not in ("RGB", "RGBA"):
    img = img.convert("RGBA")

  clean_img = Image.new(img.mode, img.size)
  clean_img.putdata(list(img.getdata()))

  w, h = clean_img.size
  if w * h > MAX_PIXELS:
    raise ValueError(f"Invalid image dimensions: {w}x{h}")

  # Compute 1:1 square crop with zoom (1.0 - 3.0) and normalized offset (-1.0 to 1.0)
  zoom = max(1.0, min(3.0, float(zoom)))
  offset_x = max(-1.0, min(1.0, float(offset_x)))
  offset_y = max(-1.0, min(1.0, float(offset_y)))

  base_side = min(w, h)
  crop_side = max(16, int(round(base_side / zoom)))

  max_dx = (w - crop_side) / 2.0
  max_dy = (h - crop_side) / 2.0
  cx = (w / 2.0) - (offset_x * max_dx)
  cy = (h / 2.0) - (offset_y * max_dy)

  left = int(round(max(0, min(w - crop_side, cx - crop_side / 2.0))))
  top = int(round(max(0, min(h - crop_side, cy - crop_side / 2.0))))
  cropped = clean_img.crop((left, top, left + crop_side, top + crop_side))

  os.makedirs(os.path.dirname(out_128), exist_ok=True)
  os.makedirs(os.path.dirname(out_256), exist_ok=True)

  thumb_128 = cropped.resize((min(crop_side, 128), min(crop_side, 128)), Image.Resampling.LANCZOS)
  thumb_256 = cropped.resize((min(crop_side, 256), min(crop_side, 256)), Image.Resampling.LANCZOS)

  # Save as WebP with empty exif
  thumb_128.save(out_128, format="WEBP", quality=WEBP_QUALITY, method=4)
  thumb_256.save(out_256, format="WEBP", quality=WEBP_QUALITY, method=4)

  return {
      "ok": True,
      "mimeType": detected_mime,
      "width": w,
      "height": h,
      "cropSide": crop_side,
      "thumb128Bytes": os.path.getsize(out_128),
      "thumb256Bytes": os.path.getsize(out_256),
  }


if __name__ == "__main__":
  try:
    payload = json.loads(sys.argv[1])
    res = process_image(
        payload["inputPath"],
        payload["out128"],
        payload["out256"],
        payload.get("offsetX", 0.0),
        payload.get("offsetY", 0.0),
        payload.get("zoom", 1.0),
    )
    print(json.dumps(res))
  except Exception as exc:
    print(json.dumps({"ok": False, "error": str(exc)}))
    sys.exit(1)
