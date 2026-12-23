'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Plateaux repas (Jean-Luc, 2026-12-01) : une commande validée envoie le détail aux personnes choisies
   (Back-office › CRM › Plateaux repas), chacune selon ce qu'elle doit recevoir (tout, cuisine, livraison) et ses plateaux. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PCMD = require('../server/plateaux-commandes');

/* n-ième jour du lundi au vendredi à partir d'aujourd'hui (pas de livraison de plateaux le dimanche, plateaux français pas le samedi) */
const jourOuvre = n => { let t = Date.now(), k = 0; while (k < n) { t += 864e5; const j = new Date(t).getUTCDay(); if (j > 0 && j < 6) k++; } return new Date(t).toISOString().slice(0, 10); };

test('commande de plateaux signée → SMS et e-mails à l’équipe, fiche sans connexion, renvoi, récap de la veille', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const store = app.locals.store;
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const c = await app.locals.catalogue.get();
    const pls = c.produits.filter(p => PCMD.estPlateau(p) && p.statut !== 'masque');
    assert.ok(pls.length >= 2, 'des plateaux au catalogue');
    const avecBoisson = pls.find(p => (p.groupes || []).some(g => g.id === 'boisson' && g.mode === 'quantites'));
    const autre = pls.find(p => p !== avecBoisson);
    const g = avecBoisson.groupes.find(x => x.id === 'boisson');

    /* qui prévenir */
    const r0 = await call('/api/admin/plateaux');
    assert.equal(r0.status, 200); assert.ok(r0.j.plateaux.length >= 2); assert.deepEqual(r0.j.reglages.personnes, []);
    /* plateaux masqués visibles dans « Plateaux en vente sur le site », recochés = réaffichés (Jean-Luc, 2026-12-03) */
    { const fj = r0.j.vitrine.find(x => x.slug === 'plateau-repas-fjord'); assert.ok(fj && fj.masque, 'Fjord masqué listé');
      assert.equal((await call('/api/admin/plateaux/vitrine/plateau-repas-fjord', { method: 'PUT', body: { affiche: true } })).status, 200);
      const f2 = await app.locals.store.get('produits/plateau-repas-fjord'); assert.equal(f2.statut, 'visible'); assert.ok(!f2.redirigeVers); assert.ok(!f2.rupture);
      assert.ok(!(await call('/api/admin/plateaux')).j.vitrine.find(x => x.slug === 'plateau-repas-fjord').masque); }
    const put = await call('/api/admin/plateaux/reglages', { method: 'PUT', body: { actif: true, personnes: [
      { nom: 'romain goujon', tel: '0611111111', email: 'romain@example.test', canaux: ['sms', 'email'], contenu: 'tout', recap: true },
      { nom: 'Cuisine Antilles', tel: '0622222222', canaux: ['sms'], contenu: 'cuisine', plateaux: [avecBoisson.slug] },
      { nom: 'Livreur', tel: '0633333333', canaux: ['sms'], contenu: 'livraison' },
      { nom: 'Ne suit que l’autre', tel: '0644444444', canaux: ['sms'], contenu: 'cuisine', plateaux: [autre.slug] },
    ] } });
    assert.equal(put.status, 200); assert.equal(put.j.reglages.personnes[0].nom, 'Romain GOUJON');

    /* aperçu */
    const ap = await call('/api/admin/plateaux/apercu', { method: 'POST', body: { personnes: put.j.reglages.personnes } });
    assert.equal(ap.j.apercus.length, 4); assert.match(ap.j.apercus[0].sms, /Plateaux repas/);

    /* une demande du site avec des plateaux (boissons au choix), puis le devis signé en ligne */
    const date = jourOuvre(3);
    const dem = await call('/api/demandes', { method: 'POST', anonyme: true, body: { nom: 'claire martin', email: 'claire@example.test', tel: '06 12 34 56 78', societe: 'ACME', evenement: 'Réunion', date, invites: 10, cp: '91140', ville: 'Villebon-sur-Yvette', km: 0,
      lignes: [{ slug: avecBoisson.slug, qte: 6, choix: { boisson: [g.options[0].id + ':4', g.options[1].id + ':2'] }, resume: 'x' }, { slug: autre.slug, qte: 4 }] } });
    assert.equal(dem.status, 200);
    const d0 = (await call('/api/admin/demandes')).j.find(x => x.contact.nom === 'Claire MARTIN');
    const id = (await call('/api/admin/actions/devis-depuis-demande/' + d0.id, { method: 'POST' })).j.id;
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
    const dv = await store.get('devis/' + id);
    /* liste : en attente de signature, pas d'alerte */
    let L = (await call('/api/admin/plateaux')).j;
    let k = L.commandes.find(x => x.devisId === id);
    assert.ok(k); assert.equal(k.statut, 'envoye'); assert.equal(k.nbPlateaux, 10); assert.ok(!k.alerteLe);
    envois.length = 0;
    assert.equal((await call('/api/devis/' + dv.token + '/accepter', { method: 'POST', anonyme: true, body: { nom: 'Claire Martin', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' } })).status, 200);
    for (let i = 0; i < 50 && !envois.some(e => e.to === '0644444444'); i++) await new Promise(r => setTimeout(r, 20));
    const sms = to => envois.find(e => e.k === 'sms' && e.to === to);
    const s1 = sms('0611111111'), s2 = sms('0622222222'), s3 = sms('0633333333'), s4 = sms('0644444444');
    assert.ok(s1 && s2 && s3 && s4, 'quatre SMS');
    assert.match(s1.content, /Claire MARTIN - ACME - 06 12 34 56 78/); assert.match(s1.content, /91140 Villebon/); assert.match(s1.content, /Total : 10 plateaux/);
    assert.match(s1.content, new RegExp('6 x ' + PCMD.nomPlateau(avecBoisson.titre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 6)));
    assert.match(s1.content, /4 x [A-Z]/, 'boissons comptées');
    assert.notEqual(s1.lien, false, 'le lien magnoliatraiteur.fr est ajouté');
    assert.match(s1.content, /\/plateaux-commande\/[\w-]{16,}/);
    assert.doesNotMatch(s2.content, /06 12 34 56 78|Villebon/, 'cuisine : pas les coordonnées du client'); assert.match(s2.content, /Total : 6 plateaux/); assert.match(s2.content, /Client : ACME/);
    assert.match(s3.content, /10 plateaux : 6 /); assert.match(s3.content, /Villebon/);
    assert.match(s4.content, /Total : 4 plateaux/);
    assert.doesNotMatch(s1.content + s2.content + s3.content, /€/, 'jamais de prix');
    assert.ok(envois.find(e => e.k === 'email' && e.to === 'romain@example.test' && /Commande plateaux repas · 10 plateaux/.test(e.subject)));
    /* une seule fois */
    const n = envois.length;
    await app.locals.tourPlateaux(Date.parse(date + 'T05:00:00Z') - 3 * 864e5);
    assert.equal(envois.length, n, 'pas de double envoi');
    L = (await call('/api/admin/plateaux')).j; k = L.commandes.find(x => x.devisId === id);
    assert.ok(k.alerteLe); assert.equal(k.envois.length, 5);
    assert.equal(L.recap.find(r => r.date === date)?.plateaux, 10);
    /* fiche sans connexion */
    const tok = k.lien.split('/').pop();
    const pg = await call('/plateaux-commande/' + tok, { anonyme: true });
    assert.equal(pg.status, 200); assert.match(pg.j, /Claire MARTIN/); assert.doesNotMatch(pg.j, /€/);
    assert.doesNotMatch((await call('/plateaux-commande/' + tok + '?v=cuisine', { anonyme: true })).j, /06 12 34 56 78/);
    /* renvoyer */
    assert.equal((await call('/api/admin/plateaux/' + id + '/renvoyer', { method: 'POST' })).status, 200);
    assert.ok(envois.length > n);
    /* essai */
    envois.length = 0;
    const es = await call('/api/admin/plateaux/essai', { method: 'POST', body: {} });
    assert.equal(es.status, 200); assert.ok(envois.some(e => e.k === 'sms' && /ESSAI/.test(e.content)));
    /* récap de la veille : 14 h 15 la veille de la livraison */
    envois.length = 0;
    const veille = new Date(Date.parse(date + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    await app.locals.tourPlateaux(Date.parse(veille + 'T10:00:00Z')); /* 11 h à Paris : trop tôt */
    assert.equal(envois.length, 0);
    await app.locals.tourPlateaux(Date.parse(veille + 'T14:00:00Z')); /* 15 h */
    const rc = envois.filter(e => e.k === 'sms');
    assert.equal(rc.length, 1, 'seulement la personne qui a coché le récap'); assert.match(rc[0].content, /de demain/); assert.match(rc[0].content, /10 plateaux/);
    await app.locals.tourPlateaux(Date.parse(veille + 'T15:00:00Z'));
    assert.equal(envois.filter(e => e.k === 'sms').length, 1, 'récap une seule fois');
  } finally { srv.close(); }
});

test('capacité par jour : jour complet ou fermé → commande refusée avec un message clair', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    assert.ok(p, 'un plateau simple');
    const date = jourOuvre(5), autre = jourOuvre(6);
    const commander = (d, qte, nom) => call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom, email: nom.toLowerCase() + '@example.test', tel: '0612345678', date: d, adresse: '1 rue de Paris', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: p.slug, qte }] } });
    /* sans limite : la commande passe */
    const r1 = await commander(date, 10, 'Alpha');
    assert.equal(r1.status, 200, JSON.stringify(r1.j)); assert.equal(r1.j.commande, true);
    /* limite à 12 par jour */
    assert.equal((await call('/api/admin/plateaux/capacite', { method: 'PUT', body: { actif: true, max: 16, fermes: [autre] } })).status, 200);
    const d1 = (await call(`/api/plateaux/disponibilite?date=${date}&nb=7`, { anonyme: true })).j;
    assert.equal(d1.ok, false); assert.equal(d1.restants, 6); assert.match(d1.message, /Il ne nous reste que 6 plateaux/);
    const r2 = await commander(date, 8, 'Bravo');
    assert.equal(r2.status, 409); assert.match(r2.j.error, /Il ne nous reste que 6 plateaux/);
    const rc = await commander(date, 6, 'Charlie'); assert.equal(rc.status, 200, JSON.stringify(rc.j));
    const r3 = await commander(date, 1, 'Delta');
    assert.equal(r3.status, 409); assert.match(r3.j.error, /^Nous sommes complets pour le .* Merci de choisir une autre date de livraison\.$/);
    /* jour fermé à la main */
    const r4 = await commander(autre, 5, 'Echo');
    assert.equal(r4.status, 409); assert.match(r4.j.error, /complets/);
    const L = (await call('/api/admin/plateaux')).j;
    assert.equal(L.capacite.max, 16); assert.deepEqual(L.capacite.fermes, [autre]); assert.equal(L.parJour[date], 16);
    /* limite PAR PLATEAU (Jean-Luc, 2026-12-02) : au bout de 20, ce plateau n'est plus proposé ce jour-là ; les autres restent possibles */
    const p2 = c.produits.find(x => x.slug !== p.slug && PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    assert.ok(p2, 'un second plateau simple');
    const j3 = jourOuvre(7);
    assert.equal((await call('/api/admin/plateaux/capacite', { method: 'PUT', body: { actif: false, max: 16, fermes: [], parPlateau: { [p.slug]: 20, 'pas-un-plateau': 3 } } })).status, 200);
    assert.equal((await commander(j3, 15, 'Foxtrot')).status, 200);
    const d3 = (await call(`/api/plateaux/disponibilite?date=${j3}&pl=${p.slug}:6`, { anonyme: true })).j;
    assert.equal(d3.ok, false); assert.equal(d3.restants, 5); assert.match(d3.message, /Il ne nous reste que 5 /);
    assert.equal((await commander(j3, 5, 'Golf')).status, 200);
    const r5 = await commander(j3, 1, 'Hotel');
    assert.equal(r5.status, 409); assert.match(r5.j.error, /n’est plus disponible pour le .*Choisissez un autre plateau/);
    const r6 = await call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'India', email: 'india@example.test', tel: '0612345678', date: j3, adresse: '1 rue de Paris', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: p2.slug, qte: 10 }] } });
    assert.equal(r6.status, 200, JSON.stringify(r6.j));
    assert.deepEqual((await call(`/api/plateaux/disponibilite?date=${j3}`, { anonyme: true })).j.complets, [p.slug]);
    const L2 = (await call('/api/admin/plateaux')).j;
    assert.deepEqual(L2.capacite.parPlateau, { [p.slug]: 20 }); assert.equal(L2.parJourPlateau[j3][p.slug], 20);
    /* jours de livraison (Jean-Luc, 2026-12-02) : pas le dimanche ; le samedi, seulement les plateaux du monde */
    const prochain = jw => { let t = Date.now() + 2 * 864e5; while (new Date(t).getUTCDay() !== jw) t += 864e5; return new Date(t).toISOString().slice(0, 10); };
    const dim = prochain(0), sam = prochain(6);
    const cmdJ = (d, slug) => call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'Juliette', email: 'juliette@example.test', tel: '0612345678', date: d, adresse: '1 rue de Paris', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug, qte: 10 }] } });
    const rd = await cmdJ(dim, 'plateau-repas-du-jour'); assert.equal(rd.status, 409); assert.match(rd.j.error, /pas les plateaux repas le dimanche/);
    const rs = await cmdJ(sam, 'plateau-repas-du-jour'); assert.equal(rs.status, 409); assert.match(rs.j.error, /Le samedi, nous livrons seulement nos plateaux du monde.*plateau de la semaine/i);
    assert.equal((await call(`/api/plateaux/disponibilite?date=${dim}`, { anonyme: true })).j.ok, false);
    assert.equal((await call(`/api/plateaux/disponibilite?date=${sam}&pl=plateau-repas-jardin-de-canton:10`, { anonyme: true })).j.ok, true);
    assert.equal((await call(`/api/plateaux/disponibilite?date=${sam}&pl=plateau-repas-bistrot-du-chef:10`, { anonyme: true })).j.ok, false);
    const CMDP = require('../server/commande-plateaux');
    assert.equal(CMDP.duMonde({ titre: 'Plateau Jardin de Canton (chinois)' }), true); assert.equal(CMDP.duMonde({ origine: 'français' }), false); assert.equal(CMDP.duMonde({ titre: 'Sans origine' }), false);
  } finally { srv.close(); }
});

