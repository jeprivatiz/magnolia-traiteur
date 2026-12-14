'use strict';
/* Onglet « 📸 Reportage photo » (Jean-Luc, 2026-12-09) : un reportage SANS bon de commande ni devis
   (prestation de dernière minute, visite d'un client ou d'un traiteur), même mini-application, même prime */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('reportage photo sans bon : création, équipe proposée, SMS, photo, liste, effacement', async () => {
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
    /* un compte de l'équipe avec portable : proposé dans « Qui fait les photos ? » */
    const u = (await store.list('_users'))[0];
    await store.set('_users/' + u.id, { ...u.data, name: 'Liam BERNARD', portable: '06 33 33 33 33' });

    assert.equal((await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { date: auj } })).status, 400, 'il faut un client ou un lieu');
    assert.equal((await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { client: 'x' } })).status, 400, 'il faut la date');
    const c = await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { motif: 'Événement corporate', client: 'Sophie MARTIN', date: auj, lieu: 'Nos locaux', cp: '91140', ville: 'Villebon-sur-Yvette', debut: '14 h', fin: '16 h 30' } });
    assert.equal(c.status, 200, c.t);
    const id = c.j.id; assert.match(id, /^rp-[0-9a-f]{12}$/);

    const g = (await chef('/api/admin/photo-prestation/' + id)).j;
    assert.equal(g.photo, null); assert.equal(g.libre.client, 'Sophie MARTIN'); assert.equal(g.libre.motif, 'Événement corporate');
    assert.equal(g.evenement.client, 'Sophie MARTIN'); assert.equal(g.evenement.ville, 'Villebon-sur-Yvette');
    assert.deepEqual(g.horaires, { debut: 14 * 60, fin: 16 * 60 + 30, connus: true });
    assert.ok(g.gens.some(x => x.nom === 'Liam BERNARD' && x.role === 'Équipe'));
    assert.match(g.sms, /Sophie MARTIN/);

    /* liste : le reportage apparaît, marqué « sans bon » */
    const lst = (await chef('/api/admin/photo-prestation')).j;
    assert.ok(lst.equipe.some(x => x.nom === 'Liam BERNARD' && x.tel), 'équipe proposée dès la création'); assert.match(lst.sms, /\{lien\}/); assert.match(lst.sms, /surtout du BUFFET/); assert.match(lst.sms, /AVANT l'arrivée des invités/); assert.match(lst.sms, /Soyez discret : prenez les photos sans déranger notre client ni ses invités/);
    /* aperçu de tous les SMS (2026-12-14) : les vrais textes */
    assert.equal(lst.apercuSms.personne.length, 5);
    assert.match(lst.apercuSms.personne[0].texte, /Soyez discret/); assert.match(lst.apercuSms.personne[2].texte, /tablier devant le buffet/);
    assert.match(lst.apercuSms.fin.texte, /reportage photo terminé.*galerie-prestation/);
    let L = lst.liste;
    assert.equal(L.length, 1); assert.equal(L[0].libre, true); assert.equal(L[0].client, 'Sophie MARTIN'); assert.equal(L[0].motif, 'Événement corporate');

    /* SMS → appli → photo, comme avec un bon */
    const e = await chef(`/api/admin/photo-prestation/${id}/envoyer`, { method: 'POST', body: { nom: 'romain goujon', tel: '06 22 22 22 22' } });
    assert.equal(e.status, 200, e.t);
    const t = e.j.photo.lien.split('/photos/')[1];
    const page = await fetch(base + '/photos/' + t).then(r => r.text());
    assert.match(page, /Bonjour Romain/);
    const b = Buffer.alloc(5000, 7); b[0] = 0xFF; b[1] = 0xD8;
    const fd = new FormData(); fd.append('cle', 'avant1'); fd.append('prisLe', new Date().toISOString()); fd.append('photo', new Blob([b], { type: 'image/jpeg' }), 'l.jpg');
    const r = await fetch(base + '/api/photos/' + t, { method: 'POST', headers: { 'x-mg': '1' }, body: fd }).then(x => x.json());
    assert.equal(r.bilan.recues, 1); assert.match(r.photos.avant1.src, /^\/media\/pp-sophie-martin-91140-villebon-sur-yvette-avant1-/);
    assert.match(r.sous, /Nos locaux/);

    /* corriger les infos */
    const m = await chef(`/api/admin/photo-prestation/${id}/infos`, { method: 'POST', body: { motif: 'Visite d’un traiteur', client: 'Sophie MARTIN', date: auj, lieu: 'Péniche', fin: '18 h' } });
    assert.equal(m.status, 200, m.t); assert.equal(m.j.libre.lieu, 'Péniche');
    L = (await chef('/api/admin/photo-prestation')).j.liste;
    assert.equal(L[0].lieu, 'Péniche'); assert.equal(L[0].bilan.recues, 1);

    /* historique (Jean-Luc, 2026-12-10) : heure = celle de la 1re photo (heure de Paris) ; en cours / terminé ; le plus récent en haut */
    const hParis = new Date().toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ').replace(/ h 00$/, ' h').replace(/^0/, '');
    assert.equal(L[0].heure, hParis); assert.equal(L[0].enCours, true); assert.equal(L[0].personne.nom, 'Romain GOUJON');
    const vieux = await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { client: 'Ancien', date: '2025-06-01', lieu: 'Château', debut: '11 h' } });
    const futur = await chef('/api/admin/photo-prestation/libre', { method: 'POST', body: { client: 'Futur', date: '2099-01-01', lieu: 'Loft' } });
    L = (await chef('/api/admin/photo-prestation')).j.liste;
    const de = x => L.find(y => y.devisId === x);
    assert.equal(de(vieux.j.id).enCours, false, 'événement passé = historique'); assert.equal(de(vieux.j.id).heure, '11 h', 'sans photo : début prévu');
    assert.equal(de(futur.j.id).enCours, true, 'à venir = en cours');
    assert.deepEqual(L.map(x => x.client), ['Futur', 'Sophie MARTIN', 'Ancien']);
    /* « 💾 Enregistrer sans envoyer de SMS » (Jean-Luc, 2026-12-10) : reportage déjà fait, on note la personne, rien ne part */
    assert.equal((await chef(`/api/admin/photo-prestation/${vieux.j.id}/envoyer`, { method: 'POST', body: { sansSms: true, nom: 'jlb', tel: '12' } })).status, 400, 'portable faux refusé');
    const ss = await chef(`/api/admin/photo-prestation/${vieux.j.id}/envoyer`, { method: 'POST', body: { sansSms: true, nom: 'jean-luc bernard', tel: '06 42 42 00 00' } });
    assert.equal(ss.status, 200, ss.t); assert.equal(ss.j.photo.personne.nom, 'Jean-Luc BERNARD'); assert.equal(ss.j.photo.envoyeLe, '');
    const recSs = await store.get('photoPresta/' + vieux.j.id);
    assert.equal(recSs.sansSms, true); assert.equal((recSs.envois || []).length, 0, 'aucun SMS noté');
    assert.equal(require('../server/photo-prestation').rappelDu(recSs, {}, Date.parse(recSs.date + 'T18:00:00Z')), null, 'pas de rappel');
    assert.equal((await chef(`/api/admin/photo-prestation/${futur.j.id}/envoyer`, { method: 'POST', body: { sansSms: true, nom: 'Hermine' } })).status, 200, 'portable facultatif');
    assert.equal((await chef('/api/admin/photo-prestation')).j.liste.find(y => y.devisId === vieux.j.id).personne.nom, 'Jean-Luc BERNARD', 'visible dans l’historique');
    await chef('/api/admin/photo-prestation/' + vieux.j.id, { method: 'DELETE' }); await chef('/api/admin/photo-prestation/' + futur.j.id, { method: 'DELETE' });

    /* fin du reportage (Jean-Luc, 2026-12-11) : un SMS avec le lien de toutes les photos à Hermine (réglable), une seule fois */
    assert.deepEqual((await chef('/api/admin/photo-prestation')).j.smsTous, [{ nom: 'Hermine', tel: '07 68 63 35 39' }], 'Hermine par défaut');
    assert.equal((await chef('/api/admin/photo-prestation-sms', { method: 'POST', body: { gens: [{ nom: 'x', tel: '12' }] } })).status, 400, 'portable faux');
    const rg = await chef('/api/admin/photo-prestation-sms', { method: 'POST', body: { gens: [{ nom: 'hermine', tel: '07 68 63 35 39' }, { nom: 'jean-luc bernard', tel: '06 11 11 11 11' }, { nom: '', tel: '' }] } });
    assert.equal(rg.status, 200, rg.t); assert.deepEqual(rg.j.smsTous.map(g => g.nom), ['Hermine', 'Jean-Luc BERNARD']);
    await app.locals.photoPrestaTour(Date.now());
    assert.equal((await store.get('photoPresta/' + id)).finSms, undefined, 'pas encore fini (1 photo sur 10, avant la fin prévue)');
    await app.locals.photoPrestaTour(Date.now() + 2 * 864e5);
    const fs1 = (await store.get('photoPresta/' + id)).finSms;
    assert.ok(fs1?.at); assert.deepEqual(fs1.envois.map(g => g.tel), ['07 68 63 35 39', '06 11 11 11 11']); assert.match(fs1.texte, /reportage photo terminé · Sophie MARTIN/); assert.match(fs1.texte, /1 photo : https:\/\/essai\.test\/galerie-prestation\//);
    await app.locals.photoPrestaTour(Date.now() + 3 * 864e5);
    assert.equal((await store.get('photoPresta/' + id)).finSms.at, fs1.at, 'une seule fois');
    assert.ok((await chef('/api/admin/photo-prestation/' + id)).j.photo.finSms, 'visible dans le back-office');

    /* tout reportage s'efface, celui d'un bon aussi (le bon n'est pas touché ; les photos restent dans la Médiathèque) */
    await store.set('photoPresta/dv1', { devisId: 'dv1', photos: {} });
    await store.set('prepas/dv1', { client: { nom: 'Bon GARDÉ' } });
    assert.equal((await chef('/api/admin/photo-prestation/dv1', { method: 'DELETE' })).status, 200, 'un reportage d’un bon s’efface aussi (Jean-Luc, 2026-12-11)');
    assert.equal(await store.get('photoPresta/dv1'), null); assert.ok(await store.get('prepas/dv1'), 'le bon n’est pas touché');
    assert.equal((await chef('/api/admin/photo-prestation/dv1', { method: 'DELETE' })).status, 404, 'déjà effacé');
    assert.equal((await chef('/api/admin/photo-prestation/dv1/infos', { method: 'POST', body: { client: 'x', date: auj } })).status, 404);
    assert.equal((await chef('/api/admin/photo-prestation/' + id, { method: 'DELETE' })).status, 200);
    assert.equal(await store.get('photoPresta/' + id), null);
    assert.equal((await fetch(base + '/api/photos/' + t)).status, 404);
    assert.ok((await store.list('_assets')).some(a => /^pp-sophie-martin/.test(a.data?.nom)));
  } finally { srv.close(); }
});
