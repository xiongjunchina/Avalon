"""Build the shared phone paintings and 30 avatars from current web originals."""
import hashlib
import json
from pathlib import Path
from PIL import Image


def generate_perspective_table(root: Path) -> None:
    """Regenerate only the transparent phone table from its tracked web source."""
    source = root / 'apps/web/public/art/scenes/pantao_table_perspective.webp'
    target = root / 'apps/minigame/assets/compatible'
    destination = target / 'scenes/pantao-table-perspective.png'
    image = Image.open(source).convert('RGBA')
    image.thumbnail((480, 320), Image.Resampling.LANCZOS)
    destination.parent.mkdir(parents=True, exist_ok=True)
    palette = image.quantize(colors=192, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    palette.save(destination, 'PNG', optimize=True, compress_level=9)
    if destination.stat().st_size > 150 * 1024:
        raise ValueError('PERSPECTIVE_TABLE_OVER_BUDGET')
    manifest_path = target / 'mobile-ui-sources.json'
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {'version': 1, 'assets': {}}
    manifest['assets'].pop('scenes/pantao-table-portrait.webp', None)
    manifest['assets'].pop('scenes/pantao-table-portrait.png', None)
    (target / 'scenes/pantao-table-portrait.webp').unlink(missing_ok=True)
    (target / 'scenes/pantao-table-portrait.png').unlink(missing_ok=True)
    manifest['assets']['scenes/pantao-table-perspective.png'] = {
        'source': source.relative_to(root).as_posix(),
        'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
        'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
        'width': image.width, 'height': image.height,
        'format': 'PNG', 'paletteColors': 192, 'quantize': 'FASTOCTREE', 'alpha': True,
        'bytes': destination.stat().st_size,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')


def generate_mobile_art(root: Path) -> None:
    target = root / 'apps/minigame/assets/compatible'
    assets = {}

    def save(source: Path, name: str, maximum: tuple[int, int], quality: int) -> None:
        image = Image.open(source).convert('RGB')
        image.thumbnail(maximum, Image.Resampling.LANCZOS)
        destination = target / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        image.save(destination, 'JPEG', quality=quality, optimize=True)
        assets[name] = {
            'source': source.relative_to(root).as_posix(),
            'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
            'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
            'width': image.width,
            'height': image.height,
            'quality': quality,
            'bytes': destination.stat().st_size,
        }

    # 640 px is the existing phone composition, not a desktop/HD download.
    for name in ['duel-mobile', 'brawl-duel-mobile']:
        save(root / f'apps/web/public/art/home/{name}.webp', f'home/{name}.jpg', (640, 1280), 71)
    for index in range(1, 31):
        save(root / f'apps/web/public/art/avatars/wx-{index}.webp', f'avatars/wx-{index}.jpg', (128, 128), 80)
    (target / 'mobile-ui-sources.json').write_text(json.dumps({'version': 1, 'assets': assets}, indent=2) + '\n')
    generate_perspective_table(root)
