'use strict';
/* Gestion des alertes (Jean-Luc, 2026-12-04) : règles multicritères (la première qui correspond), messages au client et alerte à l'équipe. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const GA = require('../server/gestion-alertes');
const DIF = require('../server/diffusion');

const now = new Date('2026-12-04T08:00:00Z');
const jour = n => new Date(Date.parse('2026-12-04T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const allume = c => ({ ...c, regles: c.regles.map(r => ({ ...r, actif: true })), defaut: { ...c.defaut, actif: true } });
const conf = allume(GA.confNette(null));
const p = (o = {}) => GA.profil({ type: 'devis', canal: o.canal || 'Site', entreprise: o.entreprise, totalEstimeCents: (o.montant || 0) * 100, evenement: { type: o.ev || '', date: o.date || jour(40), invites: o.invites || 0 }, lignes: o.lignes || [] }, o.auto, o.cat, now);

test('modèles et règles prêts à l’emploi, tous éteints', () => {
  const c = GA.confNette(null);
  assert.ok(c.regles.length >= 5 && c.regles.every(r => !r.actif) && !c.defaut.actif);
  assert.deepEqual(c.modeles.emails.map(m => m.id).sort(), ['e-anniversaire', 'e-entreprise', 'e-gros', 'e-mariage', 'e-standard']);
  assert.ok(c.regles.every(r => r.client.email && r.equipe.message));
});

test('la première règle qui correspond s’applique, sinon la règle par défaut', () => {
  assert.equal(GA.choisir(conf, p({ ev: 'Anniversaire 50 ans', montant: 3500, invites: 60 })).regle.id, 'r-gros-anniv');
  assert.equal(GA.choisir(conf, p({ ev: 'Anniversaire', montant: 3500, invites: 20 })).regle.id, 'r-anniv', 'moins de 40 personnes');
  const m = GA.choisir(conf, p({ ev: 'Mariage', montant: 9000, invites: 150 }));
  assert.equal(m.regle.id, 'r-mariage');
  assert.ok(m.detail.find(d => d.id === 'r-gros').statut === 'sautee');
  assert.equal(GA.choisir(conf, p({ ev: 'Anniversaire de mariage' })).regle.id, 'r-anniv', '« Anniversaire de mariage » n’est pas un mariage');
  assert.equal(GA.choisir(conf, p({ ev: 'Séminaire', entreprise: true, canal: 'Site · page Entreprises' })).regle.id, 'r-entreprise', 'page Entreprises = Entreprise');
  assert.equal(GA.choisir(conf, p({ ev: 'Baptême', montant: 6000 })).regle.id, 'r-gros');
  const d = GA.choisir(conf, p({ ev: 'Baptême', montant: 800 }));
  assert.equal(d.parDefaut, true); assert.equal(d.regle.id, 'defaut');
  const q = GA.choisir(conf, GA.profil({ type: 'contact', evenement: {} }, null, null, now));
  assert.equal(q.regle, null, 'une simple question ne prend pas la règle par défaut');
  assert.equal(GA.choisir({ ...conf, actif: false }, p({ ev: 'Mariage' })).regle, null, 'tout arrêté');
});

test('critères : date, délai, spécialité, origine, situation', () => {
  const r = (criteres) => ({ ...GA.confNette(null), regles: [{ id: 'x', nom: 'X', actif: true, criteres: { type: 'devis', ...criteres }, client: {}, equipe: {} }], defaut: { actif: false } });
  const cat = { bySlug: new Map([['accras', { rubrique: 'saveurs-du-monde', sous: 'buffet-antillais' }]]) };
  assert.ok(GA.choisir(r({ du: jour(30), au: jour(60) }), p({ date: jour(40) })).regle);
  assert.equal(GA.choisir(r({ du: jour(30), au: jour(60) }), p({ date: jour(70) })).regle, null);
  assert.ok(GA.choisir(r({ delai: { op: 'moins', jours: 10 } }), p({ date: jour(5) })).regle);
  assert.ok(GA.choisir(r({ specialites: ['saveurs-du-monde/buffet-antillais'] }), p({ lignes: [{ slug: 'accras' }], cat })).regle);
  assert.equal(GA.choisir(r({ specialites: ['saveurs-du-monde/buffet-indien'] }), p({ lignes: [{ slug: 'accras' }], cat })).regle, null);
  assert.ok(GA.choisir(r({ origines: ['anniversaire'] }), p({ canal: 'Site · page Anniversaire' })).regle);
  assert.ok(GA.choisir(r({ situation: 'auto' }), p({ auto: { envoye: true } })).regle);
});

test('variables remplies, {{ancienne}} écriture acceptée', () => {
  const v = GA.valeurs({ ref: 'DEM-1', contact: { nom: 'Marie DUPONT', tel: '0612' }, evenement: { type: 'Mariage', date: '2027-06-12', invites: 120 }, totalEstimeCents: 648000 }, { R: { telephone: '07 63 66 98 92' } });
  assert.equal(GA.remplir('Bonjour {prenom}, votre {{evenement}} du {date} ({invites} invités, {montant}) {inconnue}', v), 'Bonjour Marie, votre Mariage du samedi 12 juin 2027 (120 invités, 6 480 €) {inconnue}');
});

test('vraie demande : e-mail et SMS au client, alerte à l’équipe sans doublon, historique', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* carnet de l'équipe : Romain reçoit aussi les alertes habituelles */
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { alertes: { personnes: [{ nom: 'Romain GOUJON', tel: '0622222222', email: 'romain@x.test' }], regles: [], defaut: { mode: 'tous', canal: 'les2' } } } })).status, 200);
    const g = (await call('/api/admin/alertes-auto')).j;
    assert.equal(g.enregistre, false); assert.ok(g.choix.evenements.includes('Mariage')); assert.ok(g.choix.personnes.some(x => x.nom === 'Romain GOUJON'));
    const c = g.conf;
    const mar = c.regles.find(r => r.id === 'r-mariage');
    mar.actif = true; mar.equipe = { ...mar.equipe, qui: ['Romain GOUJON'], canal: 'sms' };
    c.modeles.sms.find(m => m.id === 's-mariage').texte = 'Bonjour {prenom}, bravo pour votre mariage du {date} !';
    assert.equal((await call('/api/admin/alertes-auto', { method: 'PUT', body: { conf: c } })).status, 200);
    /* test sans envoi */
    const t = (await call('/api/admin/alertes-auto/tester', { method: 'POST', body: { test: { evenement: 'Mariage', montant: '6 000', invites: 120, date: jour(60), nom: 'marie dupont' } } })).j;
    assert.equal(t.regle.id, 'r-mariage'); assert.match(t.sms.texte, /^Bonjour Marie, bravo pour votre mariage du .+ 2027 !\nmagnoliatraiteur\.fr$/);
    assert.match(t.email.objet, /Votre mariage du/); assert.equal(t.equipe.destinataires[0].tel, '0622222222');
    const ap = (await call('/api/admin/alertes-auto/apercu', { method: 'POST', body: { type: 'sms', texte: 'Bonjour {prenom}' } })).j;
    assert.equal(ap.texte, 'Bonjour Marie\nmagnoliatraiteur.fr'); assert.equal(ap.sms, 1);
    /* vraie demande de mariage incomplète */
    const cat = await app.locals.catalogue.get();
    const prod = cat.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    const r = await call('/api/demandes', { method: 'POST', body: { nom: 'alice martin', email: 'alice@example.test', tel: '0612345678', evenement: 'Mariage', date: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), invites: 40, cp: '91140', ville: 'Villebon', km: 0, lignes: [{ slug: prod.slug, qte: Math.max(40, prod.min || 1, Math.ceil(40000 / prod.prixCents)) }] } });
    assert.equal(r.status, 200);
    await new Promise(ok => setTimeout(ok, 400));
    const envois = (await call('/api/admin/actions/envois')).j.envois;
    const aAlice = envois.filter(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'alice@example.test');
    assert.equal(aAlice.length, 1, 'un seul e-mail au client (le modèle remplace l’accusé habituel)');
    assert.match(aAlice[0].payload.subject, /Votre mariage du/);
    const smsAlice = envois.filter(e => e.kind === 'sms' && /612345678$/.test(e.payload.recipient));
    assert.equal(smsAlice.length, 1); assert.match(smsAlice[0].payload.content, /^Bonjour Alice, bravo pour votre mariage/); assert.match(smsAlice[0].payload.content, /magnoliatraiteur\.fr/);
    const smsRomain = envois.filter(e => e.kind === 'sms' && /622222222$/.test(e.payload.recipient));
    assert.equal(smsRomain.length, 1, 'Romain : seulement l’alerte de la règle, pas l’alerte habituelle en plus');
    assert.match(smsRomain[0].payload.content, /MARIAGE reçue : Alice MARTIN, 40 pers\..*0612345678\. .*admin#\/demandes\//);
    assert.ok(envois.some(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'romain@x.test' && /Nouvelle demande/.test(e.payload.subject)), 'Romain garde l’e-mail habituel (canal non couvert par la règle)');
    const h = (await call('/api/admin/alertes-auto')).j.historique;
    assert.deepEqual(h.map(x => `${x.pour}:${x.canal}:${x.statut}`).sort(), ['client:email:test', 'client:sms:test', 'equipe:sms:test']);
    /* autre événement : aucune règle allumée -> accusé de réception habituel */
    await call('/api/demandes', { method: 'POST', body: { nom: 'Bob Test', email: 'bob@example.test', tel: '0699999999', evenement: 'Baptême', date: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), invites: 40, cp: '91140', ville: 'Villebon', km: 0, lignes: [{ slug: prod.slug, qte: Math.max(40, prod.min || 1, Math.ceil(40000 / prod.prixCents)) }] } });
    await new Promise(ok => setTimeout(ok, 300));
    const e2 = (await call('/api/admin/actions/envois')).j.envois;
    assert.ok(e2.some(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'bob@example.test' && /est bien reçue/.test(e.payload.subject)));
    assert.ok(!e2.some(e => e.kind === 'sms' && /699999999$/.test(e.payload.recipient)));
  } finally { srv.close(); }
});

