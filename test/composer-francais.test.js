'use strict';
/* « Nous composons votre cocktail ou buffet français » (server/composer-francais.js) */
const test = require('node:test');
const assert = require('node:assert');
const { composerFrancais } = require('../server/composer-francais');

const P = [
  { slug: 'petit', titre: 'Petit Cocktail', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 1200, ordre: 2 },
  { slug: 'grand', titre: 'Grand Cocktail', rubrique: 'cocktails-buffets', unite: 'personne', min: 15, prixCents: 4000, ordre: 1 },
  { slug: 'buf', titre: 'Buffet des traditions', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 3000, groupes: [{ id: 'sal', max: 2, exact: true, options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }] }] },
  { slug: 'cocan', titre: 'Coca-Cola (1,5 L)', rubrique: 'boissons', unite: 'bouteille', prixCents: 550 },
  { slug: 'coca', titre: 'Coca-Cola Zéro (1,5 L)', rubrique: 'boissons', unite: 'bouteille', prixCents: 500 },
  { slug: 'evian', titre: 'Eau minérale Evian', rubrique: 'boissons', unite: 'bouteille', prixCents: 200 },
  { slug: 'sp', titre: 'Eau gazeuse San Pellegrino', rubrique: 'boissons', unite: 'bouteille', prixCents: 300 },
  { slug: 'jus', titre: 'Jus d’orange', rubrique: 'boissons', unite: 'bouteille', prixCents: 800 },
  { slug: 'rouge', titre: 'Vin rouge', rubrique: 'boissons', unite: 'bouteille', prixCents: 1500, rangement: 'vins-rouges' },
  { slug: 'blanc', titre: 'Vin blanc', rubrique: 'boissons', unite: 'bouteille', prixCents: 1500, rangement: 'vins-blancs' },
  { slug: 'rose', titre: 'Vin rosé', rubrique: 'boissons', unite: 'bouteille', prixCents: 1500, rangement: 'vins-roses' },
  { slug: 'personnel-de-service-polyvalent', titre: 'Personnel de service polyvalent', rubrique: 'personnel', unite: 'heure', min: 4, prixCents: 4188 },
  { slug: 'booth', titre: 'Notre Photo Booth', rubrique: 'indispensables', unite: 'forfait', min: 1, prixCents: 58800 },
  { slug: 'chaise', titre: 'Chaise', rubrique: 'indispensables', unite: 'chaise', min: 1, prixCents: 600 },
];
const c = { bySlug: new Map(P.map(p => [p.slug, p])), byRub: new Map() };
for (const p of P) { if (!c.byRub.has(p.rubrique)) c.byRub.set(p.rubrique, []); c.byRub.get(p.rubrique).push(p); }

