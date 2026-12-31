'use strict';
/* Heures de travail (Jean-Luc, 2026-11-27 ; 2026-12-06 : tous les horaires, observation, questions vocales, intervenants extérieurs) ; mini-application par lien personnel. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const HS = require('../server/heures-sup');

const AUJ = '2026-11-27'; /* vendredi */
const v = (date, debut, fin) => HS.verifier({ date, debut, fin }, AUJ);

test('règles des horaires : tous les horaires, tous les jours (Jean-Luc, 2026-12-06)', () => {
  assert.equal(v('2026-11-26', '18:00', '21:30').minutes, 210, 'jeudi soir');
  assert.equal(v('2026-11-26', '10:00', '12:00').minutes, 120, 'jeudi en pleine journée : accepté désormais');
  assert.equal(v('2026-11-26', '07:00', '19:00').minutes, 720, 'journée entière en semaine');
  assert.equal(v('2026-11-21', '10:00', '16:00').minutes, 360, 'samedi');
  assert.equal(v('2026-11-26', '22:00', '01:00').minutes, 180, 'passe minuit');
  assert.equal(v('2026-11-26', '17:00', '02:00').minutes, 540, 'péniche : 17 h → 2 h du matin');
  assert.equal(v('2026-11-26', '23:00', '09:30').minutes, 630, 'nuit jusqu’au matin, plus de blocage à 9 h');
  assert.match(v('2026-11-28', '10:00', '12:00').erreur, /pas encore passé/);
  assert.match(v('', '10:00', '12:00').erreur, /jour/);
  assert.match(v('2026-11-21', '10:00', '10:00').erreur, /différente/);
  assert.doesNotMatch(HS.promptDictee('x', [], AUJ), /supplémentaires/);
});

test('coupure : plusieurs plages dans la même fiche (Jean-Luc, 2026-12-06)', () => {
  const p = (...P) => HS.verifier({ date: '2026-11-26', plages: P.map(([debut, fin]) => ({ debut, fin })) }, AUJ);
  const x = p(['09:00', '12:00'], ['13:00', '17:00']);
  assert.equal(x.minutes, 420, '9 h → 12 h + 13 h → 17 h = 7 h, la pause n’est pas comptée');
  assert.equal(x.debut, '09:00'); assert.equal(x.fin, '17:00'); assert.equal(x.plages.length, 2);
  assert.equal(HS.horairesTxt(x), '09 h 00 → 12 h 00, 13 h 00 → 17 h 00');
  assert.equal(p(['18:00', '23:00'], ['00:30', '02:00']).minutes, 390, 'reprise après minuit');
  assert.match(p(['09:00', '12:00'], ['11:00', '17:00']).erreur, /chevauchent/);
  assert.equal(p(['09:00', '17:00']).plages, undefined, 'une seule plage : fiche comme avant');
  assert.equal(HS.chevauche(x, HS.verifier({ date: '2026-11-26', debut: '12:15', fin: '12:45' }, AUJ)), false, 'on peut déclarer à part pendant la coupure');
  assert.equal(HS.chevauche(x, HS.verifier({ date: '2026-11-26', debut: '11:00', fin: '12:30' }, AUJ)), true);
  const r = HS.lireReponse({ date: '2026-11-26', plages: [{ debut: '9:00', fin: '12:00' }, { debut: '13:00', fin: '17:00' }], taches: [] }, [], AUJ);
  assert.deepEqual(r.plages, [{ debut: '09:00', fin: '12:00' }, { debut: '13:00', fin: '17:00' }]);
  assert.match(HS.promptDictee('de 9 h à midi et de 13 h à 17 h', [], AUJ), /plages/);
});

