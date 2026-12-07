import io, urllib.request, urllib.parse, os
from PIL import Image
UA={'User-Agent':'MagnoliaBot/1.0 (photo download)'}
out='../public/site/c/antilles-vraies'; os.makedirs(out,exist_ok=True)
CROP={'69056276':0.22,'69056274':0.22}
fait=set()
for l in open('choix.tsv'):
    old,name,src=l.rstrip('\n').split('\t')
    if name in fait: continue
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
