'use strict';
/* Barbara et les lieux de réception (Jean-Luc 2026-12-12 : « que Barbara puisse accéder aux tarifs des lieux pour les mettre à jour,
   autant que le catalogue ») : lecture, filtres, prix d'achat caché sans le droit, carte avant → après, enregistrement par le Tableau des lieux. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : lire et mettre à jour les tarifs des lieux, avec les droits de la personne', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null, sys = '';
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ system, messages }) => { sys = [].concat(system).map(b => b.text ?? b).join('\n'); return scenario(messages); }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const jar = { c: '' };
  const call = async (u, { method = 'GET', body } = {}, j = jar) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: j.c }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) j.c = sc.split(';')[0]; const t = await r.text(); let x; try { x = JSON.parse(t); } catch { x = t; } return { status: r.status, j: x }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Très bien.' }] }; }; };
  const parle = async (message, sc, j = jar) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }, j); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const S = app.locals.store;
    await S.set('lieux/peniche-test', { slug: 'peniche-test', nom: 'Péniche Zéphyr', type: 'Péniche', ville: 'Paris', departement: '75', cp: '75015', capacite: 120, prixTexte: '', statut: 'visible' });
    await S.set('lieux/loft-test', { slug: 'loft-test', nom: 'Loft Orion', type: 'Loft', ville: 'Boulogne-Billancourt', departement: '92', capacite: 80, prixTexte: 'À partir de 1 800 € HT', coutCents: 120000, statut: 'masque' });
    app.locals.catalogue?.invalidate?.();

    /* lecture : un lieu par son nom, fiche ouverte à gauche */
    let r = await parle('Combien coûte le loft Orion ?', outil('lieu', { texte: 'loft orion' }));
    assert.equal(retour.trouve, 'exact'); assert.equal(retour.lieux[0].prixAffiche, 'À partir de 1 800 € HT'); assert.match(retour.lieux[0].prixAchatHT, /^1.200,00 €$/); assert.equal(retour.lieux[0].statut, 'masqué');
    assert.equal(r.montrer.lien, '#/lieux/loft-test');
    assert.match(sys, /LIEUX DE RÉCEPTION/);
    /* liste : sans prix, masqués compris, département, capacité */
    r = await parle('Les lieux sans prix', outil('liste_lieux', { sansPrix: true }));
    assert.ok(retour.lieux.some(l => l.lieuId === 'peniche-test')); assert.ok(!retour.lieux.some(l => l.lieuId === 'loft-test'));
    r = await parle('Les lieux du 92 pour 50', outil('liste_lieux', { departement: '92', capaciteMin: 50 }));
    assert.ok(retour.lieux.some(l => l.lieuId === 'loft-test')); assert.ok(retour.lieux.every(l => String(l.departement).startsWith('92') && l.capacite >= 50)); assert.equal(r.montrer.lien, '#/lieux/tableau');
    r = await parle('Le lieu Orion masqué', outil('liste_lieux', { texte: 'orion', site: 'masque' }));
    assert.deepEqual(retour.lieux.map(l => l.lieuId), ['loft-test']); assert.equal(r.montrer.lien, '#/lieux/loft-test');
    r = await parle('Les péniches', outil('liste_lieux', { type: 'péniches' }));
    assert.ok(retour.lieux.length && retour.lieux.every(l => /p[ée]niche/i.test(l.type)), JSON.stringify(retour.lieux.map(l => l.type)));

    /* mise à jour en lot (comme d'après un Excel) : carte avant → après, rien d'enregistré avant le oui */
    r = await parle('Mets ces tarifs', outil('proposer_modif_lieu', { modifs: [{ lieuId: 'peniche-test', prixAffiche: 'À partir de 2 500 € HT', prixAchatHT: 1700, capaciteAssis: 90 }, { lieuId: 'loft-test', prixAffiche: 'À partir de 1 800 € HT' }, { lieuId: 'inconnu' }] }));
    const p = r.propositions[0];
    assert.equal(p.type, 'lieux'); assert.equal(p.lieux.length, 1, 'le loft ne change pas'); assert.deepEqual(retour.introuvables, ['inconnu']);
    assert.deepEqual(p.lieux[0].champs, { prixTexte: 'À partir de 2 500 € HT', coutCents: '1700,00', capaciteAssis: 90 });
    assert.equal(r.montrer.lien, '#/lieux/peniche-test');
    assert.equal((await S.get('lieux/peniche-test')).prixTexte, '', 'rien avant le oui');
    /* le oui : la carte enregistre par le Tableau des lieux */
    const ok = await call('/api/admin/lieux-tableau', { method: 'POST', body: { lignes: [{ id: p.lieux[0].lieuId, champs: p.lieux[0].champs }] } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    const apres = await S.get('lieux/peniche-test');
    assert.equal(apres.prixTexte, 'À partir de 2 500 € HT'); assert.equal(apres.coutCents, 170000); assert.equal(apres.capaciteAssis, 90); assert.equal(apres.nom, 'Péniche Zéphyr');

    /* un commercial sans droit des prix : pas de prix d'achat, pas de changement de tarif, route refusée */
    assert.equal((await call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'julie@magnolia.test', prenom: 'Julie', nomFamille: 'MARTIN', password: 'mot-de-passe-3-essai', droits: { diffusion: true, produits: true } } })).status, 200);
    const julie = { c: '' };
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'julie@magnolia.test', password: 'mot-de-passe-3-essai' } }, julie)).status, 200);
    await parle('Le loft Orion', outil('lieu', { texte: 'Orion' }), julie);
    assert.equal(retour.lieux[0].prixAchatHT, undefined, 'prix d’achat jamais montré sans le droit');
    r = await parle('Mets-le à 3000', outil('proposer_modif_lieu', { modifs: [{ lieuId: 'loft-test', prixAffiche: '3 000 € HT', prixAchatHT: 2000 }] }), julie);
    assert.equal(r.propositions?.length || 0, 0); assert.match(retour.erreur, /Modifier les prix/);
    r = await parle('Passe sa capacité à 100', outil('proposer_modif_lieu', { modifs: [{ lieuId: 'loft-test', capacite: 100 }] }), julie);
    assert.equal(r.propositions[0].lieux[0].champs.capacite, 100);
    assert.equal((await call('/api/admin/lieux-tableau', { method: 'POST', body: { lignes: [{ id: 'loft-test', champs: { prixTexte: '1 €' } }] } }, julie)).status, 403);
    assert.equal((await call('/api/admin/lieux-tableau', { method: 'POST', body: { lignes: [{ id: 'loft-test', champs: { capacite: 100 } }] } }, julie)).status, 200);
    /* sans le droit « Gérer les produits » : rien */
    assert.equal((await call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'paul@magnolia.test', prenom: 'Paul', nomFamille: 'DURAND', password: 'mot-de-passe-4-essai', droits: { diffusion: true } } })).status, 200);
    const paul = { c: '' };
    await call('/api/auth/login', { method: 'POST', body: { email: 'paul@magnolia.test', password: 'mot-de-passe-4-essai' } }, paul);
    r = await parle('Passe sa capacité à 100', outil('proposer_modif_lieu', { modifs: [{ lieuId: 'loft-test', capacite: 110 }] }), paul);
    assert.match(retour.erreur, /Gérer les produits/);
    assert.equal((await call('/api/admin/lieux-tableau', { method: 'POST', body: { lignes: [{ id: 'loft-test', champs: { capacite: 110 } }] } }, paul)).status, 403);
  } finally { srv.close(); }
});
