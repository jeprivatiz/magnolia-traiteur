'use strict';
/* 1001 Salles / ABC Salles : lieu + traiteur demandés → DEUX devis (le lieu seul, le traiteur seul) dans un seul e-mail (Jean-Luc, 2026-12-15) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DS = require('../server/devis-separes');
const MS = require('../public/js/devis-sections.js');

test('outils : portails concernés, découpage des lignes', () => {
  assert.ok(DS.portailLieu('1001 salles') && DS.portailLieu('ABC Salles'));
  assert.ok(!DS.portailLieu('1001 Traiteurs') && !DS.portailLieu('Mariages.net') && !DS.portailLieu(''));
  const cat = { buf: { rubrique: 'cocktails-buffets' }, pers: { rubrique: 'personnel' } }, tr = s => cat[s];
  const lignes = [{ type: 'titre', designation: 'Lieu de réception' }, { produit: 'lieu-tito', designation: 'Privatisation · Le Loft de Tito', puCents: 264000 }, { produit: 'buf', designation: 'Buffet', puCents: 3000 }, { produit: 'pers', personnel: true, designation: 'Serveur', puCents: 4188 }];
  const c = DS.couper(lignes, tr);
  assert.deepEqual(c.lieu.filter(l => l.type !== 'titre').map(l => l.produit), ['lieu-tito']);
  assert.deepEqual(c.traiteur.filter(l => l.type !== 'titre').map(l => l.produit), ['buf', 'pers']);
  assert.ok(DS.aSeparer({ portail: '1001 salles', lieu: { nom: 'Le Loft de Tito' }, lignes, trouver: tr }));
  assert.equal(DS.aSeparer({ portail: '1001 salles', lieu: { nom: 'Le Loft de Tito' }, lignes: lignes.slice(0, 2), trouver: tr }), null, 'lieu seul : un devis');
  assert.equal(DS.aSeparer({ portail: 'Mariages.net', lieu: { nom: 'Le Loft de Tito' }, lignes, trouver: tr }), null, 'autre portail : un devis');
  /* pastilles : le devis traiteur reste T même si l'événement a lieu dans notre lieu */
  assert.equal(MS.typeDevis({ lignes: c.traiteur, evenement: { lieu: 'Le Loft de Tito' }, separe: 'traiteur' }, tr, [{ nom: 'Le Loft de Tito' }]), 'T');
  assert.equal(MS.typeDevis({ lignes: c.lieu, evenement: { lieu: 'Le Loft de Tito' }, separe: 'lieu' }, tr, [{ nom: 'Le Loft de Tito' }]), 'L');
});

test('Boîte mail : 1001 Salles lieu + traiteur → 2 devis séparés envoyés dans un seul e-mail ; Mariages.net → 1 devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ds-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let buf = null, portail = '1001 Salles', email = 'claire@client.test';
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Loft de Tito + cocktail', portail, aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email, tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 40 }, lieu: 'Loft de Tito', prestations: 'Faites-moi aussi une proposition pour le traiteur : un cocktail dînatoire' });
    return JSON.stringify({ articles: [{ slug: buf.slug, qte: 40 }] });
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
  const recevoir = async (id, cle) => {
    const item = { MessageId: `<${id}@portail.test>`, From: { Name: portail, Address: 'noreply@' + portail.replace(/\W/g, '').toLowerCase() + '.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour Loft de Tito ' + id, RawTextBody: `Nouvelle demande via ${portail}\nLieu : Loft de Tito\nClient : Claire Dupont, ${email}\nAnniversaire, 40 personnes\nFaites-moi aussi une proposition pour le traiteur.`, Attachments: [] };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200);
    for (let i = 0; i < 100; i++) {
      const L = (await call('/api/admin/boite')).j, x = (L.liste || []).find(t => (t.sujet || '').endsWith(id));
      const t = x && (await call('/api/admin/boite/' + x.id)).j;
      if (t && !t.enCours && t.ia?.devis) return t;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error('ticket non traité');
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    buf = c.produits.find(p => p.rubrique === 'cocktails-buffets' && p.prixCents > 0 && p.statut !== 'masque' && !(p.coutCents > p.prixCents));
    const tito = c.lieux.find(l => /tito/i.test(l.slug));
    const tv = (await call('/api/admin/lieux/' + tito.slug)).j;
    assert.equal((await call('/api/admin/lieux/' + tito.slug, { method: 'PUT', body: { ...tv, prixTexte: 'À partir de 2 640 € TTC', capacite: 80, statut: 'visible' } })).status, 200);
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();

    const t = await recevoir('a1', cle);
    const r = t.ia.devis;
    assert.equal(r.envoye, true, JSON.stringify(r));
    assert.equal(r.separes, true);
    const d1 = (await call('/api/admin/devis/' + r.devisId)).j, d2 = (await call('/api/admin/devis/' + r.devis2Id)).j;
    assert.deepEqual(d1.lignes.filter(l => l.type !== 'titre').map(l => l.produit), ['lieu-' + tito.slug], 'devis 1 = le lieu seul');
    assert.ok(d2.lignes.some(l => l.produit === buf.slug), 'devis 2 = le traiteur');
    assert.ok(!d2.lignes.some(l => /^lieu-/.test(l.produit || '')), 'pas de lieu dans le devis traiteur');
    assert.ok(!d2.lignes.some(l => l.livraison), 'pas de livraison dans nos lieux');
    assert.equal(d1.titre, 'Location du lieu « Le Loft de Tito »');
    assert.equal(d2.titre, 'Proposition traiteur');
    assert.equal(d1.demandeId, d2.demandeId, 'même opportunité');
    assert.equal(d1.statut, 'envoye'); assert.equal(d2.statut, 'envoye');
    assert.equal(d1.tl, 'L'); assert.equal(d2.tl, 'T');
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && /\[ESSAI/.test(o.payload.subject) && /Vos 2 devis/.test(o.payload.subject));
    assert.equal(mails.length, 1, 'un seul e-mail pour les deux devis');
    const h = mails[0].payload.htmlContent;
    assert.ok(h.includes(d1.token) && h.includes(d2.token));
    assert.match(h, /Location du lieu « Le Loft de Tito »/); assert.match(h, /Proposition traiteur/);
    assert.match(h, /deux devis : la location du lieu .* et notre proposition traiteur/);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE + '-mail.html', h);
    /* page client du devis traiteur : pas la carte du lieu */
    const page2 = await (await fetch(base + '/devis/' + d2.token)).text();
    assert.doesNotMatch(page2, /dl-lieu/);
    assert.match(page2, /Proposition traiteur/);
    if (process.env.MG_CAPTURE) { fs.writeFileSync(process.env.MG_CAPTURE + '-d1.html', await (await fetch(base + '/devis/' + d1.token)).text()); fs.writeFileSync(process.env.MG_CAPTURE + '-d2.html', page2); fs.writeFileSync(process.env.MG_CAPTURE + '-base.txt', base); }

    /* autre portail (Mariages.net) : un seul devis lieu + traiteur, comme avant */
    portail = 'Mariages.net'; email = 'paul@client.test';
    const t2 = await recevoir('b2', cle);
    assert.ok(!t2.ia.devis.separes && !t2.ia.devis.devis2Id, JSON.stringify(t2.ia.devis));
    const d3 = (await call('/api/admin/devis/' + t2.ia.devis.devisId)).j;
    assert.equal(d3.tl, 'TL');
    if (process.env.MG_GARDER) await new Promise(r => setTimeout(r, +process.env.MG_GARDER));
  } finally { srv.close(); }
});
