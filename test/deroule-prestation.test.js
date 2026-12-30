'use strict';
/* « Ce que comprend la prestation » dans le déroulé (Hermine et Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../server/prestation-deroule'), DR = require('../server/deroules'), PREP = require('../server/prepa'), DEF = require('../server/definitions');

const F = [
  { slug: 'ck', rubrique: 'cocktails-buffets', titre: 'Cocktail 14 pièces', sections: [{ titre: 'Canapés', items: ['Saumon-citron', 'Chèvre-ananas'] }] },
  { slug: 'ch', rubrique: 'boissons', rangement: 'champagne', tva: 20, titre: 'Champagne André Diligent' },
  { slug: 'md', rubrique: 'mobilier-a-la-location', titre: 'Mange-debout' },
  { slug: 'dj', rubrique: 'musique-animations', titre: 'DJ' },
  { slug: 'sv', rubrique: 'personnel', titre: 'Serveur' },
];
const bySlug = new Map(F.map(p => [p.slug, p]));
const devis = { id: 'd', lignes: [
  { produit: 'lieu-x', designation: 'Péniche X', qte: 1, puCents: 100000 }, { produit: 'ck', designation: 'Cocktail 14 pièces', qte: 60, unite: 'personne', detail: '19,90 € TTC par personne.' },
  { produit: 'md', designation: 'Mange-debout', qte: 6 }, { produit: 'ch', designation: 'Champagne André Diligent', qte: 12, unite: 'bouteille' }, { produit: 'dj', designation: 'DJ', qte: 1 }, { produit: 'sv', designation: 'Serveur', qte: 2 },
  { designation: 'Planteur 10 L', qte: 1 }, { designation: 'Étuve chaude', qte: 1 }, { designation: 'Remise fidélité', qte: 1 }, { designation: 'Livraison', qte: 1, livraison: true }] };
const faire = (o = {}) => { const b = PREP.bonDepuis({ devis, bySlug }); const lignes = DEF.ajouter((o.lignes || (x => x))(b.lignes), { bySlug, devis }); return P.construire({ lignes, personnel: b.personnelDevis, devis, bySlug, ...o.plus, ...(o.plateaux ? { plateaux: o.plateaux(lignes) } : {}) }); };

test('chaque ligne dans sa partie, contenu compris ; ni prix, ni lieu, ni livraison, ni remise', () => {
  const { prestation: p } = faire();
  assert.equal(p.traiteur, 'Cocktail 14 pièces · 60 personnes\nCANAPÉS\n- Saumon-citron\n- Chèvre-ananas');
  assert.equal(p.materiel, 'Étuve chaude · 1\n\nMange-debout · 6');
  assert.equal(p.boissons, 'Planteur 10 L · 1\n\nChampagne André Diligent · 12 bouteilles');
  assert.match(p.personnel, /^Serveur × 2/); assert.match(p.personnel, /DJ · 1/); assert.equal(p.libre, '');
  assert.doesNotMatch(JSON.stringify(p), /€|Péniche|Remise|Livraison/);
});
test('annotation de cuisine et pack interne jamais repris ; plateau remplacé et allergies signalés à l’équipe', () => {
  const r = faire({ lignes: L => [...L.map(l => l.produit === 'ck' ? { ...l, note: 'SECRET cuisine' } : l), { type: 'produit', liste: 'kit', designation: 'Kit interne', items: [{ nom: 'Scotch', n: 1 }] }],
    plateaux: L => new Map([[L.find(l => l.produit === 'ck'), [{ nom: 'Canapés B', remplace: 'Canapés A' }]]]), plus: { allergies: '2 sans gluten' } });
  assert.doesNotMatch(JSON.stringify(r.prestation), /SECRET|Kit interne|Scotch/);
  assert.match(r.alertes.join('\n'), /« Canapés A » est remplacé par « Canapés B »/); assert.match(r.alertes.join('\n'), /2 sans gluten/);
});
test('fiche sans liste : les plateaux réels du bon, remplaçant compris, sans fournisseur', () => {
  const l = { type: 'produit', designation: 'Grand Cocktail', qteDevis: 60, definition: 'Un assortiment de 22 pièces.' };
  const t = P.construire({ fournisseurs: ['Metro'], lignes: [l], plateaux: new Map([[l, [{ nom: 'Canapés A (Metro)', off: true, n: 0 }, { nom: 'Canapés B (Metro)', remplace: 'Canapés A', n: 2 }]]]) }).prestation.traiteur;
  assert.match(P.construire({ lignes: [l] }).alertes.join(), /la liste des pièces/);
  assert.equal(t, 'Grand Cocktail · 60\n- Un assortiment de 22 pièces.\n- Canapés B');
});
test('page du client et page de l’équipe : même contenu ; case vide absente ; ancien déroulé inchangé', () => {
  const e = { texte: 'Bonjour', nomClient: 'A B', prestation: P.nettoyer({ ...faire().prestation, libre: 'Gâteau à 23 h <b>\n- Bougies fournies', boissons: '', intrus: 'x' }) };
  for (const h of [DR.pageHtml({ e }), DR.pageHtml({ e, interne: true })]) {
    assert.match(h, /Mange-debout · 6/); assert.match(h, /<li>Saumon-citron<\/li>/); assert.match(h, /Gâteau à 23 h &lt;b&gt;/); assert.match(h, /<li>Bougies fournies<\/li>/); assert.doesNotMatch(h, /🥂 Boissons/); }
  assert.doesNotMatch(DR.pageHtml({ e: { texte: 'Bonjour' } }), /Ce que comprend/);
  assert.match(DR.emailHtml({ e }), /tout ce que comprend votre prestation/); assert.doesNotMatch(DR.emailHtml({ e: {} }), /comprend votre prestation/);
});
test('préparer, brouillon, aperçu, envoi, lien équipe', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const app = await require('../server/index').createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, method = 'GET', body) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
  try {
    await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const cl = await call('/api/admin/clients', 'POST', { nom: 'Sophie Durand', email: 's@example.test' });
    const id = (await call('/api/admin/actions/devis-vierge', 'POST', { clientId: cl.id })).id, dv = await call('/api/admin/devis/' + id);
    await call('/api/admin/devis/' + id, 'PUT', { ...dv, evenement: { date: '2027-01-15', invites: 60 }, lignes: [{ designation: 'Planteur 10 L', qte: 2, puCents: 1000 }] });
    const p = await call('/api/admin/deroules/preparer?devis=' + id);
    assert.equal(p.envoi.prestation.boissons, 'Planteur 10 L · 2');
    /* le bon enregistré prime sur le devis */
    await call('/api/admin/prepa/' + id, 'PUT', { lignes: [{ type: 'produit', designation: 'Planteur 10 L', qteDevis: 3 }] });
    assert.equal((await call('/api/admin/deroules/preparer?devis=' + id)).envoi.prestation.boissons, 'Planteur 10 L · 3');
    assert.equal((await call('/api/admin/deroules/prestation?source=devis&devis=' + id)).prestation.boissons, 'Planteur 10 L · 2');
    assert.match((await call('/api/admin/deroules/prestation?devis=nexistepas')).error, /introuvable/);
    const env = { ...p.envoi, texte: 'Bonjour', prestation: { ...p.envoi.prestation, libre: 'Entrée par la cour' } };
    const br = await call('/api/admin/deroules/brouillons', 'POST', env);
    assert.equal((await call('/api/admin/deroules/brouillons/' + br.id)).prestation.libre, 'Entrée par la cour');
    assert.match((await call('/api/admin/deroules/envois', 'POST', { ...env, apercu: true })).html, /Entrée par la cour/);
  } finally { srv.close(); }
});