test('softs : 1 bouteille par personne, 35 % eau, 25 % gazeuse, 15 % Coca, 15 % Coca Zéro, 10 % jus ; vin 1 pour 3 (50 % blanc, 30 % rouge, 20 % rosé) ; 1 serveur pour 25 invités, 4 h', () => {
  const r = composerFrancais(c, { invites: 50, boissons: true, vin: true, personnel: true });
  const q = s => r.lignes.find(l => l.slug === s)?.qte;
  assert.deepStrictEqual([q('evian'), q('sp'), q('cocan'), q('coca'), q('jus')], [18, 13, 7, 7, 5]); /* 35/25/15/15/10 %, le reste à l'eau */
  assert.deepStrictEqual([q('blanc'), q('rouge'), q('rose')], [9, 5, 3]); /* 50 % blanc, 30 % rouge, 20 % rosé ; le reste au blanc */
  assert.match(r.lignes.find(l => l.slug === 'blanc').conseil, /1 bouteille de vin pour 3 personnes \(17 bouteilles pour 50 invités\) : vous pouvez en ajouter/);
  assert.strictEqual(q('personnel-de-service-polyvalent'), 8);
  assert.match(r.lignes.find(l => l.slug === 'personnel-de-service-polyvalent').conseil, /Pour 50 invités, nombre de personnes de service recommandé : 2/);
  assert.match(composerFrancais(c, { invites: 80, personnel: true }).lignes.at(-1).conseil, /recommandé : 4$/);
  assert.strictEqual(r.lignes[0].qte, 50);
});
test('nourriture d’abord : ce que le budget ne couvre pas est nommé', () => {
  const r = composerFrancais(c, { invites: 20, budgetCents: 2100, personnel: true, options: ['booth'] });
  assert.strictEqual(r.lignes[0].slug, 'petit'); /* 12 € tient avec le personnel, pas le grand */
  assert.ok(r.messages.some(m => /insuffisant pour « Photo Booth »/.test(m)), r.messages.join(' '));
  assert.ok(!r.messages.some(m => /personnel/.test(m)));
});
test('sans budget : formule du chef, buffet avec choix par défaut, minimums respectés', () => {
  assert.strictEqual(composerFrancais(c, { invites: 12 }).lignes[0].qte, 15);
  const b = composerFrancais(c, { type: 'buffet', invites: 5, options: ['chaise'] });
  assert.strictEqual(b.invites, 10);
  assert.deepStrictEqual(b.lignes[0].choix, { sal: ['a', 'b'] });
  assert.strictEqual(b.lignes.find(l => l.slug === 'chaise').qte, 10);
});
test('boissons : toujours le produit le moins cher de chaque sorte', () => {
  const jus2 = { slug: 'jus2', titre: 'Jus d’orange (1 L)', rubrique: 'boissons', unite: 'bouteille', prixCents: 300 };
  c.byRub.get('boissons').push(jus2); c.bySlug.set('jus2', jus2);
  const r = composerFrancais(c, { invites: 20, boissons: true });
  assert.ok(r.lignes.some(l => l.slug === 'jus2') && !r.lignes.some(l => l.slug === 'jus'));
});
test('cocktail apéritif ou dînatoire : 15 pièces minimum en dînatoire, mention claire', () => {
  const ap = { slug: 'ap', titre: 'Petit Cocktail Apéritif', extrait: 'Une formule conviviale de 7 pièces.', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 1000 };
  const di = { slug: 'di', titre: 'Cocktail Corporate', extrait: 'Une formule de 15 pièces.', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 1800 };
  const C = { bySlug: new Map([[ap.slug, ap], [di.slug, di]]), byRub: new Map([['cocktails-buffets', [ap, di]]]) };
  const d = composerFrancais(C, { invites: 20, budgetCents: 1200, moment: 'dinatoire' });
  assert.strictEqual(d.lignes[0].slug, 'di'); /* jamais l'apéritif en dînatoire, même si le budget est juste */
  assert.ok(d.messages.some(m => /cocktail dînatoire le plus économique/.test(m)));
  const a = composerFrancais(C, { invites: 20, moment: 'aperitif' });
  assert.strictEqual(a.lignes[0].slug, 'ap');
  assert.match(a.lignes[0].conseil, /ce n’est pas un cocktail dînatoire.*15 à 18 pièces/);
  assert.match(a.titre, /cocktail apéritif/);
});
test('tables traiteur : 1 pour 20 invités, la nappe suit', () => {
  const t = { slug: 'tab', titre: 'Tables rectangulaires', rubrique: 'indispensables', unite: 'table', min: 1, prixCents: 1950 };
  const n = { slug: 'nap', titre: 'Nappage', rubrique: 'indispensables', unite: 'nappe', min: 1, prixCents: 3480 };
  c.byRub.get('indispensables').push(t, n); c.bySlug.set('tab', t); c.bySlug.set('nap', n);
  const q = (inv, s) => composerFrancais(c, { invites: inv, options: ['tab', 'nap'] }).lignes.find(l => l.slug === s);
  assert.strictEqual(q(20, 'tab').qte, 1); assert.strictEqual(q(40, 'tab').qte, 2); assert.strictEqual(q(50, 'tab').qte, 3); assert.strictEqual(q(50, 'nap').qte, 3);
  assert.match(q(50, 'tab').conseil, /1 table pour 20 invités, soit 3 pour 50 invités/);
});
test('budget visé au plus près : complété par des plateaux, jamais plus de 5 % au-dessus', () => {
  const pl = { slug: 'plf', titre: 'Plateau de fromages', extrait: 'Pour 20 personnes.', rubrique: 'coffrets-plateaux', unite: 'plateau', min: 1, prixCents: 6500 };
  const pc = { slug: 'plc', titre: 'Plateau de charcuteries', extrait: 'Pour 20 personnes.', rubrique: 'coffrets-plateaux', unite: 'plateau', min: 1, prixCents: 5800 };
  c.byRub.set('coffrets-plateaux', [pl, pc]); c.bySlug.set('plf', pl); c.bySlug.set('plc', pc);
  const r = composerFrancais(c, { invites: 20, budgetCents: 1600 }); /* 320 € : petit (240 €) + 1 plateau (65 €) = 305 ; + 2e = 370 > 336 */
  assert.ok(r.totalCents <= 32000 * 1.05, r.totalCents);
  assert.ok(r.lignes.some(l => l.slug === 'plf'));
  const r2 = composerFrancais(c, { invites: 20, budgetCents: 1800 }); /* 360 € : petit 240 + fromages 65 + charcuteries 58 = 363 €, juste au-dessus */
  assert.strictEqual(r2.totalCents, 36300);
});

