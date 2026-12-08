'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Stock des plateaux repas (Jean-Luc, 2026-12-05) : stock par fiche décompté par les commandes, compteur à 10 et moins,
   alerte clignotante à 5 et moins, « Tous nos plateaux ont été commandés » à 0, compteur activable par plateau,
   option générale « un plateau sans stock renseigné n'est pas affiché ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SP = require('../server/stock-plateaux');
const CMDP = require('../server/commande-plateaux');

test('états du stock : compteur, alerte, épuisé, compteur caché', () => {
  const p = (stock, stockCompteur) => ({ slug: 'x', rubrique: 'plateaux-repas', stock, stockCompteur });
  assert.equal(SP.etat(p(null)), null);
  assert.equal(SP.etat(p('')), null);
  assert.deepEqual(SP.etat(p(30)), { restants: 30, epuise: false, compteur: false, alerte: false });
  assert.equal(SP.texte(SP.etat(p(10))), 'Encore 10 plateaux disponibles');
  assert.equal(SP.texte(SP.etat(p(5))), 'Plus que 5 plateaux disponibles');
  assert.equal(SP.texte(SP.etat(p(1))), 'Plus que 1 plateau disponible');
  assert.equal(SP.texte(SP.etat(p(0))), 'Tous nos plateaux ont été commandés');
  assert.equal(SP.texte(SP.etat(p(3, false))), '', 'compteur caché');
  assert.equal(SP.etat(p(0, false)).epuise, true, 'épuisé même compteur caché');
  assert.equal(SP.etat({ slug: 'y', rubrique: 'boissons', stock: 3 }), null, 'seulement les plateaux repas');
  /* plateau de la semaine : compteur toujours visible (Jean-Luc, 2026-12-05) */
  const sem = { slug: 'plateau-repas-du-jour', rubrique: 'plateaux-repas', rangement: 'plateaux-prestige', stock: 40 };
  assert.equal(SP.texte(SP.etat(sem)), 'Plus que 40 plateaux à la vente');
  assert.equal(SP.etat({ ...sem, stock: 4 }).alerte, true);
  assert.equal(SP.texte(SP.etat({ ...sem, stockCompteur: false })), '');
});

