"""Cut the palette themes' photo sheets into theme photos.

Usage: python3 scripts/cut-photo-sheets.py <folder>
The folder holds <theme>-products.jpg (3 x 2) and <theme>-scenes.jpg (2 x 2).
"""
import sys
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path('public/themes')
# Sheets that came back with a visible gap between photos need a wider trim.
WIDER = {'harbor': 46, 'voyage': 26, 'grove': 26}


def cut(im, cols, rows, inset):
    w, h = im.width / cols, im.height / rows
    for r in range(rows):
        for c in range(cols):
            # A small inset drops any seam between two photos.
            yield im.crop((round(c * w) + inset, round(r * h) + inset, round((c + 1) * w) - inset, round((r + 1) * h) - inset))


for sheet in sorted(src.glob('*-products.*')):
    theme = sheet.stem[: -len('-products')]
    (out / theme).mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(cut(Image.open(sheet).convert('RGB'), 3, 2, WIDER.get(theme, 14)), 1):
        p.resize((760, 760), Image.LANCZOS).save(out / theme / f'p{i}.jpg', quality=84, progressive=True)
for sheet in sorted(src.glob('*-scenes.*')):
    theme = sheet.stem[: -len('-scenes')]
    for name, p in zip(('hero-2', 'story', 'feature'), cut(Image.open(sheet).convert('RGB'), 2, 2, 8)):
        p.save(out / theme / f'{name}.jpg', quality=84, progressive=True)
    print(theme, 'done')