test('back-office, mini-application et lien par SMS', async () => {
  let html0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://essai.test' };
  const { createApp } = require('../server/index');
  let dernierPrompt = '';
  const iaAsk = async prompt => { dernierPrompt = prompt; return '{"date":"2026-11-24","debut":"18:05","fin":"20:00","taches":["Fiches produits","inconnue"],"autre":"Dégustation","precision":"Mariage Dupont","observation":"Prestation sur un bateau"}'; };
  const app = await createApp({ env, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const mk = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; }; };
  const chef = mk(), romain = mk(), anonyme = mk();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const cree = await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Romain', nomFamille: 'GOUJON', portable: '0622222222', email: 'romain@x.test', password: 'romain-essai-123', droits: { toutes: false } } });
    assert.equal(cree.status, 200, cree.t);
    const uidR = (await chef('/api/admin/actions/equipe')).j.find(u => u.email === 'romain@x.test').id;
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@x.test', password: 'romain-essai-123' } });

    const jour = await romain('/api/admin/actions/heures-sup', { method: 'POST', body: { date: '2026-11-25', debut: '09:00', fin: '11:00', quoi: 'Préparation' } });
    assert.equal(jour.status, 200, 'en semaine en journée : accepté'); 
    assert.equal((await chef('/api/admin/actions/heures-sup/supprimer', { method: 'POST', body: { ids: [jour.j.id] } })).j.supprimees, 1);
    assert.equal((await romain('/api/admin/actions/heures-sup', { method: 'POST', body: { date: '2026-11-25', debut: '18:00', fin: '21:00', quoi: 'Mariage Dupont' } })).status, 200);
    const chev = await romain('/api/admin/actions/heures-sup', { method: 'POST', body: { date: '2026-11-25', debut: '20:00', fin: '22:00', quoi: 'Rangement' } });
    assert.match(chev.j.error, /chevauche/);
    assert.equal((await romain('/api/admin/actions/heures-sup', { method: 'POST', body: { uid: 'autre', date: '2026-11-22', debut: '10:00', fin: '12:00', quoi: 'x y z' } })).status, 403);
    assert.equal((await chef('/api/admin/actions/heures-sup', { method: 'POST', body: { date: '2026-11-22', debut: '10:00', fin: '14:30', quoi: 'Livraison dimanche' } })).status, 200);

    assert.equal((await romain('/api/admin/actions/heures-sup')).status, 403, 'la liste du back-office est réservée au manager');
    const vueC = (await chef('/api/admin/actions/heures-sup')).j;
    assert.equal(vueC.liste.length, 2); assert.equal(vueC.minutes, 450);
    assert.deepEqual(vueC.totaux.map(t => t.minutes), [270, 180], 'total par personne, du plus grand au plus petit'); assert.equal(vueC.totaux[1].nom, 'Romain GOUJON');
    assert.equal((await chef('/api/admin/actions/heures-sup?qui=' + uidR)).j.liste.length, 1, 'filtre par personne');
    assert.equal((await chef('/api/admin/actions/heures-sup?du=2026-11-24&au=2026-11-30')).j.liste.length, 1, 'filtre par période');

    /* lien personnel envoyé par SMS (mode test), puis mini-application */
    const l = (await chef('/api/admin/actions/heures-sup/lien/' + uidR, { method: 'POST', body: { sms: true } })).j;
    assert.match(l.lien, /^https:\/\/essai\.test\/heures\/[\w-]{20,}$/);
    const sms = (await chef('/api/admin/actions/envois')).j.envois.find(e => e.kind === 'sms' && /heures de travail/.test(e.payload.content));
    assert.ok(sms && sms.payload.content.includes(l.lien) && /622222222/.test(sms.payload.recipient));
    const t = l.lien.split('/heures/')[1];
    const page = await anonyme('/heures/' + t);
    assert.equal(page.status, 200); assert.match(page.t, /Bonjour Romain/); assert.match(page.t, /apple-mobile-web-app-capable/);
    assert.equal((await anonyme('/heures/' + t + '/manifest.webmanifest')).j.start_url, '/heures/' + t);
    const mob = await anonyme('/api/heures/' + t, { method: 'POST', body: { date: '2026-11-21', debut: '09:00', fin: '12:00', quoi: 'Buffet samedi' } });
    assert.equal(mob.status, 200, mob.t); assert.equal(mob.j.nom, 'Romain GOUJON');
    const midi = await anonyme('/api/heures/' + t, { method: 'POST', body: { date: '2026-11-24', debut: '12:00', fin: '14:00', taches: ['Service sur l’événement'], observation: '  Prestation sur une péniche.\r\nEmbarquement 11 h  ' } });
    assert.equal(midi.status, 200, midi.t); assert.equal(midi.j.observation, 'Prestation sur une péniche.\nEmbarquement 11 h', 'observation générale gardée à part des horaires');
    const ma = (await anonyme('/api/heures/' + t)).j; assert.equal(ma.liste.length, 3); assert.deepEqual(ma.recap.tout, { nb: 3, minutes: 480 }, 'récapitulatif : nombre et total');
    assert.equal(ma.liste.find(x => x.date === '2026-11-24').observation, 'Prestation sur une péniche.\nEmbarquement 11 h'); assert.ok(!('uid' in ma.liste[0]));
    const vue2 = (await chef('/api/admin/actions/heures-sup?qui=' + uidR)).j.liste;
    assert.equal(vue2.find(x => x.date === '2026-11-21').depuis, 'telephone', 'arrive à son nom dans le back-office');
    /* tâches en cases + « Autre » ajoutée à la liste */
    const tc = await anonyme('/api/heures/' + t, { method: 'POST', body: { date: '2026-11-20', debut: '18:00', fin: '19:00', taches: ['Livraison', 'fiches PRODUITS', 'n’existe pas'], autre: 'dégustation avec les mariés', precision: 'Mariage Dupont' } });
    assert.equal(tc.status, 200, tc.t);
    assert.deepEqual(tc.j.taches, ['Livraison', 'Fiches produits', 'Dégustation avec les mariés']);
    assert.equal(tc.j.quoi, 'Livraison, Fiches produits, Dégustation avec les mariés — Mariage Dupont');
    const lt = (await anonyme('/api/heures/' + t)).j.taches;
    assert.deepEqual(lt.at(-1), { groupe: 'Ajoutées par l’équipe', taches: ['Dégustation avec les mariés'] });
    assert.match((await anonyme('/api/heures/' + t, { method: 'POST', body: { date: '2026-11-19', debut: '18:00', fin: '19:00', taches: [] } })).j.error, /Cochez au moins une tâche/);
    /* case « Détail » proposée mais facultative (Jean-Luc, 2026-12-31) : ajoutées par l'équipe + réunion, appels… */
    const infos = (await anonyme('/api/heures/' + t)).j.preciser;
    assert.ok(infos['Dégustation avec les mariés'] && infos['Réunion d’équipe']); assert.ok(!infos['Fiches produits'], 'vérifiable sur le site : pas de case');
    const decl = (taches, details) => anonyme('/api/heures/' + t, { method: 'POST', body: { date: '2026-11-18', debut: '09:00', fin: '10:00', taches, details } });
    const sans = await decl(['Réunion d’équipe', 'Dégustation avec les mariés'], { 'Dégustation avec les mariés': ' ' });
    assert.equal(sans.status, 200, sans.t); assert.equal(sans.j.quoi, 'Réunion d’équipe, Dégustation avec les mariés'); assert.deepEqual(sans.j.details || {}, {});
    await chef('/api/admin/actions/heures-sup/supprimer', { method: 'POST', body: { ids: [sans.j.id] } });
    const dd = await decl(['Réunion d’équipe', 'Livraison'], { 'Réunion d’équipe': ' avec Stéphanie,\n menus de Noël ', 'inconnue': 'x' });
    assert.equal(dd.status, 200, dd.t); assert.deepEqual(dd.j.details, { 'Réunion d’équipe': 'avec Stéphanie, menus de Noël' });
    assert.equal(dd.j.quoi, 'Réunion d’équipe (avec Stéphanie, menus de Noël), Livraison');
    await chef('/api/admin/actions/heures-sup/supprimer', { method: 'POST', body: { ids: [dd.j.id] } });
    assert.deepEqual(HS.lireReponse({ taches: ['Réunion d’équipe'], details: { 'réunion d’équipe': 'planning', Livraison: 'non cochée' } }, ['Réunion d’équipe', 'Livraison'], AUJ).details, { 'Réunion d’équipe': 'planning' });
    /* « Dire mes heures » : l'IA remplit, rien n'est enregistré */
    const avant = (await anonyme('/api/heures/' + t)).j.liste.length;
    const dt = await anonyme('/api/heures/' + t + '/dictee', { method: 'POST', body: { texte: 'j’ai travaillé mardi de 18 h à 20 h sur la création de fiches' } });
    assert.equal(dt.status, 200, dt.t);
    assert.deepEqual({ date: dt.j.date, debut: dt.j.debut, fin: dt.j.fin, taches: dt.j.taches, autre: dt.j.autre, observation: dt.j.observation }, { date: '2026-11-24', debut: '18:00', fin: '20:00', taches: ['Fiches produits'], autre: 'Dégustation', observation: 'Prestation sur un bateau' }, 'heure arrondie au quart d’heure, tâche inconnue ignorée, observation lue');
    assert.match(dernierPrompt, /observation/);
    assert.match(dernierPrompt, /UN SEUL jour/); assert.equal(dt.j.plusieursJours, false);
    assert.match(html0 = (await anonyme('/heures/' + t)).t, /Un seul jour à la fois/); assert.match(html0, /Déclarer un autre jour/);
    assert.match(dernierPrompt, /Fiches produits/); assert.match(dernierPrompt, /création de fiches/);
    assert.equal((await anonyme('/api/heures/' + t)).j.liste.length, avant, 'rien d’enregistré');
    assert.equal((await chef('/api/admin/actions/heures-sup/dictee', { method: 'POST', body: { texte: 'samedi de 10 h à 12 h livraison' } })).status, 200);
    assert.equal((await romain('/api/admin/actions/heures-sup/dictee', { method: 'POST', body: { texte: 'samedi de 10 h à 12 h livraison' } })).status, 403);
    /* page mobile : script valide, bouton « Dire mes heures », pas de suppression */
    const html = (await anonyme('/heures/' + t)).t;
    assert.match(html, /Dire mes heures/); assert.doesNotMatch(html, /class="suppr"/);
    assert.match(html, /Remplir ma fiche à la voix/); assert.match(html, /Quel jour avez-vous fait vos heures de travail/); assert.match(html, /Observation générale/); assert.match(html, /Oui, enregistrer/);
    assert.doesNotMatch(html, /supplémentaires|avant 9 h/i, 'plus de « heures supplémentaires » ni de règle 9 h – 18 h');
    assert.equal((await anonyme('/heures/' + t + '/manifest.webmanifest')).j.short_name, 'Mes heures');
    new (require('vm').Script)(html.split('<script>')[1].split('</script>')[0]);
    assert.equal((await anonyme('/api/heures/' + t + '/' + tc.j.id, { method: 'DELETE' })).status, 404, 'plus de suppression depuis le téléphone');
    /* récapitulatif : période, détail, Excel, page imprimable, envoi par e-mail (Excel joint) ou SMS (lien de consultation) */
    const rc = (await anonyme('/api/heures/' + t + '/recap?du=2026-11-01&au=2026-11-30')).j;
    assert.equal(rc.nb, 4); assert.equal(rc.jours, 4); assert.deepEqual(rc.liste.map(x => x.date), ['2026-11-20', '2026-11-21', '2026-11-24', '2026-11-25'], 'du plus ancien au plus récent'); assert.ok(!('uid' in rc.liste[0]));
    assert.equal((await anonyme('/api/heures/' + t + '/recap?du=2026-11-21&au=2026-11-21')).j.nb, 1);
    assert.equal((await anonyme('/api/heures/' + t + '/recap?du=2026-11-30&au=2026-11-01')).status, 400);
    const xr = await fetch(base + '/api/heures/' + t + '/recap.xlsx?du=2026-11-01&au=2026-11-30');
    assert.equal(xr.status, 200); assert.match(xr.headers.get('content-type'), /spreadsheetml/); assert.match(xr.headers.get('content-disposition'), /heures-romain-goujon-2026-11-01-au-2026-11-30\.xlsx/);
    const pg = await anonyme('/api/heures/' + t + '/recap/page?du=2026-11-01&au=2026-11-30');
    assert.match(pg.t, /Imprimer ou enregistrer en PDF/); assert.match(pg.t, /Prestation sur une péniche/); assert.match(pg.t, /4 fiches/);
    assert.match((await anonyme('/api/heures/' + t + '/recap/envoyer', { method: 'POST', body: { du: '2026-11-01', au: '2026-11-30', canal: 'email', dest: 'pas-un-mail' } })).j.error, /e-mail valide/);
    const em = await anonyme('/api/heures/' + t + '/recap/envoyer', { method: 'POST', body: { du: '2026-11-01', au: '2026-11-30', canal: 'email', dest: 'compta@exemple.fr' } });
    assert.equal(em.status, 200, em.t);
    const envs = (await chef('/api/admin/actions/envois')).j.envois;
    const mailR = envs.find(e => e.kind === 'email' && /Heures de travail de Romain GOUJON du 01\/11\/2026 au 30\/11\/2026/.test(e.payload.subject));
    assert.ok(mailR, 'e-mail noté'); assert.match(mailR.payload.htmlContent, /péniche/); assert.equal(mailR.payload.attachment?.[0]?.name, 'heures-romain-goujon-2026-11-01-au-2026-11-30.xlsx');
    const sm = await anonyme('/api/heures/' + t + '/recap/envoyer', { method: 'POST', body: { du: '2026-11-01', au: '2026-11-30', canal: 'sms', dest: '06 44 44 44 44' } });
    assert.equal(sm.status, 200, sm.t);
    const smsR = (await chef('/api/admin/actions/envois')).j.envois.find(e => e.kind === 'sms' && /heures de travail de Romain GOUJON/.test(e.payload.content));
    assert.ok(smsR && /644444444/.test(smsR.payload.recipient)); const lienR = /https:\/\/essai\.test(\/heures-recap\/[\w-]+)/.exec(smsR.payload.content);
    assert.ok(lienR, 'lien de consultation dans le SMS');
    const vue = await anonyme(lienR[1]); assert.equal(vue.status, 200); assert.match(vue.t, /Romain GOUJON/); assert.match(vue.t, /4 fiches/); assert.doesNotMatch(vue.t, new RegExp(t), 'le lien personnel n’apparaît pas');
    assert.equal((await fetch(base + lienR[1] + '/excel')).status, 200);
    assert.equal((await anonyme('/heures-recap/inconnu-inconnu-inconnu')).status, 404);
    /* intervenants extérieurs : nom + portable, lien par SMS, jamais dans l'équipe du back-office */
    assert.equal((await romain('/api/admin/actions/heures-sup/exterieurs', { method: 'POST', body: { prenom: 'Léa', nomFamille: 'Martin', portable: '0633333333' } })).status, 403);
    assert.match((await chef('/api/admin/actions/heures-sup/exterieurs', { method: 'POST', body: { prenom: 'Léa', nomFamille: 'Martin', portable: '' } })).j.error, /portable/);
    const ex = await chef('/api/admin/actions/heures-sup/exterieurs', { method: 'POST', body: { prenom: 'léa', nomFamille: 'martin', portable: '06 33 33 33 33', metier: 'Régisseur-serveur', sms: true } });
    assert.equal(ex.status, 200, ex.t); assert.equal(ex.j.nom, 'Léa MARTIN'); assert.equal(ex.j.sms, 'ok');
    assert.ok((await chef('/api/admin/actions/envois')).j.envois.some(e => e.kind === 'sms' && e.payload.content.includes(ex.j.lien)), 'lien envoyé par SMS');
    assert.ok(!(await chef('/api/admin/actions/equipe')).j.some(u => /MARTIN/.test(u.nom || '')), 'pas un compte de l’équipe');
    const tx = ex.j.lien.split('/heures/')[1];
    assert.match((await anonyme('/heures/' + tx)).t, /Bonjour Léa/);
    const nuit = await anonyme('/api/heures/' + tx, { method: 'POST', body: { date: '2026-11-26', debut: '17:00', fin: '02:00', taches: ['Service sur l’événement'], observation: 'Prestation sur une péniche.' } });
    assert.equal(nuit.status, 200, nuit.t); assert.equal(nuit.j.minutes, 540); assert.equal(nuit.j.exterieur, true);
    const vx = (await chef('/api/admin/actions/heures-sup?qui=' + ex.j.id)).j;
    assert.equal(vx.liste.length, 1); assert.ok(vx.liens.find(x => x.uid === ex.j.id).exterieur);
    assert.equal((await chef('/api/admin/actions/heures-sup', { method: 'POST', body: { uid: ex.j.id, date: '2026-11-21', debut: '10:00', fin: '12:00', taches: ['Livraison'] } })).status, 200, 'le manager peut saisir pour un extérieur');
    await chef('/api/admin/actions/heures-sup/exterieurs/' + ex.j.id, { method: 'PATCH', body: { desactive: true } });
    assert.equal((await anonyme('/heures/' + tx)).status, 404, 'retiré : lien coupé');
    assert.equal((await chef('/api/admin/actions/heures-sup?qui=' + ex.j.id)).j.liste.length, 2, 'ses heures restent');
    /* nouveau lien : l'ancien est coupé */
    await chef('/api/admin/actions/heures-sup/lien/' + uidR, { method: 'POST', body: { nouveau: true } });
    assert.equal((await anonyme('/heures/' + t)).status, 404);
    assert.equal((await anonyme('/api/heures/' + t)).status, 404);
    /* suppression : manager seulement, par cases à cocher */
    const idC = vueC.liste.find(x => x.date === '2026-11-22').id;
    const tous = (await chef('/api/admin/actions/heures-sup')).j.liste;
    assert.equal((await romain('/api/admin/actions/heures-sup/' + idC, { method: 'DELETE' })).status, 403);
    assert.equal((await romain('/api/admin/actions/heures-sup/supprimer', { method: 'POST', body: { ids: [idC] } })).status, 403);
    const sup = await chef('/api/admin/actions/heures-sup/supprimer', { method: 'POST', body: { ids: [idC, tc.j.id, 'inconnu'] } });
    assert.equal(sup.j.supprimees, 2);
    assert.equal((await chef('/api/admin/actions/heures-sup')).j.liste.length, tous.length - 2);
  } finally { srv.close(); }
});

test('Équipe & activité et Mon entreprise : Administrateur seulement', () => {
  const DR = require('../server/droits');
  const d = DR.nettoyer({ toutes: true, equipe: true, entreprise: true, factures: true });
  assert.equal(d.equipe, false); assert.equal(d.entreprise, false); assert.equal(d.factures, true);
  const a = DR.nettoyer({ admin: true }); assert.equal(a.equipe, true); assert.equal(a.entreprise, true);
  assert.ok(!Object.values(DR.MODELES).some(m => !m.droits.admin && (m.droits.equipe || m.droits.entreprise)));
  assert.equal(DR.droitsDe({ role: 'collab' }).entreprise, false);
});
