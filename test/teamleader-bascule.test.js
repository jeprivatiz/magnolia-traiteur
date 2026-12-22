'use strict';
/* « Déjà traité dans Teamleader » et outil de bascule (Jean-Luc, 2026-12-15) : classé sans rien envoyer, annulable */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const TL = require('../server/teamleader');

test('sélection de la bascule : e-mails ouverts et opportunités de la boîte avant la date, rien d’autre', () => {
  const avant = '2026-12-20T09:00:00.000Z';
  const tickets = [
    { id: 'a', createdAt: '2026-12-19T10:00:00Z', statut: 'nouveau' },
    { id: 'b', createdAt: '2026-12-19T10:00:00Z', statut: 'cloture' },
    { id: 'c', createdAt: '2026-12-19T10:00:00Z', statut: 'cloture', suspens: true },
    { id: 'd', createdAt: '2026-12-21T10:00:00Z', statut: 'nouveau' },
    { id: 'e', createdAt: '2026-12-19T10:00:00Z', statut: 'en_cours', archive: true },
    { id: 'f', createdAt: '2026-12-19T10:00:00Z', statut: 'nouveau', supprime: true },
  ];
  const demandes = [
    { id: 'd1', createdAt: '2026-12-19T10:00:00Z', statut: 'demande', ticketId: 'a', source: TL.SOURCE_BOITE },
    { id: 'd2', createdAt: '2026-12-19T10:00:00Z', statut: 'demande' }, /* demande du site : jamais dans Teamleader */
    { id: 'd3', createdAt: '2026-12-19T10:00:00Z', statut: 'demande', ticketId: 'x', priseEnCharge: true }, /* prise par un commercial */
    { id: 'd4', createdAt: '2026-12-21T10:00:00Z', statut: 'demande', ticketId: 'd' },
  ];
  const s = TL.selectionBascule(tickets, demandes, [], avant);
  assert.deepEqual(s.tickets.map(t => t.id), ['a', 'c']);
  assert.deepEqual(s.demandes.map(d => d.id), ['d1']);
});

