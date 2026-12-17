"""Decode one admin upload. Never serve the original bytes as an image."""
import json, sys
from pathlib import Path
from PIL import Image, ImageOps

MAX_BYTES = 1024 * 1024
folder = Path(sys.argv[1])
output = folder / "image.webp"
with Image.open(folder / "source") as image:
    if image.format not in ("PNG", "JPEG", "WEBP") or getattr(image, 'is_animated', False):
        raise ValueError('Unsupported file')
    if image.width * image.height > 24000000 or max(image.size) > 12000:
        raise ValueError('Too large')
    image = ImageOps.exif_transpose(image).convert('RGBA')
    image.info.clear()
    image.thumbnail((2560, 2560), Image.Resampling.LANCZOS)

    # Never recompress a previous encode. Reduce dimensions for very noisy photos
    # or complex alpha channels instead of lowering quality without a floor.
    for bound, quality in [(2560, 87), (2560, 81), (1920, 81), (1440, 81), (1080, 81), (720, 81), (448, 81)]:
        candidate = image
        if max(image.size) > bound:
            candidate = image.copy()
            candidate.thumbnail((bound, bound), Image.Resampling.LANCZOS)
        candidate.save(output, quality=quality, method=4)
        if output.stat().st_size <= MAX_BYTES:
            break
    else:
        raise ValueError('Image exceeds output budget')
    print(json.dumps(dict(width=candidate.width, height=candidate.height)))
    candidate.thumbnail((240, 240), Image.Resampling.LANCZOS)
    candidate.save(folder / "thumb.webp", quality=85)
