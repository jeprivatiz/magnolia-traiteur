'use strict';
/* Bons de commande « À réaliser » 7 jours avant l'événement, puis déroulé « À envoyer » dès que le bon est rempli (Jean-Luc, 2026-12-14) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ECH = require('../server/echeances');

test('échéances : J-7 pour le bon, J-6 pour le déroulé', () => {
  assert.equal(ECH.moinsJours('2027-01-17', 7), '2027-01-10');
  assert.equal(ECH.moinsJours('2027-03-03', 6), '2027-02-25');
  const base = { confirme: true, retire: false, plateaux: false };
  const L = [
    { ...base, devisId: 'a', date: '2027-01-17' },             // à faire le 10 : oui le 10
    { ...base, devisId: 'b', date: '2027-01-18' },             // à faire le 11 : pas encore le 10
    { ...base, devisId: 'c', date: '2027-01-12' },             // en retard
    { ...base, devisId: 'd', date: '2027-01-15', plateaux: true },
    { ...base, devisId: 'e', date: '2027-01-14', confirme: false },
    { ...base, devisId: 'f', date: '2027-02-20', bon: { par: 'X' } },  // bon rempli tôt → déroulé à envoyer tout de suite
    { ...base, devisId: 'g', date: '2027-01-16', bon: { par: 'X' }, deroule: { statut: 'envoye' } },
    { ...base, devisId: 'h', date: '2027-01-09' },             // passé
  ];
  const E = ECH.echeances(L, '2027-01-10');
  assert.deepEqual(E.aRealiser.map(d => d.devisId), ['c', 'a']);
  assert.deepEqual(E.aEnvoyer.map(d => d.devisId), ['f']);
  assert.deepEqual(E.attenteBon.map(d => d.devisId), ['c']);
  assert.equal(ECH.echeances(L, '2027-01-11').aRealiser.map(d => d.devisId).join(), 'c,a,b');
  assert.equal(ECH.etatEcheance('2027-01-08', '2027-01-10').retard, 2);
  // cases d'« Opps validées » : à faire avant J-7, déroulé sans attendre le bon, déjà fait hors du site
  const C = ECH.echeances([{ ...base, devisId: 'm', date: '2027-05-01', etat: { demande: {} } }, { ...base, devisId: 'n', date: '2027-05-02', etat: { deroule: {} } }, { ...base, devisId: 'o', date: '2027-01-12', etat: { commande: {}, derouleFait: {} } }, { ...base, devisId: 'q', date: '2027-01-12', etat: { commande: {} } }], '2027-01-10');
  assert.deepEqual([C.aRealiser, C.aEnvoyer, C.attenteBon].map(l => l.map(d => d.devisId).join()), ['m', 'q,n', '']);
  // urgent à J-3 : bon pas fait de c (le 12, J-2) ; a (le 17) pas encore
  assert.deepEqual(E.urgentBon.map(d => d.devisId), ['c']);
  assert.deepEqual(ECH.echeances(L, '2027-02-17').urgentDeroule.map(d => d.devisId), ['f']);
});

test('parcours : bon à réaliser → déroulé à envoyer → envoyé', async () => {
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
    const dans = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); };
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents >= 1000 && x.statut !== 'masque' && !(x.groupes || []).some(g => !g.facultatif) && !/plateau/i.test(x.slug + (x.rubrique || '')));
    const qte = Math.max(Math.ceil(200000 / p.prixCents), p.min || 1);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ids = {};
    for (const [nom, n] of [['Lucie Martin', 5], ['Paul Henry', 30]]) {
      assert.equal((await call('/api/demandes', { method: 'POST', body: { nom, email: nom.split(' ')[0].toLowerCase() + '@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: dans(n), invites: 60, cp: '75012', ville: 'Paris', lignes: [{ slug: p.slug, qte }] } })).status, 200);
      const dem = (await call('/api/admin/demandes')).j.find(d => d.contact?.nom?.startsWith(nom.split(' ')[0]));
      const r = await call('/api/admin/actions/reserver/' + dem.id, { method: 'POST', body: { montantCents: 100000, moyen: 'Chèque' } });
      assert.equal(r.status, 200, JSON.stringify(r.j)); ids[nom] = r.j.devisId;
    }
    const lucie = ids['Lucie Martin'], paul = ids['Paul Henry'];
    let L = (await call('/api/admin/prepa')).j;
    assert.equal(L.joursBon, 7);
    assert.ok(L.aRealiser.includes(lucie), 'J-5 : bon à réaliser (en retard)');
    assert.ok(!L.urgentBon.includes(lucie), 'J-5 : pas encore urgent');
    assert.ok(!L.aRealiser.includes(paul), 'J-30 : pas encore');
    assert.ok(L.attenteBon.includes(lucie) && !L.aEnvoyer.includes(lucie));
    assert.equal(L.devis.find(d => d.devisId === lucie).echeanceBon, dans(-2));
    // bon rempli → quitte « À réaliser », arrive dans « À envoyer »
    const g = (await call('/api/admin/prepa/' + lucie)).j;
    assert.equal((await call('/api/admin/prepa/' + lucie, { method: 'PUT', body: { ...g.bon, regisseurs: [{ nom: 'Liam Bernard', tel: '06 11 22 33 44', email: 'liam@example.test' }], personnel: [{ nom: 'Julie Serveuse', tel: '06 99 88 77 66' }, { nom: 'DJ Max', email: 'max@example.test' }] } })).status, 200);
    // 📤 bon de commande envoyé au régisseur (e-mail + SMS, sans prix), noté dans l'historique
    const er = await call('/api/admin/prepa/' + lucie + '/envoyer', { method: 'POST', body: { a: [{ nom: 'Liam BERNARD', email: 'liam@example.test', tel: '06 11 22 33 44' }], canaux: ['email', 'sms'], message: 'Bonjour' } });
    assert.equal(er.status, 200, JSON.stringify(er.j));
    L = (await call('/api/admin/prepa')).j;
    assert.ok(!L.aRealiser.includes(lucie) && L.aEnvoyer.includes(lucie) && !L.attenteBon.includes(lucie));
    // ⚠ bon incomplet : l'horaire de livraison manque encore ; une fois mis → plus cet avertissement
    const it = L.devis.find(d => d.devisId === lucie);
    assert.ok(it.manques.includes('Horaire de livraison'), JSON.stringify(it.manques));
    assert.equal(L.devis.find(d => d.devisId === paul).manques, null);
    const g3 = (await call('/api/admin/prepa/' + lucie)).j;
    const s3 = await call('/api/admin/prepa/' + lucie, { method: 'PUT', body: { ...g3.bon, horaires: { ...g3.bon.horaires, livraison: '17 h' } } });
    assert.ok(!s3.j.manques.includes('Horaire de livraison') && !s3.j.manques.includes('Aucun régisseur'), JSON.stringify(s3.j.manques));
    // le déroulé est pré-rempli depuis le bon (régisseur), rien n'est envoyé tout seul
    const pr = (await call('/api/admin/deroules/preparer?devis=' + lucie + '&source=bon')).j;
    assert.equal(pr.source, 'bon'); assert.equal(pr.envoi.regisseur, 'Liam BERNARD'); assert.equal(pr.envoi.date, dans(5));
    // 👥 équipe de la prestation reprise du bon
    assert.deepEqual(pr.envoi.equipe.map(p => [p.nom, p.role]), [['Liam BERNARD', 'Régisseur'], ['Julie SERVEUSE', 'Personnel'], ['DJ MAX', 'Personnel']].map(([n, r]) => [pr.envoi.equipe.find(p => p.role === r && p.nom.toUpperCase() === n.toUpperCase())?.nom || n, r]));
    assert.equal(pr.envoi.equipe.length, 3);
    // envoyé après relecture → quitte « À envoyer »
    const env = await call('/api/admin/deroules/envois', { method: 'POST', body: { ...pr.envoi, texte: 'Bonjour, voici votre déroulé.' } });
    assert.equal(env.status, 200, JSON.stringify(env.j));
    assert.equal(env.j.equipe.length, 3, 'chaque participant reçoit le déroulé');
    assert.ok(env.j.equipe.every(o => o.emailOk || o.smsOk));
    // la page du client ne montre pas l'équipe ; la version interne, si
    const pageClient = await (await fetch(base + '/deroule/' + env.j.envoi.token)).text();
    assert.ok(!pageClient.includes('Julie') && !pageClient.includes('06 99 88 77 66'));
    const pageEq = await (await fetch(base + '/deroule-equipe/' + env.j.envoi.tokenEquipe)).text();
    assert.ok(pageEq.includes('Équipe de la prestation'), pageEq.slice(0, 300) + ' TOK ' + env.j.envoi.tokenEquipe);
    assert.ok(pageEq.includes('Équipe de la prestation') && /Julie/i.test(pageEq) && !pageEq.includes('id="fm"'));
    L = (await call('/api/admin/prepa')).j;
    assert.ok(!L.aEnvoyer.includes(lucie));
    assert.equal(L.devis.find(d => d.devisId === lucie).deroule.statut, 'vu');
    // 🚨 changement de régisseur : texte pré-rédigé, puis envoi après clic → déroulé, bon et historique mis à jour
    const envId = env.j.envoi.id;
    const ap = (await call(`/api/admin/deroules/envois/${envId}/changement`, { method: 'POST', body: { apercu: true, nom: 'Romain Goujon', tel: '06 22 33 44 55' } })).j;
    assert.match(ap.texteSms, /^Bonjour Lucie, suite à un imprévu, votre régisseur change\. Pour le \d\d\/\d\d, contactez désormais Romain GOUJON au 06 22 33 44 55\. magnoliatraiteur\.fr$/);
    assert.ok(ap.texteSms.length <= 160, ap.texteSms.length);
    assert.match(ap.texteEmail, /Votre contact est désormais Romain GOUJON, joignable au 06 22 33 44 55/);
    assert.equal((await call(`/api/admin/deroules/envois/${envId}/changement`, { method: 'POST', body: { nom: '', tel: '' } })).status, 400);
    const ch = await call(`/api/admin/deroules/envois/${envId}/changement`, { method: 'POST', body: { nom: 'Romain Goujon', tel: '06 22 33 44 55', sms: true, email: true, texteSms: ap.texteSms, texteEmail: ap.texteEmail } });
    assert.equal(ch.status, 200, JSON.stringify(ch.j));
    assert.ok(ch.j.resultat.smsOk && ch.j.resultat.emailOk);
    assert.equal(ch.j.envoi.regisseur, 'Romain GOUJON'); assert.equal(ch.j.envoi.telRegisseur, '06 22 33 44 55');
    assert.equal(ch.j.envoi.changements[0].avant.nom, 'Liam BERNARD');
    assert.equal((await call('/api/admin/prepa/' + lucie)).j.bon.regisseurs[0].nom, 'Romain GOUJON');
    const dv = (await call('/api/admin/devis/' + lucie)).j;
    const cli = (await call('/api/admin/clients/' + (dv.clientId || dv.devis?.clientId))).j;
    assert.ok(JSON.stringify(cli).includes('Changement de régisseur annoncé au client par SMS et e-mail'), 'noté dans l’historique');
    assert.ok(JSON.stringify(cli).includes('Bon de commande (sans prix) envoyé par e-mail et SMS à Liam BERNARD (régisseur)'));
    assert.ok(JSON.stringify(cli).includes('Déroulé envoyé à l’équipe de la prestation'));
  } finally { srv.close(); }
});
