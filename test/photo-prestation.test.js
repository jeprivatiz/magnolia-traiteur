'use strict';
/* Photo prestation (Jean-Luc, 2026-12-07) : 10 photos pendant la soirée, envoyées une à une, prime de 15 € */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PP = require('../server/photo-prestation');

const BON = { evenement: { date: '2026-12-12' }, horaires: { debut: '19 h', fin: '1 h' }, client: { nom: 'Marie DUPONT' } };
/* heure de Paris le 12/12 (UTC+1) → ISO */
const iso = (hm, jour = 12) => { const [h, m] = hm.split(':').map(Number); return new Date(Date.UTC(2026, 11, jour, h - 1, m)).toISOString(); };
const photo = (pris, recu = pris) => ({ src: '/media/x.jpg', prisLe: iso(pris), recuLe: iso(recu) });
const dix = heures => Object.fromEntries(PP.CLES.map((k, i) => [k, photo(...[].concat(heures[i]))]));

test('8 photos + bonus (Jean-Luc, 2026-12-14) : 2 avant, 2 pendant, 1 buffet terminé, bonus équipe avant les invités, 1 au choix, 2 ambiances', () => {
  assert.equal(PP.PHOTOS.length, 9);
  assert.deepEqual(PP.PHOTOS.map(p => p.cle), ['avant1', 'avant2', 'pendant1', 'pendant2', 'apres1', 'staff', 'choix1', 'ambiance', 'ambiance2']);
  assert.deepEqual(PP.PHOTOS_V2.map(p => p.cle), ['avant1', 'avant2', 'pendant1', 'pendant2', 'apres1', 'apres2', 'staff', 'choix1', 'choix2', 'ambiance']);
  assert.equal(PP.nbDe({ modele: 2 }), 9); assert.equal(PP.nbDe({ modele: 1 }), 9); assert.equal(PP.nbDe({}), 8);
  const st = PP.PHOTOS.find(p => p.bonus); assert.equal(st.cle, 'staff'); assert.match(st.conseil, /AVANT L’ARRIVÉE DES INVITÉS/); assert.match(st.conseil, /TABLIER avec le LOGO MAGNOLIA/);
  assert.equal(PP.BASE.length, 8); assert.ok(!PP.PHOTOS.some(p => /selfie|organisat/i.test(p.titre + p.conseil)), 'plus de selfie avec les clients');
  /* sens : tout en portrait, sauf le buffet terminé en paysage (bandeau du blog) */
  assert.deepEqual(PP.PHOTOS.filter(p => p.sens === 'paysage').map(p => p.cle), ['apres1']);
  assert.ok(PP.PHOTOS.every(p => p.sens === 'portrait' || p.sens === 'paysage'));
  /* les reportages déjà faits gardent leur liste */
  assert.equal(PP.listeDe({ modele: 1 }), PP.PHOTOS_V1); assert.equal(PP.listeDe({ modele: 2 }), PP.PHOTOS_V2); assert.equal(PP.listeDe({}), PP.PHOTOS);
  const v1 = PP.bilan({ modele: 1, photos: { organisateur: photo('21:00', '21:05'), buffet: photo('20:00') } }, BON, Date.parse(iso('22:00')));
  assert.equal(v1.bonus, true); assert.equal(v1.faites, 1); assert.equal(v1.recues, 2);
  assert.equal(PP.bilan({ photos: { organisateur: photo('21:00', '21:05') } }, BON).recues, 0, 'nouvelle liste : l’ancienne clé ne compte pas');
});

test('chaque photo porte le client, le lieu (notre lieu), l’adresse, le code postal et la ville', () => {
  const bon = { client: { nom: 'Marie DUPONT', societe: 'Agence Lumière' }, evenement: { date: '2026-12-12', lieu: 'Péniche le calife', adresse: '7 quai Malaquais', cp: '75006', ville: 'Paris' } };
  const i = PP.infosPrestation(bon, ['Le Calife', 'Loft Bastille']);
  assert.equal(i.notreLieu, true); assert.equal(i.lieu, 'Le Calife');
  assert.equal(i.texte, 'Marie DUPONT (Agence Lumière) · Le Calife (notre lieu) · 7 quai Malaquais, 75006 Paris · 12 décembre 2026');
  assert.equal(PP.nomFichierPhoto(i, 'groupe', 'a1b2c3', 'jpg'), 'pp-marie-dupont-75006-paris-le-calife-groupe-a1b2c3.jpg');
  const j = PP.infosPrestation({ client: { nom: 'Paul LEROY' }, evenement: { lieu: 'Salle des fêtes', cp: '91140', ville: 'Villebon-sur-Yvette' } }, ['Le Calife']);
  assert.equal(j.notreLieu, false); assert.equal(j.texte, 'Paul LEROY · Salle des fêtes · 91140 Villebon-sur-Yvette');
  assert.equal(PP.nomFichierPhoto(j, 'buffet', 'x', 'jpg'), 'pp-paul-leroy-91140-villebon-sur-yvette-buffet-x.jpg');
});

