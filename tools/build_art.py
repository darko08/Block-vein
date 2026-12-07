"""Cut the Runway sheets in art-source/ into the game's webp files. Run: python tools/build_art.py"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'art-source', ROOT / 'assets' / 'img'
OUT.mkdir(parents=True, exist_ok=True)

ORES = ['copper', 'iron', 'gold', 'silver', 'coal', 'topaz', 'jade', 'amber', 'garnet', 'onyx', 'amethyst',
        'sapphire', 'quartz', 'milestone', 'epoch', 'diamond']
ITEMS = ['bar_copper', 'bar_iron', 'bar_gold', 'bar_silver', 'item_pick_basic', 'item_pick_iron', 'item_drill_gold',
         'item_drill_diamond', 'item_lamp', 'item_lamp_two', 'ore_halving', 'ore_genesis', 'ore_satoshite',
         'item_cart', 'item_anvil', 'item_lock']


def save(im, name, quality=86):
    im.save(OUT / f'{name}.webp', 'WEBP', quality=quality, method=6)


def solid_box(im, threshold=40):
    return im.getchannel('A').point(lambda a: 255 if a > threshold else 0).getbbox()


def icons(sheet, names, size=160):
    im = Image.open(SRC / sheet).convert('RGBA')
    cell = im.width // 4
    for i, name in enumerate(names):
        part = im.crop((i % 4 * cell, i // 4 * cell, (i % 4 + 1) * cell, (i // 4 + 1) * cell))
        part = part.crop(solid_box(part, 24))
        part.thumbnail((size, size), Image.LANCZOS)
        canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        canvas.paste(part, ((size - part.width) // 2, (size - part.height) // 2))
        save(canvas, name)


def miners():
    """All poses share one scale and one anchor: the middle of the boots, on the floor."""
    im = Image.open(SRC / 'sheet_miners.png').convert('RGBA')
    cell, inset = im.width // 2, 40
    scale = None
    for i, name in enumerate(['miner_idle', 'miner_up', 'miner_hit', 'crew']):
        x, y = i % 2 * cell, i // 2 * cell
        part = im.crop((x + inset, y + inset, x + cell - inset, y + cell - inset))
        box = solid_box(part, 60)
        part = part.crop(box)
        if scale is None:
            scale = 150 / part.height
        part = part.resize((round(part.width * scale), round(part.height * scale)), Image.LANCZOS)
        feet = solid_box(part.crop((0, part.height - 12, part.width, part.height)), 60)
        anchor = (feet[0] + feet[2]) // 2
        # the hit poses reach forward: the pick head is not a foot
        if name in ('miner_hit', 'crew'):
            anchor = round(part.width * 0.40)
        canvas = Image.new('RGBA', (240, 220), (0, 0, 0, 0))
        canvas.paste(part, (120 - anchor, 218 - part.height))
        save(canvas, name, 92)


def boulders(sheet, prefix):
    """Six rocks for the per-block boulder. The sheet has a soft halo around each: cut it off."""
    im = Image.open(SRC / sheet).convert('RGBA')
    im.putalpha(im.getchannel('A').point(lambda a: 0 if a < 200 else min(255, (a - 200) * 5)))
    cw, ch = im.width // 3, im.height // 2
    for i in range(6):
        part = im.crop((i % 3 * cw, i // 3 * ch, (i % 3 + 1) * cw, (i // 3 + 1) * ch))
        part = part.crop(solid_box(part, 60))
        part.thumbnail((600, 600), Image.LANCZOS)
        save(part, f'{prefix}{i + 1}', 88)


def rocks():
    """Make each texture repeat without seams: blend it with a half-shifted copy of itself near the edges."""
    im = Image.open(SRC / 'sheet_tiles.png').convert('RGB')
    half, n = im.width // 2, 480
    mask = Image.new('L', (n, n))
    ramp = lambda v: min(1.0, min(v, n - 1 - v) / (n * 0.22))
    mask.putdata([round(255 * min(ramp(x), ramp(y))) for y in range(n) for x in range(n)])
    for i in range(4):
        x, y = i % 2 * half, i // 2 * half
        tex = im.crop((x + 24, y + 24, x + half - 24, y + half - 24)).resize((n, n), Image.LANCZOS)
        save(Image.composite(tex, ImageChops.offset(tex, n // 2, n // 2), mask), f'rock{i + 1}', 82)


def backgrounds():
    for f in sorted(SRC.glob('bg_*.png')):
        im = Image.open(f).convert('RGB')
        im = im.resize((720, round(im.height * 720 / im.width)), Image.LANCZOS)
        im = ImageOps.fit(im, (720, 1280), Image.LANCZOS)
        if f.stem == 'bg_smelter':  # the edit kept the old menu bar: cover it with the floor shadow
            shade = im.getpixel((12, 1165))
            ImageDraw.Draw(im).rectangle((0, 1178, 720, 1280), fill=shade)
        save(im, f.stem, 82)
    s = Image.open(SRC / 'surface.png').convert('RGB')
    save(s.resize((720, round(s.height * 720 / s.width)), Image.LANCZOS), 'surface', 84)


if __name__ == '__main__':
    icons('sheet_ores.png', ['ore_' + n for n in ORES])
    icons('sheet_items.png', ITEMS)
    miners()
    boulders('sheet_boulders.png', 'boulder')
    boulders('sheet_cracked.png', 'cracked')
    icons('sheet_veins.png', ['vein_' + n for n in ORES], 256)
    rocks()
    backgrounds()
    total = sum(p.stat().st_size for p in OUT.glob('*.webp'))
    print(len(list(OUT.glob('*.webp'))), 'files,', round(total / 1e6, 2), 'MB')
