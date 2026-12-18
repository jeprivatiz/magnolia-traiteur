'use strict';
/* « Besoin d'un traiteur ? −10 % » (Jean-Luc, 2026-12-17) : e-mail du devis d'un lieu 1001/ABC Salles → pavé + bouton vers le formulaire
   « Demander un devis » déjà rempli → le client coche ce qu'il veut → devis estimatif avec −10 % sur chaque ligne traiteur. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OTS = require('../server/offre-traiteur-salle');

test('offre : 30 jours, jamais après l’événement ; −10 % sauf livraison, personnel, cadeau', () => {
  const now = new Date('2026-12-17T08:00:00Z');
  assert.equal(OTS.poser({ lieu: { nom: 'L', cp: '75015' }, dateEvt: '2027-03-01', now }).jusqu, '2027-01-16');
  assert.equal(OTS.poser({ lieu: { nom: 'L' }, dateEvt: '2026-12-24', now }).jusqu, '2026-12-24');
  assert.equal(OTS.poser({ lieu: { nom: 'L' }, dateEvt: '2026-12-01', now }).jusqu, '2027-01-16', 'date passée : 30 jours');
  const o = OTS.poser({ lieu: { nom: 'L', cp: '75 015' }, now });
  assert.equal(o.cp, '75015'); assert.equal(o.pct, 10);
  assert.ok(OTS.valide(o, now)); assert.ok(!OTS.valide({ ...o, jusqu: '2026-12-16' }, now));
  const L = OTS.appliquer([{ type: 'titre', designation: 'Buffet' }, { designation: 'Buffet', qte: 50, puCents: 2000 }, { designation: 'Livraison', livraison: true, puCents: 100 },
    { designation: 'Serveur', personnel: true, puCents: 4188 }, { designation: 'Champagne', cadeau: true, puCents: 0 }, { designation: 'Promo', puBaseCents: 1000, puCents: 800, remisePct: 20 }], 10);
  assert.equal(L[1].puCents, 1800); assert.equal(L[1].puBaseCents, 2000); assert.equal(L[1].remisePct, 10);
  assert.equal(L[2].puCents, 100); assert.equal(L[3].puCents, 4188); assert.equal(L[5].puCents, 900, 'non cumulable : la promo de 20 % (0 €) cède la place aux −10 % partout');
  const P = [{ designation: 'Cocktail', qte: 100, puBaseCents: 2000, puCents: 1600, remisePct: 20, promo: { id: 'x' } }, { designation: 'Gâteau', qte: 1, puCents: 3000 }];
  assert.deepEqual(OTS.appliquer(P, 10), P, 'promo plus avantageuse : gardée seule, pas de −10 % en plus');
  const P2 = OTS.appliquer([{ designation: 'Cocktail', qte: 1, puBaseCents: 2000, puCents: 1900, remisePct: 5, promo: { id: 'x' } }, { designation: 'Buffet', qte: 50, puCents: 2000 }], 10);
  assert.ok(P2.every(l => l.remisePct === 10 && !l.promo), 'les −10 % remplacent la promo, jamais 15 %');
  const h = OTS.html(o, { token: 'abcdefgh12', site: 'https://x.fr', note: '4,9', nbAvis: 'plus de 650' });
  assert.match(h, /Besoin d’un traiteur/); assert.match(h, /https:\/\/x\.fr\/traiteur-salle\/abcdefgh12/);
  assert.match(h, /4,9<\/b> sur Google/); assert.match(h, /Plus de 650 avis<\/b> de nos clients/);
  assert.ok(!/650 avis Google|Google[^<]{0,20}650/.test(h), 'les 650 avis ne sont jamais présentés comme Google');
  assert.equal(OTS.html({ ...o, jusqu: '2000-01-01' }, { token: 'abcdefgh12' }), '');
});

test('ABC Salles → e-mail du lieu avec −10 % → formulaire pré-rempli → devis traiteur à −10 %', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ots-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let nomLieu = '', tache = null;
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande de salle', portail: 'ABC Salles', aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email: 'claire@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 60 }, lieu: nomLieu, prestations: '' });
    if (/compose sa commande/.test(p) && /Cases que le client a cochées lui-même : Antillais/.test(p)) {
      const l = p.split('Prestations :')[1].split('\n').find(x => /\d+,\d\d\s*€/.test(x) && /^buffet-antillais/.test(x));
      return JSON.stringify({ articles: [{ slug: l.split('|')[0].trim(), qte: 60, demande: 'Antillais' }] });
    }
    return JSON.stringify({ articles: [] });
  };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, sans } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, ...(sans ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !sans) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j, h: r.headers };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const lieu = c.lieux.find(l => l.type === 'Loft' && l.statut !== 'masque' && !l.remplacePar);
    const v = (await call('/api/admin/lieux/' + lieu.slug)).j;
    assert.equal((await call('/api/admin/lieux/' + lieu.slug, { method: 'PUT', body: { ...v, statut: 'visible', prixTexte: 'À partir de 3 000 € TTC', capacite: 150, cp: '75018' } })).status, 200);
    nomLieu = lieu.nom;
    const reg = (await call('/api/admin/boite/reglages')).j, cle = reg.url.split('/').pop();
    const item = { MessageId: '<loft@abcsalles.com>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour ' + nomLieu, RawTextBody: `Nouvelle demande ABC Salles\nLieu : ${nomLieu}\nClient : Claire Dupont, claire@client.test\nAnniversaire, 60 personnes`, Attachments: [] };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200);
    let t = null;
    for (let i = 0; i < 100; i++) { const L = (await call('/api/admin/boite?seg=tous')).j; t = L.liste?.[0] && (await call('/api/admin/boite/' + L.liste[0].id)).j; if (t && !t.enCours && t.ia?.devis) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(t.ia.devis.envoye, true, JSON.stringify(t.ia.devis));
    const dv = (await call('/api/admin/devis/' + t.ia.devis.devisId)).j;
    assert.equal(dv.offreTraiteur?.pct, 10); assert.equal(dv.offreTraiteur.cp, '75018');
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && /\[ESSAI/.test(o.payload.subject));
    assert.equal(mails.length, 1, 'un seul e-mail');
    const h = mails[0].payload.htmlContent;
    assert.match(h, /Besoin d’un traiteur \? <span[^>]*>−10 % pour vous/);
    assert.ok(h.includes('/traiteur-salle/' + dv.token), 'bouton vers le formulaire');
    assert.match(h, /sur Google/); assert.match(h, /avis<\/b> de nos clients/);
    assert.match(mails[0].payload.textContent || '', /10 % de réduction sur le traiteur/);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE, h);
    /* enregistrement au back-office : l'offre reste */
    assert.equal((await call('/api/admin/devis/' + dv.id, { method: 'PUT', body: { ...dv, offreTraiteur: undefined } })).status, 200);
    assert.equal((await call('/api/admin/devis/' + dv.id)).j.offreTraiteur?.pct, 10);

    /* la page du devis montre aussi le pavé (Jean-Luc 2026-12-18 : D-2026-0122, il ne le voyait pas) */
    const pg = await call('/devis/' + dv.token, { sans: true });
    if (process.env.MG_CAPTURE_DEVIS) fs.writeFileSync(process.env.MG_CAPTURE_DEVIS, pg.j);
    assert.match(pg.j, /class="ots-p/); assert.ok(pg.j.includes('/traiteur-salle/' + dv.token)); assert.match(pg.j, /Plus de \d+ avis|avis<\/b> de nos clients/);
    /* ancien devis de lieu (fait avant la règle, sans offre posée) : offre calculée, sur la page, au renvoi et dans le lien */
    const brut = await app.locals.store.get('devis/' + dv.id), { offreTraiteur: _o, ...sansOffre } = brut;
    await app.locals.store.set('devis/' + dv.id, { ...sansOffre, createdAt: '2026-12-15T10:00:00.000Z' });
    const pgA = await call('/devis/' + dv.token, { sans: true });
    assert.match(pgA.j, /class="ots-p/, 'ancien devis : pavé calculé');
    assert.equal((await call('/traiteur-salle/' + dv.token, { sans: true })).status, 200);
    assert.equal(OTS.duDevis({ lieux: [] }, { ...sansOffre, statut: 'accepte' }), null, 'jamais sur un devis signé');
    assert.equal(OTS.duDevis({ lieux: [] }, { ...sansOffre, separe: 'traiteur' }), null);
    assert.equal(OTS.duDevis({ lieux: [] }, { ...sansOffre, canal: 'Google Ads' }), null);
    assert.equal(OTS.duDevis({ lieux: [] }, { ...sansOffre, titre: 'Location du lieu « X » · à titre indicatif' }), null, 'pas sur le petit budget');
    await app.locals.store.set('devis/' + dv.id, brut);
    /* le lien : accueil, fenêtre ouverte et remplie, jamais indexée */
    const p = await call('/traiteur-salle/' + dv.token, { sans: true });
    assert.equal(p.status, 200);
    assert.match(p.h.get('x-robots-tag') || '', /noindex/);
    for (const re of [/data-conseil-auto/, /name="prenom"[^>]*value="Claire"/, /name="nomFamille"[^>]*value="DUPONT"/, /value="claire@client\.test"/, new RegExp(`name="date"[^>]*value="${dans3mois}"`), /name="invites"[^>]*value="60"/, /name="cp"[^>]*value="75018"/, new RegExp(`name="offre" value="${dv.token}"`), /−10 % sur votre traiteur/])
      assert.match(p.j, re);
    assert.equal((await call('/traiteur-salle/inconnu-123456', { sans: true })).status, 404);
    if (process.env.MG_CAPTURE_PAGE) fs.writeFileSync(process.env.MG_CAPTURE_PAGE, p.j);

    /* jamais de demande vide */
    const corps = { prenom: 'Claire', nomFamille: 'DUPONT', email: 'claire@client.test', tel: '0611223344', evenement: 'Anniversaire', date: dans3mois, invites: '60', cp: '75018', conseil: true, lignes: [], offre: dv.token, page: '/' };
    const vide = await call('/api/demandes', { method: 'POST', body: { ...corps, message: 'un devis' }, sans: true });
    assert.equal(vide.status, 400); assert.match(vide.j.error, /cochez au moins une case/);
    const r = await call('/api/demandes', { method: 'POST', body: { ...corps, envies: ['Antillais'] }, sans: true });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    const d = (await app.locals.store.list('demandes')).map(x => x.data).find(x => x.ref === r.j.ref);
    assert.equal(d.offreTraiteur?.pct, 10); assert.equal(d.offreTraiteur.devisLieu, dv.id);
    assert.match(d.message, /🎁 Offre traiteur −10 %/);
    assert.equal(d.devisAuto?.envoye, true, JSON.stringify(d.devisAuto));
    const d2 = (await call('/api/admin/devis/' + d.devisAuto.devisId)).j;
    const vendues = d2.lignes.filter(l => l.type !== 'titre' && !l.livraison && !l.personnel);
    assert.ok(vendues.length && vendues.every(l => l.remisePct === 10 && l.puCents === Math.round(l.puBaseCents * 0.9)), JSON.stringify(d2.lignes));
    assert.ok(d2.lignes.filter(l => l.livraison).every(l => l.remisePct !== 10), 'jamais sur la livraison');
    assert.match(d2.intro, /10 % de réduction sur le traiteur/);
    const m2 = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && /devis estimatif/.test(o.payload.subject));
    assert.equal(m2.length, 1); assert.match(m2[0].payload.htmlContent, /10 % de réduction sur le traiteur sont déjà appliqués/);
    /* offre expirée : formulaire rempli, sans réduction */
    await app.locals.store.set('devis/' + dv.id, { ...(await app.locals.store.get('devis/' + dv.id)), offreTraiteur: { ...dv.offreTraiteur, jusqu: '2020-01-01' } });
    const p2 = await call('/traiteur-salle/' + dv.token, { sans: true });
    assert.match(p2.j, /data-conseil-auto/); assert.ok(!/name="offre"/.test(p2.j));
  } finally { srv.close(); }
});
