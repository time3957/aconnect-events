#!/usr/bin/env python3
import importlib.util
import statistics
import tempfile
import unittest
from pathlib import Path

from PIL import Image, PngImagePlugin

MODULE_PATH = Path(__file__).resolve().parents[1] / 'backend/scripts/image_processor.py'
SPEC = importlib.util.spec_from_file_location('image_processor', MODULE_PATH)
processor = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(processor)


class ImageProcessorTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='lk-image-processor-')
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def process(self, image, name='input.png', fmt='PNG', **kwargs):
        input_path = self.root / name
        output_128 = self.root / 'avatar_128.webp'
        output_256 = self.root / 'avatar_256.webp'
        image.save(input_path, format=fmt, **kwargs)
        result = processor.process_image(str(input_path), str(output_128), str(output_256))
        return input_path, output_128, output_256, result

    def test_jpeg_png_and_webp_normalize_to_webp_quality_82(self):
        self.assertEqual(getattr(processor, 'WEBP_QUALITY', None), 82)
        for fmt, ext in [('JPEG', '.jpg'), ('PNG', '.png'), ('WEBP', '.webp')]:
            with self.subTest(fmt=fmt):
                image = Image.new('RGB', (320, 200), (40, 100, 210))
                _, path128, path256, _ = self.process(image, f'input{ext}', fmt)
                for output, expected_size in ((path128, (128, 128)), (path256, (200, 200))):
                    with Image.open(output) as result:
                        self.assertEqual(result.format, 'WEBP')
                        self.assertEqual(result.size, expected_size)
                        self.assertLessEqual(max(result.size), 512)

    def test_small_source_is_not_upscaled(self):
        _, path128, path256, _ = self.process(Image.new('RGB', (64, 48), 'purple'))
        with Image.open(path128) as result128, Image.open(path256) as result256:
            self.assertEqual(result128.size, (48, 48))
            self.assertEqual(result256.size, (48, 48))

    def test_selected_pan_crop_is_applied(self):
        image = Image.new('RGB', (80, 40), 'blue')
        for x in range(40):
            for y in range(40):
                image.putpixel((x, y), (240, 20, 20))
        source = self.root / 'crop.png'
        image.save(source)
        output = self.root / 'crop_128.webp'
        processor.process_image(str(source), str(output), str(self.root / 'crop_256.webp'), offset_x=1)
        with Image.open(output) as result:
            self.assertGreater(statistics.mean(p[0] for p in result.getdata()), 180)

    def test_exif_orientation_is_applied_and_removed(self):
        image = Image.new('RGB', (80, 40), 'blue')
        for x in range(40):
            for y in range(40):
                image.putpixel((x, y), (240, 20, 20))
        exif = Image.Exif()
        exif[274] = 6
        _, output, _, _ = self.process(image, 'oriented.jpg', 'JPEG', exif=exif, quality=100, subsampling=0)
        with Image.open(output) as result:
            top_red = statistics.mean(result.getpixel((x, 12))[0] for x in range(result.width))
            bottom_red = statistics.mean(result.getpixel((x, 30))[0] for x in range(result.width))
            self.assertGreater(top_red, bottom_red + 50)
            self.assertFalse(result.getexif())

    def test_transparency_and_png_text_metadata_are_preserved_or_removed(self):
        image = Image.new('RGBA', (64, 64), (240, 30, 40, 128))
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text('audit-marker', 'must be removed')
        _, output, _, _ = self.process(image, pnginfo=metadata)
        with Image.open(output) as result:
            self.assertEqual(result.mode, 'RGBA')
            self.assertEqual(result.getpixel((20, 20))[3], 128)
            self.assertNotIn('audit-marker', result.info)

    def test_invalid_oversized_and_excess_pixel_inputs_are_rejected(self):
        invalid = self.root / 'invalid.bin'
        invalid.write_bytes(b'not-image-content')
        with self.assertRaises(ValueError):
            processor.process_image(str(invalid), str(self.root / 'bad128.webp'), str(self.root / 'bad256.webp'))

        oversized = self.root / 'oversized.bin'
        oversized.write_bytes(b'x' * (processor.MAX_BYTES + 1))
        with self.assertRaisesRegex(ValueError, '5MB'):
            processor.process_image(str(oversized), str(self.root / 'large128.webp'), str(self.root / 'large256.webp'))

        too_many_pixels = self.root / 'too-many-pixels.png'
        Image.new('RGB', (2001, 2000)).save(too_many_pixels)
        with self.assertRaisesRegex(ValueError, 'Invalid image dimensions'):
            processor.process_image(str(too_many_pixels), str(self.root / 'pixels128.webp'), str(self.root / 'pixels256.webp'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
