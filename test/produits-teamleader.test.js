'use strict';
/* Dossier « Produits Teamleader » (Jean-Luc, 2026-12-28) : import, doublons, devis, jamais sur le site */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ecrireXlsx } = require('../server/tableur');
const TL = require('../server/produits-teamleader');
const SECTIONS = require('../public/js/devis-sections');

test('description Teamleader : texte propre, prix HT passés en TTC, liens et téléphones retirés', () => {
  const t = TL.texteDescription('<p><a href="https://x.fr/p"><strong>PÉNICHE TEST</strong></a></p><p><a href="https://x.fr">CLIQUEZ ICI</a> pour accéder à la fiche.</p><ul><li>50 invités</li><li><p>Heure en plus : 229€ HT/heure</p></li><li>Pain : 2 €</li></ul><p>Appelez le 06 11 22 33 44</p><p>Par Magnolia for Event &amp; ses chefs</p>', { nom: 'Péniche test', tva: 20 });
  assert.equal(t, '- 50 invités\n- Heure en plus : 274,80 € TTC/heure\n- Pain : 2 €\nPar Magnolia Traiteur & ses chefs');
});

test('une ligne du dossier garde sa section dans le devis', () => {
  const l = { designation: 'Bagatelle', qte: 1, puCents: 100, section: 'lieu' };
  assert.equal(SECTIONS.sectionDe(l), 'lieu');
  const r = SECTIONS.lieuEnTete(SECTIONS.ranger([{ designation: 'Tireuse', section: 'options' }, l]));
  assert.deepEqual(r.map(x => x.designation), ['Lieu de réception', 'Bagatelle', 'Options', 'Tireuse']);
  assert.equal(SECTIONS.typeDevis({ lignes: r }), 'L');
  assert.equal(SECTIONS.sectionDe({ designation: 'x', section: 'constructor' }), 'observation');
});

