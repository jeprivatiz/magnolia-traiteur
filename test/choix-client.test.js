'use strict';
/* Le client coche ses choix de formule sur son devis (Jean-Luc, 2026-12-18) : « 6 mezzés, 1 plat, 1 dessert : ils cochent,
   et quand ils valident, on sait exactement ce qu'ils ont commandé ». Signature bloquée tant qu'un choix manque. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CF = require('../server/choix-client');

const P = {
  slug: 'buffet-x', rubrique: 'saveurs-du-monde', groupes: [
    { id: 'mezzes', titre: 'Vos 6 mezzés au choix', max: 6, exact: true, mode: 'assortiment', options: ['Houmous', 'Taboulé', 'Moutabal', 'Falafel', 'Kebbé', 'Fattouche', 'Sanbousek', 'Labné'].map((l, i) => ({ id: 'm' + i, label: l, supCents: 0 })) },
    { id: 'plats', titre: 'Vos plats', max: 2, exact: false, mode: 'quantites', options: [{ id: 'kefta', label: 'Kefta : viande de bœuf hachée', supCents: 0 }, { id: 'chich', label: 'Chich taouk', supCents: 0 }, { id: 'lambi', label: 'Lambi', supCents: 400 }] },
    { id: 'compris', titre: 'Compris', compris: true, options: [{ id: 'pain', label: 'Pain' }, { id: 'sauce', label: 'Sauce' }] },
    { id: 'options', titre: 'Naan', facultatif: true, options: [{ id: 'n', label: 'Naan', supCents: 200 }, { id: 'n2', label: 'Naan 2', supCents: 200 }] },
  ],
};
const by = new Map([[P.slug, P]]);

test('groupes à cocher, choix lus sur la ligne, maximum et suppléments', () => {
  const g = CF.groupes(P);
  assert.deepEqual(g.map(x => [x.id, x.min, x.max]), [['mezzes', 6, 6], ['plats', 1, 2]]);
  const d = { lignes: [{ type: 'produit', produit: 'buffet-x', designation: 'Buffet', qte: 40, detail: 'Note : mezzés : houmous, taboulé ; plat : kefta, lambi' }] };
  const [f] = CF.formules(d, by);
  assert.deepEqual(f.choix, { mezzes: ['m0', 'm1'], plats: ['kefta'] }, 'cochés d’après la note, jamais le supplément');
  assert.equal(f.complet, false);
  const cf = CF.enregistrer(d, by, f.cle, { mezzes: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6'], plats: ['lambi', 'chich', 'zzz'] }, 'client');
  assert.deepEqual(cf['buffet-x#0'].groupes, { mezzes: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'], plats: ['chich'] });
  const f2 = CF.formules({ ...d, choixFormules: cf }, by)[0];
  assert.equal(f2.complet, true);
  assert.match(CF.texte(f2), /^Mezzés : Houmous, Taboulé, Moutabal, Falafel, Kebbé, Fattouche · Plats : Chich taouk$/);
  assert.equal(CF.groupes({ ...P, rubrique: 'plateaux-repas' }).length, 0, 'plateaux repas : pas concernés');
});

test('page du devis : cases à cocher, signature bloquée, choix gardés et repris sur le bon de commande', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sans = false } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, ...(sans ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !sans) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const slug = 'buffet-libanais-6-mezzes-1-plat-1-dessert';
    const p = (await call('/api/admin/produits/' + slug)).j;
    assert.ok(p.groupes?.length, 'fiche libanaise présente');
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Nadia Karam', email: 'nadia@example.test' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d0 = (await call('/api/admin/devis/' + id)).j;
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d0, evenement: { type: 'Mariage', date, invites: 40 }, lignes: [{ type: 'produit', produit: slug, designation: p.titre, detail: 'Note : mezzés : houmous, taboulé', qte: 40, unite: 'personne', puCents: p.prixCents, coutCents: 1000, tva: 10 }] } });
    const env = await call('/api/admin/actions/envoyer-devis/' + id, { method: 'POST', body: { canaux: ['email'] } });
    assert.equal(env.status, 200, JSON.stringify(env.j));
    const d = (await call('/api/admin/devis/' + id)).j;
    let page = (await call('/devis/' + d.token, { sans: true })).j;
    assert.match(page, /data-fc="buffet-libanais-6-mezzes-1-plat-1-dessert#0"/);
    assert.match(page, /Choisissez-en 6/);
    assert.match(page, /Avant de signer : cochez vos choix/);
    assert.match(page, /value="houmous" checked/, 'houmous coché d’après la note');
    /* signature refusée tant que tout n'est pas choisi */
    const refus = await call(`/api/devis/${d.token}/accepter`, { method: 'POST', body: { nom: 'Nadia KARAM', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' }, sans: true });
    assert.equal(refus.status, 400); assert.match(refus.j.error, /Cochez d’abord/);
    const G = Object.fromEntries(p.groupes.map(g => [g.id, g.options.map(o => o.id)]));
    const choix = { mezzes: G.mezzes.slice(0, 6), plats: G.plats.slice(0, 1), accompagnements: G.accompagnements.slice(0, 2), desserts: G.desserts.slice(0, 1) };
    const sv = await call(`/api/devis/${d.token}/choix`, { method: 'POST', body: { cle: slug + '#0', choix }, sans: true });
    assert.equal(sv.status, 200, JSON.stringify(sv.j)); assert.equal(sv.j.tout, true);
    /* un enregistrement du back-office (onglet ouvert avant) ne les efface pas */
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, intro: 'Bonjour' } });
    assert.deepEqual((await call('/api/admin/devis/' + id)).j.choixFormules[slug + '#0'].groupes.mezzes, choix.mezzes);
    const ok = await call(`/api/devis/${d.token}/accepter`, { method: 'POST', body: { nom: 'Nadia KARAM', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' }, sans: true });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    page = (await call('/devis/' + d.token, { sans: true })).j;
    assert.match(page, /✅ Vos choix/); assert.doesNotMatch(page, /type="checkbox" name="fc-/);
    const adm = (await call(`/api/admin/devis/${id}/choix`)).j.formules;
    assert.equal(adm[0].complet, true); assert.equal(adm[0].enregistre.par, 'client');
    /* le commercial peut les changer */
    const ch = await call(`/api/admin/devis/${id}/choix`, { method: 'POST', body: { cle: slug + '#0', choix: { ...choix, plats: G.plats.slice(1, 2) } } });
    assert.equal(ch.status, 200, JSON.stringify(ch.j)); assert.match(ch.j.formules[0].enregistre.par, /\S/);
    /* bon de commande : les choix deviennent des éléments à cocher */
    const bon = (await call('/api/admin/prepa/' + id)).j.bon;
    const l = bon.lignes.find(x => x.produit === slug);
    const noms = l.items.map(x => x.nom);
    const opt = gid => p.groupes.find(g => g.id === gid).options;
    assert.ok(noms.includes(opt('mezzes')[0].label), JSON.stringify(noms));
    assert.ok(noms.includes(opt('plats')[1].label)); assert.ok(!noms.includes(opt('plats')[0].label));
    assert.equal(l.items.find(x => x.nom === opt('mezzes')[0].label).n, 40);
  } finally { srv.close(); }
});
