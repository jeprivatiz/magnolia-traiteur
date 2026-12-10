'use strict';
/* « 👁 Voir le devis » : l'équipe voit le devis comme le client, même en brouillon, sans l'envoyer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('aperçu du devis réservé à l’équipe, brouillon non envoyé', async () => {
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
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test' } });
    const nv = await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } });
    const id = nv.j.id; assert.ok(id, JSON.stringify(nv.j));
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }] } });
    const ap = await call('/api/admin/devis/' + id + '/apercu');
    assert.equal(ap.status, 200);
    assert.match(ap.j, /Aperçu du devis/);
    assert.match(ap.j, /Colombo de poulet/);
    assert.match(ap.j, /doc-h"><div>[\s\S]{0,4000}?<p class="doc-livr">Livraison sur Paris et toute l’Île-de-France, 7 j\/7<\/p><p class="small">/, 'livraison Paris + IDF sous le logo, avant l’adresse');
    assert.match(ap.j, /125,00/);
    assert.doesNotMatch(ap.j, /data-sign=/, 'pas de signature possible depuis l’aperçu');
    assert.match(ap.j, /Règlement de la totalité, soit <b>125,00/, 'commande sous 800 € : totalité');
    assert.match(ap.j, /Conditions générales de vente<\/h2>/);
    assert.match(ap.j, /Article 7 · Matériel, vides et déchets/);
    assert.doesNotMatch(ap.j, /69 € HT/);
    assert.match(ap.j, /tribunal de commerce d’Évry/, 'CGV remplies depuis Mon entreprise');
    assert.match(ap.j, /SIREN 992 979 856/); assert.doesNotMatch(ap.j, /\{\{/);
    const R = (await call('/api/admin/site')).j;
    await call('/api/admin/site', { method: 'PUT', body: { entreprise: { ...R.entreprise, ape: '5621Z', siret: '992 979 856 00012', mediateur: 'CM2C' } } });
    const ap2 = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.match(ap2, /APE 5621Z/); assert.match(ap2, /SIRET 992 979 856 00012/); assert.match(ap2, /le médiateur CM2C/);
    assert.doesNotMatch(ap.j, /À compléter/);
    const apres = (await call('/api/admin/devis/' + id)).j;
    assert.equal(apres.statut, 'brouillon'); assert.ok(!apres.vuLe && !(apres.envois || []).length, 'rien envoyé, pas marqué « vu »');
    assert.equal((await call('/devis/' + d.token)).status, 404, 'le client ne voit toujours pas le brouillon');
    const dup = await call('/api/admin/actions/dupliquer-devis/' + id, { method: 'POST', body: {} });
    assert.equal(dup.status, 200, JSON.stringify(dup.j));
    const copie = (await call('/api/admin/devis/' + dup.j.id)).j;
    assert.notEqual(copie.numero, d.numero); assert.notEqual(copie.token, d.token);
    assert.equal(copie.statut, 'brouillon'); assert.equal(copie.clientId, cl.j.id); assert.equal(copie.lignes[0].designation, 'Colombo de poulet');
    assert.equal((await call('/api/admin/devis/' + dup.j.id, { method: 'DELETE' })).status, 200, 'un brouillon s’efface');
    assert.equal((await call('/api/admin/devis/' + dup.j.id)).status, 404);
    // envoi groupé : deux devis du même client dans un seul message
    const d2 = (await call('/api/admin/actions/dupliquer-devis/' + id, { method: 'POST', body: {} })).j;
    const d2v = (await call('/api/admin/devis/' + d2.id)).j;
    await call('/api/admin/devis/' + d2.id, { method: 'PUT', body: { ...d2v, titre: 'Formule prestige' } });
    const ap3 = await call('/api/admin/actions/envoyer-devis-groupe', { method: 'POST', body: { ids: [id, d2.id], apercu: true } });
    assert.equal(ap3.status, 200, JSON.stringify(ap3.j));
    assert.match(ap3.j.sujet, /Vos 2 devis/); assert.match(ap3.j.html, /Proposition A/); assert.match(ap3.j.html, /Formule prestige/);
    assert.equal((await call('/api/admin/devis/' + id)).j.statut, 'brouillon', 'aperçu : rien envoyé');
    const env = await call('/api/admin/actions/envoyer-devis-groupe', { method: 'POST', body: { ids: [id, d2.id], canaux: ['email'] } });
    assert.equal(env.status, 200, JSON.stringify(env.j)); assert.equal(env.j.nb, 2);
    for (const x of [id, d2.id]) assert.equal((await call('/api/admin/devis/' + x)).j.statut, 'envoye');
    const autre = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Autre', email: 'autre@example.test' } });
    const d3 = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: autre.j.id } })).j;
    const d3v = (await call('/api/admin/devis/' + d3.id)).j;
    await call('/api/admin/devis/' + d3.id, { method: 'PUT', body: { ...d3v, lignes: [{ designation: 'X', qte: 1, unite: 'forfait', puCents: 100, tva: 10 }] } });
    assert.equal((await call('/api/admin/actions/envoyer-devis-groupe', { method: 'POST', body: { ids: [id, d3.id], apercu: true } })).status, 400, 'clients différents refusés');
    cookie = '';
    assert.equal((await call('/api/admin/devis/' + id + '/apercu')).status, 401);
  } finally { srv.close(); }
});

test('règle d’acompte : totalité sous 800 € TTC, 50 % au-dessus, pourcentage forcé possible', () => {
  const { regleAcompte } = require('../server/devis');
  assert.deepEqual([regleAcompte(79999).pct, regleAcompte(80000).pct, regleAcompte(150000).cents], [100, 50, 75000]);
  assert.equal(regleAcompte(150000, { acomptePct: 30 }).pct, 30);
  assert.equal(regleAcompte(150000, { acomptePct: null }).pct, 50);
  assert.equal(regleAcompte(50000, {}, { seuilAcompteCents: 40000, acomptePct: 40 }).pct, 40);
});

test('pas de paiement en 2 fois si l’événement a lieu dans moins de 10 jours', () => {
  const { regleAcompte } = require('../server/devis');
  const now = new Date('2026-11-24T10:00:00Z');
  assert.equal(regleAcompte(150000, { evenement: { date: '2026-11-30' } }, {}, now).raison, 'proche');
  assert.equal(regleAcompte(150000, { evenement: { date: '2026-11-30' } }, {}, now).pct, 100);
  assert.equal(regleAcompte(150000, { evenement: { date: '2026-12-10' } }, {}, now).pct, 50);
  assert.equal(regleAcompte(150000, { evenement: { date: '2026-11-30' }, signature: { at: '2026-11-01T10:00:00Z' } }, {}, now).pct, 50, 'signé assez tôt : reste en 2 fois');
});

test('CGV de traiteur : matériel repris par Magnolia, 800 €, 10 jours, tribunal d’Évry', () => {
  const t = require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'cgv-traiteur.txt'), 'utf8');
  assert.match(t, /récupère elle-même son matériel, ses vides et ses déchets/);
  assert.match(t, /inférieur à 800 € TTC/); assert.match(t, /dans les 10 jours qui suivent la signature/);
  assert.match(t, /\{\{tribunal\}\}/); assert.match(t, /\{\{identite\}\}/);
  assert.doesNotMatch(t, /69 € HT|LIEU MAGNOLIA|caution(?! non encaissé)/i);
});
