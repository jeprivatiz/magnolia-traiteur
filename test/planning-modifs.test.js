'use strict';
/* Barbara modifie le Planning des prestations avec le Oui de l'équipe ; type (couleur) choisi par événement ;
   récupération chez un partenaire ; Click & Collect en rubrique (Jean-Luc, 2026-12-14). IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PMo = require('../server/planning-modifs');
const MC = require('../public/js/planning-creneaux');

test('planning : nettoyage des champs, nouvel état, avant → après', () => {
  assert.deepEqual(PMo.nettoyer({ heure: '9h30', heureFin: '', type: 'partenaire' }).champs, { heure: '09:30', heureFin: '', type: 'partenaire' });
  assert.ok(PMo.nettoyer({ date: '2026-13-40' }).erreurs.length);
  assert.ok(PMo.nettoyer({ livreurNom: 'Moussa' }).erreurs.length, 'téléphone du livreur demandé');
  assert.ok(PMo.nettoyer({ type: 'bidon' }).erreurs.length);
  const r = { date: '2026-12-19', heure: '12:00', heureFin: '16:00', titre: '12:00 · **3 SERV //LEROY// buffet', motif: '**3 SERV //LEROY// buffet\nportail vert', calendrier: 'Planning des PRESTATIONS', rappels: { x: 1 } };
  const y = PMo.appliquer(r, { heure: '13:00' });
  assert.equal(y.titre, '13:00 · **3 SERV //LEROY// buffet'); assert.equal(y.motif, '**3 SERV //LEROY// buffet\nportail vert'); assert.deepEqual(y.rappels, {});
  assert.equal(PMo.appliquer(r, { lieu: 'Palaiseau' }).rappels.x, 1, 'rappels gardés si l’heure ne bouge pas');
  const ch = PMo.changements({ ...r, livreur: { nom: 'Karim', tel: '06' } }, { heure: '13:00', livreurNom: 'Moussa', livreurTel: '07' });
  assert.deepEqual(ch.map(c => c.label), ['Début', 'Livreur']);
  /* type choisi à la main : passe avant le titre */
  assert.equal(MC.genreDe({ motif: 'RECUP //PATISSERIE// gâteaux' }), 'retrait');
  assert.equal(MC.genreDe({ motif: 'RECUP //PATISSERIE// gâteaux', genreChoisi: 'partenaire' }), 'partenaire');
  assert.equal(MC.estCC({ motif: 'LIV //X//', genreChoisi: 'cc' }), true);
  assert.equal(MC.estCC({ motif: 'CC //X//', genreChoisi: 'livraison' }), false);
  assert.ok(MC.COULEURS.some(([k]) => k === 'partenaire'));
  const admin = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');
  assert.match(admin, /\['cc', '🛍 Click & Collect', '#7b3fb5'\]/, 'rubrique Click & Collect');
  assert.match(admin, /data-plhtype/, 'choix du type dans la fenêtre');
});

test('Barbara : lit le planning, propose les changements, rien avant le oui', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const c = await call('/api/admin/rdv', { method: 'POST', body: { date: '2027-01-15', heure: '12:00', heureFin: '16:00', titre: '12:00 · **3 SERV //LEROY// buffet', motif: '**3 SERV //LEROY// buffet', statut: 'rdv', calendrier: 'Planning des PRESTATIONS', commerciaux: [] } });
    assert.ok(c.status < 300, JSON.stringify(c.j));
    const id = (await call('/api/admin/actions/agenda')).j.find(x => /LEROY/.test(x.titre)).id;

    let r = await parle('Qu’est-ce qu’on a le 15 janvier ?', outil('planning', { du: '2027-01-15', au: '2027-01-15' }));
    assert.equal(retour.nombre, 1); assert.equal(retour.lignes[0].planningId, id); assert.match(retour.lignes[0].type, /Prestation/);

    r = await parle('Décale Leroy à 13 h, livreur Moussa 07 55 44 33 22, et ajoute la récup des gâteaux chez Lenôtre à 10 h', outil('proposer_modif_planning', { modifs: [
      { action: 'modifier', planningId: id, heure: '13:00', livreurNom: 'moussa diop', livreurTel: '07 55 44 33 22' },
      { action: 'ajouter', date: '2027-01-15', heure: '10:00', titre: 'RECUP //LENÔTRE// gâteaux Leroy', type: 'partenaire' }] }));
    const pr = r.propositions[0];
    assert.equal(pr.type, 'planning'); assert.equal(pr.lignes.length, 2);
    assert.deepEqual(pr.lignes[0].changements.map(x => x.label), ['Début', 'Livreur']);
    let ag = (await call('/api/admin/actions/agenda')).j;
    assert.equal(ag.find(x => x.id === id).heure, '12:00', 'rien avant le oui');
    assert.ok(!ag.some(x => /LENÔTRE/.test(x.titre)));

    /* le Oui : la carte envoie les lignes cochées */
    const ok = await call('/api/admin/planning/maj', { method: 'POST', body: { lignes: pr.lignes.map(l => ({ action: l.action, id: l.id, champs: l.champs })) } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.equal(ok.j.n, 2);
    ag = (await call('/api/admin/actions/agenda')).j;
    const x = ag.find(y => y.id === id);
    assert.equal(x.heure, '13:00'); assert.equal(x.titre, '13:00 · **3 SERV //LEROY// buffet'); assert.equal(x.livreur.nom, 'Moussa DIOP');
    const n = ag.find(y => /LENÔTRE/.test(y.titre));
    assert.ok(n && /prestation/i.test(n.calendrier)); assert.equal(n.genreChoisi, 'partenaire'); assert.equal(MC.genreDe(n), 'partenaire');

    /* type choisi dans la fenêtre, puis remis « selon le titre » ; puis effacer */
    assert.equal((await call('/api/admin/planning/maj', { method: 'POST', body: { lignes: [{ id, champs: { type: 'cc' } }] } })).status, 200);
    assert.equal((await call('/api/admin/actions/agenda')).j.find(y => y.id === id).genreChoisi, 'cc');
    assert.equal((await call('/api/admin/planning/maj', { method: 'POST', body: { lignes: [{ id, champs: { type: '' } }] } })).status, 200);
    assert.equal((await call('/api/admin/actions/agenda')).j.find(y => y.id === id).genreChoisi, undefined);
    r = await parle('Efface la récup Lenôtre', outil('proposer_modif_planning', { modifs: [{ action: 'supprimer', planningId: n.id }] }));
    assert.equal(r.propositions[0].lignes[0].action, 'supprimer');
    assert.equal((await call('/api/admin/planning/maj', { method: 'POST', body: { lignes: [{ action: 'supprimer', id: n.id }] } })).status, 200);
    assert.ok(!(await call('/api/admin/actions/agenda')).j.some(y => y.id === n.id));
    /* ligne inconnue / hors planning refusée */
    assert.equal((await call('/api/admin/planning/maj', { method: 'POST', body: { lignes: [{ id: 'nexistepas', champs: { heure: '10:00' } }] } })).status, 400);
  } finally { srv.close(); }
});