test('livreurs : attribution d’une commande → SMS + e-mail au livreur, fiche de livraison et « C’est livré »', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme, sansMg } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', ...(sansMg ? {} : { 'x-mg': '1' }), ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    const date = jourOuvre(4);
    const r1 = await call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'paul durand', societe: 'Durand SA', email: 'paul@example.test', tel: '0612345678', date, adresse: '12 rue des Lilas', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: p.slug, qte: 8 }] } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    let L = (await call('/api/admin/plateaux')).j;
    const k0 = L.commandes.find(x => x.client.nom === 'Paul DURAND');
    assert.ok(k0); assert.equal(k0.statut, 'accepte'); assert.deepEqual(L.livreurs, []);
    /* 15 € à encaisser en espèces */
    const dv = await store.get('devis/' + k0.devisId);
    await store.set('devis/' + k0.devisId, { ...dv, paiementDemande: { ...(dv.paiementDemande || {}), especesCents: 1500 } });
    /* les livreurs */
    const put = await call('/api/admin/plateaux/livreurs', { method: 'PUT', body: { livreurs: [{ nom: 'kevin martin', tel: '0699999999', email: 'kevin@example.test', canaux: ['sms', 'email'] }, { nom: 'Sans Contact', canaux: ['sms'] }] } });
    assert.equal(put.status, 200); assert.equal(put.j.livreurs[0].nom, 'Kevin MARTIN');
    const kev = put.j.livreurs[0];
    /* sans coordonnées : refusé */
    assert.equal((await call(`/api/admin/plateaux/${k0.devisId}/livreur`, { method: 'POST', body: { livreurId: put.j.livreurs[1].id } })).status, 400);
    envois.length = 0;
    const at = await call(`/api/admin/plateaux/${k0.devisId}/livreur`, { method: 'POST', body: { livreurId: kev.id } });
    assert.equal(at.status, 200, JSON.stringify(at.j)); assert.equal(at.j.envois.length, 2);
    const sms = envois.find(e => e.k === 'sms' && e.to === '0699999999');
    assert.ok(sms);
    assert.match(sms.content, /Livraison plateaux repas/); assert.match(sms.content, /Paul DURAND - Durand SA - 0612345678/);
    assert.match(sms.content, /12 rue des Lilas, 91140 Villebon-sur-Yvette/); assert.match(sms.content, /A livrer : 8 plateaux/);
    assert.match(sms.content, /A ENCAISSER : 15,00 € en especes/); assert.match(sms.content, /\/livraison-plateaux\/[\w-]{16,}/);
    assert.ok(sms.content.length <= 600);
    const mail = envois.find(e => e.k === 'email' && e.to === 'kevin@example.test');
    assert.match(mail.subject, /Livraison plateaux repas/); assert.match(mail.html, /google\.com\/maps\/dir/); assert.match(mail.html, /waze\.com/);
    L = (await call('/api/admin/plateaux')).j;
    let k = L.commandes.find(x => x.devisId === k0.devisId);
    assert.equal(k.livreur.nom, 'Kevin MARTIN'); assert.equal(k.livreurEnvois.length, 2); assert.ok(!k.livreLe);
    /* fiche du livreur, sans connexion */
    const tok = k.lienLivreur.split('/').pop();
    const pg = await call('/livraison-plateaux/' + tok, { anonyme: true });
    assert.equal(pg.status, 200); assert.match(pg.j, /Paul DURAND/); assert.match(pg.j, /Waze/); assert.match(pg.j, /15,00 € en espèces/); assert.match(pg.j, /C’est livré/);
    assert.equal((await call('/api/livraison-plateaux/' + tok + '/livre', { method: 'POST', anonyme: true, sansMg: true })).status, 403);
    assert.equal((await call('/api/livraison-plateaux/' + tok + '/livre', { method: 'POST', anonyme: true })).status, 200);
    k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k0.devisId);
    assert.ok(k.livreLe);
    assert.match((await call('/livraison-plateaux/' + tok, { anonyme: true })).j, /Livré le/);
    /* tournée du jour, essai */
    envois.length = 0;
    const tr = await call('/api/admin/plateaux/tournee', { method: 'POST', body: { date } });
    assert.equal(tr.j.livraisons, 1); assert.equal(tr.j.messages, 2);
    envois.length = 0;
    const es = await call('/api/admin/plateaux/livreurs/essai', { method: 'POST', body: { id: kev.id } });
    assert.equal(es.status, 200); assert.ok(envois.some(e => e.k === 'sms' && /ESSAI/.test(e.content) && /A ENCAISSER/.test(e.content))); assert.match(es.j.apercu, /ESSAI/);
    /* retirer le livreur */
    assert.equal((await call(`/api/admin/plateaux/${k0.devisId}/livreur`, { method: 'POST', body: { livreurId: '' } })).status, 200);
    assert.equal((await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k0.devisId).livreur, null);
  } finally { srv.close(); }
});

