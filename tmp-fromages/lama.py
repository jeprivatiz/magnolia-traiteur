from simple_lama_inpainting import SimpleLama
from PIL import Image, ImageFilter
import numpy as np, os
lama = SimpleLama()
img = Image.open('tmp-fromages/src.jpg').convert('RGB')
W, H = img.size
def run(im, m):
    r = lama(im, m)
    return r.crop((0, 0, im.width, im.height))
def coller(base, gen, m, feather=3):
    mm = m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(feather))
    return Image.composite(gen.resize(base.size, Image.LANCZOS), base, mm)
for nom in ['mask.png', 'mask7.png']:
    m = Image.open('tmp-fromages/' + nom).convert('L')
    # a) à 512 px puis remis dans l'image d'origine
    s = run(img.resize((512, 512), Image.LANCZOS), m.resize((512, 512), Image.NEAREST))
    coller(img, s, m).save('tmp-fromages/res-512-' + nom)
    # b) étiquette par étiquette, à pleine taille
    a = np.array(m); from scipy import ndimage
    lab, n = ndimage.label(a > 0); cur = img
    for i in range(1, n + 1):
        mi = Image.fromarray(((lab == i) * 255).astype('uint8'))
        cur = run(cur, mi)
    cur.save('tmp-fromages/res-seq-' + nom)
print('ok')
