import json, urllib.request, urllib.parse, io, os, sys
from PIL import Image, ImageDraw
UA={'User-Agent':'MagnoliaBot/1.0 (photo research)'}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read()
def sheet(items,name):
    W=260;H=200
    im=Image.new('RGB',(5*W,((len(items)+4)//5)*(H+18)),'white'); d=ImageDraw.Draw(im)
    for i,(lab,url) in enumerate(items):
        x=(i%5)*W; y=(i//5)*(H+18)
        try:
            a=Image.open(io.BytesIO(get(url))).convert('RGB'); a.thumbnail((W-6,H)); im.paste(a,(x,y+16))
        except Exception as e: print('échec',lab,e)
        d.text((x+2,y+1),lab[:40],fill='black')
    im.save(name,quality=78)
os.makedirs('out',exist_ok=True)
for line in open('pexels.txt'):
    q,ids=line.strip().split(':'); ids=ids.split(',')
    sheet([(f'{q} {i}',f'https://images.pexels.com/photos/{i}/pexels-photo-{i}.jpeg?auto=compress&cs=tinysrgb&w=400') for i in ids],f'out/px-{q}.jpg')
meta={}
for q in [l.strip() for l in open('commons.txt') if l.strip()]:
    u='https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode({'action':'query','generator':'search','gsrsearch':q+' filetype:bitmap','gsrnamespace':6,'gsrlimit':15,'prop':'imageinfo','iiprop':'url|extmetadata|size','iiurlwidth':400,'format':'json'})
    try: r=json.loads(get(u))
    except Exception as e: print('échec',q,e); continue
    pages=sorted((r.get('query') or {}).get('pages',{}).values(),key=lambda p:p.get('index',0))
    items=[]
    for p in pages:
        ii=(p.get('imageinfo') or [{}])[0]; m=ii.get('extmetadata',{})
        k=str(p['pageid']); meta[k]={'titre':p['title'],'url':ii.get('url'),'w':ii.get('width'),'h':ii.get('height'),'licence':m.get('LicenseShortName',{}).get('value'),'auteur':m.get('Artist',{}).get('value','')[:200],'q':q}
        if ii.get('thumburl'): items.append((k+' '+p['title'][5:30],ii['thumburl']))
    if items: sheet(items,'out/cm-'+q.replace(' ','_').replace("'",'')+'.jpg')
if meta: json.dump(meta,open('out/commons.json','w'),ensure_ascii=False,indent=1)