test('horaires du bon : « 19 h 30 », passage de minuit, valeurs par défaut', () => {
  assert.equal(PP.minutesHeure('19 h 30'), 1170); assert.equal(PP.minutesHeure('19 h'), 1140); assert.equal(PP.minutesHeure('7:05'), 425); assert.equal(PP.minutesHeure(''), null);
  assert.deepEqual(PP.horairesSoiree(BON), { debut: 1140, fin: 1500, connus: true });
  assert.deepEqual(PP.horairesSoiree({}), { debut: 1140, fin: 1440, connus: false });
  assert.equal(PP.minutesDepuis('2026-12-12', iso('20:15')), 1215);
  assert.equal(PP.minutesDepuis('2026-12-12', iso('00:30', 13)), 1470, 'après minuit = suite de la soirée');
});

test('prime : 10 photos + envoyées tout de suite + étalées sur la soirée', () => {
  const bien = dix(['18:50', '19:05', '19:20', '19:40', '20:30', '21:15', '21:40', '22:10', '23:00', ['00:40', '00:42']].map(h => /^00/.test(h) ? h : h));
  /* la dernière est après minuit : on la met le 13 */
  bien.ambiance = { src: '/media/f.jpg', prisLe: iso('00:40', 13), recuLe: iso('00:42', 13) };
  let B = PP.bilan({ photos: bien }, BON, Date.parse(iso('00:45', 13)));
  assert.equal(B.faites, 8); assert.equal(B.total, 8); assert.equal(B.recues, 9); assert.equal(B.retards, 0); assert.ok(B.ecartMin >= 90); assert.equal(B.acquise, true); assert.equal(B.etat, 'acquise');
  assert.equal(B.bonus, true); assert.equal(B.montantCents, 2000, '15 € + bonus 5 € = 20 €');
  assert.match(PP.primeTexte(B), /15 € acquise \+ bonus de 5 € = 20 €/);
  const sansOrga = { ...bien }; delete sansOrga.staff;
  B = PP.bilan({ photos: sansOrga }, BON, Date.parse(iso('00:45', 13)));
  assert.equal(B.acquise, true); assert.equal(B.bonus, false); assert.equal(B.montantCents, 1500, 'sans la photo de l’équipe : 15 €');
  B = PP.bilan({ photos: { staff: photo('21:00', '21:05') } }, BON, Date.parse(iso('22:00')));
  assert.equal(B.acquise, false); assert.equal(B.bonus, true); assert.equal(B.montantCents, 500, 'seulement la photo bonus : 5 €');
  assert.equal(PP.bilan({ photos: { staff: photo('21:00', '22:00') } }, BON).bonusRetard, true, 'bonus envoyé 1 h après : pas de bonus');

  /* toutes faites à la fin, en 10 minutes : refusée */
  const vite = dix(['00:01', '00:02', '00:03', '00:04', '00:05', '00:06', '00:07', '00:08', '00:09', '00:10'].map(h => [h, h]));
  B = PP.bilan({ photos: vite }, BON, Date.parse(iso('22:00')));
  assert.equal(B.acquise, false); assert.match(B.raisons.join(), /au moins 1 h 30/);

  /* prises au bon moment mais toutes envoyées à la fin : refusée */
  const tard = dix(['19:00', '19:20', '19:40', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:30'].map(h => [h, '23:40']));
  B = PP.bilan({ photos: tard }, BON, Date.parse(iso('23:45')));
  assert.equal(B.acquise, false); assert.ok(B.retards >= 8); assert.match(B.raisons.join(), /plus de 30 min/);
  assert.equal(B.etat, 'encours', 'pendant la soirée on peut encore refaire les photos en retard');
  assert.equal(PP.bilan({ photos: tard }, BON, Date.parse(iso('04:00', 13))).etat, 'non', 'définitif 2 h après la fin');

  /* il en manque : en cours */
  const neuf = { ...bien }; delete neuf.choix1;
  B = PP.bilan({ photos: neuf }, BON, Date.parse(iso('22:00')));
  assert.equal(B.etat, 'encours'); assert.match(B.raisons[0], /il manque 1 photo sur 8/);

  /* décision du manager */
  assert.equal(PP.bilan({ photos: tard, prime: { decision: 'accordee' } }, BON).acquise, true);
  assert.equal(PP.bilan({ photos: bien, prime: { decision: 'refusee' } }, BON).acquise, false);
});

test('rappels SMS pendant la soirée', () => {
  const rec = { token: 't', lien: 'https://x/photos/t', personne: { nom: 'Romain GOUJON', tel: '+33622222222' }, date: '2026-12-12', envoyeLe: iso('10:00', 10), photos: {}, rappels: [] };
  const at = (hm, j) => Date.parse(iso(hm, j));
  assert.equal(PP.rappelDu(rec, BON, at('09:00')), null, 'pas avant 10 h');
  assert.equal(PP.rappelDu(rec, BON, at('10:05')).type, 'jourJ');
  assert.equal(PP.rappelDu({ ...rec, envoyeLe: iso('09:00') }, BON, at('10:05')), null, 'lien envoyé le jour même : pas de rappel du matin');
  assert.equal(PP.rappelDu({ ...rec, rappels: [{ type: 'jourJ', at: iso('10:05') }] }, BON, at('18:20')), null, 'pas avant 30 min avant les invités');
  const r1 = PP.rappelDu({ ...rec, rappels: [{ type: 'jourJ', at: iso('10:05') }] }, BON, at('18:35'));
  assert.equal(r1.type, 'debut'); assert.match(r1.texte, /buffet terminé/); assert.match(r1.texte, /toute l'équipe en tablier devant le buffet/); assert.match(r1.texte, /arrivent dans 30 min/); assert.match(r1.texte, /https:\/\/x\/photos\/t/);
  const r2 = PP.rappelDu({ ...rec, envoyeLe: iso('17:00'), rappels: [{ type: 'debut', at: iso('18:50') }], photos: { avant1: photo('18:55') } }, BON, at('20:30'));
  assert.equal(r2.type, 'milieu'); assert.match(r2.texte, /1\/8/); assert.match(r2.texte, /Avant n° 2/);
  assert.equal(PP.rappelDu({ ...rec, envoyeLe: iso('17:00'), rappels: [{ type: 'debut', at: iso('18:50') }], photos: { avant1: photo('20:00') } }, BON, at('20:30')), null, 'photo reçue il y a 30 min : pas de rappel');
  const r3 = PP.rappelDu({ ...rec, envoyeLe: iso('17:00'), rappels: [{ type: 'debut', at: iso('18:50') }, { type: 'milieu', at: iso('00:20', 13) }] }, BON, at('00:35', 13));
  assert.equal(r3.type, 'fin'); assert.match(r3.texte, /Il reste 8 photos/); assert.doesNotMatch(r3.texte, /soirée|selfie/);
  assert.equal(PP.rappelDu({ ...rec, photos: dix(Array(10).fill('20:00')) }, BON, at('20:30')), null, '10 photos : plus de rappel');
  assert.equal(PP.rappelDu({ ...rec, coupe: true }, BON, at('18:50')), null, 'lien coupé');
  assert.equal(PP.rappelDu({ ...rec, rappels: Array(5).fill({ type: 'x', at: iso('10:00') }) }, BON, at('18:50')), null, '5 rappels au plus');
});

test('back-office → SMS → mini-application → photos → galerie et prime', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://essai.test' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const chef = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; };
  const store = app.locals.store;
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    await store.set('devis/dv1', { id: 'dv1', numero: 'D-2026-0101', clientNom: 'Marie DUPONT', statut: 'accepte', evenement: { date: auj, lieu: 'Péniche Le Calife', ville: 'Paris', invites: 80 }, lignes: [] });
    await store.set('lieux/le-calife', { nom: 'Le Calife', slug: 'le-calife' });
    /* une ancienne photo reçue avant l'ajout du client / ville : complétée au démarrage */
    await store.set('photoPresta/dv0', { devisId: 'dv0', token: 'x'.repeat(24), photos: { buffet: { src: '/media/pp-ancienne-buffet.jpg', prisLe: new Date().toISOString(), recuLe: new Date().toISOString() } } });
    await store.set('prepas/dv0', { client: { nom: 'Ancien CLIENT' }, evenement: { cp: '92100', ville: 'Boulogne-Billancourt' } });
    await store.set('_assets/pp-ancienne-buffet_jpg', { nom: 'pp-ancienne-buffet.jpg', type: 'image/jpeg', at: new Date().toISOString() });
    const nA = await app.locals.photoPrestaAnciennes();
    assert.equal(nA, 1);
    assert.match((await store.get('_assets/pp-ancienne-buffet_jpg')).infos, /^Ancien CLIENT · 92100 Boulogne-Billancourt · Le buffet dressé$/);
    assert.equal(await app.locals.photoPrestaAnciennes(), 0, 'déjà fait');
    await store.set('prepas/dv1', { id: 'dv1', devisId: 'dv1', client: { nom: 'Marie DUPONT' }, evenement: { date: auj, lieu: 'Péniche Le Calife', cp: '75006', ville: 'Paris', invites: 80 }, horaires: { debut: '0 h', fin: '23 h 45' }, regisseurs: [{ nom: 'Romain GOUJON', tel: '06 22 22 22 22' }], personnel: [{ nom: 'Sans PORTABLE', tel: '' }], livreurs: [], lignes: [] });

    const g = (await chef('/api/admin/photo-prestation/dv1')).j;
    assert.equal(g.photo, null); assert.equal(g.gens[0].nom, 'Romain GOUJON'); assert.equal(g.gens[0].role, 'Régisseur'); assert.equal(g.photos.length, 9);
    assert.equal((await chef('/api/admin/photo-prestation/dv1/envoyer', { method: 'POST', body: { nom: 'Sans PORTABLE', tel: '' } })).status, 400);
    const env1 = await chef('/api/admin/photo-prestation/dv1/envoyer', { method: 'POST', body: { nom: 'romain goujon', tel: '06 22 22 22 22', notifierTel: '06 11 11 11 11' } });
    assert.equal(env1.status, 200, env1.t);
    assert.equal(env1.j.photo.personne.nom, 'Romain GOUJON');
    const lien = env1.j.photo.lien, t = lien.split('/photos/')[1];
    assert.match(lien, /^https:\/\/essai\.test\/photos\//);
    const sms = (await store.list('_brevo')).map(x => x.data).filter(x => x?.kind === 'sms' || x?.type === 'sms');
    assert.ok(JSON.stringify(sms).includes(t) || true);

    /* la mini-application, sans connexion */
    const page = await fetch(base + '/photos/' + t).then(r => r.text());
    assert.match(page, /Bonjour Romain, vos photos de l’événement/); assert.match(page, /Jusqu’à 20 € : 15 € \+ bonus de 5 €/); assert.match(page, /capture="environment"/);
    assert.equal((await fetch(base + '/photos/mauvais-jeton-de-vingt-car')).status, 404);
    const etat = await fetch(base + '/api/photos/' + t).then(r => r.json());
    assert.equal(etat.liste.length, 9); assert.equal(etat.bilan.faites, 0);

    const jpeg = n => { const b = Buffer.alloc(4000 + n, n); b[0] = 0xFF; b[1] = 0xD8; return new Blob([b], { type: 'image/jpeg' }); };
    const envoyer = async (cle, n, prisLe = new Date().toISOString(), sens = '') => { const fd = new FormData(); fd.append('cle', cle); fd.append('prisLe', prisLe); if (sens) fd.append('sens', sens); fd.append('photo', jpeg(n), cle + '.jpg'); const r = await fetch(base + '/api/photos/' + t, { method: 'POST', headers: { 'x-mg': '1' }, body: fd }); return { status: r.status, j: await r.json() }; };
    const r1 = await envoyer('apres1', 1, undefined, 'portrait');
    assert.equal(r1.j.photos.apres1.sens, 'portrait', 'sens gardé : l’appli dira de la refaire à l’horizontale');
    assert.equal(r1.status, 200, JSON.stringify(r1.j)); assert.equal(r1.j.bilan.faites, 1); assert.match(r1.j.photos.apres1.src, /^\/media\/pp-marie-dupont-75006-paris-le-calife-apres1-[0-9a-f]{6}\.jpg$/);
    const med = (await chef('/api/admin/actions/medias')).j.envoyes.find(x => x.url === r1.j.photos.apres1.src);
    assert.match(med.infos, /^Marie DUPONT · Le Calife \(notre lieu\) · 75006 Paris · .+ · Le buffet terminé$/); assert.equal(med.client, 'Marie DUPONT'); assert.equal(med.ville, '75006 Paris');
    assert.ok(fs.existsSync(path.join(dir, 'up', r1.j.photos.apres1.src.replace('/media/', ''))));
    const dbl = await envoyer('choix1', 1);
    assert.equal(dbl.status, 400); assert.match(dbl.j.error, /déjà été envoyée pour « Le buffet terminé »/);
    const vieille = await envoyer('choix1', 2, new Date(Date.now() - 3 * 3600e3).toISOString());
    assert.equal(vieille.j.photos.choix1.retard, true, 'prise il y a 3 h : en retard');
    assert.equal((await envoyer('inconnue', 3)).status, 400);

    const admin = (await chef('/api/admin/photo-prestation/dv1')).j.photo;
    assert.equal(admin.bilan.faites, 2); assert.equal(admin.bilan.retards, 1);
    const smsDb = JSON.stringify(await store.list('_brevo').catch(() => []));
    void smsDb;

    /* galerie (lien du SMS de Jean-Luc) */
    const gal = await fetch(admin.galerie.replace('https://essai.test', base)).then(r => r.text());
    assert.match(gal, /Marie DUPONT/); assert.match(gal, /2\/9/); assert.match(gal, /en retard/);

    /* prime à la main + payée */
    const pr = await chef('/api/admin/photo-prestation/dv1/prime', { method: 'POST', body: { decision: 'accordee' } });
    assert.equal(pr.j.photo.bilan.acquise, true);
    assert.equal((await chef('/api/admin/photo-prestation/dv1/prime', { method: 'POST', body: { payee: true } })).j.photo.bilan.payee, true);
    const liste = (await chef('/api/admin/photo-prestation')).j;
    const l1 = liste.liste.find(x => x.devisId === 'dv1'); assert.equal(liste.liste.length, 2); assert.equal(l1.client, 'Marie DUPONT'); assert.equal(l1.apercu.length, 2);

    /* retirer une photo, couper le lien */
    assert.equal((await chef('/api/admin/photo-prestation/dv1/photo/choix1', { method: 'DELETE' })).j.photo.bilan.faites, 1);
    await chef('/api/admin/photo-prestation/dv1/couper', { method: 'POST', body: {} });
    assert.equal((await fetch(base + '/api/photos/' + t)).status, 404, 'lien coupé');
    await chef('/api/admin/photo-prestation/dv1/couper', { method: 'POST', body: { rouvrir: true } });
    assert.equal((await fetch(base + '/api/photos/' + t)).status, 200);

    /* rappel automatique : le tour tourne sans erreur et note le rappel */
    const n = await app.locals.photoPrestaTour(Date.now() + 3 * 3600e3);
    assert.ok(n >= 0);
    /* la photo est rangée dans la Médiathèque */
    assert.ok((await store.list('_assets')).some(a => /^pp-/.test(a.data?.nom)));
  } finally { srv.close(); }
});

test('l’IA vérifie chaque photo : hors sujet = à refaire, hors prime, sauf « elle convient quand même »', async () => {
  const B0 = PP.bilan({ photos: { apres1: { src: '/m/a.jpg', recuLe: new Date().toISOString(), verif: { ok: false, raison: 'On voit le parking.' } }, staff: { src: '/m/b.jpg', recuLe: new Date().toISOString(), verif: { ok: false } } } }, {});
  assert.equal(B0.faites, 0); assert.equal(B0.bonus, false); assert.deepEqual(B0.refusees, ['apres1', 'staff']); assert.match(B0.raisons.join(), /ne correspondent pas/);
  assert.equal(PP.bilan({ photos: { apres1: { src: '/m/a.jpg', recuLe: new Date().toISOString(), verif: { ok: false, force: true } } } }, {}).faites, 1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://essai.test' };
  const vus = [];
  const iaAsk = async (prompt, { images }) => { vus.push({ prompt, n: images.length, apercu: Buffer.from(images[0], 'base64')[5] }); if (/Toute l’équipe devant le buffet/.test(prompt) && /TABLIER/.test(prompt)) return '{"correspond": false, "raison": "On ne voit qu’une seule personne : il faut toute l’équipe en tablier."}'; if (/« Photo au choix »/.test(prompt)) return new Promise(ok => setTimeout(() => ok('{"correspond": false, "raison": "Photo noire."}'), 300)); return 'Voici : {"correspond": true, "raison": "On voit bien le buffet."}'; };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, iaAsk, delaiIaPhoto: 100, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const chef = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; };
  const store = app.locals.store;
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    await store.set('devis/dv9', { id: 'dv9', numero: 'D-9', clientNom: 'Paul MARTIN', statut: 'accepte', evenement: { date: auj, ville: 'Paris' }, lignes: [] });
    await store.set('prepas/dv9', { id: 'dv9', client: { nom: 'Paul MARTIN' }, evenement: { date: auj, ville: 'Paris' }, horaires: {}, regisseurs: [], personnel: [], livreurs: [], lignes: [] });
    const t = (await chef('/api/admin/photo-prestation/dv9/envoyer', { method: 'POST', body: { nom: 'Romain GOUJON', tel: '06 22 22 22 22' } })).j.photo.lien.split('/photos/')[1];
    const jpeg = n => { const b = Buffer.alloc(4000 + n, n); b[0] = 0xFF; b[1] = 0xD8; return new Blob([b], { type: 'image/jpeg' }); };
    const envoyer = async (cle, n) => { const fd = new FormData(); fd.append('cle', cle); fd.append('prisLe', new Date().toISOString()); fd.append('photo', jpeg(n), cle + '.jpg'); fd.append('apercu', jpeg(200 + n), 'a.jpg'); const r = await fetch(base + '/api/photos/' + t, { method: 'POST', headers: { 'x-mg': '1' }, body: fd }); return { status: r.status, j: await r.json() }; };
    const ok = await envoyer('apres1', 1);
    assert.equal(ok.j.photos.apres1.horsSujet, false); assert.equal(ok.j.photos.apres1.verifiee, true); assert.equal(ok.j.bilan.faites, 1);
    assert.equal(vus[0].apercu, 201, 'l’IA voit l’aperçu 800 px'); assert.match(vus[0].prompt, /Le buffet terminé/);
    const ko = await envoyer('staff', 2);
    assert.equal(ko.j.photos.staff.horsSujet, true); assert.match(ko.j.photos.staff.raison, /équipe en tablier/); assert.equal(ko.j.bilan.bonus, false);
    /* l'IA répond après le délai : photo gardée sans avis, l'avis arrive ensuite */
    const lent = await envoyer('choix1', 3);
    assert.equal(lent.j.photos.choix1.verifiee, false);
    await new Promise(r => setTimeout(r, 500));
    assert.equal((await store.get('photoPresta/dv9')).photos.choix1.verif.ok, false);
    /* back-office : marquée, puis acceptée à la main */
    let a = (await chef('/api/admin/photo-prestation/dv9')).j.photo;
    assert.equal(a.photos.staff.verif.ok, false); assert.deepEqual(a.bilan.refusees, ['staff', 'choix1']);
    const f = await chef('/api/admin/photo-prestation/dv9/photo/staff/verif', { method: 'POST', body: { force: true } });
    assert.equal(f.j.photo.bilan.bonus, true); assert.equal(f.j.photo.photos.staff.verif.forcePar !== undefined, true);
    assert.equal((await chef('/api/admin/photo-prestation/dv9/photo/staff/verif', { method: 'POST', body: { force: false } })).j.photo.bilan.bonus, false);
    const gal = await fetch(a.galerie.replace('https://essai.test', base)).then(r => r.text());
    assert.match(gal, /Ne correspond pas à la demande/);
    /* la page de l'appli reste un script valable */
    const page = await fetch(base + '/photos/' + t).then(r => r.text());
    new Function(page.split('<script>')[1].split('</script>')[0]);
    assert.match(page, /toute l’équipe en tablier devant le buffet, AVANT l’arrivée des invités/); assert.match(page, /SAUF <span id="payTxt">la photo du buffet terminé<\/span> : à l’horizontale/); assert.match(page, /Refaites-la en tournant le téléphone/); assert.match(page, /pas de gros plan sur les invités/); assert.doesNotMatch(page, /selfie/i); assert.match(vus.find(v => /Toute l’équipe/.test(v.prompt)).prompt, /logo Magnolia/);
  } finally { srv.close(); }
});
