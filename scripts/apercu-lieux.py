# Outil temporaire : télécharge les photos publiées par les lieux sur leur site officiel (apercu-lieux/).
import os, re, urllib.request, urllib.parse, html
from io import BytesIO
from PIL import Image, ImageOps, ImageDraw
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'}
PAGES = {
  'perle': ['https://www.parisyachtmarina.com/en/perle-noire-yacht/', 'https://www.perlenoire.paris/', 'https://www.parisyachtmarina.com/evenements/lieu-reception-30-60-invites-paris/'],
  'playtime': ['https://www.peniche-evenementiel-paris.fr/', 'https://www.peniche-evenementiel-paris.fr/nos-espaces'],
}
B = 'https://www.bateaux-a-roue.fr/wp-content/uploads/'
DIRECT = {
  'miss': [B + x for x in ['2019/09/mississippi-exterieur2.jpg', '2018/12/mississippi-inside-1.jpg', '2025/08/AL24_CIE_BATEAUX_ROUES_MISSISSIPPI_072_WEB.jpg', '2024/10/Bateaux_a_Roue_Mississippi_Int2-1.jpg', '2018/12/mississippi-inside2.jpg', '2025/08/AL24_CIE_BATEAUX_ROUES_MISSISSIPPI_008_WEB.jpg', '2024/10/Bateaux_a_Roue_Mississippi_Int3-1.jpg']],
  'tenn': [B + x for x in ['2019/01/Bateaux_a_Roue_Tennessee_Ext3.jpg', '2024/10/Bateaux_a_Roue_Tennessee_Ext3.jpg', '2025/08/tenessee.jpg', '2025/08/tenessee-2.jpg', '2025/03/tennessee_photo_2.jpg', '2025/03/tennessee_photo_6.jpg', '2025/03/tennessee_slider_3.jpg', '2025/03/tennessee_photo_4.jpg']],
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
            if re.search(r'logo|icon|favicon|picto|sprite', base, re.I): continue
            if base not in vus: vus.append(base)
    print(tag, len(vus), 'candidates')
    n = 0
    for u in vus[:45]:
        if save(tag, n, u): n += 1
open('apercu-lieux/sources.tsv', 'w').write('\n'.join(sources) + '\n')
for tag in ['miss', 'tenn', 'perle', 'playtime']:
    fs = sorted(f for f in os.listdir('apercu-lieux') if f.startswith(tag + '-') and f.endswith('.jpg'))
    if not fs: continue
    cols = 5; W = 320; H = 220; rows = (len(fs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * W, rows * H), 'white'); d = ImageDraw.Draw(sheet)
    for k, f in enumerate(fs):
        im = ImageOps.fit(Image.open('apercu-lieux/' + f), (W - 4, H - 4))
        x, y = (k % cols) * W, (k // cols) * H; sheet.paste(im, (x + 2, y + 2))
        d.rectangle([x + 2, y + 2, x + 40, y + 22], fill='yellow'); d.text((x + 6, y + 6), f[len(tag)+1:-4], fill='black')
    sheet.save(f'apercu-lieux/planche-{tag}.jpg', quality=80)
