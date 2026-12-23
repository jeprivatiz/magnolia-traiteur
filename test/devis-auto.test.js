'use strict';
/* Envoi automatique (Jean-Luc, 2026-11-24) : une demande complète du site repart aussitôt avec son devis, envoyé « par l'IA » ;
   une demande avec une prestation inconnue (ou une info manquante) reste dans « Demandes de devis ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { raisonsDevisManuel } = require('../server/devis');

test('devis complet envoyé tout seul, demande incomplète laissée à l’équipe', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const store = app.locals.store;
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    const date = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const base0 = { tel: '06 12 34 56 78', evenement: 'Anniversaire', date, invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24 };
    const envoyer = (nom, extra) => call('/api/demandes', { method: 'POST', body: { ...base0, nom, email: nom.split(' ')[0].toLowerCase() + '@example.test', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }], ...extra } });

    /* 1. tout est connu : devis créé et envoyé aussitôt */
    const r1 = await envoyer('Alice Complete');
    assert.equal(r1.status, 200); assert.equal(r1.j.devisEnvoye, true);
    /* 2. une prestation qui n'est pas dans le catalogue : reste en attente */
    const r2 = await envoyer('Bruno Inconnu', { lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }, { slug: 'gateau-licorne-inexistant', titre: 'Gâteau licorne', qte: 1 }] });
    assert.equal(r2.status, 200); assert.ok(!r2.j.devisEnvoye);
    /* 3. ni ville ni code postal (donc pas de distance) : reste en attente ; une ville ou un code postal suffit (Jean-Luc, 2026-12-15) */
    const r3 = await envoyer('Chloe Sansadresse', { km: 0, cp: '', ville: '' });
    assert.ok(!r3.j.devisEnvoye);

    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const dem = (await call('/api/admin/demandes')).j, dv = (await call('/api/admin/devis')).j;
    const de = n => dem.find(d => d.contact.nom.startsWith(n));
    const a = de('Alice'), b = de('Bruno'), ch = de('Chloe');
    const va = dv.find(v => v.demandeId === a.id);
    assert.ok(va, 'devis créé'); assert.equal(va.statut, 'envoye'); assert.equal(va.auto, true); assert.equal(va.commercial, null);
    assert.equal(va.envois[0].ia, true); assert.deepEqual(va.envois[0].canaux, ['email', 'sms']);
    assert.ok(va.lignes.some(l => l.unite === 'km' && l.qte === 24), 'livraison au kilomètre');
    assert.equal(a.statut, 'devis_envoye'); assert.ok(!a.priseEnCharge, 'reste dans Demandes de devis (Jean-Luc, 2026-12-01)'); assert.equal(a.devisAuto.envoye, true); assert.ok(!a.commercial);
    assert.ok(!dv.some(v => v.demandeId === b.id)); assert.ok(!b.priseEnCharge); assert.equal(b.statut, 'demande');
    assert.match(b.devisAuto.raisons.join(' '), /Gâteau licorne.*catalogue/);
    assert.match(ch.devisAuto.raisons.join(' '), /ville ou code postal/);
    assert.equal((await call('/api/admin/stats')).j.nouvellesTous, 3, 'le devis parti tout seul reste à prendre, avec les 2 incomplètes');
    /* le client signe en ligne avant qu'un commercial l'ait prise : elle reste dans Demandes de devis (Jean-Luc, 2026-12-01) */
    assert.ok(va.token);
    assert.equal((await call('/api/devis/' + va.token + '/accepter', { method: 'POST', body: { nom: 'Alice Complete', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' } })).status, 200);
    const aS = (await call('/api/admin/demandes/' + a.id)).j;
    assert.equal(aS.statut, 'accord'); assert.ok(!aS.priseEnCharge, 'signé mais pas encore pris : reste à appeler');
    assert.equal((await call('/api/admin/stats')).j.nouvellesTous, 3);
    /* « Je prends ce client » : la demande passe dans le Suivi client du commercial */
    assert.equal((await call('/api/admin/actions/prendre-demande/' + a.id, { method: 'POST' })).status, 200);
    const a2 = (await call('/api/admin/demandes/' + a.id)).j;
    assert.ok(a2.priseEnCharge); assert.ok(a2.commercial);
    assert.equal((await call('/api/admin/devis/' + va.id)).j.commercial, a2.commercial, 'le devis passe au commercial');
    assert.equal((await call('/api/admin/actions/prendre-demande/' + a.id, { method: 'POST' })).status, 409, 'déjà prise');
    assert.equal((await call('/api/admin/stats')).j.nouvellesTous, 2);

    /* timeline du client : « Devis … envoyé par l'IA » */
    const h = (await call('/api/admin/actions/historique-client/' + a.clientId)).j;
    const evs = h.evenements || h.events || h;
    assert.ok(JSON.stringify(evs).includes('envoyé par l’IA'), 'historique : envoyé par l’IA');

    /* envoi manuel : « envoyé par Prénom NOM » */
    const nv = (await call('/api/admin/actions/devis-depuis-demande/' + b.id, { method: 'POST' })).j;
    const vb = await store.get('devis/' + nv.id);
    await store.set('devis/' + nv.id, { ...vb, lignes: vb.lignes.filter(l => l.puCents > 0) });
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + nv.id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
    const hb = JSON.stringify((await call('/api/admin/actions/historique-client/' + b.clientId)).j);
    assert.ok(hb.includes('envoyé par Liam Bernard'), 'historique : envoyé par le commercial');

    /* e-mail et SMS à l'équipe pour rappeler le client */
    const envois = JSON.stringify((await call('/api/admin/actions/envois')).j);
    assert.ok(envois.includes('envoyé par l’IA à Alice'), 'alerte équipe');
    assert.ok(envois.includes('0658226969') || envois.includes('06 58 22 69 69') || envois.includes('33658226969'), 'SMS au 06 58 22 69 69');
    assert.ok(envois.includes('devis envoyé par l\'IA. Alice'), 'texte du SMS');
    assert.ok(/devis envoyé par l'IA. Alice[^"]*Devis : http[^"]*\/devis\//.test(envois), 'lien du devis dans le SMS de l’équipe');

    /* « Voir ce que le client a reçu » (2026-12-08) : le vrai e-mail du devis (habillé Magnolia) et le SMS d'Alice ;
       Bruno (incomplet) a reçu l'accusé « revient vers vous » ; rien de l'équipe */
    const ra = (await call('/api/admin/actions/messages-client/' + a.id)).j;
    const mailDevis = ra.messages.find(m => m.kind === 'email' && /Votre devis/.test(m.sujet));
    assert.ok(mailDevis, 'e-mail du devis'); assert.match(mailDevis.html, /monogramme-email\.png/); assert.match(mailDevis.html, /Consulter mon devis/);
    assert.ok(ra.messages.some(m => m.kind === 'sms' && /votre devis/.test(m.texte)), 'SMS du devis');
    assert.ok(!ra.messages.some(m => !m.equipe && /envoyé par l['’]IA/.test(m.sujet || m.texte || '')), 'alertes de l’équipe jamais comptées comme envois au client');
    assert.ok(ra.messages.some(m => m.equipe && m.kind === 'sms' && /envoyé par l'IA\. Alice/.test(m.texte)), 'SMS de l’équipe montré, étiqueté');
    assert.ok(!ra.messages.some(m => m.equipe && m.kind === 'email'), 'pas les e-mails de l’équipe');
    assert.equal(ra.devis[0].token, va.token);
    /* une 2e demande du même client : la 1re ne montre que ses propres envois (Jean-Luc, 2026-12-08) */
    assert.equal((await envoyer('Alice Complete', { invites: 50 })).j.devisEnvoye, true);
    const ra2 = (await call('/api/admin/actions/messages-client/' + a.id)).j;
    assert.deepEqual(ra2.messages.map(m => m.at), ra.messages.map(m => m.at), 'pas les envois de l’autre demande');
    const a2b = (await call('/api/admin/demandes')).j.find(d => d.contact.nom.startsWith('Alice') && d.id !== a.id);
    const rx = (await call('/api/admin/actions/messages-client/' + a2b.id)).j;
    assert.ok(rx.messages.length >= 2 && rx.messages.every(m => !m.html || !m.html.includes(va.token)), 'la 2e ne montre pas le devis de la 1re');
    const rb = (await call('/api/admin/actions/messages-client/' + b.id)).j;
    assert.ok(rb.messages.some(m => m.kind === 'email' && /vous appellera très prochainement/.test(m.html)), 'accusé de réception');

    /* client qui a le même portable que l'alerte de l'équipe (essai de Jean-Luc) : l'alerte n'apparaît pas */
    assert.equal((await envoyer('Jeanluc Essai', { tel: '06 58 22 69 69' })).j.devisEnvoye, true);
    const dj = (await call('/api/admin/demandes')).j.find(d => d.contact.nom.startsWith('Jeanluc'));
    const rj = (await call('/api/admin/actions/messages-client/' + dj.id)).j;
    assert.ok(rj.messages.some(m => m.kind === 'sms' && /votre devis/.test(m.texte)), 'SMS du client');
    assert.ok(rj.messages.filter(m => /envoyé par l'IA|Tél\. client/.test(m.texte || '')).every(m => m.equipe), 'le SMS de l’équipe est marqué « équipe »');

    /* interrupteur : désactivé, tout attend l'équipe */
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { devisAuto: false } })).status, 200);
    const r4 = await envoyer('Denis Arret');
    assert.ok(!r4.j.devisEnvoye);
    const d4 = (await call('/api/admin/demandes')).j.find(d => d.contact.nom.startsWith('Denis'));
    assert.match(d4.devisAuto.raisons[0], /désactivé/);
  } finally { srv.close(); }
});

test('raisons de traitement à la main', () => {
  const p = { slug: 'x', prixCents: 1000, min: 10, groupes: [{ id: 'g', titre: 'Plats', max: 2, exact: true, options: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] };
  const c = { bySlug: new Map([['x', p]]) };
  const d = { type: 'devis', contact: { tel: '0612345678' }, evenement: { date: '2099-01-01', invites: 20, ville: 'Massy' }, livraison: { km: 10 }, lignes: [{ slug: 'x', titre: 'X', qte: 10, prixCents: 1000, choix: { g: ['a', 'b'] } }] };
  assert.deepEqual(raisonsDevisManuel(d, c), []);
  assert.match(raisonsDevisManuel({ ...d, lignes: [{ ...d.lignes[0], qte: 5 }] }, c).join(), /minimum/);
  assert.match(raisonsDevisManuel({ ...d, lignes: [{ ...d.lignes[0], choix: { g: ['a'] } }] }, c).join(), /2 choix/);
  assert.match(raisonsDevisManuel({ ...d, evenement: { ...d.evenement, date: new Date().toISOString().slice(0, 10) } }, c).join(), /moins de 4 jours/);
  assert.match(raisonsDevisManuel({ ...d, contact: {} }, c).join(), /téléphone/);
});