test('sous le budget : le Petit pack traiteur passe en premier, avec une phrase, sauf si un pack est déjà pris', () => {
  const pack = { slug: 'petit-pack-traiteur-eco-responsable', titre: 'Petit Pack Traiteur éco-responsable', rubrique: 'indispensables', unite: 'personne', min: 6, prixCents: 450 };
  const f = { slug: 'f', titre: 'Cocktail Maison', extrait: '18 pièces', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 2000 };
  const C = { bySlug: new Map([[pack.slug, pack], [f.slug, f]]), byRub: new Map([['indispensables', [pack]], ['cocktails-buffets', [f]]]) };
  const r = composerFrancais(C, { invites: 20, budgetCents: 2500 });
  const l = r.lignes.find(x => x.slug === pack.slug);
  assert.ok(l && l.qte === 20 && /Presque indispensable/.test(l.conseil));
  assert.ok(!composerFrancais(C, { invites: 20, budgetCents: 2100 }).lignes.some(x => x.slug === pack.slug)); /* ne tient pas : pas de pack */
  assert.strictEqual(composerFrancais(C, { invites: 20, budgetCents: 2500, options: [pack.slug] }).lignes.filter(x => x.slug === pack.slug).length, 1);
});

test('spécialité (buffet antillais) : Buffet = ses formules ; Produits à l’unité = entrée, plat, accompagnement et dessert, gâteau de 10 parts compté à la part', () => {
  const S = 'buffet-antillais', mk = (slug, titre, rangement, unite, prixCents, min = 5) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min, prixCents });
  const L = [
    mk('b1', 'Buffet antillais — Entrée + plat + dessert', 'buffets', 'personne', 2990, 10), mk('b2', 'Buffet antillais — Plat seul', 'buffets', 'personne', 1490, 10),
    mk('acras', 'Acras de morue', 'entrees', 'pièce', 65), mk('boudin', 'Boudin antillais', 'entrees', 'pièce', 150),
    mk('colombo', 'Colombo de poulet', 'plats', 'portion', 1990), mk('riz', 'Riz nature', 'accompagnements', 'portion', 290),
    mk('gratin', 'Gratin de bananes plantains', 'accompagnements', 'portion', 500),
    mk('flan', 'Flan coco fait maison (gâteau de 10 parts)', 'desserts', 'gâteau', 4990, 1),
  ];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const b = composerFrancais(C, { spe: S, type: 'buffet', invites: 20 });
  assert.strictEqual(b.lignes[0].slug, 'b1'); /* sans budget : la formule la plus complète */
  assert.match(b.titre, /Votre buffet antillais pour 20 invités/);
  const u = composerFrancais(C, { spe: S, type: 'unite', invites: 20 });
  const g = new Set(u.lignes.map(l => l.groupe));
  assert.ok(['Entrées', 'Plats', 'Accompagnements', 'Desserts'].every(x => g.has(x)), [...g].join(','));
  assert.ok(!u.lignes.some(l => l.groupe === 'Plats' && l.slug === 'gratin')); /* un gratin reste un accompagnement */
  assert.strictEqual(u.lignes.find(l => l.slug === 'flan').qte, 2); /* 20 invités = 2 gâteaux de 10 parts */
  const t = composerFrancais(C, { spe: S, type: 'unite', invites: 20, budgetCents: 1500 });
  assert.ok(t.lignes.some(l => l.groupe === 'Desserts')); /* le dessert n'est jamais retiré */
});

test('complément « par personne » : pour tous les invités ou pas du tout', () => {
  const S = 'buffet-antillais', mk = (slug, titre, rangement, unite, prixCents, min = 5) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min, prixCents });
  const L = [mk('b2', 'Buffet antillais — Plat seul', 'buffets', 'personne', 1490, 10), mk('assort', 'Petit assortiment d’entrées antillaises', 'entrees', 'personne', 540),
    mk('coffret', 'Coffret antillais (pour 10 pers)', 'divers', 'coffret', 7590, 1)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const petit = composerFrancais(C, { spe: S, type: 'buffet', invites: 60, budgetCents: 1900 });
  assert.ok(!petit.lignes.some(l => l.slug === 'assort'), JSON.stringify(petit.lignes.map(l => [l.slug, l.qte]))); /* 60 × 5,40 € ne tient pas (même à + 5 %) : rien, et la phrase « repas complet » */
  assert.ok(petit.messages.some(m => /trop juste pour un repas complet : ajoutez l’entrée et le dessert/.test(m)), petit.messages.join(' '));
  const grand = composerFrancais(C, { spe: S, type: 'buffet', invites: 60, budgetCents: 2100 });
  const a = grand.lignes.find(l => l.slug === 'assort');
  assert.ok(!a || a.qte === 60, JSON.stringify(grand.lignes.map(l => [l.slug, l.qte])));
});

