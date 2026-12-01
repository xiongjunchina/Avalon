"""Generate compact brawl portraits and refresh shared phone art; no HD assets."""
from pathlib import Path
from PIL import Image
from mobile_art import generate_mobile_art

root = Path(__file__).resolve().parents[3]
source = root / 'apps/web/public/art'
target = root / 'apps/minigame/assets/compatible'
(target / 'roles').mkdir(parents=True, exist_ok=True)
for path in sorted((source / 'roles').glob('brawl-*-160.webp')):
    image = Image.open(path).convert('RGB')
    image.thumbnail((160, 160))
    image.save(target / 'roles' / (path.stem + '.jpg'), 'JPEG', quality=80, optimize=True)

generate_mobile_art(root)
