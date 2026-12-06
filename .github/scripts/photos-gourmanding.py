# Récupère, pour chaque produit Gourmanding connu, la photo de sa page gourmanding.com (usage interne : identification au stock).
import json, os, re, subprocess, sys, urllib.request, html, io
from PIL import Image, ImageOps
UA = {'User-Agent': 'Mozilla/5.0 (magnolia-stock)'}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()
out = 'apercu-gourmanding'; os.makedirs(out, exist_ok=True)
noms = json.loads(subprocess.check_output(['node', '-e', 'console.log(JSON.stringify(require("./server/gourmanding-compositions").map(x=>({nom:x.nom,url:x.url}))))']))
# catalogue complet de la boutique (WooCommerce Store API), pour vérifier les correspondances
cat = []
for p in range(1, 15):
    try:
        L = json.loads(get(f'https://gourmanding.com/wp-json/wc/store/v1/products?per_page=100&page={p}'))
    except Exception as e:
        print('store api', p, e); break
    if not L: break
    cat += [{'id': x.get('id'), 'nom': html.unescape(x.get('name', '')), 'lien': x.get('permalink'), 'sku': x.get('sku'), 'images': [i.get('src') for i in x.get('images', [])]} for x in L]
json.dump(cat, open(f'{out}/catalogue.json', 'w'), ensure_ascii=False, indent=1)
print('catalogue boutique :', len(cat))
res = []
for n in noms:
    slug = n['url'].rstrip('/').split('/')[-1]
    r = {'nom': n['nom'], 'url': n['url'], 'slug': slug}
    try:
        page = get('https://' + n['url'] + '/').decode('utf-8', 'replace')
        m = re.search(r'<meta property="og:image" content="([^"]+)"', page)
        t = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S)
        r['titre'] = html.unescape(re.sub('<[^>]+>', '', t.group(1)).strip()) if t else ''
        gal = re.findall(r'data-large_image="([^"]+)"', page)
        img = (gal[0] if gal else (m.group(1) if m else ''))
        r['image'] = img
        if img:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(get(img)))).convert('RGB'); r['taille'] = im.size
            im.thumbnail((900, 900)); im.save(f'{out}/{slug}.webp', 'WEBP', quality=82)
    except Exception as e:
        r['erreur'] = str(e)
    print(r); res.append(r)
json.dump(res, open(f'{out}/resultats.json', 'w'), ensure_ascii=False, indent=1)
