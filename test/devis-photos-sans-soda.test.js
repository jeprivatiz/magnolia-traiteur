'use strict';
/* Jamais de sodas, eaux, jus ou autres bouteilles dans les photos d'un devis ; seul le champagne est permis
   (Jean-Luc, 2026-12-16 : « ça fait très cheap »). Les photos de plats passent avant. */
const test = require('node:test');
const assert = require('node:assert/strict');
const DP = require('../server/devis-photos');

const prod = (slug, rubrique, src, extra = {}) => ({ slug, titre: slug, rubrique, autresRubriques: [], photos: [{ src }], ...extra });
const c = { produits: [
  prod('coca-cola-1-5-l', 'boissons', '/site/c/cave/coca-cola-1-5-l.webp', { rangement: 'sodas' }),
  prod('evian-1-5-l', 'boissons', '/site/c/cave/evian-1-5-l.webp', { rangement: 'eaux' }),
  prod('jus-orange', 'boissons', 'https://images.pexels.com/photos/1/jus.jpeg', { rangement: 'jus' }),
  prod('vin-rouge', 'boissons', 'https://images.pexels.com/photos/8473211/vin.jpeg', { rangement: 'vins-rouges' }),
  prod('champagne-andre-diligent', 'boissons', '/site/c/cave/andre-diligent-seau.webp', { rangement: 'champagne' }),
  prod('plateau-brouilly', 'plateaux-repas', '/site/c/cave/rouge-brouilly.webp'),
  prod('colombo-poulet', 'antillais', '/site/c/antilles/colombo.webp'),
  prod('accras', 'antillais', '/site/c/antilles/accras.webp'),
] };
const L = (slug, puCents) => ({ produit: slug, qte: 10, puCents });

test('aucune bouteille de soda, eau, jus ou vin dans les photos du devis ; champagne permis', () => {
  // Les boissons sont les lignes les plus chères : elles ne doivent quand même jamais être montrées.
  const lignes = [L('coca-cola-1-5-l', 90000), L('evian-1-5-l', 80000), L('jus-orange', 70000), L('vin-rouge', 60000),
    L('plateau-brouilly', 50000), L('colombo-poulet', 1000), L('accras', 500), L('champagne-andre-diligent', 400)];
  const srcs = DP.photosDuDevis(c, { lignes }).map(x => x.src);
  assert.deepEqual(srcs, ['/site/c/antilles/colombo.webp', '/site/c/antilles/accras.webp', '/site/c/cave/andre-diligent-seau.webp']);
  const cand = DP.candidats(c, lignes).map(x => x.src);
  assert.ok(!cand.some(s => /coca|evian|jus|vin\.jpeg|brouilly/.test(s)), cand.join(' '));
  // même un choix enregistré ne peut plus montrer un Coca
  const choisi = DP.photosDuDevis(c, { lignes, photosDevis: { choix: ['/site/c/cave/coca-cola-1-5-l.webp'] } }).map(x => x.src);
  assert.ok(!choisi.some(s => /coca/.test(s)));
  // un devis avec seulement des sodas : pas de bloc photos plutôt qu'une bouteille
  assert.deepEqual(DP.photosDuDevis(c, { lignes: [L('coca-cola-1-5-l', 900), L('evian-1-5-l', 900)] }), []);
});

test('e-mail groupé « Vos 2 devis » : pas de Coca-Cola dans les photos', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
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
    const coca = prods.find(p => p.slug === 'coca-cola-1-5-l'), boudin = prods.find(p => p.slug === 'boudin-antillais-80-gr');
    const lieu = prods.find(p => /^lieu-/.test(p.slug));
    assert.ok(coca && boudin, 'fiches Coca-Cola et boudin présentes');
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test' } });
    const nouveau = async lignes => {
      const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
      const d = (await call('/api/admin/devis/' + id)).j;
      await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, evenement: { type: 'Anniversaire' }, lignes } });
      return id;
    };
    const idLieu = await nouveau([{ produit: lieu?.slug, designation: lieu?.titre || 'Location du lieu', qte: 1, unite: 'forfait', puCents: 150000, tva: 20 }]);
    const idTraiteur = await nouveau([{ produit: coca.slug, designation: 'Coca-Cola', qte: 200, unite: 'bouteille', puCents: 550, tva: 10 },
      { produit: boudin.slug, designation: 'Boudin', qte: 20, unite: 'pièce', puCents: 150, tva: 10 }]);
    for (const ids of [[idLieu, idTraiteur], [idTraiteur, idLieu], [idTraiteur]]) {
      const m = (await call('/api/admin/actions/envoyer-devis-groupe', { method: 'POST', body: { ids, apercu: true } })).j;
      assert.ok(m.html, 'aperçu de l’e-mail');
      assert.ok(!/coca|\/site\/c\/cave\//i.test(m.html), 'aucune bouteille de soda dans l’e-mail');
      if (ids.length === 2) assert.match(m.sujet || m.html, /2 devis|2 propositions/);
      assert.ok(m.html.includes(boudin.photos[0].src), 'la photo du plat est montrée');
    }
    const ap = (await call('/api/admin/devis/' + idTraiteur + '/apercu')).j;
    assert.ok(!/coca/i.test(ap.slice(ap.indexOf('class="dp"'))), 'page devis sans Coca-Cola');
  } finally { srv.close(); }
});
