'use strict';
/* Photos « façon PowerPoint » sous le devis (2026-12-02) : choix automatique d'après les produits, choix du commercial, masquer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('diapo de 3 photos sous le devis : auto, choisie, masquée, e-mail', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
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
    const prods = (await call('/api/admin/produits')).j;
    const P = slug => prods.find(p => p.slug === slug);
    const buffet = P('buffet-antillais-plat-seul'), boudin = P('boudin-antillais-80-gr'), dessert = P('blanc-manger-coco-gateau-de-10-parts');
    assert.ok(buffet && boudin && dessert);
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    const lignes = [{ designation: 'Livraison', qte: 20, unite: 'km', puCents: 100, tva: 20, livraison: true },
      { produit: boudin.slug, designation: 'Boudin', qte: 20, unite: 'pièce', puCents: 150, tva: 10 },
      { produit: buffet.slug, designation: 'Buffet', qte: 40, unite: 'personne', puCents: 1490, tva: 10 },
      { produit: dessert.slug, designation: 'Blanc-manger', qte: 4, unite: 'gâteau', puCents: 4500, tva: 10 }];
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, evenement: { type: 'Mariage' }, lignes } });
    let ap = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.match(ap, /class="dp-slide dp-n3"/);
    assert.match(ap, /Votre mariage/);
    assert.ok(ap.indexOf('class="dp"') > ap.indexOf('class="totaux"'), 'juste après le total');
    // la ligne la plus importante (le buffet) donne la grande photo
    assert.ok(ap.includes(`class="dp-ph dp-g"><img src="${buffet.photos[0].src}"`));
    // e-mail
    const m = (await call('/api/admin/actions/envoyer-devis-groupe', { method: 'POST', body: { ids: [id], apercu: true } })).j;
    assert.ok(m.html.includes(buffet.photos[0].src) && m.html.includes('Un avant-goût de'));
    // proposition de l'écran Devis
    const r = (await call('/api/admin/devis-photos', { method: 'POST', body: { lignes } })).j;
    assert.equal(r.montrees.length, 3);
    assert.ok(r.candidats.length >= 3);
    // choix du commercial : une photo d'une autre fiche du catalogue en grande photo
    const autre = prods.find(p => p.slug !== buffet.slug && (p.photos || []).some(x => /^\/site\//.test(x.src || '')) && p.rubrique === 'grand-large');
    const choix = [autre.photos[0].src];
    const d2 = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, photosDevis: { choix: [...choix, 'javascript:alert(1)'] } } });
    assert.deepEqual((await call('/api/admin/devis/' + id)).j.photosDevis, { choix });
    ap = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.ok(ap.includes(`class="dp-ph dp-g"><img src="${choix[0]}"`));
    assert.equal((ap.match(/class="dp-ph/g) || []).length, 3, 'complétée par le choix automatique');
    // masquée
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, photosDevis: { masque: true } } });
    ap = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.doesNotMatch(ap, /class="dp-slide/);
    // devis sans produit du catalogue : pas de bloc
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, photosDevis: undefined, lignes: [{ designation: 'Ligne libre', qte: 1, unite: 'forfait', puCents: 10000, tva: 20 }] } });
    assert.doesNotMatch((await call('/api/admin/devis/' + id + '/apercu')).j, /class="dp-slide/);
  } finally { srv.close(); }
});