test('plateau du jour : composition par date, figée sur la commande, dans les SMS et sur le site', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const jour = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const date = jourOuvre(3), auj = jour(0);
    await call('/api/admin/plateaux/reglages', { method: 'PUT', body: { actif: true, personnes: [{ nom: 'Cuisine', tel: '0622222222', canaux: ['sms'], contenu: 'cuisine' }] } });
    let L = (await call('/api/admin/plateaux')).j;
    assert.match(L.plateauDuJour.defaut.plat, /suprême de volaille/);
    const put = await call('/api/admin/plateaux/plateau-du-jour', { method: 'PUT', body: { defaut: L.plateauDuJour.defaut, jours: { [date]: { plat: 'Bœuf bourguignon et pommes vapeur', dessert: '' }, [auj]: { entree: 'Velouté de potiron' }, '2020-01-01': { plat: 'vieux' } } } });
    assert.equal(put.status, 200); assert.deepEqual(Object.keys(put.j.plateauDuJour.jours).sort(), [auj, date].sort());
    /* site : composition du jour sur la fiche, ce qui change ensuite, et celle de la date choisie dans Ma sélection */
    const fiche = (await call('/plateaux-repas/plateau-repas-du-jour', { anonyme: true })).j;
    assert.match(fiche, /Velouté de potiron/); assert.match(fiche, /Bœuf bourguignon/);
    const dispo = (await call(`/api/plateaux/disponibilite?date=${date}&nb=4`, { anonyme: true })).j;
    assert.match(dispo.menuJour.plat, /Bœuf bourguignon/); assert.match(dispo.menuJour.entree, /quiche/);
    /* commande pour cette date */
    envois.length = 0;
    const r1 = await call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'lea petit', email: 'lea@example.test', tel: '0612345678', date, adresse: '3 rue des Roses', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: 'plateau-repas-du-jour', qte: 6 }] } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    for (let i = 0; i < 50 && !envois.some(e => e.to === '0622222222'); i++) await new Promise(r => setTimeout(r, 20));
    const sms = envois.find(e => e.k === 'sms' && e.to === '0622222222');
    assert.ok(sms); assert.match(sms.content, /Plat : B.uf bourguignon/);
    /* la composition change après la commande : la commande garde la sienne */
    await call('/api/admin/plateaux/plateau-du-jour', { method: 'PUT', body: { defaut: L.plateauDuJour.defaut, jours: { [date]: { plat: 'Lasagnes' } } } });
    L = (await call('/api/admin/plateaux')).j;
    const k = L.commandes.find(x => x.client.nom === 'Lea PETIT' || x.client.nom === 'Léa PETIT');
    const pl = k.plateaux.find(x => x.slug === 'plateau-repas-du-jour');
    assert.match(pl.menu.plat, /Bœuf bourguignon/); assert.equal(pl.menuFige, true);
    const tok = k.lien.split('/').pop();
    assert.match((await call('/plateaux-commande/' + tok, { anonyme: true })).j, /Bœuf bourguignon/);
    assert.match((await call(`/api/plateaux/disponibilite?date=${date}`, { anonyme: true })).j.menuJour.plat, /Lasagnes/);
  } finally { srv.close(); }
});

