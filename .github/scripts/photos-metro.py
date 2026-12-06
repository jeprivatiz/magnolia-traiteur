# Essai 4 : photos manquantes Metro (numéro PIM = numéro BTY − 42)
import os, urllib.request, io
from PIL import Image, ImageOps
out = 'apercu-metro2'; os.makedirs(out, exist_ok=True)
for bty in ['831033', '388864', '830776']:
    pim = int(bty) - 42
    for k in range(1, 8):
        for suf in ('001001', '001002'):
            u = f'https://cdn.metro-group.com/fr/fr_pim_{pim}{suf}_0{k}.png'
            try:
                b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read()
                p = ImageOps.exif_transpose(Image.open(io.BytesIO(b))).convert('RGB'); print(u, p.size)
                p.thumbnail((900, 900)); p.save(f'{out}/BTY-X{bty}_{suf}_{k}.webp', 'WEBP', quality=82)
            except Exception as e: print(u, e)