test('complément plateau ou coffret : quantité pour tous les invités', () => {
  const S = 'buffet-antillais', L = [
    { slug: 'b1', titre: 'Buffet antillais — Entrée + plat + dessert', rubrique: 'saveurs-du-monde', sous: S, rangement: 'buffets', unite: 'personne', min: 10, prixCents: 2990 },
    { slug: 'cof', titre: 'Coffret antillais (pour 10 pers)', rubrique: 'saveurs-du-monde', sous: S, rangement: 'divers', unite: 'coffret', min: 1, prixCents: 7590 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const r = composerFrancais(C, { spe: S, type: 'buffet', invites: 60, budgetCents: 3800 });
  assert.strictEqual(r.lignes.find(l => l.slug === 'cof')?.qte, 6); /* 60 invités = 6 coffrets pour 10 */
  assert.ok(!r.messages.some(m => /repas complet/.test(m)));
});

test('antillais à l’unité : colombo de poulet toujours proposé en premier, puis cuisse de poulet boucané', () => {
  const S = 'buffet-antillais', mk = (slug, titre, rangement, unite, prixCents, ordre) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents, ordre });
  const L = [mk('e', 'Boudin', 'entrees', 'pièce', 150, 1), mk('porc', 'Colombo de porc', 'plats', 'portion', 1990, 2), mk('cabri', 'Colombo de cabri', 'plats', 'portion', 2190, 3),
    mk('grill', 'Cuisse de poulet grillée', 'plats', 'portion', 1490, 4), mk('bouc', 'Cuisse de poulet boucané', 'plats', 'portion', 1590, 5), mk('colp', 'Colombo de poulet', 'plats', 'portion', 1990, 6),
    mk('riz', 'Riz nature', 'accompagnements', 'portion', 290, 7), mk('d', 'Salade de fruits', 'desserts', 'portion', 590, 8)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const plats = r => r.lignes.filter(l => l.groupe === 'Plats').map(l => l.slug);
  assert.deepStrictEqual(plats(composerFrancais(C, { spe: S, type: 'unite', invites: 30 })), ['colp', 'bouc']);
  assert.strictEqual(plats(composerFrancais(C, { spe: S, type: 'unite', invites: 30, budgetCents: 1500 }))[0], 'colp'); /* petit budget : gardé */
  assert.ok(plats(composerFrancais(C, { spe: S, type: 'unite', invites: 30, essai: 1 })).includes('colp')); /* autre proposition : gardé */
});

test('antillais Entrée + plat : pas de dessert ; boudin, acras et samoussa toujours en entrée ; colombo de poulet en plat', () => {
  const S = 'buffet-antillais', mk = (slug, titre, rangement, unite, prixCents, ordre) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents, ordre });
  const L = [mk('pastel', 'Pastels de bœuf', 'entrees', 'pièce', 120, 1), mk('crab', 'Matoutou de crabe', 'entrees', 'pièce', 300, 2), mk('sam', 'Samoussa légumes', 'entrees', 'pièce', 90, 3),
    mk('acras', 'Acras de morue', 'entrees', 'pièce', 65, 4), mk('boudin', 'Boudin antillais', 'entrees', 'pièce', 150, 5),
    mk('porc', 'Colombo de porc', 'plats', 'portion', 1990, 6), mk('colp', 'Colombo de poulet', 'plats', 'portion', 1990, 7),
    mk('riz', 'Riz nature', 'accompagnements', 'portion', 290, 8), mk('d', 'Salade de fruits', 'desserts', 'portion', 590, 9)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  for (const essai of [0, 1, 2, 3]) {
    const r = composerFrancais(C, { spe: S, type: 'unite', sansDessert: true, invites: 40, essai });
    const en = r.lignes.filter(l => l.groupe === 'Entrées').map(l => l.slug);
    assert.ok(['boudin', 'acras', 'sam'].every(x => en.includes(x)), en.join(','));
    assert.ok(r.lignes.some(l => l.slug === 'colp'));
    assert.ok(!r.lignes.some(l => l.groupe === 'Desserts'));
    assert.match(r.titre, /entrée \+ plat/);
  }
  assert.ok(composerFrancais(C, { spe: S, type: 'unite', invites: 40 }).lignes.some(l => l.groupe === 'Desserts'));
});