test('lien du devis dans les SMS client (Jean-Luc, 2026-12-12)', () => {
  const c = GA.confNette(null);
  for (const id of ['s-mariage', 's-anniversaire', 's-entreprise', 's-gros', 's-standard']) assert.match(c.modeles.sms.find(m => m.id === id).texte, /\{lienDevis\}/, id);
  assert.ok(GA.VARIABLES.some(([k]) => k === 'lienDevis'));
  const v = GA.valeurs({ contact: { nom: 'Marie DUPONT' }, evenement: {} }, { lien: 'https://x.fr/espace-client?t=1', lienDevis: 'https://x.fr/devis/abc' });
  assert.equal(v.lienDevis, 'https://x.fr/devis/abc');
  assert.equal(GA.valeurs({}, { lien: 'https://x.fr/espace-client?t=1' }).lienDevis, 'https://x.fr/espace-client?t=1', 'sans devis : son espace client');
  assert.equal(GA.remplir('Votre devis : {lienDevis}', v), 'Votre devis : https://x.fr/devis/abc');
  /* reprise d'un texte déjà modifié : lien posé avant la signature, reste gardé, pas de doublon */
  assert.equal(GA.ajouterLienDevis('Bonjour {prenom}, à bientôt. Magnolia Traiteur {telMagnolia}'), 'Bonjour {prenom}, à bientôt. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}');
  assert.equal(GA.ajouterLienDevis('Bonjour, merci.'), 'Bonjour, merci. Votre devis : {lienDevis}');
  assert.equal(GA.ajouterLienDevis('Lien {lienDevis} ok'), 'Lien {lienDevis} ok');
  const ancien = { ...c, modeles: { ...c.modeles, sms: [
    { id: 's-mariage', nom: 'SMS Mariage', texte: 'Texte à moi pour le mariage. Magnolia Traiteur {telMagnolia}' },
    { id: 's-anniversaire', nom: 'SMS Anniversaire', texte: 'Bonjour {prenom}, merci pour votre demande pour votre anniversaire du {date}. Votre devis arrive très vite ! Magnolia Traiteur {telMagnolia}' },
    { id: 's-perso', nom: 'Autre', texte: 'Autre SMS' }] } };
  const m = GA.migrerLienDevis(ancien);
  assert.equal(m.modeles.sms[0].texte, 'Texte à moi pour le mariage. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}');
  assert.equal(m.modeles.sms[1].texte, c.modeles.sms.find(x => x.id === 's-anniversaire').texte);
  assert.equal(m.modeles.sms[2].texte, 'Autre SMS', 'les autres SMS ne bougent pas');
  assert.equal(GA.migrerLienDevis(m), null, 'une seule fois');
});