test('paiement : commande non payée signalée, facture envoyée au client, clients en compte (règles et récapitulatif)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const date = jourOuvre(4);
    const cmd = (nom, soc) => call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom, societe: soc, email: nom.split(' ')[0] + '@example.test', tel: '0612345678', date, adresse: '1 rue A', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: 'plateau-repas-du-jour', qte: 12 }] } });
    assert.equal((await cmd('anne roux', 'Roux SAS')).status, 200);
    let k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.client.nom === 'Anne ROUX');
    assert.equal(k.etatPaiement, 'nonpaye'); assert.ok(k.resteCents > 0);
    /* livreur : ne pas livrer */
    const lv = (await call('/api/admin/plateaux/livreurs', { method: 'PUT', body: { livreurs: [{ nom: 'Kevin Martin', tel: '0699999999', canaux: ['sms'] }] } })).j.livreurs[0];
    envois.length = 0;
    await call(`/api/admin/plateaux/${k.devisId}/livreur`, { method: 'POST', body: { livreurId: lv.id } });
    assert.match(envois.find(e => e.to === '0699999999').content, /NON PAYEE.*NE PAS LIVRER/);
    /* facture au client par SMS */
    envois.length = 0;
    const fa = await call(`/api/admin/plateaux/${k.devisId}/facture`, { method: 'POST', body: { canaux: ['sms', 'email'] } });
    assert.equal(fa.status, 200, JSON.stringify(fa.j));
    assert.ok(envois.some(e => e.k === 'sms' && e.to.replace(/\s/g, '') === '0612345678' && /facture/i.test(e.content)));
    assert.ok(envois.some(e => e.k === 'email' && e.to === 'anne@example.test'));
    k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k.devisId);
    assert.equal(k.factures.length, 1); assert.ok(k.factures[0].envoyeeLe);
    /* règlement → payée */
    assert.equal((await call('/api/admin/actions/reglement-devis/' + k.devisId, { method: 'POST', body: { montantCents: k.ttcCents, moyen: 'Virement' } })).status, 200);
    k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k.devisId);
    assert.equal(k.etatPaiement, 'paye');
    /* en compte : refusé avant 10 commandes payées */
    const cl = await store.get('clients/' + k.clientId);
    const ec = (await call(`/api/admin/clients/${k.clientId}/en-compte`)).j;
    assert.equal(ec.commandes, 1); assert.equal(ec.possible, false);
    assert.equal((await call('/api/admin/clients/' + k.clientId, { method: 'PUT', body: { ...cl, enCompte: true } })).status, 400);
    /* client en compte (posé directement) : nouvelle commande « en compte », récapitulatif, puis blocage au-delà du plafond */
    await store.set('clients/' + k.clientId, { ...(await store.get('clients/' + k.clientId)), enCompte: true });
    assert.equal((await cmd('anne roux', 'Roux SAS')).status, 200);
    const L = (await call('/api/admin/plateaux')).j.commandes.filter(x => x.clientId === k.clientId && x.etatPaiement !== 'paye');
    assert.equal(L.length, 1); assert.equal(L[0].etatPaiement, 'compte');
    let rc = (await call('/api/admin/plateaux/comptes')).j;
    assert.equal(rc.entreprises.length, 1); assert.equal(rc.totalCents, L[0].ttcCents); assert.equal(rc.entreprises[0].bloque, false);
    for (let i = 0; i < 3; i++) assert.equal((await cmd('anne roux', 'Roux SAS')).status, 200);
    rc = (await call('/api/admin/plateaux/comptes')).j;
    assert.ok(rc.totalCents > 100000); assert.equal(rc.entreprises[0].bloque, true);
    const L2 = (await call('/api/admin/plateaux')).j.commandes.filter(x => x.clientId === k.clientId && x.etatPaiement !== 'paye');
    assert.ok(L2.every(x => x.etatPaiement === 'nonpaye' && /plafond/.test(x.compteBloque)));
  } finally { srv.close(); }
});

