'use strict';
/* Valeur totale du stock HT / TTC (Jean-Luc, 2027-01-01) : propriétaire seulement, à l'écran et avec Barbara */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const V = require('../server/stock-valeur'), S = require('../server/stocks');

test('calcul : HT, TTC selon la TVA d’achat, équipement à part, sans prix signalé', () => {
  const r = V.valeurStock([
    { id: 'c', nom: 'Champagne', categorie: 'alcool', enStock: 10, prixHt: 15 },
    { id: 'f', nom: 'Brie', categorie: 'frais', enStock: 2, prixHt: 10 },
    { id: 'j', nom: 'Jus de pomme 1 L', categorie: 'consommable', enStock: 10, prixHt: 1 },
    { id: 'p', nom: 'Pot à glace', categorie: 'consommable', enStock: 10, prixHt: 1 },
    { id: 'o', nom: 'Ordinateur', categorie: 'entreprise', enStock: 1, prixHt: 500 },
    { id: 's', nom: 'Sans prix', categorie: 'frais', enStock: 4 },
    { id: 'z', nom: 'À zéro', categorie: 'frais', enStock: 0, prixHt: 99 },
    { id: 'x', nom: 'x', categorie: 'autre', enStock: 3, efface: true },
  ], S.CATEGORIES || []);
  assert.equal(r.marchandises.ht, 190); assert.equal(r.marchandises.ttc, 180 + 21.1 + 10.55 + 12);
  assert.equal(r.entreprise.ttc, 600); assert.equal(r.total.ht, 690);
  assert.deepEqual(r.sansPrix.map(x => x.id), ['s']);
  assert.equal(r.categories.find(c => c.id === 'frais').sansPrix, 1);
});

test('prix : dernière entrée, puis fiche changée après ; écart ×3 signalé ; prix TTC recopiés remis en HT', () => {
  const bons = [{ type: 'entree', at: '2026-12-10T10:00:00Z', lignes: [{ articleId: 'a', prixHt: 8.68, effets: [{ emplacement: 'Congel 1', delta: 320 }] }] }];
  const a = { id: 'a', nom: 'Samoussa', categorie: 'traiteur', unite: 'pièce', prixHt: 0.63 };
  let l = S.etat({ articles: [a], bons })[0]; assert.equal(l.prixHt, 8.68); assert.equal(l.prixFiche, 0.63);
  l = S.etat({ articles: [{ ...a, prixMajLe: '2026-12-11T10:00:00Z' }], bons })[0]; assert.equal(l.prixHt, 0.63); assert.equal(l.prixFiche, undefined); assert.equal(l.valeurHt, 201.6);
  const c = V.corrections([{ id: 'e', nom: 'Étuve', origine: 'catalogue', prixHt: 96, produits: [{ slug: 'etuve' }] }, { id: 'm', nom: 'Étuve', origine: 'catalogue', prixHt: 75, produits: [{ slug: 'etuve' }] }], [{ slug: 'etuve', titre: 'Étuve', coutCents: 9600, tva: 20 }]);
  assert.deepEqual(c.map(x => [x.id, x.apres]), [['e', 80]]);
});

test('seul le propriétaire reçoit la valeur : écran, inventaire, Barbara', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let outils = [], scenario;
  const iaChat = async ({ messages, tools }) => { outils = tools.map(t => t.name); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const client = async (email, password) => {
    let cookie = '';
    const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email, password } })).status, 200); return call;
  };
  try {
    const chef = await client('chef@magnolia.test', 'mot-de-passe-essai');
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'adm@magnolia.test', prenom: 'Autre', nomFamille: 'ADMIN', password: 'mot-de-passe-essai', droits: { admin: true } } })).status, 200);
    const adm = await client('adm@magnolia.test', 'mot-de-passe-essai');
    const id = (await chef('/api/admin/stocks/articles', { method: 'POST', body: { nom: 'Vin Essai', categorie: 'alcool', unite: 'bouteille' } })).j.id;
    await chef('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: id, qte: 10, prixHt: 12.34, emplacement: 'Cave' }] } });
    let r = (await chef('/api/admin/stocks')).j; assert.equal(r.valeur.marchandises.ht, 123.4); assert.equal(r.valeur.marchandises.ttc, 148.08);
    r = (await adm('/api/admin/stocks')).j; assert.ok(r.etat.length); assert.equal(r.valeur, undefined); assert.ok(!JSON.stringify(r).includes('valeurHt'));
    assert.equal((await adm('/api/admin/stocks/valeur')).status, 403);
    assert.match((await chef('/api/admin/stocks/inventaire')).j, /123,40/);
    const inv = (await adm('/api/admin/stocks/inventaire')).j; assert.match(inv, /Vin Essai/); assert.doesNotMatch(inv, /123,40|Valeur HT|Total stock/);
    let n = 0, out;
    scenario = m => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'valeur_stock', input: {} }] }; out = JSON.parse(m[m.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] }; };
    const q = { method: 'POST', body: { message: 'Montant total du stock ?', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } };
    assert.equal((await chef('/api/admin/barbara', q)).status, 200);
    assert.ok(outils.includes('valeur_stock')); assert.match(out.stockDeMarchandises.montantHT, /123,40/); assert.match(out.stockDeMarchandises.montantTTC, /148,08/); assert.ok(out.parCategorie.length);
    n = 0; out = null; await adm('/api/admin/barbara', q);
    assert.ok(!outils.includes('valeur_stock')); assert.ok(out.erreur); assert.doesNotMatch(JSON.stringify(out), /123/);
  } finally { srv.close(); }
});
