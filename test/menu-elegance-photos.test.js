'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { photosMenuElegance, ficheElegance, PHOTOS } = require('../server/menu-elegance-photos');

function memStore(init) {
  const m = new Map(Object.entries(init));
  return {
    get: async k => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, v); },
    list: async pre => [...m].filter(([k]) => k.startsWith(pre + '/')).map(([k, data]) => ({ id: k.slice(pre.length + 1), data })),
    m,
  };
}

test('les 4 fichiers webp existent', () => {
  for (const p of PHOTOS) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', p.src)), p.src);
});

test('choisit le Menu Élégance, pas la pièce montée', () => {
  const f = ficheElegance([
    { id: 'piece-montee-elegance', data: { slug: 'piece-montee-elegance', titre: 'Pièce montée Élégance' } },
    { id: 'cocktail-elegance', data: { slug: 'cocktail-elegance', titre: 'Cocktail Élégance' } },
    { id: 'menu-elegance', data: { slug: 'menu-elegance', titre: 'Menu **Élégance**', statut: 'masque' } },
  ]);
  assert.strictEqual(f.id, 'menu-elegance');
});

test('ajoute les photos après les anciennes, nomme dans la médiathèque, une seule fois', async () => {
  const s = memStore({
    'produits/menu-elegance': { slug: 'menu-elegance', titre: 'Menu Élégance', photos: [{ src: '/media/a.webp', alt: 'a' }] },
    'site/medias': { noms: { '/media/a.webp': 'A' }, caches: [] },
  });
  assert.strictEqual(await photosMenuElegance(s), true);
  const p = s.m.get('produits/menu-elegance');
  assert.deepStrictEqual(p.photos.map(x => x.src), ['/media/a.webp', ...PHOTOS.map(x => x.src)]);
  assert.strictEqual(s.m.get('site/medias').noms[PHOTOS[0].src], 'Photo menu Élégance 1');
  assert.strictEqual(s.m.get('site/medias').noms['/media/a.webp'], 'A');
  assert.strictEqual(await photosMenuElegance(s), false);
  assert.strictEqual(s.m.get('produits/menu-elegance').photos.length, 5);
});

test('fiche absente : rien de marqué, réessai au prochain démarrage', async () => {
  const s = memStore({});
  assert.strictEqual(await photosMenuElegance(s), false);
  assert.strictEqual(s.m.get('_migr/menuElegancePhotos1'), undefined);
});
