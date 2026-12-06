# Essai 3 : récupérer la photo des plateaux Metro (identifiants BTY) — usage interne stock.
import json, os, re, subprocess, urllib.request, io
from PIL import Image, ImageOps
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u, h=None):
    return urllib.request.urlopen(urllib.request.Request(u, headers={**UA, **(h or {})}), timeout=30).read()
out = 'apercu-metro'; os.makedirs(out, exist_ok=True)
L = json.loads(subprocess.check_output(['node', '-e', 'console.log(JSON.stringify(require("./server/metro-compositions").map(x=>({nom:x.nom,id:x.url}))))']))
log = open(f'{out}/journal.txt', 'w')
def essai(nom, u, h=None):
    try:
        b = get(u, h); log.write(f'\n== {nom} {u} -> {len(b)} octets\n{b[:3000].decode("utf-8","replace")}\n'); return b
    except Exception as e:
        log.write(f'\n== {nom} {u} -> ERREUR {e}\n'); return None
i0 = L[0]['id']
for u in [f'https://shop.metro.fr/evaluate.article.v1/betty-articles?ids={i0}&country=FR&locale=fr-FR&storeIds=00032&details=true',
          f'https://shop.metro.fr/evaluate.article.v1/betty-variants?ids={i0}&country=FR&locale=fr-FR&storeIds=00032',
          f'https://shop.metro.fr/shop/pv/{i0}',
          f'https://shop.metro.fr/shop/search?q={i0}']:
    essai('test', u, {'Accept': 'application/json, text/html'})
res = []
for x in L:
    r = dict(x)
    b = essai(x['id'], f"https://shop.metro.fr/evaluate.article.v1/betty-articles?ids={x['id']}&country=FR&locale=fr-FR&storeIds=00032&details=true", {'Accept': 'application/json'})
    if b:
        t = b.decode('utf-8', 'replace')
        imgs = re.findall(r'https://[^"\s]+?\.(?:jpe?g|png|webp)(?:\?[^"\s]*)?', t)
        dn = re.search(r'"description"\s*:\s*"([^"]+)"', t)
        r['titre'] = dn.group(1) if dn else ''
        r['images'] = imgs[:6]
        for im in list(dict.fromkeys(imgs))[:8]:
            try:
                p = ImageOps.exif_transpose(Image.open(io.BytesIO(get(im)))).convert('RGB'); r['taille'] = p.size
                p.thumbnail((900, 900)); p.save(f"{out}/{x['id']}.webp", 'WEBP', quality=82); r['image'] = im; r.pop('erreur', None); break
            except Exception as e: r['erreur'] = str(e)
    res.append(r)
json.dump(res, open(f'{out}/resultats.json', 'w'), ensure_ascii=False, indent=1)