test('antillais : Planteur maison oui = 1 litre pour 3 invités (pas sur le compositeur français)', () => {
  const S = 'buffet-antillais', L = [
    { slug: 'b1', titre: 'Buffet antillais — Entrée + plat + dessert', rubrique: 'saveurs-du-monde', sous: S, rangement: 'buffets', unite: 'personne', min: 10, prixCents: 2990 },
    { slug: 'planteur-maison', titre: 'Planteur maison · 1 litre', rubrique: 'boissons', rangement: 'alcools-forts', unite: 'litre', min: 1, prixCents: 1800 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', [L[0]]], ['boissons', [L[1]]]]) };
  const l = composerFrancais(C, { spe: S, type: 'buffet', invites: 50, planteur: true }).lignes.find(x => x.slug === 'planteur-maison');
  assert.strictEqual(l.qte, 17);
  assert.match(l.conseil, /1 litre pour 3 personnes, soit 17 litres pour 50 invités/);
  assert.ok(!composerFrancais(c, { invites: 50, planteur: true }).lignes.some(x => /planteur/i.test(x.titre)));
});

test('spécialité : budget trop petit pour les buffets, on renvoie vers les produits à l’unité', () => {
  const S = 'buffet-antillais', L = [
    { slug: 'b1', titre: 'Buffet antillais — Entrée + plat + dessert', rubrique: 'saveurs-du-monde', sous: S, rangement: 'buffets', unite: 'personne', min: 10, prixCents: 2990 },
    { slug: 'b2', titre: 'Buffet antillais — Entrée + plat ou plat + dessert', rubrique: 'saveurs-du-monde', sous: S, rangement: 'buffets', unite: 'personne', min: 10, prixCents: 2650 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const r = composerFrancais(C, { spe: S, type: 'buffet', invites: 60, budgetCents: 2000 });
  assert.strictEqual(r.lignes[0].slug, 'b2');
  assert.ok(r.messages.some(m => /Entrée \+ plat.*à l’unité/.test(m)), r.messages.join(' '));
});

test('buffet chinois : même compositeur (nems toujours en entrée, sans dessert en Entrée + plat), jamais de planteur', () => {
  const S = 'buffet-chinois', mk = (slug, titre, rangement, unite, prixCents, ordre) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents, ordre });
  const L = [mk('pot', 'Potage de crustacés', 'entrees', 'portion', 840, 1), mk('nems', 'Nems aux crevettes', 'entrees', 'pièce', 120, 2), mk('bv', 'Assortiment de bouchées vapeur', 'entrees', 'pièce', 150, 3),
    mk('lang', 'Langouste au gingembre', 'plats', 'portion', 4590, 4), mk('caj', 'Poulet aux noix de cajou', 'plats', 'portion', 1020, 5),
    mk('riz', 'Riz cantonais', 'accompagnements', 'portion', 590, 6), mk('d', 'Perles coco', 'desserts', 'pièce', 100, 7),
    { slug: 'planteur-maison', titre: 'Planteur maison · 1 litre', rubrique: 'boissons', rangement: 'alcools-forts', unite: 'litre', min: 1, prixCents: 1800 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L.slice(0, -1)], ['boissons', [L[L.length - 1]]]]) };
  for (const essai of [0, 1, 2]) {
    const r = composerFrancais(C, { spe: S, type: 'unite', sansDessert: true, invites: 40, essai, planteur: true });
    assert.ok(r.lignes.some(l => l.slug === 'nems'));
    assert.ok(!r.lignes.some(l => l.groupe === 'Desserts' || /planteur/i.test(l.titre)));
    assert.match(r.titre, /menu chinois entrée \+ plat/);
  }
  assert.ok(composerFrancais(C, { spe: S, type: 'unite', invites: 40 }).lignes.some(l => l.slug === 'caj'));
  const pd = composerFrancais(C, { spe: S, type: 'unite', sansEntree: true, invites: 40 }); /* Plat + dessert */
  assert.ok(!pd.lignes.some(l => l.groupe === 'Entrées') && pd.lignes.some(l => l.groupe === 'Desserts') && pd.lignes.some(l => l.groupe === 'Plats'));
  assert.match(pd.titre, /menu chinois plat \+ dessert/);
});

