'use strict';
/* Allergènes des plateaux (Jean-Luc, 2026-12-08 : « ajouter à chaque fiche de plateau un champ pour renseigner les allergènes,
   pour que le client connaisse exactement les allergènes ») : plateaux achetés de Gestion des plateaux → formule → site, devis, bon. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PM = require('../server/plateaux-metro');

test('plateaux achetés : champ allergènes gardé, pré-remplissage d’après la composition, union par formule', () => {
  const [x] = PM.netteListe([{ id: 'mini-wraps', nom: 'Mini wraps', allergenes: ['Lait', 'Gluten', 'Gluten', 'Inventé'], allergenesAuto: true }]);
  assert.deepEqual(x.allergenes, ['Gluten', 'Lait']);
  assert.equal(x.allergenesAuto, true);
  const [y] = PM.netteListe([{ id: 'pain-surprise', nom: 'Pain surprise', sansAllergene: true }]);
  assert.equal(y.sansAllergene, true); assert.equal(y.allergenes, undefined);
  const r = PM.preRemplirAllergenes([
    { id: 'mini-wraps', nom: 'Mini wraps', composition: '12 wraps au saumon\n12 wraps au fromage de chèvre' },
    { id: 'petits-fours', nom: 'Petits fours' },
    { id: 'deja', nom: 'Déjà fait', allergenes: ['Lupin'] },
  ]);
  assert.deepEqual(r.remplis, ['Mini wraps']); assert.deepEqual(r.vides, ['Petits fours']);
  assert.ok(r.liste[0].allergenes.includes('Poissons') && r.liste[0].allergenes.includes('Lait') && r.liste[0].allergenesAuto);
  assert.deepEqual(r.liste[2].allergenes, ['Lupin']);
  assert.deepEqual(PM.allergenesFormule({ plateaux: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }, [{ id: 'a', allergenes: ['Lait'] }, { id: 'b', allergenes: ['Gluten', 'Lait'] }, { id: 'c', archive: true, allergenes: ['Lupin'] }]), ['Gluten', 'Lait']);
});

test('allergènes d’un plateau coché → fiche de la formule, devis et bon de préparation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const M = (await call('/api/admin/metro')).j;
    assert.ok(M.allergenesReprise, 'récap des allergènes pré-remplis');
    /* plateaux repas du catalogue : tous ont des allergènes (ou « aucun ») après la reprise */
    const G = (await call('/api/admin/plateaux')).j.gestion;
    assert.ok(G.length > 5);
    const sans = G.filter(p => !p.allergenes.length && !p.sansAllergene && p.etat === 'vente');
    assert.ok(sans.length <= 2, 'plateaux en vente sans allergènes : ' + sans.map(p => p.nom).join(', '));
    /* « Cocher d'après la composition » */
    const pr = (await call('/api/admin/metro/allergenes-proposes', { method: 'POST', body: { nom: 'Mini clubs', composition: 'Club saumon\nClub œuf mayonnaise' } })).j;
    assert.ok(pr.allergenes.includes('Œufs') && pr.allergenes.includes('Poissons'), JSON.stringify(pr));
    /* Lupin coché sur un plateau du Petit cocktail Magnolia */
    const pcm = M.formules.find(f => /^petit-cocktail-magnolia/.test(f.slug));
    const plateaux = M.plateaux.map(x => x.id === 'mini-wraps' ? { ...x, allergenes: ['Lupin'], allergenesAuto: false } : x);
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux, formules: { [pcm.slug]: { piecesParPers: 18, plateaux: [{ id: 'mini-wraps' }] } } } })).status, 200);
    const M2 = (await call('/api/admin/metro')).j;
    assert.deepEqual(M2.plateaux.find(x => x.id === 'mini-wraps').allergenes, ['Lupin']);
    const c = await app.locals.catalogue.get(), p = c.bySlug.get(pcm.slug);
    assert.ok(p.allergenesPlateaux.includes('Lupin'));
    const page = await (await fetch(`${base}/${p.rubrique}/${p.slug}`)).text();
    assert.match(page, /<span>Lupin<\/span>/);
    /* devis : bloc « Allergènes de votre commande » */
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, lignes: [{ produit: p.slug, designation: p.titre, qte: 20, unite: 'personne', puCents: p.prixCents || 2000, tva: 10 }] } });
    const ap = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.match(ap, /Allergènes de votre commande/);
    assert.match(ap, /<span>Lupin<\/span>/);
    assert.match(ap, /Merci de nous contacter pour parler des produits/);
    /* boissons (sodas, jus, eaux, vins, glaçons…) jamais dans le tableau des allergènes (Jean-Luc, 2026-12-09) */
    const bois = c.produits.filter(x => x.rubrique === 'boissons');
    const coca = bois.find(x => /coca/i.test(x.titre)), vin = bois.find(x => (x.allergenes || []).length), glace = c.produits.find(x => /gla[cç]ons?/i.test(x.titre));
    assert.ok(coca && vin && glace, 'boissons de la cave trouvées');
    const lb = [coca, vin, glace].map(x => ({ produit: x.slug, designation: x.titre, qte: 2, unite: 'u', puCents: x.prixCents || 500, tva: x.tva || 10 }));
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, lignes: [{ produit: p.slug, designation: p.titre, qte: 20, unite: 'personne', puCents: p.prixCents || 2000, tva: 10 }, ...lb] } });
    const ap2 = (await call('/api/admin/devis/' + id + '/apercu')).j;
    const tab = /<table class="tab-al">([\s\S]*?)<\/table>/.exec(ap2)[1];
    assert.match(tab, /<span>Lupin<\/span>/);
    for (const x of [coca, vin, glace]) assert.ok(!tab.includes(x.titre.split('\n')[0].replace(/\*\*/g, '').slice(0, 15)), x.titre + ' ne doit pas être dans les allergènes');
    assert.equal((tab.match(/<tr>/g) || []).length, 1);
  } finally { srv.close(); }
});