test('vraie demande : le SMS client porte le lien personnel, sur l’adresse publique, sans doublon magnoliatraiteur.fr', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://nouveau.magnoliatraiteur.fr' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = (await call('/api/admin/alertes-auto')).j.conf;
    c.regles.find(r => r.id === 'r-mariage').actif = true;
    assert.equal((await call('/api/admin/alertes-auto', { method: 'PUT', body: { conf: c } })).status, 200);
    const t = (await call('/api/admin/alertes-auto/tester', { method: 'POST', body: { test: { evenement: 'Mariage', montant: '6 000', invites: 120, date: jour(60), nom: 'marie dupont' } } })).j;
    assert.match(t.sms.texte, /Votre devis : https:\/\/nouveau\.magnoliatraiteur\.fr\/d\/\w{8}$/);
    assert.equal((t.sms.texte.match(/magnoliatraiteur\.fr/g) || []).length, 1, 'pas de 2e lien magnoliatraiteur.fr');
    assert.equal(t.sms.sms, 1, 'un seul SMS');
    const trop = (await call('/api/admin/alertes-auto/apercu', { method: 'POST', body: { type: 'sms', texte: 'Bonjour {prenom}, ' + 'un texte beaucoup trop long pour un seul SMS. '.repeat(3) + 'Votre devis : {lienDevis}' } })).j;
    assert.ok(trop.sms > 1); assert.equal(DIF.comptage(trop.envoye).sms, 1, 'aperçu du texte court qui partira');
    const cat = await app.locals.catalogue.get();
    const prod = cat.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    await call('/api/demandes', { method: 'POST', body: { nom: 'alice martin', email: 'alice@example.test', tel: '0612345678', evenement: 'Mariage', date: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), invites: 40, cp: '91140', ville: 'Villebon', km: 0, lignes: [{ slug: prod.slug, qte: Math.max(40, prod.min || 1, Math.ceil(40000 / prod.prixCents)) }] } });
    await new Promise(ok => setTimeout(ok, 400));
    const sms = (await call('/api/admin/actions/envois')).j.envois.filter(e => e.kind === 'sms' && /612345678$/.test(e.payload.recipient));
    assert.equal(sms.length, 1);
    const m = sms[0].payload.content.match(/Votre devis : https:\/\/nouveau\.magnoliatraiteur\.fr\/d\/(\w{8})$/);
    assert.ok(m, sms[0].payload.content);
    assert.equal((sms[0].payload.content.match(/magnoliatraiteur\.fr/g) || []).length, 1);
    assert.equal(DIF.comptage(sms[0].payload.content).sms, 1, 'un seul SMS');
    /* le lien court mène à l'espace client personnel */
    const r = await fetch(base + '/d/' + m[1], { redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^\/espace-client\?t=/);
    assert.equal((await fetch(base + '/d/inconnu1', { redirect: 'manual' })).headers.get('location'), '/espace-client');
  } finally { srv.close(); }
});

