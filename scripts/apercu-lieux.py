# Outil temporaire : télécharge les photos publiées par les lieux sur leur site officiel (apercu-lieux/).
import os, re, urllib.request, urllib.parse, html
from io import BytesIO
from PIL import Image, ImageOps, ImageDraw
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'}
PAGES = {
  'alfred': ['https://www.alfredmeeting.com/en/location-lieu/la-perle-noire', 'https://www.parisyachtmarina.com/evenements/lieu-reception-30-60-invites-paris/', 'https://www.parisyachtmarina.com/en/home/'],
}
B = 'https://www.bateaux-a-roue.fr/wp-content/uploads/'
DIRECT = {
  'mag': ['https://www.magnoliatraiteur.fr/wp-content/uploads/2025/11/' + x for x in ['la-perle-noire-pont-bar-superieur.jpg','la-perle-noire-7.jpg','la-perle-noire-pont-superieur.jpg','la-perle-noire-8.jpg','la-perle-noire-5.jpg','la-perle-noire-6.jpg','la-perle-noire-1.jpeg','la-perle-noire-2.jpeg','la-perle-noire-3.jpeg','la-perle-noire-4.jpeg','perle-noire-avant-de-nuit-1.jpg','la-perle-noire-5-1.jpg','la-perle-noire-5.jpeg','la-perle-noire-6.jpeg','la-perle-noire-7.jpeg']],
}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()
os.makedirs('apercu-lieux', exist_ok=True)
sources = []
def save(tag, i, u):
    try:
        im = ImageOps.exif_transpose(Image.open(BytesIO(get(u)))).convert('RGB')
        if min(im.size) < 500: return False
        w = im.size[0]; im.thumbnail((1800, 1800))
        name = f'{tag}-{i:02d}.jpg'; im.save('apercu-lieux/' + name, 'JPEG', quality=86)
        sources.append(f'{name}\t{w}px\t{u}'); return True
    except Exception as e:
        print('échec', u, e); return False
for tag, urls in DIRECT.items():
    for i, u in enumerate(urls): save(tag, i, u)
for tag, pages in PAGES.items():
    vus = []
    for p in pages:
        try: h = get(p).decode('utf-8', 'replace')
        except Exception as e: print('page', p, e); continue
        cands = re.findall(r'["\'(]((?:https?:)?[^"\'\s()<>]+\.(?:jpe?g|png|webp))', h, re.I)
        for ss in re.findall(r'srcset=["\']([^"\']+)', h):
            cands += [x.strip().split(' ')[0] for x in ss.split(',')]
        for c in cands:
            c = urllib.parse.urljoin(p, html.unescape(c))
            base = re.sub(r'-\d+x\d+(?=\.\w+$)', '', c)
            if re.search(r'logo|icon|favicon|picto|sprite|flag|avatar', base, re.I): continue
            if 'alfredmeeting' in p and 'perle' not in base.lower() and 'partner' not in base.lower(): continue
            if base not in vus: vus.append(base)
    print(tag, len(vus), 'candidates')
    n = 0
    for u in vus[:45]:
        if save(tag, n, u): n += 1
open('apercu-lieux/sources2.tsv', 'w').write('\n'.join(sources) + '\n')
for tag in ['mag', 'alfred']:
    fs = sorted(f for f in os.listdir('apercu-lieux') if f.startswith(tag + '-') and f.endswith('.jpg'))
    if not fs: continue
    cols = 5; W = 320; H = 220; rows = (len(fs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * W, rows * H), 'white'); d = ImageDraw.Draw(sheet)
    for k, f in enumerate(fs):
        im = ImageOps.fit(Image.open('apercu-lieux/' + f), (W - 4, H - 4))
        x, y = (k % cols) * W, (k // cols) * H; sheet.paste(im, (x + 2, y + 2))
        d.rectangle([x + 2, y + 2, x + 40, y + 22], fill='yellow'); d.text((x + 6, y + 6), f[len(tag)+1:-4], fill='black')
    sheet.save(f'apercu-lieux/planche-{tag}.jpg', quality=80)
