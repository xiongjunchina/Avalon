"""Generate only compact, local brawl artwork; requires Pillow, adds no HD assets."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[3]
source = root / 'apps/web/public/art'
target = root / 'apps/minigame/assets/compatible'
(target / 'roles').mkdir(parents=True, exist_ok=True)
for path in sorted((source / 'roles').glob('brawl-*-160.webp')):
    image = Image.open(path).convert('RGB')
    image.thumbnail((160, 160))
    image.save(target / 'roles' / (path.stem + '.jpg'), 'JPEG', quality=80, optimize=True)

(target / 'home').mkdir(parents=True, exist_ok=True)
image = Image.open(source / 'home/brawl-duel-mobile.webp').convert('RGB')
image.thumbnail((240, 480))
image.save(target / 'home/brawl-duel-mobile.jpg', 'JPEG', quality=80, optimize=True)