test('déjà traité dans Teamleader : un e-mail, son opportunité, annulation, puis bascule et annulation du lot', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let lieu = null;
  const d3 = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) {
      if (/Nouvelle demande/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande de lieu', portail: '1001 Salles', aRepondre: true, client: { prenom: 'Emilie', nom: 'Bourgeois', email: 'emilie@client.test' }, evenement: { type: 'Anniversaire', date: d3, invites: 30 }, lieu: lieu.nom, prestations: '' });
      return JSON.stringify({ categorie: 'question', resume: 'Question', aRepondre: true, client: { prenom: 'Paul', nom: 'Durand', email: 'paul@client.test' } });
    }
    return JSON.stringify({ articles: [] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const attendre = async () => { for (let i = 0; i < 200; i++) { const l = (await call('/api/admin/boite?seg=tous')).j.liste || []; if (l.length && !l.some(t => t.enCours)) return l; await new Promise(r => setTimeout(r, 50)); } throw new Error('analyse trop longue'); };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    /* pas une péniche : à 30 personnes elle recevrait aussi les petites péniches en complément (test/peniches-complement.test.js) */
    lieu = c.lieux.find(l => l.statut !== 'masque' && l.capacite >= 30 && !require('../server/peniches-complement').estPeniche(l));
    const lv = (await call('/api/admin/lieux/' + lieu.slug)).j;
    await call('/api/admin/lieux/' + lieu.slug, { method: 'PUT', body: { ...lv, prixTexte: '1 200 €', capacite: Math.max(30, lv.capacite || 0), statut: 'visible' } });
    /* période parallèle : réponse auto IA coupée → l'IA ne laisse qu'un brouillon */
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false } });
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [
      { MessageId: '<n1@1001>', From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande 1001 Salles', RawTextBody: 'Nouvelle demande de Emilie Bourgeois pour un anniversaire' },
      { MessageId: '<q1@client>', From: { Name: 'Paul Durand', Address: 'paul@client.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Allergènes', RawTextBody: 'Avez-vous des plats sans arachides ?' },
    ] } });
    const L = await attendre();
    const t1 = L.find(t => /Nouvelle demande/.test(t.sujet)), t2 = L.find(t => t.sujet === 'Allergènes');
    const tk1 = (await call('/api/admin/boite/' + t1.id)).j;
    assert.ok(tk1.demandeId, 'opportunité créée');
    const devis0 = (await call('/api/admin/devis')).j.filter(v => v.demandeId === tk1.demandeId);
    assert.equal(devis0.length, 1); assert.equal(devis0[0].statut, 'brouillon');

    /* 1) un e-mail : clôturé, son opportunité classée, le brouillon aux Supprimés, rien envoyé */
    const r1 = (await call('/api/admin/teamleader/classer', { method: 'POST', body: { tickets: [t1.id] } })).j;
    assert.deepEqual([r1.tickets, r1.demandes], [1, 1]);
    let tk = (await call('/api/admin/boite/' + t1.id)).j;
    assert.equal(tk.statut, 'cloture'); assert.equal(tk.suspens, false); assert.ok(tk.teamleader);
    assert.match(tk.messages.at(-1).texte, /déjà traité dans Teamleader/);
    let dem = (await call('/api/admin/demandes/' + tk1.demandeId)).j;
    assert.equal(dem.classee, true);
    assert.equal((await call('/api/admin/devis')).j.filter(v => v.demandeId === tk1.demandeId).length, 0, 'brouillon retiré');
    assert.ok(!(await call('/api/admin/boite?seg=actifs')).j.liste.some(t => t.id === t1.id), 'plus dans les e-mails ouverts');

    /* 2) annuler depuis l'opportunité : tout revient */
    const r2 = (await call('/api/admin/teamleader/annuler', { method: 'POST', body: { demandes: [tk1.demandeId] } })).j;
    assert.deepEqual([r2.tickets, r2.demandes], [1, 1]);
    tk = (await call('/api/admin/boite/' + t1.id)).j;
    assert.equal(tk.statut, tk1.statut); assert.equal(tk.suspens, tk1.suspens); assert.ok(!tk.teamleader);
    dem = (await call('/api/admin/demandes/' + tk1.demandeId)).j;
    assert.equal(dem.classee, false); assert.ok(!dem.teamleader);
    assert.equal((await call('/api/admin/devis')).j.filter(v => v.demandeId === tk1.demandeId).length, 1, 'brouillon restauré');

    /* 3) bascule : aperçu, classement, plus rien, annulation du lot */
    const av = new Date(Date.now() + 1000).toISOString();
    const ap = (await call('/api/admin/teamleader/bascule?avant=' + encodeURIComponent(av))).j;
    /* l'e-mail de la demande est déjà archivé tout seul (il est dans Nouvelles opportunités, Jean-Luc 2026-12-17) : seul « Allergènes » reste à classer */
    assert.equal(ap.tickets, 1); assert.equal(ap.demandes, 1);
    assert.equal((await call('/api/admin/teamleader/bascule', { method: 'POST', body: { avant: new Date(Date.now() + 3600e3).toISOString() } })).status, 400, 'pas de date dans le futur');
    const b = (await call('/api/admin/teamleader/bascule', { method: 'POST', body: { avant: av } })).j;
    assert.deepEqual([b.tickets, b.demandes], [2, 1], 'son e-mail archivé suit l’opportunité classée');
    assert.equal((await call('/api/admin/teamleader/bascule?avant=' + encodeURIComponent(av))).j.tickets, 0);
    assert.equal((await call('/api/admin/boite/' + t2.id)).j.statut, 'cloture');
    const re = (await call('/api/admin/regles-envoi')).j;
    assert.equal(re.bascule.lots[0].tickets, 2);
    const x = (await call(`/api/admin/teamleader/bascule/${b.lot}/annuler`, { method: 'POST', body: {} })).j;
    assert.deepEqual([x.tickets, x.demandes], [2, 1]);
    assert.notEqual((await call('/api/admin/boite/' + t2.id)).j.statut, 'cloture');
    assert.equal((await call(`/api/admin/teamleader/bascule/${b.lot}/annuler`, { method: 'POST', body: {} })).status, 409);
  } finally { srv.close(); }
});
