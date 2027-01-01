'use strict';
/* Suivi du temps du back-office (Jean-Luc, 2026-12-31) : comme Teamleader, mêmes fiches que l'application téléphone. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ST = require('../server/suivi-temps');
const T = require('../server/temps-types');

test('types de travail : une seule liste, sans doublon, retrouvée par les anciens noms Teamleader', () => {
  const F = T.FAMILLES, noms = F.flatMap(f => f.types.map(t => t.nom)), idx = T.index(F);
  assert.equal(new Set(noms.map(T.cleT)).size, noms.length);
  assert.ok(T.nettoyer(F).familles);
  const famille = n => F.find(f => f.types.some(t => t.nom === n)).nom;
  assert.equal(famille(idx.get(T.cleT('PREPA STOCK - PREPA DE COMMANDES'))), 'Entrepôt et stock');
  assert.equal(famille(idx.get(T.cleT('COMPTABILITÉ / CALCULS PAIES'))), 'Administratif');
  assert.equal(famille(idx.get(T.cleT('LIVRAISON SUR PRESTAS'))), 'Livraisons et récupérations');
  for (const n of ['Livraison', 'Plonge et nettoyage', 'Factures et règlements', 'Réunion d’équipe', 'Envois groupés e-mail ou SMS']) assert.ok(noms.includes(n), n + ' de l’application gardé');
  assert.match(T.nettoyer([{ nom: 'A', types: [{ nom: 'Livraison' }, { nom: 'livraison ' }] }]).erreur, /deux fois/);
});

test('habituels : départ Teamleader de Stéphanie et d’Hermine, puis ce que la personne note vraiment', () => {
  const F = T.FAMILLES, s = T.habituels('Stéphanie X', [], F), h = T.habituels('Hermine Y', [], F);
  assert.equal(s.length, 8, 'chaque type de départ existe dans la liste'); assert.equal(h.length, 8);
  assert.equal(s[0], 'Administratif et comptabilité'); assert.equal(h[0], 'Dépôt : tâches diverses et préparation'); assert.ok(h.includes('École'));
  assert.deepEqual(T.habituels('Romain Z', [], F), []);
  const fiches = Array.from({ length: 6 }, () => ({ date: '2026-12-01', taches: ['Tri des bouteilles'] }));
  assert.equal(T.habituels('Hermine Y', fiches, F, '2026-11-01')[0], 'Tri des bouteilles');
  assert.equal(T.habituels('Hermine Y', fiches, F, '2026-12-02')[0], h[0], 'trop ancien : ne compte plus');
});

test('statistiques et rapport du matin', () => {
  const L = [
    { uid: 'a', nom: 'Ana', date: '2026-12-29', debut: '09:00', fin: '11:00', minutes: 120, taches: ['Livraison', 'Courses à Metro'], precision: 'Dupont', km: 10, kmCents: 50, frais: [{ nom: 'Parking', cents: 300 }] },
    { uid: 'a', nom: 'Ana', date: '2026-12-29', debut: '13:00', fin: '14:00', minutes: 60, taches: ['Divers (à préciser)'] },
    { uid: 'b', nom: 'Bob', date: '2026-12-28', debut: '09:00', fin: '10:00', minutes: 60, taches: ['Livraison'] },
  ];
  const S = ST.statistiques(L, T.FAMILLES);
  assert.equal(S.minutes, 240); assert.equal(S.frais, 800); assert.equal(S.diversPct, 25);
  assert.equal(S.types.find(t => t.nom === 'Livraison').minutes, 120, 'deux types = temps partagé, jamais compté deux fois');
  assert.equal(S.types.reduce((s, t) => s + t.minutes, 0), 240);
  const r = ST.rapport({ jour: '2026-12-29', fiches: L, reglages: ST.DEFAUT });
  assert.equal(r.minutes, 180); assert.deepEqual(r.vides, ['Bob']); assert.equal(r.personnes[0].prevu, 480);
  assert.deepEqual(ST.rapport({ jour: '2026-12-29', fiches: L, reglages: ST.DEFAUT, ferie: true }).vides, [], 'jour férié : pas une absence');
  assert.equal(ST.rapport({ jour: '2026-12-27', fiches: L, reglages: ST.DEFAUT }), null, 'dimanche sans fiche');
  assert.match(ST.rapportHtml(r, 'https://x.test'), /N’ont rien noté/);
});

test('écran, droits, téléphone dans les deux sens, gel, chronomètre, types', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const mk = () => { let cookie = ''; return async (u, method = 'GET', body) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const b = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(b); } catch {} return { status: r.status, j, b }; }; };
  const chef = mk(), rom = mk(), tel = mk();
  const J = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  try {
    await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await chef('/api/admin/temps/reglages', 'PUT', { siteAuto: false }); /* seulement les fiches notées ici ; le temps du site a son test (temps-auto) */
    await chef('/api/admin/actions/equipe', 'POST', { prenom: 'Romain', nomFamille: 'GOUJON', portable: '0622222222', email: 'romain@x.test', password: 'romain-essai-123', droits: { toutes: false } });
    const uid = (await chef('/api/admin/actions/equipe')).j.find(u => u.email === 'romain@x.test').id;
    await rom('/api/auth/login', 'POST', { email: 'romain@x.test', password: 'romain-essai-123' });
    assert.equal((await tel('/api/admin/temps')).status, 401);

    /* téléphone → back-office */
    const lien = (await chef('/api/admin/actions/heures-sup/lien/' + uid, 'POST', {})).j;
    const jeton = String((lien.lien || (await chef('/api/admin/actions/heures-sup')).j.liens.find(l => l.uid === uid).lien)).split('/heures/')[1];
    assert.ok(jeton, 'lien personnel');
    const t = await tel('/api/heures/' + jeton, 'POST', { date: J(1), debut: '09:00', fin: '11:00', taches: ['Livraison'], precision: 'Mariage Dupont' });
    assert.equal(t.status, 200, t.b.toString());
    const url = `/api/admin/temps?du=${J(30)}&au=${J(0)}`;
    let v = (await rom(url)).j;
    assert.equal(v.liste.length, 1); assert.equal(v.liste[0].depuis, 'telephone'); assert.equal(v.gere, false); assert.equal(v.personnes.length, 1); assert.deepEqual(v.personnes[0].habituels, ['Livraison']);
    /* chevauchement refusé : jamais compté deux fois */
    assert.match((await rom('/api/admin/temps', 'POST', { date: J(1), debut: '10:00', fin: '12:00', taches: ['Fiches produits'] })).j.error, /chevauchent/);
    /* back-office → téléphone */
    const a = await rom('/api/admin/temps', 'POST', { date: J(1), debut: '14:00', fin: '15:30', taches: ['Fiches produits'], facturable: true /* onglet resté ouvert : ignoré */, km: '12,5', frais: [{ nom: 'Parking', cents: 250 }] });
    assert.equal(a.status, 200, a.b.toString()); assert.equal(a.j.facturable, undefined); assert.equal(a.j.km, 12.5); assert.equal((await rom(url)).j.stats.frais, 250);
    assert.ok((await tel('/api/heures/' + jeton)).j.liste.some(x => x.id === a.j.id));
    /* correction ; suppression réservée à l'administrateur */
    const m = await rom('/api/admin/temps/' + a.j.id, 'PATCH', { date: J(1), debut: '14:00', fin: '16:00', taches: ['fiches produits'] });
    assert.equal(m.j.minutes, 120, m.b.toString());
    assert.equal((await rom('/api/admin/temps/' + a.j.id, 'DELETE')).status, 403);
    /* chacun chez soi */
    const c = (await chef('/api/admin/temps', 'POST', { date: J(1), debut: '09:00', fin: '10:00', taches: ['Livraison'] })).j;
    assert.equal((await rom(url)).j.liste.length, 2); assert.equal((await rom(url + '&qui=' + c.uid)).j.liste.length, 2);
    assert.equal((await rom('/api/admin/temps/' + c.id, 'PATCH', { date: J(1), debut: '09:00', fin: '12:00', taches: ['Livraison'] })).status, 404);
    assert.equal((await rom('/api/admin/temps', 'POST', { uid: c.uid, date: J(2), debut: '09:00', fin: '10:00', taches: ['Livraison'] })).status, 403);
    assert.equal((await rom('/api/admin/temps/reglages', 'PUT', { gel: false })).status, 403);
    v = (await chef(url)).j; assert.equal(v.liste.length, 3); assert.equal(v.stats.minutes, 300); assert.equal((await chef(url + '&qui=' + uid)).j.liste.length, 2);

    /* gel après 7 jours : la personne ne corrige plus, l'administrateur oui */
    const vieux = (await chef('/api/admin/temps', 'POST', { uid, date: J(10), debut: '09:00', fin: '10:00', taches: ['Livraison'] })).j;
    const corr = { date: J(10), debut: '09:00', fin: '10:30', taches: ['Livraison'] };
    assert.equal((await rom('/api/admin/temps/' + vieux.id, 'PATCH', corr)).status, 403);
    assert.equal((await chef('/api/admin/temps/' + vieux.id, 'PATCH', corr)).j.minutes, 90);

    /* plusieurs fiches d'un coup : les bonnes sont gardées, les autres expliquées */
    const p = (await rom('/api/admin/temps', 'POST', { lignes: [{ date: J(2), debut: '09:00', fin: '10:00', taches: ['Livraison'] }, { date: J(2), debut: '09:30', fin: '11:00', taches: ['Livraison'] }] })).j;
    assert.equal(p.ok, false); assert.equal(p.resultats[0].ok, true); assert.match(p.resultats[1].error, /chevauchent/);

    /* chronomètre commun : démarré au téléphone, vu au back-office, effacé à l'enregistrement */
    assert.ok((await tel(`/api/heures/${jeton}/chrono`, 'POST', {})).j.chrono.debut);
    assert.ok((await rom('/api/admin/temps/chrono')).j.chrono);
    assert.equal((await chef(url)).j.enCours.length, 1);
    await rom('/api/admin/temps', 'POST', { date: J(3), debut: '09:00', fin: '10:00', taches: ['Livraison'], chrono: true });
    assert.equal((await tel('/api/heures/' + jeton)).j.chrono, null);

    /* arrêt immédiat : sous une minute il s'efface ; au-delà il est figé, et peut repartir */
    await rom('/api/admin/temps/chrono', 'POST', {}); let ch = (await rom('/api/admin/temps/chrono', 'POST', { arreter: true })).j; assert.equal(ch.chrono, null); assert.equal(ch.court, true);
    await tel(`/api/heures/${jeton}/chrono`, 'POST', { precision: 'Mariage Exemple' }); ch = (await tel(`/api/heures/${jeton}/chrono`, 'POST', { arreter: true })).j; assert.equal(ch.court, true); assert.equal((await rom('/api/admin/temps/chrono')).j.chrono, null);

    /* opportunité : seulement une que la personne voit ; elle suit du chronomètre jusqu'à la fiche */
    const opp = async (nom, commercial) => { const id = 'dessai' + nom.length; await app.locals.store.set('demandes/' + id, { id, type: 'devis', statut: 'demande', commercial, contact: { nom }, evenement: { type: 'Mariage', date: J(-60) }, createdAt: new Date().toISOString() }); return { id }; };
    const mienne = await opp('Alice ESSAI', 'Romain GOUJON'), autre = await opp('Zoe SECRET', 'Liam Bernard');
    assert.ok(mienne?.id && autre?.id, JSON.stringify(mienne));
    const oL = (await rom('/api/admin/temps/opps')).j.opps; assert.ok(oL.some(o => o.id === mienne.id)); assert.ok(!oL.some(o => o.id === autre.id), 'opportunité d’un collègue');
    assert.equal((await rom('/api/admin/temps/opps?q=secret')).j.opps.length, 0); assert.equal((await chef('/api/admin/temps/opps?q=secret')).j.opps.length, 1);
    assert.equal((await rom('/api/admin/temps/chrono', 'POST', { demandeId: autre.id, precision: 'x' })).j.chrono.demandeId, ''); await rom('/api/admin/temps/chrono', 'POST', { annuler: true });
    await rom('/api/admin/temps/chrono', 'POST', {}); assert.equal((await rom('/api/admin/temps/chrono', 'POST', { modifier: true, demandeId: mienne.id, precision: 'Alice ESSAI' })).j.chrono.demandeId, mienne.id);
    const fo = (await tel('/api/heures/' + jeton, 'POST', { date: J(4), debut: '09:00', fin: '10:00', taches: ['Livraison'], precision: 'Alice ESSAI', chrono: true })).j; assert.equal(fo.error, undefined);
    assert.equal((await rom(url)).j.liste.find(y => y.date === J(4)).demandeId, mienne.id);

    /* Jean-Luc seul voit tout le monde : un autre administrateur ne voit que ses heures, nulle part ailleurs non plus */
    await chef('/api/admin/actions/equipe', 'POST', { prenom: 'Anna', nomFamille: 'ADMIN', portable: '0633333333', email: 'anna@x.test', password: 'anna-essai-1234', droits: { admin: true, toutes: true, equipe: true } });
    const adm = mk(); await adm('/api/auth/login', 'POST', { email: 'anna@x.test', password: 'anna-essai-1234' });
    const va = (await adm(url)).j; assert.equal(va.gere, false); assert.equal(va.liste.length, 0); assert.equal(va.personnes.length, 1); assert.equal(va.enCours.length, 0);
    assert.equal((await adm(url + '&qui=' + uid)).j.liste.length, 0);
    assert.equal((await adm('/api/admin/temps/' + a.j.id, 'PATCH', { date: J(1), debut: '14:00', fin: '15:00', taches: ['Livraison'] })).status, 404);
    assert.equal((await adm('/api/admin/temps/reglages', 'PUT', { gel: false })).status, 403);
    const h = (await adm('/api/admin/actions/heures-sup')).j; assert.equal(h.liste.length, 0); assert.ok(h.liens.length > 1); assert.ok(h.liens.every(l => !l.lien), 'le lien personnel ouvrirait les heures');
    assert.equal((await adm('/api/admin/actions/heures-sup/lien/' + uid, 'POST', {})).j.lien, undefined);
    assert.equal((await adm('/api/admin/actions/heures-sup/supprimer', 'POST', { ids: [a.j.id] })).status, 403);
    const jo = (await adm('/api/admin/actions/journal')).j; assert.ok(jo.lignes.length); assert.ok(!jo.lignes.some(l => /^heuresSup/.test(l.path || ''))); assert.ok((await chef('/api/admin/actions/journal')).j.lignes.some(l => /^heuresSup/.test(l.path || '')));

    /* un type renommé est corrigé partout ; la liste est la même au téléphone */
    const familles = v.types.map(f => ({ nom: f.nom, types: f.types.map(x => ({ ...x, ancien: x.nom, nom: x.nom === 'Livraison' ? 'Livraison chez le client' : x.nom })) }));
    const r = await chef('/api/admin/temps/types', 'PUT', { familles }); assert.equal(r.status, 200, r.b.toString()); assert.ok(r.j.corrigees >= 4);
    const apres = (await tel('/api/heures/' + jeton)).j; assert.ok(apres.taches.some(g => g.taches.includes('Livraison chez le client'))); assert.ok(!apres.liste.some(x => x.taches.includes('Livraison')));

    const x = await chef(`/api/admin/temps/export.xlsx?du=${J(30)}&au=${J(0)}`); assert.equal(x.status, 200); assert.equal(x.b.slice(0, 2).toString(), 'PK');
    assert.equal((await chef('/api/admin/temps/' + a.j.id, 'DELETE')).status, 200); assert.ok(!(await tel('/api/heures/' + jeton)).j.liste.some(y => y.id === a.j.id));
  } finally { srv.close(); app.locals.arret?.(); fs.rmSync(dir, { recursive: true, force: true }); }
});