test('stock des plateaux : back-office, site, commandes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(sacs(body)) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const page = async u => (await fetch(base + u)).text();
  const SL = 'plateau-repas-riviera';
  try {
    await new Promise(r => setTimeout(r, 50)); /* mise en service du stock (plateauxStock/debut) */
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* sans stock : rien d'affiché */
    assert.doesNotMatch(await page('/plateaux-repas'), /class="stk/);
    /* 12 en stock : pas encore de compteur (au-dessus de 10) */
    let r = await call('/api/admin/plateaux/stock/' + SL, { method: 'PUT', body: { stock: 12 } });
    assert.equal(r.status, 200); assert.equal(r.j.stock, 12);
    let d = (await call('/api/admin/plateaux')).j;
    assert.equal(d.gestion.find(x => x.slug === SL).stock, 12);
    assert.doesNotMatch(await page('/plateaux-repas/' + SL), /class="stk/);
    /* commande de 6 → 6 restants : compteur calme */
    let date = CMDP.dateMin(); while ([0, 6].includes(CMDP.jourSemaine(date))) date = new Date(Date.parse(date + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
    const cmd = (qte, email) => call('/api/demandes', { method: 'POST', body: { nom: 'marie dupont', email, tel: '0611223344', societe: 'ACME', adresse: '12 avenue de la Baltique', cp: '91140', ville: 'Villebon-sur-Yvette', km: 6, date, plateaux: true, paiement: 'virement', cgv: true, lignes: [{ slug: SL, qte, choix: {}, unite: 'plateau' }] } });
    r = await cmd(6, 'a@example.test'); assert.equal(r.status, 200, JSON.stringify(r.j));
    const prod = async () => (await app.locals.store.list('produits')).map(x => x.data).find(p => p.slug === SL);
    assert.equal((await prod()).stock, 6, 'stock décompté');
    let html = await page('/plateaux-repas/' + SL);
    assert.match(html, /Encore 6 plateaux disponibles/); assert.doesNotMatch(html, /stk-alerte/);
    assert.match(html, /&quot;stock&quot;:6|"stock":6/);
    /* commande trop grosse refusée */
    r = await cmd(7, 'b@example.test'); assert.equal(r.status, 409); assert.match(r.j.error, /ne nous reste que 6/);
    /* commande de 3 → 3 restants : alerte clignotante */
    r = await cmd(3, 'c@example.test'); assert.equal(r.status, 200, JSON.stringify(r.j));
    html = await page('/plateaux-repas');
    assert.match(html, /stk-alerte[^>]*>[^<]*<span[^>]*>[^<]*<\/span> Plus que 3 plateaux disponibles/);
    /* la même commande repassée par le tour automatique ne décompte pas deux fois */
    const dv = (await app.locals.store.list('devis')).map(x => x.data).filter(x => x.commandeDirecte);
    for (const x of dv) await app.locals.alerterPlateaux(x.id);
    assert.equal((await prod()).stock, 3);
    /* une fiche ouverte avant la commande n'écrase pas le stock ; un stock retapé, oui */
    const id = (await app.locals.store.list('produits')).find(x => x.data.slug === SL).id;
    const fiche = { ...(await prod()), stock: 12 };
    assert.equal((await call('/api/admin/produits/' + id, { method: 'PUT', body: fiche })).status, 200);
    assert.equal((await prod()).stock, 3, 'ancien stock de la fiche ignoré');
    /* compteur caché */
    assert.equal((await call('/api/admin/plateaux/stock/' + SL, { method: 'PUT', body: { compteur: false } })).status, 200);
    assert.doesNotMatch(await page('/plateaux-repas/' + SL), /Plus que 3/);
    assert.equal((await call('/api/admin/plateaux/stock/' + SL, { method: 'PUT', body: { compteur: true } })).status, 200);
    /* épuisé : message, plus de formulaire */
    r = await cmd(3, 'd@example.test'); assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await prod()).stock, 0);
    html = await page('/plateaux-repas/' + SL);
    assert.match(html, /Tous nos plateaux ont été commandés/); assert.doesNotMatch(html, /data-conf=/); assert.match(html, /SoldOut/);
    assert.match(await page('/plateaux-repas'), /card-epuise/);
    r = await cmd(3, 'e@example.test'); assert.equal(r.status, 409); assert.match(r.j.error, /ont été commandés/);
    /* stock retapé dans la fiche */
    assert.equal((await call('/api/admin/produits/' + id, { method: 'PUT', body: { ...(await prod()), stock: '20', stockSaisi: true } })).status, 200);
    assert.equal((await prod()).stock, 20);
    /* plateau de la semaine : « Plus que [40] plateaux à la vente » dès le départ */
    assert.equal((await call('/api/admin/plateaux/stock/plateau-repas-du-jour', { method: 'PUT', body: { stock: 40 } })).status, 200);
    assert.match(await page('/plateaux-repas'), /stk-sem[^>]*>Plus que <b class="stk-n">40<\/b> plateaux à la vente/);
    assert.match(await page('/plateaux-repas/plateau-repas-du-jour'), /<b class="stk-n">40<\/b>/);
    /* plateau de la semaine (Jean-Luc, 2026-12-05) : boisson sans alcool offerte au choix, pas d'alcool dans la présentation */
    { const html = await page('/plateaux-repas'), fiche = await page('/plateaux-repas/plateau-repas-du-jour');
      const bloc = html.slice(html.indexOf('id="plateaux-prestige"'), html.indexOf('id="plateaux-prestige"') + 6000);
      assert.match(bloc, /Boisson sans alcool offerte/); assert.doesNotMatch(bloc, /alcoolisées|Heineken|en supplément, 1/);
      assert.doesNotMatch(fiche.replace(/data-conf='[^']*'/, ''), /Boissons alcoolisées en supplément/);
      const g = (await app.locals.store.get("produits/plateau-repas-du-jour")).groupes;
      assert.equal(g.find(x => x.id === 'boisson').titre, 'Choix de la boisson'); assert.ok(g.find(x => x.id === 'boisson').options.every(o => o.supCents === 0));
      assert.ok(g.some(x => x.id === 'alcool'), 'alcool toujours au choix dans la commande'); }
    /* option générale : plateaux sans stock retirés du site */
    assert.match(await page('/plateaux-repas'), /plateau-repas-jardin-de-canton/);
    assert.equal((await call('/api/admin/plateaux/sans-stock', { method: 'PUT', body: { actif: true } })).status, 200);
    html = await page('/plateaux-repas');
    assert.doesNotMatch(html, /href="\/plateaux-repas\/plateau-repas-jardin-de-canton"/); assert.match(html, new RegExp('/plateaux-repas/' + SL));
    d = (await call('/api/admin/plateaux')).j; assert.equal(d.sansStockMasques, true);
    assert.equal((await call('/api/admin/plateaux/sans-stock', { method: 'PUT', body: { actif: false } })).status, 200);
    assert.match(await page('/plateaux-repas'), /plateau-repas-jardin-de-canton/);
  } finally { srv.close(); }
});
