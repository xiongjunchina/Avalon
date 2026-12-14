#!/usr/bin/env python3
"""Record the opaque table's convex footprint without modifying its artwork."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path('apps/web/public/art/scenes/pantao_table_perspective.webp')
OUTPUT = Path('packages/contracts/src/table-layout/perspective-table-footprint.json')
ALPHA_THRESHOLD = 192


def cross(origin, left, right):
    return (left[0] - origin[0]) * (right[1] - origin[1]) - (left[1] - origin[1]) * (right[0] - origin[0])


def generate():
    image = Image.open(ROOT / SOURCE).convert('RGBA')
    alpha = image.getchannel('A')
    points = []
    for y in range(image.height):
        row = [x for x in range(image.width) if alpha.getpixel((x, y)) >= ALPHA_THRESHOLD]
        if row:
            # Pixel outer corners conservatively contain every opaque pixel.
            left, right = min(row), max(row) + 1
            points.extend([(left, y), (right, y), (left, y + 1), (right, y + 1)])
    ordered = sorted(set(points))
    if not ordered:
        raise ValueError('TABLE_HAS_NO_OPAQUE_FOOTPRINT')
    lower, upper = [], []
    for point in ordered:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], point) <= 0:
            lower.pop()
        lower.append(point)
    for point in reversed(ordered):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], point) <= 0:
            upper.pop()
        upper.append(point)
    hull = lower[:-1] + upper[:-1]
    return {
        'source': SOURCE.as_posix(),
        'sourceSha256': hashlib.sha256((ROOT / SOURCE).read_bytes()).hexdigest(),
        'alphaThreshold': ALPHA_THRESHOLD,
        'width': image.width, 'height': image.height,
        'aspectRatio': image.width / image.height,
        'visibleWidthFraction': (max(x for x, _ in hull) - min(x for x, _ in hull)) / image.width,
        'polygon': [[x / image.width, y / image.height] for x, y in hull],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='fail if the tracked metadata needs regeneration')
    args = parser.parse_args()
    value = json.dumps(generate(), indent=2) + '\n'
    destination = ROOT / OUTPUT
    if args.check:
        if not destination.exists() or destination.read_text() != value:
            raise SystemExit('TABLE_FOOTPRINT_STALE: run python3 scripts/ui/generate-table-footprint.py')
    else:
        destination.write_text(value)
    print(f'{OUTPUT}: alpha >= {ALPHA_THRESHOLD}; artwork unchanged')


if __name__ == '__main__':
    main()
