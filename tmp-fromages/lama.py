from simple_lama_inpainting import SimpleLama
from PIL import Image
import os
os.makedirs('out', exist_ok=True)
lama = SimpleLama()
img = Image.open('tmp-fromages/src.jpg').convert('RGB')
mask = Image.open('tmp-fromages/mask.png').convert('L')
r = lama(img, mask)
r.crop((0, 0, img.width, img.height)).save('out/sans-etiquettes.png')
print('ok', r.size)