test('reprise : un SMS livré non retouché prend le nouveau texte', () => {
  const c = GA.confNette(null);
  const old = { ...c, modeles: { ...c.modeles, sms: [{ id: 's-standard', nom: 'SMS Standard', texte: 'Bonjour {prenom}, merci pour votre demande. Nous revenons vers vous très vite avec votre devis. Magnolia Traiteur {telMagnolia}' }] } };
  assert.equal(GA.migrerLienDevis(old).modeles.sms[0].texte, c.modeles.sms.find(m => m.id === 's-standard').texte);
});

test('un seul SMS : textes courts, sans la date si besoin, sinon SMS de secours ; reprise des anciens textes', () => {
  const fin = t => DIF.avecLien(DIF.versGsm(t), 'magnoliatraiteur.fr'), cpt = t => DIF.comptage(t).sms;
  const long = { ...GA.EXEMPLE, prenom: 'Marie-Christine', date: 'mercredi 29 septembre 2027' };
  const c = GA.confNette(null);
  for (const m of c.modeles.sms) { assert.equal(cpt(fin(GA.remplir(m.texte, GA.EXEMPLE))), 1, m.id); assert.equal(cpt(GA.smsUnique(m.texte, long, fin, cpt)), 1, m.id + ' (cas long)'); }
  assert.doesNotMatch(GA.smsUnique(c.modeles.sms.find(m => m.id === 's-gros').texte, long, fin, cpt), /septembre/, 'date retirée plutôt que 2 SMS');
  assert.match(GA.smsUnique('x'.repeat(300), long, fin, cpt), /^Bonjour Marie-Christine, merci pour votre demande\. Votre devis : https/);
  const ancien = { ...c, modeles: { ...c.modeles, sms: [
    { id: 's-mariage', nom: 'SMS Mariage', texte: 'Bonjour {prenom}, merci pour votre demande pour votre mariage du {date} ({invites} invités). Nous préparons votre devis et vous appelons très vite. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}' },
    { id: 's-entreprise', nom: 'SMS Entreprise', texte: 'Court et à moi : {lienDevis}' },
    { id: 's-gros', nom: 'SMS Gros', texte: 'Mon texte retouché mais beaucoup trop long pour tenir dans un seul SMS une fois le lien et la date ajoutés, ce qui fait deux SMS. Votre devis : {lienDevis}' },
    { id: 's-perso', nom: 'Autre', texte: 'x'.repeat(400) }] } };
  const n = GA.raccourcirSms(ancien, t => cpt(fin(t)));
  assert.equal(n.modeles.sms[0].texte, c.modeles.sms.find(m => m.id === 's-mariage').texte, 'texte livré -> texte court');
  assert.equal(n.modeles.sms[1].texte, 'Court et à moi : {lienDevis}', 'texte retouché qui tient en 1 SMS : gardé');
  assert.equal(n.modeles.sms[2].texte, c.modeles.sms.find(m => m.id === 's-gros').texte, 'retouché trop long -> texte court');
  assert.equal(n.modeles.sms[3].texte.length, 400, 'les autres modèles ne bougent pas');
  assert.equal(GA.raccourcirSms(n, t => cpt(fin(t))), null);
});

test('aperçus : l’exemple suit la règle en cours (2026-12-15)', () => {
  const GA = require('../server/gestion-alertes.js');
  const now = new Date('2026-12-15');
  const anniv = GA.REGLES_DEFAUT.find(r => r.id === 'r-anniv');
  const v = { ...GA.EXEMPLE, ...GA.exempleRegle(anniv.criteres, '', now) };
  const t = GA.remplir(anniv.equipe.message, v);
  assert.match(t, /Demande Anniversaire reçue/);
  assert.doesNotMatch(t, /Mariage/);
  assert.equal(GA.exempleRegle({}, 'SMS Entreprise', now).evenement, 'Entreprise');
  assert.equal(GA.exempleRegle({ invites: { op: 'max', val: 30 } }, '', now).invites, '29');
  assert.equal(GA.exempleRegle({ montant: { op: 'min', val: 8000 } }, '', now).montant, '8 000 €');
  assert.match(GA.exempleRegle({ delai: { op: 'moins', jours: 10 } }, '', now).date, /décembre 2026/);
});
