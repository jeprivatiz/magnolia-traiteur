'use strict';
/* « 📞 Créer un devis suite à un appel téléphonique » (Jean-Luc, 2026-12-08) : compte rendu → devis rempli. L'IA est simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('compte rendu de l’appel : client, origine, événement, salle, lignes ; refaire remplace seulement les lignes du compte rendu', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let lieu = null, produit = null; const prompts = [];
  const iaAsk = async p => {
    prompts.push(p);
    if (/fiche client/.test(p)) return JSON.stringify({ prenom: 'marc', nom: 'intel', tel: '06 11 22 33 44', email: 'marc@intel.test', societe: 'Intel France', type: 'Anniversaire', date: '2027-03-14', invites: 80, cp: '75002', ville: 'Paris', adresse: '12 rue de la Paix', horaire: '18 h 30', serveurs: 2, heures: 5, vaisselle: '', source: 'google', lieu: 'la salle ' + lieu.nom, notes: '' });
    return JSON.stringify({ base: null, articles: [{ slug: produit.slug, qte: 20, note: '' }] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const c = await app.locals.catalogue.get();
    produit = c.produits.find(p => p.statut !== 'masque' && /colombo/i.test(p.titre) && p.prixCents > 0) || c.produits.find(p => p.statut !== 'masque' && p.prixCents > 0);
    lieu = c.lieux.find(l => l.statut !== 'masque' && l.nom && l.nom.length > 5);
    assert.ok(produit && lieu);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const texte = 'Marc Intel, société Intel France, trouvé par Google, anniversaire le 14 mars, 80 personnes, salle ' + lieu.nom + ', 20 colombos de poulet, 2 serveurs 5 h';
    const f = await call('/api/admin/ia/fiche', { method: 'POST', body: { texte } });
    assert.equal(f.status, 200, JSON.stringify(f.j));
    assert.equal(f.j.fiche.source, 'Google', 'origine reconnue dans la liste des sources');
    assert.match(prompts[0], /"source"/);
    const pr = await call('/api/admin/ia/produits', { method: 'POST', body: { fiche: f.j.fiche, texte } });
    const v = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: {} })).j;
    const r = await call('/api/admin/actions/remplir-devis-ia/' + v.id, { method: 'POST', body: { fiche: f.j.fiche, texte, km: 40, articles: pr.j.articles.map(a => ({ slug: a.slug, qte: a.qte })) } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    let dv = (await call('/api/admin/devis/' + v.id)).j;
    assert.equal(dv.clientNom, 'Marc INTEL');
    assert.equal(dv.canal, 'Google');
    assert.equal(dv.evenement.type, 'Anniversaire');
    assert.equal(dv.evenement.date, '2027-03-14');
    assert.equal(dv.evenement.invites, 80);
    assert.equal(dv.evenement.lieu, lieu.nom);
    assert.equal(dv.evenement.cp, '75002');
    assert.equal(dv.evenement.horaire, '18 h 30');
    assert.equal(dv.statut, 'brouillon', 'rien n’est envoyé');
    assert.equal(dv.compteRendu.texte, texte);
    const l = dv.lignes.find(x => x.produit === produit.slug);
    assert.equal(l.qte, Math.max(20, produit.min || 1));
    assert.ok(dv.lignes.some(x => x.produit === 'lieu-' + lieu.slug), 'salle à privatiser ajoutée');
    assert.ok(dv.lignes.some(x => x.personnel && x.qte === 10), 'personnel 2 × 5 h');
    assert.ok(dv.lignes.some(x => x.livraison && x.qte === 40), 'livraison');
    assert.ok(dv.lignes.some(x => x.type === 'titre'), 'rangé en sections');
    assert.ok(dv.demandeId, 'demande créée pour le Suivi client');
    const dem = (await call('/api/admin/demandes/' + dv.demandeId)).j;
    assert.equal(dem.clientId, dv.clientId); assert.ok(dem.priseEnCharge);
    const cl = (await call('/api/admin/clients/' + dv.clientId)).j;
    assert.equal(cl.societe, 'Intel France'); assert.equal(cl.canal, 'Google');

    /* ligne écrite à la main, puis nouveau compte rendu : la ligne à la main reste, celles du compte rendu sont refaites */
    const manu = { designation: 'Ligne libre à la main', qte: 1, unite: 'forfait', puCents: 1000, tva: 10 };
    assert.equal((await call('/api/admin/devis/' + v.id, { method: 'PUT', body: { ...dv, lignes: [...dv.lignes, manu] } })).status, 200);
    const r2 = await call('/api/admin/actions/remplir-devis-ia/' + v.id, { method: 'POST', body: { fiche: { ...f.j.fiche, serveurs: 0 }, texte, km: 40, articles: [{ slug: produit.slug, qte: 30 }] } });
    assert.equal(r2.status, 200, JSON.stringify(r2.j));
    dv = (await call('/api/admin/devis/' + v.id)).j;
    assert.equal(dv.lignes.filter(x => x.produit === produit.slug).length, 1, 'pas de doublon');
    assert.equal(dv.lignes.find(x => x.produit === produit.slug).qte, Math.max(30, produit.min || 1));
    assert.ok(dv.lignes.some(x => x.designation === 'Ligne libre à la main'));
    assert.ok(!dv.lignes.some(x => x.personnel && !x.fraisLieu), 'personnel retiré du nouveau compte rendu');
    assert.equal(dv.lignes.filter(x => x.livraison).length, 1);
    assert.equal((await call('/api/admin/demandes')).j.filter(x => x.clientId === dv.clientId).length, 1, 'une seule demande');
  } finally { srv.close(); }
});
