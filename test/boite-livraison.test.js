'use strict';
/* règle Jean-Luc (2026-12-09) : adresse de livraison manquante → devis fait quand même, avec une observation « frais de livraison
   ajoutés dès qu'on aura l'adresse » ; dans un de nos lieux, jamais de frais de livraison */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

test('boîte mail : adresse de livraison manquante, et lieu sans livraison', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const date = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let produit = null, lieu = null, extra = null;
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) {
      const avecLieu = /AVEC-LIEU/.test(p);
      return JSON.stringify({ categorie: 'devis', resume: 'Buffet', portail: '', aRepondre: true, client: { prenom: 'Anne', nom: avecLieu ? 'Lieu' : 'Sansadresse', email: avecLieu ? 'anne.l@client.test' : 'anne@client.test' }, evenement: { type: 'Anniversaire', date, invites: 30 }, lieu: avecLieu ? lieu.nom : '', prestations: 'un buffet' });
    }
    /* + une prestation que le client n'a pas demandée (sans « demande ») : elle ne doit jamais entrer dans le devis (Jean-Luc 2026-12-16) */
    return JSON.stringify({ articles: [{ slug: produit.slug, qte: 30, demande: 'un buffet pour 30 personnes' }, { slug: extra.slug, qte: 30, demande: '' }] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  const attendre = async id => { for (let i = 0; i < 100; i++) { const t = (await call('/api/admin/boite/' + id)).j; if (!t.enCours) return t; await new Promise(r => setTimeout(r, 50)); } throw new Error('analyse trop longue'); };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    produit = c.produits.find(p => p.statut !== 'masque' && p.prixCents > 0 && p.rubrique === 'cocktails-buffets');
    extra = c.produits.find(p => p.statut !== 'masque' && p.prixCents > 0 && p.slug !== produit.slug && p.rubrique !== 'cocktails-buffets');
    lieu = c.lieux.find(l => l.statut !== 'masque' && l.capacite >= 30) || c.lieux[0];
    const lv = (await call('/api/admin/lieux/' + lieu.slug)).j;
    await call('/api/admin/lieux/' + lieu.slug, { method: 'PUT', body: { ...lv, prixTexte: '1 200 €', capacite: Math.max(30, lv.capacite || 0), statut: 'visible' } });
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    const recevoir = async (id, txt) => { await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: `<${id}@client.test>`, From: { Name: 'Anne', Address: 'anne@client.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Devis ' + id, RawTextBody: txt }] } }); const L = (await call('/api/admin/boite?seg=tous')).j; return attendre(L.liste.find(x => x.sujet === 'Devis ' + id).id); };

    const t1 = await recevoir('sans-adresse', 'Bonjour, un buffet pour 30 personnes, merci.');
    const raisons = t1.ia.devis.raisons || [];
    assert.ok(!raisons.some(r => /adresse de livraison/.test(r)), 'l’adresse manquante ne bloque plus : ' + raisons.join(' | '));
    const d1 = (await call('/api/admin/devis/' + t1.ia.devis.devisId)).j;
    assert.ok(d1.lignes.some(l => l.note && /Frais de livraison.*adresse de livraison/.test(l.designation)), 'observation pour le client');
    assert.ok(!d1.lignes.some(l => l.type !== 'titre' && (l.livraison || l.unite === 'km')), 'pas de ligne de livraison chiffrée');
    assert.ok(d1.lignes.some(l => l.produit === produit.slug), 'le buffet demandé');
    assert.ok(!d1.lignes.some(l => l.produit === extra.slug), 'jamais une prestation non demandée');

    const t2 = await recevoir('avec-lieu', 'Bonjour, AVEC-LIEU, un buffet pour 30 personnes, merci.');
    const d2 = (await call('/api/admin/devis/' + t2.ia.devis.devisId)).j;
    assert.ok(d2.lignes.some(l => l.produit === 'lieu-' + lieu.slug), 'lieu sur le devis');
    assert.ok(!d2.lignes.some(l => l.note && /Frais de livraison/.test(l.designation)), 'pas d’observation livraison dans nos lieux');
    assert.ok(!d2.lignes.some(l => l.type !== 'titre' && (l.livraison || l.unite === 'km' || /^livraison/i.test(l.designation || ''))), 'jamais de livraison dans nos lieux');
  } finally { srv.close(); }
});