test('dossier Teamleader : import, droits, devis du client, fiche au catalogue', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body, form } = {}) => {
    const r = await fetch(base + u, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) });
    const c = r.headers.getSetCookie().find(x => x.startsWith('mg_s=')); if (c) cookie = c.split(';')[0];
    const texte = await r.text(); let j = {}; try { j = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, j, texte }; }; };
  const chef = session(), romain = session(), visiteur = session();
  const visible = (await store.list('produits')).map(d => d.data).find(p => p.statut !== 'masque' && !/\*/.test(p.titre));
  const fichier = () => { const fd = new FormData(); fd.append('fichier', new Blob([ecrireXlsx([{ nom: 'P', lignes: [
    ['Nom', 'Description', 'Prix', 'Prix d\'achat total', 'TARIFS CLIENT/INTERNET/APPEL', 'TVA', 'Famille', 'Unité', 'Minimum'],
    ['PENICHE BAGATELLE -', '<p>Belle péniche</p><ul><li>50 invités</li></ul>', 1000, 800, 'NOTE INTERNE SECRETE', 20, 'Lieu de réception', 'forfait', 1],
    ['Fût de cidre', '<p>Frais</p>', 125, 80, '', 20, 'Boissons alcoolisées', 'unité', 1],
    ['FUT DE CIDRE', '', 125, 80, '', 20, '', '', ''],
    ['Écailler', '', 490, 300, '', 20, 'Personnel', 'forfait', 1],
    [visible.titre.toUpperCase(), '', 10, 5, '', 10, '', '', ''],
    ['Sans prix', '', '', '', '', 20, '', '', ''],
  ] }])]), 'produits.xlsx'); return fd; };
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Romain', nomFamille: 'Goujon', email: 'r@magnolia.test', password: 'provisoire-123', droits: {} } });
    await romain('/api/auth/login', { method: 'POST', body: { email: 'r@magnolia.test', password: 'provisoire-123' } });
    assert.equal((await romain('/api/admin/actions/produits-tl/importer', { method: 'POST', form: fichier() })).status, 403);
    let r = await chef('/api/admin/actions/produits-tl/importer', { method: 'POST', form: fichier() });
    assert.equal(r.status, 200); assert.equal(r.j.ajoutes, 3);
    assert.deepEqual(r.j.ecartes.map(x => x.raison).sort(), ['déjà au catalogue', 'en double dans le fichier', 'prix illisible']);
    assert.ok(!JSON.stringify(await store.list('produitsTl')).includes('SECRETE'), 'notes internes jamais enregistrées');

    /* prix TTC, modifié à la main = gardé, second import sans doublon */
    const p = (await romain('/api/admin/produits-tl/peniche-bagatelle')).j;
    assert.deepEqual([p.nom, p.prixCents, p.coutCents, p.tva, p.section, p.descriptif], ['PENICHE BAGATELLE', 120000, 96000, 20, 'lieu', 'Belle péniche\n- 50 invités']);
    assert.equal((await romain('/api/admin/produits-tl/peniche-bagatelle', { method: 'PUT', body: p })).status, 403);
    assert.equal((await chef('/api/admin/produits-tl/peniche-bagatelle', { method: 'PUT', body: { ...p, prixCents: 130000 } })).status, 200);
    r = await chef('/api/admin/actions/produits-tl/importer', { method: 'POST', form: fichier() });
    assert.equal(r.j.ajoutes, 0); assert.equal((await store.list('produitsTl')).length, 3);
    assert.equal((await store.get('produitsTl/peniche-bagatelle')).prixCents, 130000);

    /* jamais public */
    assert.equal((await visiteur('/api/admin/produits-tl')).status, 401);
    assert.ok(!(await visiteur('/boutique')).texte.includes('BAGATELLE'));

    /* devis du commercial : prix du personnel gardé, description montrée au client et protégée, achat jamais montré */
    const lignes = [{ designation: 'PENICHE BAGATELLE', descriptif: 'Belle péniche\nEQUIPEMENTS :\n- 50 invités <b>', qte: 1, unite: 'forfait', puCents: 130000, coutCents: 96000, tva: 20, section: 'lieu', produitTl: 'peniche-bagatelle' },
      { designation: 'Écailler', descriptif: '', qte: 1, unite: 'forfait', puCents: 58800, coutCents: 36000, tva: 20, section: 'personnel', produitTl: 'ecailler' }];
    const nv = (await romain('/api/admin/actions/devis-vierge', { method: 'POST', body: {} })).j;
    const d = (await romain('/api/admin/devis/' + nv.id)).j;
    assert.equal((await romain('/api/admin/devis/' + nv.id, { method: 'PUT', body: { ...d, lignes } })).status, 200);
    const L = (await store.get('devis/' + nv.id)).lignes.filter(x => x.type !== 'titre');
    assert.equal(L[0].descriptif, lignes[0].descriptif); assert.equal(L.find(x => x.produitTl === 'ecailler').puCents, 58800);
    const page = (await romain(`/api/admin/devis/${nv.id}/apercu`)).texte;
    assert.ok(page.includes('<li>50 invités &lt;b&gt;</li>')); assert.ok(page.includes('Equipements')); assert.ok(!page.includes('960,00'));

    /* au catalogue : fiche masquée, le produit reste dans le dossier tant qu'elle n'est pas visible */
    r = await chef('/api/admin/actions/produits-tl/fut-de-cidre/fiche', { method: 'POST', body: {} });
    const fiche = await store.get('produits/' + r.j.slug); assert.equal(fiche.statut, 'masque'); assert.equal(fiche.prixCents, 15000);
    const noms = async () => (await romain('/api/admin/produits-tl')).j.map(x => x.id).sort();
    assert.deepEqual(await noms(), ['ecailler', 'fut-de-cidre', 'peniche-bagatelle']);
    assert.equal((await chef('/api/admin/produits/' + r.j.slug, { method: 'PUT', body: { ...fiche, statut: 'visible' } })).status, 200);
    assert.deepEqual(await noms(), ['ecailler', 'peniche-bagatelle']);
    assert.equal((await chef('/api/admin/actions/produits-tl/peniche-bagatelle/fiche', { method: 'POST', body: {} })).status, 400);
    assert.equal((await chef('/api/admin/produits-tl/ecailler', { method: 'DELETE' })).status, 200);
    assert.deepEqual(await noms(), ['peniche-bagatelle']);
  } finally { srv.close(); srv.closeAllConnections(); }
});

test('reprise du dossier : doublons mis de côté (rien d’effacé), familles posées, corrections à la main gardées, une seule fois', async () => {
  const D = new Map(), store = { get: async k => D.get(k) || null, set: async (k, v) => void D.set(k, v), list: async c => [...D].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) };
  const h = n => require('crypto').createHash('sha1').update(TL.cle(n)).digest('hex').slice(0, 12);
  const C = { raisons: ['Déjà au catalogue'], produits: { [h('Magicien')]: 0, [h('Mime')]: 0, [h('Tente 3 x 3')]: ['options', 'tente', 1], [h('Resto')]: ['lieu', 'forfait', 1] } };
  const p = (nom, x) => ({ nom, prixCents: 100, section: 'observation', unite: 'unité', min: 1, ...x });
  D.set('produitsTl/a', p('MAGICIEN')); D.set('produitsTl/b', p('Tente 3 x 3')); D.set('produitsTl/c', p('Resto', { modifieLe: 'x', prixCents: 5 })); D.set('produitsTl/d', p('Mime', { modifieLe: 'x' })); D.set('produitsTl/e', p('Inconnu'));
  const r = await TL.reprise(store, C);
  assert.deepEqual([r.cotes, r.classes], [1, 2]);
  assert.equal(D.get('produitsTl/a').cote, 'Déjà au catalogue');
  assert.deepEqual([D.get('produitsTl/b').section, D.get('produitsTl/b').unite], ['options', 'tente']);
  assert.deepEqual([D.get('produitsTl/c').section, D.get('produitsTl/c').prixCents], ['lieu', 5]);
  assert.ok(!D.get('produitsTl/d').cote && !D.get('produitsTl/e').cote);
  assert.equal(await TL.reprise(store, C), null);
});