test('Sans porc (chinois et antillais, choix à l’unité) : aucun produit avec du porc, ni en cas de doute', () => {
  const S = 'buffet-antillais', mk = (slug, titre, rangement, unite, prixCents, ordre) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents, ordre });
  const L = [mk('boudin', 'Boudin antillais', 'entrees', 'pièce', 150, 1), mk('acras', 'Acras de morue', 'entrees', 'pièce', 65, 2), mk('pate', 'Mini pâté antillais au porc', 'entrees', 'pièce', 200, 3),
    mk('porc', 'Colombo de porc', 'plats', 'portion', 1990, 4), mk('colp', 'Colombo de poulet', 'plats', 'portion', 1990, 5), mk('rs', 'Rougail saucisse', 'plats', 'portion', 1590, 6),
    mk('har', 'Haricots rouges', 'accompagnements', 'portion', 290, 7), mk('riz', 'Riz nature', 'accompagnements', 'portion', 290, 8), mk('d', 'Salade de fruits', 'desserts', 'portion', 590, 9)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  for (const essai of [0, 1, 2]) for (const o of [{}, { sansDessert: true }, { sansEntree: true }]) {
    const r = composerFrancais(C, { spe: S, type: 'unite', invites: 40, essai, sansPorc: true, ...o });
    const s = r.lignes.map(l => l.slug);
    assert.ok(!s.some(x => ['boudin', 'pate', 'porc', 'rs', 'har'].includes(x)), s.join(','));
    assert.strictEqual(r.lignes.find(l => l.groupe === 'Plats')?.slug, 'colp');
    assert.match(r.titre, /sans porc/);
  }
  assert.ok(composerFrancais(C, { spe: S, type: 'unite', invites: 40 }).lignes.some(l => l.slug === 'boudin')); /* case non cochée : boudin proposé */
  assert.ok(!composerFrancais(c, { invites: 40, sansPorc: true }).titre.includes('sans porc')); /* pas sur le compositeur français */
});

test('indien et libanais : même compositeur ; formule la plus complète d’abord (« … ou … » après) ; complément à la pièce jamais ajouté', () => {
  const S = 'buffet-indien', mk = (slug, titre, rangement, unite, prixCents, min = 5) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min, prixCents });
  const L = [mk('ou', 'Buffet indien · Entrée + plat ou plat + dessert', 'buffets', 'personne', 3220, 10), mk('epd', 'Buffet indien · Entrée + plat + dessert', 'buffets', 'personne', 3110, 10),
    mk('as', 'Assortiment de samossas', 'entrees', 'pièce', 150), mk('bc', 'Butter chicken', 'plats', 'portion', 1760), mk('naan', 'Naan', 'accompagnements', 'pièce', 340), mk('gj', 'Gulab Jamun', 'desserts', 'portion', 750)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  assert.strictEqual(composerFrancais(C, { spe: S, type: 'buffet', invites: 40 }).lignes[0].slug, 'epd');
  const r = composerFrancais(C, { spe: S, type: 'buffet', invites: 40, budgetCents: 3300 });
  assert.ok(!r.lignes.some(l => l.slug === 'as'), JSON.stringify(r.lignes.map(l => [l.slug, l.qte])));
  assert.match(composerFrancais(C, { spe: S, type: 'unite', sansEntree: true, sansPorc: true, invites: 40 }).titre, /menu indien plat \+ dessert sans porc/);
});

test('buffet indien « Entrées en assortiment » : seulement des entrées, pour tous les invités', () => {
  const S = 'buffet-indien', mk = (slug, titre, rangement, unite, prixCents) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents });
  const L = [mk('sam', 'Samossas légumes', 'entrees', 'portion', 880), mk('bh', 'Oignon Bhajia', 'entrees', 'portion', 880), mk('pk', 'Mix Pakora', 'entrees', 'portion', 1020),
    mk('bc', 'Butter chicken', 'plats', 'portion', 1760), mk('naan', 'Naan', 'accompagnements', 'pièce', 340), mk('gj', 'Gulab Jamun', 'desserts', 'portion', 750)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  const r = composerFrancais(C, { spe: S, type: 'unite', seulesEntrees: true, invites: 40 });
  assert.ok(r.lignes.length && r.lignes.every(l => l.groupe === 'Entrées'), JSON.stringify(r.lignes.map(l => [l.slug, l.groupe])));
  assert.match(r.titre, /assortiment d’entrées indiennes pour 40 invités/);
  assert.ok(r.lignes.reduce((t, l) => t + l.qte, 0) >= 40);
});

