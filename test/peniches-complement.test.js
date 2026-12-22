'use strict';
/* Petites péniches en complément (Jean-Luc, 2026-12-22) : demande de péniche pour moins de 50 personnes → devis de la péniche de Nicolas en plus
   (si elle n'est pas déjà demandée), et celui de la Petite Péniche de Sèvres pour moins de 35. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../server/peniches-complement'), RDA = require('../server/relances-devis-auto');
const NIC = 'la-peniche-de-nicolas', SEV = 'la-petite-peniche-de-sevres';

test('choix des péniches en complément', () => {
  const nic = { slug: NIC, nom: 'Le Loft flottant de Nicolas', type: 'Péniche à quai', capacite: 50, prixTexte: '1 490 € TTC' }, sev = { slug: SEV, nom: 'La Petite Péniche de Sèvres', type: 'Péniche à quai', capacite: 35, prixTexte: '1 529 € TTC' };
  const abysse = { slug: 'abysse', nom: 'Péniche Abysse', type: 'Péniche à quai' }, loft = { slug: 'loft', nom: 'Le Loft de Tito', type: 'Loft' }, L = [sev, nic, abysse, loft];
  const c = (d, n, X = L) => P.choisir(X, d, n).map(l => l.slug);
  assert.deepEqual(c([abysse], 50), []); assert.deepEqual(c([abysse], 49), [NIC]); assert.deepEqual(c([abysse], 35), [NIC]); assert.deepEqual(c([abysse], 34), [NIC, SEV]);
  assert.deepEqual(c([nic], 34), [SEV]); assert.deepEqual(c([nic], 45), []); assert.deepEqual(c([sev], 30), [NIC]);
  assert.deepEqual(c([loft], 30), [], 'seulement pour une demande de péniche'); assert.deepEqual(c([abysse], 0), [], 'nombre inconnu');
  assert.deepEqual(c([abysse], 30, [{ ...nic, statut: 'masque' }, { ...sev, prixTexte: 'Sur devis' }]), []);
  for (const m of ['Je cherche une péniche pour 30', 'location péniche', 'Nous voudrions privatiser une petite péniche avec traiteur']) assert.ok(P.veutPeniche(m), m);
  for (const m of ['Je voudrais un buffet livré sur une péniche', 'Nous avons déjà réservé une péniche, nous cherchons un traiteur', 'je cherche un lieu mais pas de péniche', 'une salle']) assert.ok(!P.veutPeniche(m), m);
  assert.ok(P.sansNom('une péniche') && P.sansNom('Péniche à Paris') && !P.sansNom('Péniche Abysse'));
  assert.match(RDA.examiner({ statut: 'envoye', complementaire: true }).raison, /complément/);
});

test('boîte mail et site : devis en complément dans le même e-mail', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pcomp-'));
  const { createApp } = require('../server/index');
  const date = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  let M = {}, tache = null;
  const iaAsk = async p => /Tu tries la boîte mail/.test(p) ? JSON.stringify({ categorie: 'devis', resume: 'Demande', portail: M.portail ?? '1001 Salles', aRepondre: true, client: { prenom: 'Zoé', nom: 'Essai', email: 'zoe@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date, invites: M.invites }, lieu: M.lieu, prestations: M.prestations || '', budget: M.budget || '' }) : JSON.stringify({ articles: M.articles || [], introuvables: M.introuvables || [] });
  const app = await createApp({ surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const S = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '', n = 0;
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  const envois = async (kind, a) => (await S.list('_outbox')).map(x => x.data).filter(o => o.kind === kind && !o.equipe && (kind === 'sms' ? /0?611223344|33611223344/.test(o.payload.recipient) : (o.payload.to || []).some(t => t.email === a))).sort((x, y) => String(x.at).localeCompare(String(y.at)));
  const slugs = v => v.lignes.map(l => /^lieu-(.+)/.exec(l.produit || '')?.[1]).filter(Boolean);
  const devisDe = async id => (await S.list('devis')).map(x => x.data).filter(d => d.demandeId === id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* prix comme en ligne */
    for (const [slug, prixTexte] of [[SEV, 'À partir de 1 529 € TTC'], ['peniche-abysse', 'À partir de 2 388 € TTC'], ['peniche-croisiere-de-bercy', 'À partir de 5 748 € TTC']]) { const v = (await call('/api/admin/lieux/' + slug)).j; assert.equal((await call('/api/admin/lieux/' + slug, { method: 'PUT', body: { ...v, prixTexte } })).status, 200, slug); }
    const abysse = (await S.get('lieux/peniche-abysse')).nom, cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/admin/boite/reglages', { method: 'POST', body: { essai: false, auto: true } });
    const recevoir = async m => {
      M = m; const id = 'pc' + ++n, avant = (await envois('email', 'zoe@client.test')).length, avantS = (await envois('sms')).length;
      await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: `<${id}@1001salles.com>`, From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'x@gmail.com' }], Subject: 'Nouvelle demande ' + id, RawTextBody: `Demande ${id} : ${m.lieu}\n${m.texte || ''}\nzoe@client.test`, Attachments: [] }] } });
      let t; for (let i = 0; i < 100; i++) { t = (await S.list('tickets')).map(x => x.data).find(x => x?.sujet === 'Nouvelle demande ' + id); if (t && !t.enCours && t.ia?.devis) break; await new Promise(r => setTimeout(r, 50)); }
      return { t, r: t.ia.devis, dv: await devisDe(t.demandeId), mails: (await envois('email', 'zoe@client.test')).slice(avant), sms: (await envois('sms')).slice(avantS) };
    };

    /* 1) 30 personnes, Péniche Abysse → + Nicolas + Sèvres */
    let x = await recevoir({ lieu: abysse, invites: 30 });
    assert.equal(x.r.envoye, true, JSON.stringify(x.r));
    assert.deepEqual(x.dv.map(slugs), [['peniche-abysse'], [NIC], [SEV]], 'le devis demandé reste le devis principal');
    assert.ok(x.dv.every(d => d.statut === 'envoye')); assert.deepEqual(x.dv.map(d => !!d.complementaire), [false, true, true]);
    assert.deepEqual(x.dv.slice(1).map(d => d.lignes.find(l => l.produit).puCents), [149000, 152900]);
    assert.equal(x.r.ttcCents, 238800, 'montant = la péniche demandée');
    assert.equal(x.mails.length, 1, 'un seul e-mail'); assert.equal(x.sms.length, 1, 'un seul SMS');
    const h = x.mails[0].payload.htmlContent;
    assert.match(h, /En complément, .*deux petites péniches.*Loft flottant de Nicolas.*Petite Péniche de Sèvres/s);
    for (const d of x.dv) assert.ok(h.includes('/devis/' + d.token), d.titre);
    for (const s of [NIC, SEV]) assert.ok(!h.includes('/lieux/' + s + '"'), 'pas deux fois : ni en lieu similaire');
    assert.match(x.sms[0].payload.content, /2 petites péniches/); assert.ok(x.sms[0].payload.content.includes(x.dv[0].token));
    if (process.env.MG_CAPTURE) { fs.writeFileSync(process.env.MG_CAPTURE + '-mail.html', h); fs.writeFileSync(process.env.MG_CAPTURE + '-devis.html', (await call('/devis/' + x.dv[1].token)).j); }
    assert.deepEqual((await call('/api/admin/demandes')).j.find?.(d => d.id === x.t.demandeId)?.lieuxChoisis ?? [abysse], [abysse], 'lieu choisi = la péniche demandée');
    /* tableau de bord : le montant en attente ne compte pas les compléments */
    assert.equal((await call('/api/admin/stats')).j.devisEnAttenteCents, 238800);
    /* enregistrer le devis au back-office garde le lien ; refuser un complément ne ferme pas l'opportunité ; signer l'autre la passe en accord */
    assert.equal((await call('/api/admin/devis/' + x.dv[1].id, { method: 'PUT', body: { ...x.dv[1], complementaire: undefined } })).status, 200);
    assert.equal((await S.get('devis/' + x.dv[1].id)).complementaire, true);
    assert.equal((await call(`/api/devis/${x.dv[1].token}/refuser`, { method: 'POST', body: {} })).status, 200);
    assert.equal((await S.get('demandes/' + x.t.demandeId)).statut, 'devis_envoye');
    assert.equal((await call(`/api/devis/${x.dv[2].token}/accepter`, { method: 'POST', body: { nom: 'Zoé Essai' } })).status, 200);
    assert.equal((await S.get('demandes/' + x.t.demandeId)).statut, 'accord');

    /* 2) 45 personnes → Nicolas seulement ; 60 → rien ; loft → rien */
    x = await recevoir({ lieu: abysse, invites: 45 }); assert.deepEqual(x.dv.map(slugs), [['peniche-abysse'], [NIC]]); assert.equal(x.mails.length, 1);
    x = await recevoir({ lieu: abysse, invites: 60 }); assert.deepEqual(x.dv.map(slugs), [['peniche-abysse']]);
    x = await recevoir({ lieu: 'Le Loft de Tito', invites: 30 }); assert.equal(x.dv.length, 1);
    /* 3) Nicolas demandé, 30 personnes → Sèvres ; 45 → rien */
    x = await recevoir({ lieu: 'Le Loft flottant de Nicolas', invites: 30 }); assert.deepEqual(x.dv.map(slugs), [[NIC], [SEV]]);
    x = await recevoir({ lieu: 'Le Loft flottant de Nicolas', invites: 45 }); assert.deepEqual(x.dv.map(slugs), [[NIC]]);
    /* 4) lieux remplacés : Champs → Nicolas (jamais deux fois) ; Boréas → Bercy + Nicolas */
    x = await recevoir({ lieu: 'La Petite Péniche en Bas des Champs', invites: 45 }); assert.deepEqual(x.dv.map(slugs), [[NIC]]);
    x = await recevoir({ lieu: 'Le Boreas', invites: 45 }); assert.deepEqual(x.dv.map(slugs), [['peniche-croisiere-de-bercy'], [NIC]]);
    /* 5) petit budget : e-mail inchangé, 2 devis indicatifs, pas de complément */
    x = await recevoir({ lieu: abysse, invites: 30, budget: 600 }); assert.equal(x.dv.length, 2); assert.ok(x.dv.every(d => d.premierPrix && !d.complementaire));
    /* 6) e-mail direct : « une péniche » sans nom → Nicolas + Sèvres */
    x = await recevoir({ portail: '', lieu: 'une péniche', invites: 30 }); assert.deepEqual(x.dv.map(slugs), [[NIC], [SEV]], JSON.stringify(x.r));
    /* 7) devis demandé bloqué (réponse automatique coupée) : compléments prêts aussi, puis tout part ensemble en un clic */
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false } });
    x = await recevoir({ lieu: abysse, invites: 30 }); assert.equal(x.r.envoye, false); assert.equal(x.mails.length, 0); assert.ok(x.dv.length === 3 && x.dv.every(d => d.statut === 'brouillon'));
    const av = (await envois('email', 'zoe@client.test')).length, e = await call(`/api/admin/boite-non-recus/${x.t.id}/envoyer`, { method: 'POST', body: {} });
    assert.equal(e.status, 200, JSON.stringify(e.j)); assert.equal((await envois('email', 'zoe@client.test')).length, av + 1);
    assert.ok((await devisDe(x.t.demandeId)).every(d => d.statut === 'envoye'));

    /* 8) site */
    const site = async (corps, m = {}) => { M = m; tache = null; const email = `s${++n}@client.test`;
      const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'Léa', nomFamille: 'Site', email, tel: '0611223344', evenement: 'Anniversaire', date, cp: '75012', ville: 'Paris', page: '/', message: '', lignes: [], ...corps } });
      assert.equal(r.status, 200, JSON.stringify(r.j)); await tache; const d = (await S.list('demandes')).map(y => y.data).find(y => y.ref === r.j.ref);
      return { d, dv: await devisDe(d.id), mails: (await envois('email', email)).filter(o => /devis/i.test(o.payload.subject)) }; };
    x = await site({ invites: 30, lignes: [{ slug: 'lieu-peniche-abysse', titre: abysse, qte: 1, lieu: true }] });
    assert.deepEqual(x.dv.map(slugs), [['peniche-abysse'], [NIC], [SEV]], JSON.stringify(x.d.devisAuto)); assert.equal(x.mails.length, 1);
    x = await site({ invites: 45, lignes: [{ slug: 'lieu-boreas', titre: 'Boreas', qte: 1, lieu: true }] });
    assert.deepEqual(x.dv.map(slugs), [['peniche-croisiere-de-bercy'], [NIC]], JSON.stringify(x.d.devisAuto)); assert.equal(x.mails.length, 1);
    x = await site({ conseil: true, invites: 30, message: 'Je cherche une péniche pour mon anniversaire' }, { introuvables: ['péniche'] });
    assert.deepEqual(x.dv.map(slugs), [[NIC], [SEV]], JSON.stringify(x.d.devisAuto)); assert.doesNotMatch(x.mails[0].payload.htmlContent, /nous revenons vers vous/);
    x = await site({ conseil: true, invites: 30, message: 'Un buffet livré sur une péniche, nous avons déjà le lieu' });
    assert.ok(!x.dv.some(d => slugs(d).length), 'il a déjà sa péniche');
  } finally { srv.close(); }
});
