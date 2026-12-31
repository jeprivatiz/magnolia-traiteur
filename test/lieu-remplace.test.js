'use strict';
/* Lieu fermé → lieu de remplacement (Jean-Luc, 2026-12-15) : une demande pour l'Appartement des Champs-Élysées (plus en partenariat,
   en travaux) reçoit tout de suite un devis pour le Loft de Tito, avec le texte prévu, par le site comme par la Boîte mail partagée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const LR = require('../server/lieu-remplace');

test('outils : règle, prix TTC, texte', () => {
  const L = [{ slug: 'champs', nom: 'L’Appartement des Champs-Élysées et sa terrasse', remplacePar: 'tito', texteRemplacement: '' }, { slug: 'tito', nom: 'Le Loft de Tito', prixTexte: 'À partir de 2 640 € TTC', capacite: 80 }, { slug: 'masque', nom: 'Masqué', statut: 'masque' }];
  const r = LR.remplacement(L, L[0]);
  assert.equal(r.par.slug, 'tito');
  assert.equal(r.mention, 'L’Appartement des Champs-Élysées remplacé par Le Loft de Tito');
  assert.match(r.texte, /désolés.*« L’Appartement des Champs-Élysées ».*« Le Loft de Tito »/);
  assert.equal(LR.remplacement(L, L[1]), null, 'lieu sans règle');
  assert.equal(LR.remplacement(L, { ...L[0], remplacePar: 'masque' }), null, 'jamais vers un lieu masqué');
  assert.equal(LR.prixTtcCents(L[1]), 264000, 'le prix TTC affiché, pas 2 200 €');
  assert.equal(LR.prixTtcCents({ prixTexte: '1 200 €' }), 144000, 'sans précision = HT, + 20 % de TVA');
  assert.equal(LR.prixTtcCents({ prixTexte: 'À partir de 1 500 € HT' }), 180000);
  assert.equal(LR.prixHtCents({ prixTexte: '2 400 € TTC' }), 200000);
  assert.equal(LR.prixTtcCents({ prixTexte: 'Sur devis' }), null);
  assert.match(LR.message({ ...r, texte: 'Désolés.' }, { ttc: '2 640,00 €', date: 'samedi 6 mars 2027', invites: 40 }), /^Désolés\.\n\nVotre devis pour « Le Loft de Tito » le samedi 6 mars 2027 \(40 invités\) : 2 640,00 € TTC\./);
});

test('site et Boîte mail : demande pour les Champs-Élysées → devis Loft de Tito envoyé avec le texte', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-lr-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande pour l’appartement des Champs-Élysées', portail: '1001 Salles', aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email: 'claire@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 40 }, lieu: 'Appartement des Champs-Elysées', prestations: '' });
    return JSON.stringify({ articles: [] });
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
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const champs = c.lieux.find(l => /champs/i.test(l.slug)), tito = c.lieux.find(l => /tito/i.test(l.slug));
    assert.ok(champs && tito, 'les deux lieux existent');
    assert.equal(champs.remplacePar, tito.slug, 'règle posée une fois au démarrage');
    const boreas = c.lieux.find(l => l.slug === 'boreas');
    assert.equal(boreas.remplacePar, 'peniche-croisiere-de-bercy', 'Boréas → Péniche Croisière de Bercy (pas la version séminaires)');
    assert.match(boreas.texteRemplacement, /Boréas.*navigante.*mêmes capacités.*magnifique terrasse.*abordable/);
    assert.match(champs.texteRemplacement, /^Nous sommes désolés .*l’appartement terrasse des Champs-Élysées.*le Loft de Tito\. De plus, .*plus avantageux financièrement/);
    /* prix du Loft de Tito (comme en ligne) */
    const tv = (await call('/api/admin/lieux/' + tito.slug)).j;
    assert.equal((await call('/api/admin/lieux/' + tito.slug, { method: 'PUT', body: { ...tv, prixTexte: 'À partir de 2 640 € TTC', capacite: 80, statut: 'visible' } })).status, 200);

    /* 1) site : le client ajoute l'appartement des Champs-Élysées à sa sélection */
    const r1 = await call('/api/demandes', { method: 'POST', body: { prenom: 'Marc', nomFamille: 'Leroy', email: 'marc@client.test', tel: '06 98 76 54 32', evenement: 'Anniversaire', date: dans3mois, invites: 40, cp: '75008', ville: 'Paris', km: 40, lignes: [{ slug: 'lieu-' + champs.slug, qte: 1, lieu: true }] } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    assert.equal(r1.j.devisEnvoye, true, JSON.stringify(r1.j));
    const dems = (await app.locals.store.list('demandes')).map(x => x.data);
    const dem = dems.find(d => d.contact?.email === 'marc@client.test');
    assert.deepEqual([dem.lieuRemplace.de, dem.lieuRemplace.par], ['L’Appartement des Champs-Élysées', 'Le Loft de Tito']);
    assert.equal(dem.devisAuto.envoye, true);
    assert.ok(!dem.priseEnCharge, 'reste dans Nouvelles opportunités');
    const dv = (await app.locals.store.list('devis')).map(x => x.data).find(d => d.id === dem.devisAuto.devisId);
    assert.equal(dv.statut, 'envoye');
    assert.deepEqual(dv.lignes.filter(l => l.type !== 'titre').map(l => [l.produit || l.fraisType, l.puCents, l.tva]), [['lieu-' + tito.slug, 264000, 20], ['nettoyage', 12000, 20], ['regisseur', 22000, 20]], 'seulement le Loft de Tito, au prix TTC affiché, avec nettoyage et régisseur, sans livraison');
    const out = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email');
    const mail = out.find(o => o.payload.to?.[0]?.email === 'marc@client.test' && /Votre devis/.test(o.payload.subject));
    assert.ok(mail, 'e-mail du devis au client');
    assert.match(mail.payload.htmlContent, /Bonjour Marc,/);
    assert.match(mail.payload.htmlContent, /Nous sommes désolés de ne pouvoir répondre à votre demande pour l’appartement terrasse des Champs-Élysées/);
    assert.match(mail.payload.htmlContent, /Loft de Tito/);
    assert.doesNotMatch(mail.payload.htmlContent, />IA</, 'signé par l’équipe, jamais « IA »');
    fs.writeFileSync(path.join(dir, 'mail-site.html'), mail.payload.htmlContent);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE + '-site.html', mail.payload.htmlContent);
    assert.ok(!out.some(o => o.payload.to?.[0]?.email === 'marc@client.test' && /est bien reçue/.test(o.payload.subject)), 'pas d’accusé en plus du devis');

    /* 2) Boîte mail : 1001 Salles demande « Appartement des Champs-Elysées » → devis Loft de Tito (mode essai : à l'adresse d'essai) */
    const reg = (await call('/api/admin/boite/reglages')).j, cle = reg.url.split('/').pop();
    const item = { MessageId: '<champs@1001salles.com>', From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour Appartement des Champs-Elysées', RawTextBody: 'Nouvelle demande via 1001 Salles\nLieu : Appartement des Champs-Elysées\nClient : Claire Dupont, claire@client.test\nAnniversaire, 40 personnes', Attachments: [] };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200);
    let t = null;
    for (let i = 0; i < 100; i++) { const L = (await call('/api/admin/boite?seg=tous')).j; t = L.liste?.[0] && (await call('/api/admin/boite/' + L.liste[0].id)).j; if (t && !t.enCours && t.ia?.devis) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(t.ia.devis.envoye, true, JSON.stringify(t.ia.devis));
    assert.ok(t.ia.devis.essai && t.ia.devis.essai !== 'claire@client.test', 'mode essai respecté');
    const dem2 = (await call('/api/admin/demandes/' + t.ia.devis.demandeId)).j;
    assert.equal(dem2.lieuRemplace?.par, 'Le Loft de Tito');
    const dv2 = (await call('/api/admin/devis/' + t.ia.devis.devisId)).j;
    assert.ok(dv2.lignes.some(l => l.produit === 'lieu-' + tito.slug && l.puCents === 264000));
    assert.equal(dv2.evenement.lieu, 'Le Loft de Tito');
    const mail2 = (await app.locals.store.list('_outbox')).map(x => x.data).find(o => o.kind === 'email' && /\[ESSAI/.test(o.payload.subject) && /Loft de Tito/.test(o.payload.htmlContent));
    assert.ok(mail2, 'e-mail d’essai avec le texte');
    assert.match(mail2.payload.htmlContent, /Bonjour Claire,.*Nous sommes désolés/s);

    /* 3) règle retirée sur la fiche : plus de remplacement */
    const cv = (await call('/api/admin/lieux/' + champs.slug)).j;
    await call('/api/admin/lieux/' + champs.slug, { method: 'PUT', body: { ...cv, remplacePar: '' } });
    const r3 = await call('/api/demandes', { method: 'POST', body: { prenom: 'Zoé', nomFamille: 'Petit', email: 'zoe@client.test', tel: '06 00 00 00 01', evenement: 'Anniversaire', date: dans3mois, invites: 40, cp: '75008', ville: 'Paris', km: 40, lignes: [{ slug: 'lieu-' + champs.slug, qte: 1, lieu: true }] } });
    assert.equal(r3.status, 200);
    const dem3 = (await app.locals.store.list('demandes')).map(x => x.data).find(d => d.contact?.email === 'zoe@client.test');
    assert.ok(!dem3.lieuRemplace);
  } finally { srv.close(); }
});
