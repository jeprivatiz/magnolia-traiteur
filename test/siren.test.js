'use strict';
/* SIREN des entreprises retrouvés dans l'annuaire officiel (stub de l'API recherche-entreprises). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tvaDepuisSiren } = require('../server/siren');

const R = (siren, nom, cp, ville, extra = {}) => ({ siren, nom_complet: nom, nom_raison_sociale: nom, etat_administratif: 'A', activite_principale: '56.21Z', nombre_etablissements_ouverts: 1,
  siege: { siret: siren + '00012', adresse: `12 RUE DE LA PAIX ${cp} ${ville}`, code_postal: cp, libelle_commune: ville, etat_administratif: 'A' }, matching_etablissements: [], ...extra });
const ANNUAIRE = {
  'jeprivatiz': [R('992979856', 'JEPRIVATIZ', '94140', 'ALFORTVILLE')],
  'banque martin': [R('111111111', 'BANQUE MARTIN', '75008', 'PARIS'), R('222222222', 'BANQUE MARTIN', '69002', 'LYON')],
  'fleurs dupont': [R('333333333', 'FLEURS DUPONT ET FILS', '91300', 'MASSY')],
  'deja rempli': [R('444444444', 'DEJA REMPLI', '75001', 'PARIS')],
};

test('TVA calculée depuis le SIREN', () => {
  assert.equal(tvaDepuisSiren('404833048'), 'FR83404833048');
  assert.equal(tvaDepuisSiren('12'), '');
});

test('SIREN : recherche en lot, cas sûrs remplis, doutes à choisir, rien d’écrasé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  fs.writeFileSync(path.join(dir, 'db.entreprises.json'), JSON.stringify({
    'entreprises/e_1': { data: { nom: 'Jeprivatiz SAS' }, updatedAt: 1 },
    'entreprises/e_2': { data: { nom: 'Banque Martin' }, updatedAt: 1 },
    'entreprises/e_3': { data: { nom: 'Fleurs Dupont' }, updatedAt: 1 },
    'entreprises/e_4': { data: { nom: 'Déjà rempli', siret: '55555555500011', tva: 'FR00' }, updatedAt: 1 },
    'entreprises/e_5': { data: { nom: 'Inconnue au bataillon' }, updatedAt: 1 },
  }));
  const appels = [];
  const fetchSiren = async u => {
    const q = new URL(u).searchParams.get('q'); appels.push(q);
    const k = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\bsas\b/, '').trim();
    return { ok: true, status: 200, json: async () => ({ results: ANNUAIRE[k] || [] }) };
  };
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, fetchSiren, log: { log() {}, warn() {}, error() {}, info() {} } });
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
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    let b = (await call('/api/admin/entreprises-siren')).j;
    assert.equal(b.total, 5); assert.equal(b.avec, 1); assert.equal(b.jamais, 4);
    assert.equal((await call('/api/admin/entreprises-siren/lancer', { method: 'POST', body: {} })).status, 200);
    for (let i = 0; i < 100 && (b = (await call('/api/admin/entreprises-siren')).j).etat.enCours; i++) await new Promise(r => setTimeout(r, 50));
    assert.equal(b.etat.enCours, false);
    assert.ok(!appels.some(q => /rempli/i.test(q)), 'une fiche avec SIRET n’est pas cherchée');

    const e1 = (await call('/api/admin/entreprises/e_1')).j.entreprise;
    assert.equal(e1.siren, '992979856'); assert.equal(e1.siret, '99297985600012'); assert.equal(e1.tva, tvaDepuisSiren('992979856'));
    assert.equal(e1.cp, '94140'); assert.equal(e1.ville, 'Alfortville'); assert.equal(e1.adresse, '12 RUE DE LA PAIX');
    assert.equal(e1.nom, 'Jeprivatiz SAS', 'le nom n’est pas touché');

    const e4 = (await call('/api/admin/entreprises/e_4')).j.entreprise;
    assert.equal(e4.siret, '55555555500011'); assert.ok(!e4.siren); assert.equal(e4.tva, 'FR00');

    /* deux « Banque Martin » : à vérifier ; « Fleurs Dupont et fils » ≠ « Fleurs Dupont » : à vérifier aussi */
    assert.equal(b.avec, 2); assert.equal(b.aVerifier.length, 2); assert.equal(b.introuvables, 1);
    const bm = b.aVerifier.find(x => x.id === 'e_2'); assert.equal(bm.candidats.length, 2);
    assert.equal((await call('/api/admin/entreprises/e_2/siren', { method: 'POST', body: { siren: '999999999' } })).status, 400);
    assert.equal((await call('/api/admin/entreprises/e_2/siren', { method: 'POST', body: { siren: '222222222' } })).status, 200);
    const e2 = (await call('/api/admin/entreprises/e_2')).j.entreprise;
    assert.equal(e2.siren, '222222222'); assert.equal(e2.ville, 'Lyon'); assert.equal(e2.sirenAuto.statut, 'choisi');
    assert.equal((await call('/api/admin/entreprises/e_2/siren', { method: 'POST', body: { siren: '111111111' } })).status, 409, 'jamais remplacé');
    assert.equal((await call('/api/admin/entreprises/e_3/siren', { method: 'POST', body: { aucun: true } })).status, 200);
    b = (await call('/api/admin/entreprises-siren')).j;
    assert.equal(b.aVerifier.length, 0); assert.equal(b.avec, 3);

    /* fiche : le code postal départage les deux Banque Martin */
    const n = (await call('/api/admin/entreprises', { method: 'POST', body: { nom: 'BANQUE MARTIN SA', cp: '75008' } })).status;
    assert.equal(n, 409, 'même entreprise (formes juridiques ignorées)');
    await call('/api/admin/entreprises/e_5', { method: 'PUT', body: { nom: 'Banque Martin Paris' } });
    const r = (await call('/api/admin/entreprises/e_5/siren/chercher', { method: 'POST', body: {} })).j;
    assert.equal(r.statut, 'aucun');

    /* une nouvelle entreprise est cherchée toute seule */
    const id = (await call('/api/admin/entreprises', { method: 'POST', body: { nom: 'Jeprivatiz' } }));
    assert.equal(id.status, 409);
    fs.rmSync(path.join(dir, 'x'), { force: true });
    ANNUAIRE['traiteur soleil'] = [R('666666666', 'TRAITEUR SOLEIL', '91140', 'VILLEBON-SUR-YVETTE')];
    const nid = (await call('/api/admin/entreprises', { method: 'POST', body: { nom: 'Traiteur Soleil', cp: '91140' } })).j.id;
    let en; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 50)); en = (await call('/api/admin/entreprises/' + nid)).j.entreprise; if (en.siren) break; }
    assert.equal(en.siren, '666666666'); assert.equal(en.cp, '91140'); assert.equal(en.ville || '', '', 'adresse pas complétée si une case est déjà remplie');
  } finally { srv.close(); }
});
