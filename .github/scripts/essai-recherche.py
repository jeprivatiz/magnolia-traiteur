import urllib.request, urllib.parse, json
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126 Safari/537.36','Accept':'application/json, text/html'}
def t(u):
    try:
        b=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read().decode('utf-8','replace'); print('\n==',u,len(b)); print(b[:2500])
    except Exception as e: print('\n==',u,'ERREUR',e)
q='mini bagel'
for u in ['https://www.gourmanding.com/wp-json/wp/v2/product?search=mini%20bagel&per_page=5&_fields=id,slug,title,link,featured_media',
          'https://www.gourmanding.com/wp-json/wp/v2/search?search=mini%20bagel&per_page=5',
          'https://www.gourmanding.com/?s=mini+bagel&post_type=product',
          'https://www.gourmanding.com/wp-json/wp/v2/media?parent=0&per_page=1',
          'https://shop.metro.fr/searchdiscover/articlesearch/search?storeId=00032&language=fr-FR&country=FR&query=macarons%20barista&rows=5&page=1&filter=delivery_mode%3AMETRO_DELIVERY',
          'https://shop.metro.fr/searchdiscover/articlesearch/search?storeId=00032&language=fr-FR&country=FR&query=macarons%20barista&rows=5&page=1',
          'https://shop.metro.fr/searchdiscover/articlesearch/search?storeId=00032&language=fr-FR&country=FR&query=macarons&rows=5&page=1&facets=true']:
    t(u)
