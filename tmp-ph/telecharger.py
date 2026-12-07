import io, urllib.request, urllib.parse, os
from PIL import Image
TITRES={"17001336": "Achards.jpg", "187831628": "Salt Cod Bokit (Guadalupe) - Sandwiches of History⁣.jpg", "23528399": "Accras de morue 2.jpg", "24399778": "Boudin créole.jpg", "24400820": "Accras et sauce chili.jpg", "24573046": "Plat de chiquetaille de morue.jpg", "24806336": "Crabe farci.jpg", "69056274": "Accras, boudin créole, et Ti-punch 01.jpg", "69056276": "Accras, boudin créole, et Ti-punch 02.jpg", "69920443": "Ti-punch 003.jpg", "80404664": "Ti-punch 004.jpg", "81118761": "Colombo Guadeloupe.jpg", "81745750": "Féroce d'avocat et surimi.jpg", "95608086": "Bokit au poulet 01.jpg", "95608087": "Bokit au poulet 02.jpg"}
UA={'User-Agent':'MagnoliaBot/1.0 (photo download)'}
out='../public/site/c/antilles-vraies'; os.makedirs(out,exist_ok=True)
CROP={'69056276':0.22,'69056274':0.22}
fait=set()
for l in open('choix.tsv'):
    old,name,src=l.rstrip('\n').split('\t')
    if name in fait or os.path.exists(f'{out}/{name}.webp'): continue
    import time; time.sleep(3)
    kind,i=src.split(':')
    if kind=='px': u=f'https://images.pexels.com/photos/{i}/pexels-photo-{i}.jpeg?auto=compress&cs=tinysrgb&w=1600'
    else: u='https://commons.wikimedia.org/w/index.php?'+urllib.parse.urlencode({'title':'Special:Redirect/file/'+TITRES[i],'width':1600})
    try:
        a=Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read())).convert('RGB')
    except Exception as e:
        print('échec',name,src,e); continue
    if i in CROP: a=a.crop((0,0,a.width,int(a.height*(1-CROP[i]))))
    a.thumbnail((1400,1400))
    a.save(f'{out}/{name}.webp',quality=82); fait.add(name); print(name,a.size)