test('La carte Magnolia : repas à l’assiette (une entrée, un plat, un dessert pour tous), fromage en option, art de la table, jamais de buffet', () => {
  const S = 'carte-magnolia', mk = (slug, titre, rangement, prixCents) => ({ slug, titre, rubrique: S, rangement, unite: 'personne', min: 5, prixCents });
  const L = [mk('carp', 'Carpaccio de tomates', 'entrees', 690), mk('fg', 'Foie gras', 'entrees', 790), mk('bourg', 'Bœuf bourguignon', 'plats', 2189), mk('rp', 'Rôti de porc', 'plats', 2189),
    mk('magret', 'Magret de canard', 'plats', 2849), mk('trio', 'Le trio affiné', 'fromages', 750), mk('pb', 'Paris-Brest', 'desserts', 790), mk('op', 'Opéra', 'desserts', 790),
    { slug: 'vaisselle-complete', titre: 'Vaisselle complète', rubrique: 'indispensables', unite: 'personne', min: 1, prixCents: 828 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([[S, L.slice(0, -1)], ['indispensables', [L[L.length - 1]]]]) };
  const r = composerFrancais(C, { spe: S, type: 'buffet', invites: 80, fromage: true, artTable: true });
  const g = r.lignes.map(l => [l.groupe, l.slug, l.qte]);
  assert.deepStrictEqual(r.lignes.map(l => l.groupe), ['Entrées', 'Plats', 'Plats', 'Fromage', 'Desserts', 'Art de la table'], JSON.stringify(g));
  assert.ok(r.lignes.every(l => l.qte === (l.groupe === 'Plats' ? 40 : 80)), JSON.stringify(g)); /* 2 plats : 40 + 40 */
  assert.match(r.titre, /Votre menu Magnolia \(entrée, poisson ou viande, fromage, dessert\) pour 80 invités/);
  const ep = composerFrancais(C, { spe: S, type: 'unite', sansDessert: true, invites: 80 });
  assert.deepStrictEqual(ep.lignes.map(l => l.groupe), ['Entrées', 'Plats', 'Plats']);
  const sp = composerFrancais(C, { spe: S, type: 'unite', sansEntree: true, sansPorc: true, invites: 80, essai: 1 });
  assert.ok(!sp.lignes.some(l => ['rp', 'bourg'].includes(l.slug)), JSON.stringify(sp.lignes.map(l => l.slug))); /* bourguignon : souvent des lardons */
  const b = composerFrancais(C, { spe: S, type: 'unite', invites: 80, fromage: true, budgetCents: 5000 }); /* 50 € par personne */
  assert.ok(b.totalCents <= 80 * 5000 * 1.05 && b.totalCents > 80 * 4419, b.totalCents);
  assert.ok(!b.lignes.some(l => /pack/i.test(l.titre)));
});

test('La carte Magnolia : dès 20 invités un poisson ET une viande, gardés même pour tenir ou monter le budget ; service à table 1 pour 10', () => {
  const S = 'carte-magnolia', mk = (slug, titre, rangement, prixCents) => ({ slug, titre, rubrique: S, rangement, unite: 'personne', min: 5, prixCents });
  const L = [mk('carp', 'Carpaccio de tomates', 'entrees', 690), mk('fg', 'Foie gras', 'entrees', 790), mk('bourg', 'Bœuf bourguignon', 'plats', 2189), mk('blq', 'Blanquette de veau', 'plats', 2629),
    mk('magret', 'Magret de canard', 'plats', 2849), mk('cab', 'Dos de cabillaud', 'plats', 2629), mk('saumon', 'Saumon, sauce beurre blanc', 'plats', 2849), mk('pb', 'Paris-Brest', 'desserts', 790),
    { slug: 'personnel-de-service-polyvalent', titre: 'Personnel de service', rubrique: 'personnel', unite: 'heure', min: 4, prixCents: 4188 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([[S, L.slice(0, -1)]]) };
  const poisson = l => /cabillaud|saumon/i.test(l.titre);
  for (const [budgetCents, essai] of [[0, 0], [0, 1], [0, 2], [3000, 0], [6000, 0], [4000, 3]]) {
    const r = composerFrancais(C, { spe: S, type: 'unite', sansDessert: true, invites: 40, budgetCents, essai });
    const P = r.lignes.filter(l => l.groupe === 'Plats');
    assert.strictEqual(P.length, 2, JSON.stringify(P));
    assert.ok(P.some(poisson) && P.some(l => !poisson(l)), JSON.stringify(P.map(l => l.titre)));
    assert.ok(P.every(l => l.qte === 20));
  }
  const riche = composerFrancais(C, { spe: S, type: 'unite', sansDessert: true, invites: 40, budgetCents: 6000 });
  assert.ok(riche.lignes.some(l => l.slug === 'fg')); /* gros budget : la plus belle entrée */
  assert.strictEqual(composerFrancais(C, { spe: S, type: 'unite', invites: 15 }).lignes.filter(l => l.groupe === 'Plats').length, 1);
  const pers = composerFrancais(C, { spe: S, type: 'unite', invites: 40, personnel: true }).lignes.find(l => l.groupe === 'Personnel');
  assert.strictEqual(pers?.qte, 16); /* 4 personnes × 4 h */
  assert.match(pers.conseil, /1 personne de service pour 10 invités, soit 4 pour 40 invités/);
});

test('variété des spécialités : une seule entrée aux crevettes, pas de plat aux crevettes ensuite, 2 plats viande + mer, 2 desserts', () => {
  const S = 'buffet-chinois', mk = (slug, titre, rangement, unite, prixCents, ordre) => ({ slug, titre, rubrique: 'saveurs-du-monde', sous: S, rangement, unite, min: 5, prixCents, ordre });
  const L = [mk('nems', 'Nems aux crevettes', 'entrees', 'pièce', 120, 1), mk('bc', 'Beignets de crevettes', 'entrees', 'pièce', 200, 2), mk('rc', 'Raviolis frits aux crevettes', 'entrees', 'pièce', 160, 3),
    mk('np', 'Nems au porc', 'entrees', 'pièce', 120, 4), mk('bb', 'Bouchées au bœuf', 'entrees', 'pièce', 160, 5), mk('pot', 'Potage de crustacés', 'entrees', 'portion', 840, 6),
    mk('cad', 'Crevettes à la sauce aigre-douce', 'plats', 'portion', 1330, 7), mk('pc', 'Porc au caramel', 'plats', 'portion', 1060, 8), mk('pcaj', 'Poulet aux noix de cajou', 'plats', 'portion', 1020, 9),
    mk('fp', 'Filet de poisson à la sauce citron', 'plats', 'portion', 1080, 10), mk('riz', 'Riz cantonais', 'accompagnements', 'portion', 590, 11),
    mk('pco', 'Perles coco', 'desserts', 'pièce', 100, 12), mk('mo', 'Mochi', 'desserts', 'pièce', 120, 13)];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map([['saveurs-du-monde', L]]) };
  for (const essai of [0, 1, 2, 3, 4]) for (const invites of [12, 40]) {
    const r = composerFrancais(C, { spe: S, type: 'unite', invites, essai });
    const t = r.lignes.map(l => l.titre), crev = t.filter(x => /crevette|crustac/i.test(x));
    assert.ok(crev.length <= 1, t.join(', '));
    const P = r.lignes.filter(l => l.groupe === 'Plats');
    assert.strictEqual(P.length, 2, t.join(', '));
    assert.ok(P.some(l => /poisson|crevette/i.test(l.titre)) && P.some(l => /porc|poulet/i.test(l.titre)), t.join(', '));
    assert.strictEqual(r.lignes.filter(l => l.groupe === 'Desserts').length, 2, t.join(', '));
  }
});

test('bière : choix seulement sur le moteur Buffet chinois, avec la Tsingtao', () => {
  const L = [{ slug: 'b1', titre: 'Buffet chinois', rubrique: 'saveurs-du-monde', sous: 'buffet-chinois', unite: 'personne', min: 10, prixCents: 2500, groupes: [] },
    { slug: 'heineken-canette-33-cl', titre: 'Bière Heineken · canette 33 cl', rubrique: 'boissons', unite: 'canette', min: 1, prixCents: 290 },
    { slug: 'tsingtao-33-cl', titre: 'Bière chinoise Tsingtao · 33 cl', rubrique: 'boissons', unite: 'bouteille', min: 1, prixCents: 290 },
    { slug: 'grand', titre: 'Grand Cocktail', rubrique: 'cocktails-buffets', unite: 'personne', min: 10, prixCents: 4000 }];
  const C = { bySlug: new Map(L.map(p => [p.slug, p])), byRub: new Map() };
  for (const p of L) { if (!C.byRub.has(p.rubrique)) C.byRub.set(p.rubrique, []); C.byRub.get(p.rubrique).push(p); }
  const bi = r => r.lignes.filter(l => l.groupe === 'Bière').map(l => l.slug);
  assert.deepStrictEqual(bi(composerFrancais(C, { invites: 20, biere: true, spe: 'buffet-chinois' })), ['tsingtao-33-cl']);
  assert.strictEqual(composerFrancais(C, { invites: 20, biere: true, spe: 'buffet-chinois' }).lignes.find(l => l.groupe === 'Bière').qte, 10); /* 1 pour 2 invités */
  assert.deepStrictEqual(bi(composerFrancais(C, { invites: 20, biere: true })), []); /* plus de bière sur les autres moteurs */
  assert.deepStrictEqual(bi(composerFrancais(C, { invites: 20, biere: true, spe: 'buffet-antillais' })), []);
  assert.deepStrictEqual(bi(composerFrancais(C, { invites: 20, boissons: true, spe: 'buffet-chinois' })), []); /* choix Bière sur Non */
});
