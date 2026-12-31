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

test('le lieu déjà sur le devis n’est jamais « introuvable » ; matériel, 2e salle et autre lieu le restent', () => {
  const BM = require('../server/boite-mail');
  const nd = { slug: 'nd', nom: 'La Péniche Notre-Dame de Paris' }, bercy = { slug: 'bercy', nom: 'Péniche Croisière de Bercy' };
  const champs = { slug: 'champs', nom: 'L’Appartement des Champs-Élysées et sa terrasse', autresNoms: "L'Appart Terrasse des Champs" }, tito = { slug: 'tito', nom: 'Le Loft de Tito' };
  const trouver = n => BM.trouverLieu([nd, bercy, champs, tito], n);
  const f = (l, ...acceptes) => DS.sansLeLieu(l, { acceptes, trouver });
  /* phrases réelles des demandes restées en brouillon */
  assert.deepEqual(f(['location du lieu (La Péniche de Notre Dame de Paris)'], nd), []);
  assert.deepEqual(f(['location du lieu (La Péniche Croisière de Bercy)'], bercy), []);
  assert.deepEqual(f(["location de salle (L'Appart Terrasse des Champs)"], tito, champs), []);
  assert.deepEqual(f(["mise à disposition d'un espace / salle de séminaire"], tito, champs), []);
  assert.deepEqual(f(['lieu de réception (château ou salle de réception)'], nd), []);
  /* toujours signalés */
  assert.deepEqual(f(['location du lieu (La Péniche Croisière de Bercy)'], nd), ['location du lieu (La Péniche Croisière de Bercy)'], 'un autre de nos lieux');
  const congres = ['location de la salle de conférence pour 120 personnes', "location de la salle d'exposition pour les stands partenaires", 'micros', 'wifi'];
  assert.deepEqual(f(congres, bercy), congres.slice(1), 'la 2e salle et le matériel');
  for (const x of ['location de salle avec sonorisation', 'location de sonorisation pour la salle', 'espace photobooth', 'nappes pour la salle', 'appareil à raclette', "location d'un espace photobooth"]) assert.deepEqual(f([x], nd), [x]);
  assert.deepEqual(f(['location du lieu']), ['location du lieu'], 'aucun lieu sur le devis');
});

