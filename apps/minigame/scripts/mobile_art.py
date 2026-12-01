"""Build the shared phone paintings and 30 avatars from current web originals."""
import hashlib
import json
from pathlib import Path
from PIL import Image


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