test('bon de commande imprimable : signée ou pas encore, A4, client, livraison, plateaux, montant, paiement, livreur', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    const date = jourOuvre(4);
    const r1 = await call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'paul durand', societe: 'Durand SA', email: 'paul@example.test', tel: '0612345678', date, adresse: '12 rue des Lilas', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', message: 'Sonner deux fois', lignes: [{ slug: p.slug, qte: 8 }] } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    const k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.client.nom === 'Paul DURAND');
    const put = await call('/api/admin/plateaux/livreurs', { method: 'PUT', body: { livreurs: [{ nom: 'kevin martin', tel: '0699999999', canaux: ['sms'] }] } });
    await call(`/api/admin/plateaux/${k.devisId}/livreur`, { method: 'POST', body: { livreurId: put.j.livreurs[0].id } });
    const b = await call(`/api/admin/plateaux/${k.devisId}/bon`);
    assert.equal(b.status, 200);
    for (const re of [/BON DE COMMANDE/, /size: A4/, new RegExp(k.numero), /Paul DURAND/, /Durand SA/, /12 rue des Lilas/, /91140 Villebon-sur-Yvette/, /Kevin MARTIN/, /À prévoir au total/, /class="cb"/, /0699999999/, /Montant TTC/, /Virement/, /Sonner deux fois/, /window\.print\(\)/, /Signée/])
      assert.match(b.j, re);
    assert.match(b.j, new RegExp(PCMD.nomPlateau(p.titre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.ok(b.j.includes((k.ttcCents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })));
    /* pas encore signée : le bon s'imprime aussi */
    const dv = await store.get('devis/' + k.devisId);
    await store.set('devis/' + k.devisId, { ...dv, statut: 'envoye' });
    const b2 = await call(`/api/admin/plateaux/${k.devisId}/bon?imprimer=0`);
    assert.equal(b2.status, 200); assert.match(b2.j, /Pas encore signée/); assert.doesNotMatch(b2.j, /setTimeout\(function\(\)\{try\{window\.print/);
    /* réservé à l'équipe connectée */
    assert.notEqual((await call(`/api/admin/plateaux/${k.devisId}/bon`, { anonyme: true })).status, 200);
    assert.equal((await call('/api/admin/plateaux/inconnu/bon')).status, 404);
  } finally { srv.close(); }
});