test('Boîte mail : 1001 Salles lieu + traiteur → 2 devis séparés envoyés dans un seul e-mail ; Mariages.net → 1 devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ds-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let buf = null, portail = '1001 Salles', email = 'claire@client.test', phrase = 'Faites-moi aussi une proposition pour le traiteur.', lieuLu = 'Loft de Tito', introuvables = ['location du lieu (Le Loft de Tito)'], promptVu = '';
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Loft de Tito + cocktail', portail, aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email, tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 40 }, lieu: lieuLu, prestations: 'Faites-moi aussi une proposition pour le traiteur : un cocktail dînatoire' });
    promptVu = p;
    return JSON.stringify({ articles: [{ slug: buf.slug, qte: 40, demande: 'buffet' }], introuvables });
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
    const item = { MessageId: `<${id}@portail.test>`, From: { Name: portail, Address: 'noreply@' + portail.replace(/\W/g, '').toLowerCase() + '.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour Loft de Tito ' + id, RawTextBody: `Nouvelle demande via ${portail}\nLieu : Loft de Tito\nClient : Claire Dupont, ${email}\nAnniversaire, 40 personnes\n${phrase}`, Attachments: [] };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200);
    for (let i = 0; i < 100; i++) {
      const L = (await call('/api/admin/boite?seg=tous')).j, x = (L.liste || []).find(t => (t.sujet || '').endsWith(id));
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
    assert.match(promptVu, /« Le Loft de Tito » est DÉJÀ sur le devis/);
    const d1 = (await call('/api/admin/devis/' + r.devisId)).j, d2 = (await call('/api/admin/devis/' + r.devis2Id)).j;
    assert.deepEqual(d1.lignes.filter(l => l.type !== 'titre').map(l => l.produit || l.fraisType), ['lieu-' + tito.slug, 'nettoyage', 'regisseur'], 'devis 1 = le lieu, son nettoyage et son régisseur');
    assert.ok(!d2.lignes.some(l => l.fraisLieu), 'pas dans le devis traiteur');
    assert.ok(d2.lignes.some(l => l.produit === buf.slug), 'devis 2 = le traiteur');
    assert.ok(!d2.lignes.some(l => /^lieu-/.test(l.produit || '')), 'pas de lieu dans le devis traiteur');
    assert.ok(!d2.lignes.some(l => l.livraison), 'pas de livraison dans nos lieux');
    assert.equal(d1.titre, 'Location du lieu « Le Loft de Tito »');
    assert.equal(d2.titre, 'Proposition traiteur');
    assert.equal(d1.demandeId, d2.demandeId, 'même opportunité');
    assert.equal(d1.statut, 'envoye'); assert.equal(d2.statut, 'envoye');
    assert.equal(d1.tl, 'L'); assert.equal(d2.tl, 'L', 'demande 1001 Salles : toujours L (Jean-Luc 2026-12-16)');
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

    /* un vrai manque (matériel) garde toujours les devis en brouillon, sans citer le lieu */
    introuvables = ['location du lieu (Loft de Tito)', 'appareil à raclette']; email = 'lea@client.test';
    const tR = await recevoir('a2', cle);
    assert.equal(tR.ia.devis.envoye, false);
    assert.deepEqual(tR.ia.devis.raisons, ['demandé par le client mais introuvable dans notre catalogue : « appareil à raclette »']);
    introuvables = [];

    /* reprise des brouillons bloqués à tort (Jean-Luc 2026-12-22) : les 2 devis tels quels, un e-mail au vrai client, jamais deux fois */
    const S = app.locals.store, dR = await S.get('demandes/' + tR.ia.devis.demandeId);
    const auClient = async () => (await S.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(x => x.email === 'lea@client.test'));
    assert.equal(await app.locals.envoyerBrouillonsLieu([]), null);
    assert.equal((await auClient()).length, 0);
    const rep = await app.locals.envoyerBrouillonsLieu([dR.ref]);
    assert.equal(rep[dR.ref].envoye, true, JSON.stringify(rep));
    const mR = await auClient(); assert.equal(mR.length, 1); assert.match(mR[0].payload.subject, /^Vos 2 devis/); assert.match(mR[0].payload.htmlContent, /deux devis : la location du lieu/);
    for (const k of ['devisId', 'devis2Id']) assert.equal((await S.get('devis/' + tR.ia.devis[k])).statut, 'envoye');
    assert.equal((await S.get('demandes/' + dR.id)).devisAuto.envoye, true); assert.equal((await S.get('tickets/' + tR.id)).suspens, false);
    assert.equal(await app.locals.envoyerBrouillonsLieu([dR.ref]), null, 'jamais deux fois');
    /* déjà envoyé (équipe ou IA) : sauté */
    const d1ref = (await S.get('demandes/' + d1.demandeId)).ref, nbR = (await S.list('_outbox')).length;
    assert.ok((await app.locals.envoyerBrouillonsLieu([d1ref]))[d1ref].saute); assert.equal((await S.list('_outbox')).length, nbR);

    /* autre portail (Mariages.net) : un seul devis lieu + traiteur, comme avant */
    portail = 'Mariages.net'; email = 'paul@client.test';
    const t2 = await recevoir('b2', cle);
    assert.ok(!t2.ia.devis.separes && !t2.ia.devis.devis2Id, JSON.stringify(t2.ia.devis));
    const d3 = (await call('/api/admin/devis/' + t2.ia.devis.devisId)).j;
    assert.equal(d3.tl, 'TL');

    /* ABC Salles, « une salle pour un cocktail » sans demander de traiteur : devis du LIEU seul (Jean-Luc 2026-12-17 : plus de devis traiteur
       indicatif, remplacé par le pavé « Besoin d'un traiteur ? −10 % » de l'e-mail) ; pastille L */
    portail = 'ABC Salles'; email = 'mael@client.test'; phrase = 'Nous cherchons une salle pour organiser un cocktail dansant.';
    const t3 = await recevoir('c3', cle);
    assert.ok(!t3.ia.devis.separes && !t3.ia.devis.devis2Id, JSON.stringify(t3.ia.devis));
    const d4 = (await call('/api/admin/devis/' + t3.ia.devis.devisId)).j;
    assert.deepEqual(d4.lignes.filter(l => l.type !== 'titre' && !l.note && !l.fraisLieu).map(l => l.produit), ['lieu-' + tito.slug], 'le lieu seul');
    assert.equal(d4.tl, 'L'); assert.equal(d4.offreTraiteur?.pct, 10);
    const dm = (await call('/api/admin/demandes/' + d4.demandeId)).j;
    assert.equal(dm.tl, 'L');
    assert.ok(!(await app.locals.store.list('devis')).some(x => x.data?.demandeId === d4.demandeId && x.data.id !== d4.id), 'aucun devis traiteur');

    /* ABC Salles sans lieu reconnu : AUCUN devis, « Nom du lieu introuvable » sur la demande */
    lieuLu = 'Château inconnu';
    const t4 = await recevoir('d4', cle);
    assert.equal(t4.ia.devis.envoye, false); assert.ok(t4.ia.devis.lieuIntrouvable && !t4.ia.devis.devisId, JSON.stringify(t4.ia.devis));
    const dm4 = (await call('/api/admin/demandes/' + t4.ia.devis.demandeId)).j;
    assert.equal(dm4.lieuIntrouvable.portail, 'ABC Salles'); assert.equal(dm4.lieuIntrouvable.nomLu, 'Château inconnu');
    assert.equal((dm4.lignes || []).length, 0, 'aucun produit traiteur inventé');
    assert.ok(!(await app.locals.store.list('devis')).some(x => x.data?.demandeId === dm4.id), 'aucun devis');
    if (process.env.MG_GARDER) await new Promise(r => setTimeout(r, +process.env.MG_GARDER));
  } finally { srv.close(); }
});

/* 1001 Salles / ABC Salles = portails de salles : traiteur seulement si le client l'écrit lui-même (Jean-Luc 2026-12-16, Mael Genevois) */
test('traiteur demandé explicitement : jamais déduit de « cocktail », « dîner », « événement dansant »', () => {
  const T = DS.traiteurExplicite;
  assert.equal(T('Demande ABC Salles #6711011. De 40 à 60 personnes debout. Date impérative (19/12/2026). Durée : 1 jour. Événement dansant, hébergement et budget non communiqués.'), false);
  assert.equal(T('Nous cherchons une salle pour organiser un cocktail de 80 personnes'), false);
  assert.equal(T('Salle pour un dîner dansant, repas assis, champagne à minuit'), false);
  assert.equal(T('Traiteur : non\nRestauration : non'), false);
  assert.equal(T('Pas besoin de traiteur, nous avons déjà le nôtre'), false);
  assert.equal(T('Trouvez aussi votre traiteur sur 1001 Traiteurs !'), false);
  assert.equal(T('Faites-moi aussi une proposition pour le traiteur.'), true);
  assert.equal(T('Pouvez-vous aussi gérer la restauration ?'), true);
});
