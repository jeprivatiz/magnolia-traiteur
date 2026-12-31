'use strict';
/* Boîte mail partagée (Jean-Luc, 2026-12-09) : réception Brevo, analyse IA (simulée), devis automatique pour un portail,
   point d'exclamation, réponse / note / transfert, fil de discussion, compteur par portail. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BM = require('../server/boite-mail');

test('outils : portail, lieu, prix du lieu, texte', () => {
  assert.equal(BM.portailDe({ de: { email: 'noreply@1001salles.com' }, sujet: 'Nouvelle demande' }), '1001 salles');
  assert.equal(BM.portailDe({ de: { email: 'contact@abcsalles.com' } }), 'ABC salles');
  assert.equal(BM.nomPortail('1001 Salles'), '1001 salles');
  const L = [{ nom: 'Le Loft de Tito', ville: 'Paris', autresNoms: 'Loft Tito Paris 11\nTito' }, { nom: 'La Péniche Aurora', ville: 'Paris' }];
  assert.equal(BM.trouverLieu(L, 'loft tito paris 11')?.nom, 'Le Loft de Tito');
  assert.equal(BM.trouverLieu(L, 'Péniche Aurora - Paris 13')?.nom, 'La Péniche Aurora');
  assert.equal(BM.trouverLieu(L, 'Château de Versailles'), null);
  assert.equal(BM.prixLieuCents({ prixTexte: '1 500 €' }), 150000);
  assert.equal(BM.prixLieuCents({ prixTexte: 'À partir de 890,50 € la soirée' }), 89050);
  assert.equal(BM.prixLieuCents({ prixTexte: 'Sur devis' }), null);
  assert.equal(BM.htmlVersTexte('<p>Bonjour&nbsp;Gilles,</p><p>Merci</p>'), 'Bonjour Gilles,\nMerci');
  assert.equal(BM.sujetNu('RE: TR : Votre devis'), 'votre devis');
  const LX = [{ nom: 'Petit', slug: 'petit', capacite: 20, departement: '75', prixTexte: '500 €' }, { nom: 'Loft', slug: 'loft', capacite: 80, departement: '92', prixTexte: 'Sur devis' }, { nom: 'Péniche', slug: 'peniche', capacite: 60, departement: '75', prixTexte: '1 200 €' }, { nom: 'Caché', slug: 'cache', capacite: 100, departement: '75', statut: 'masque' }];
  assert.deepEqual(BM.lieuxProposes(LX, { invites: 40, cp: '75008' }).map(l => l.nom), ['Péniche', 'Loft'], 'assez grands, même département et avec tarif d’abord, jamais masqués');
  assert.match(BM.lieuTexte(LX[2], 'https://s'), /Péniche.*60 personnes.*1 200 €.*https:\/\/s\/lieux\/peniche/);
  assert.match(BM.promptReponse({ fil: 'x', signature: 'L’équipe', lieux: '- Péniche' }), /ne propose jamais un lieu qui n'est pas dans cette liste/);
  const s = BM.statsPortails([{ createdAt: '2026-12-01T10:00:00Z', portail: '1001 salles', categorie: 'devis', ia: { devis: { envoye: true } } }, { createdAt: '2026-12-02T10:00:00Z', portail: '1001 salles', categorie: 'devis', suspens: true }, { createdAt: '2026-12-02T10:00:00Z', portail: 'ABC salles', categorie: 'devis' }, { createdAt: '2026-11-02T10:00:00Z', portail: 'ABC salles' }], '2026-12-01', '2026-12-31');
  assert.equal(s.total, 3);
  assert.deepEqual(s.portails.map(p => [p.portail, p.recus, p.envoyes, p.suspens]), [['1001 salles', 2, 1, 1], ['ABC salles', 1, 0, 0]]);
});

test('boîte mail partagée : réception, devis du portail envoyé, question en suspens, réponse, transfert, fil', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let lieu = null;
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) {
      const ess = [...p.matchAll(/DEMANDE-ESSAI-(A|B)/g)].pop();
      if (ess) return JSON.stringify({ categorie: 'devis', resume: 'Essai ' + ess[1], portail: '', aRepondre: true, client: ess[1] === 'A' ? { prenom: 'gilles', nom: 'hebert', email: 'gilles.a@client.test' } : { prenom: 'stephane', nom: 'cascino', email: 'stephane.b@client.test' }, evenement: { type: 'Mariage', date: ess[1] === 'A' ? '2027-06-01' : '2027-07-03', invites: 40 }, lieu: ess[1] === 'A' ? 'La Petite Péniche en Bas des Champs' : lieu.nom, prestations: '' });
      if (/1001 ?salles/i.test(p) && /Nouvelle demande/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande de tarif pour un anniversaire', portail: '1001 Salles', aRepondre: true, client: { prenom: 'gilles', nom: 'hebert', email: 'gilles@client.test', tel: '06 12 34 56 78' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 30 }, lieu: lieu.nom.toUpperCase(), prestations: '' });
      if (/Château inconnu/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande pour un lieu', portail: 'ABC Salles', client: { prenom: 'Léa', nom: 'Martin', email: 'lea@client.test' }, evenement: { date: dans3mois, invites: 50 }, lieu: 'Château inconnu' });
      if (/Merci pour le devis/.test(p)) return JSON.stringify({ categorie: 'reponse', resume: 'Le client pose une question sur le devis', aRepondre: true });
      if (/Newsletter/.test(p)) return JSON.stringify({ categorie: 'prospection', resume: 'Publicité', aRepondre: false });
      return JSON.stringify({ categorie: 'question', resume: 'Question sur les allergènes', aRepondre: true, client: { prenom: 'Paul', nom: 'Durand', email: 'paul@client.test' } });
    }
    if (/Tu rédiges/.test(p)) return JSON.stringify({ texte: 'Bonjour Paul,\n\nNos plats sont sans arachides.\n\nL’équipe' });
    return JSON.stringify({ articles: [] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, form } = {}) => {
    const r = await fetch(base + u, { method, headers: form ? { 'x-mg': '1', cookie } : { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const attendre = async id => { for (let i = 0; i < 100; i++) { const t = (await call('/api/admin/boite/' + id)).j; if (!t.enCours) return t; await new Promise(r => setTimeout(r, 50)); } throw new Error('analyse trop longue'); };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    /* pas une péniche : à 30 personnes elle recevrait aussi les petites péniches en complément (test/peniches-complement.test.js) */
    lieu = c.lieux.find(l => l.statut !== 'masque' && l.capacite >= 30 && !require('../server/peniches-complement').estPeniche(l));
    const lv = (await call('/api/admin/lieux/' + lieu.slug)).j;
    assert.equal((await call('/api/admin/lieux/' + lieu.slug, { method: 'PUT', body: { ...lv, prixTexte: '1 200 €', capacite: Math.max(30, lv.capacite || 0), statut: 'visible' } })).status, 200);

    const reg = (await call('/api/admin/boite/reglages')).j;
    assert.equal(reg.boites[0].adresse, 'ia.contact.magnolia@gmail.com');
    assert.equal(reg.auto, true);
    assert.equal(reg.essai, true, 'mode essai allumé par défaut');
    const cle = reg.url.split('/').pop();
    assert.equal((await call('/api/boite/recevoir/mauvaise-cle', { method: 'POST', body: { items: [] } })).status, 404);

    /* 1) portail 1001 salles : lieu reconnu, tarif → devis envoyé, demande dans Demandes de devis */
    const item = { MessageId: '<m1@1001salles.com>', From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour ' + lieu.nom, RawTextBody: `Nouvelle demande via 1001 Salles\nLieu : ${lieu.nom}\nClient : Gilles Hebert, gilles@client.test, 06 12 34 56 78\nAnniversaire, 30 personnes`, Attachments: [] };
    const r1 = await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } });
    assert.equal(r1.status, 200);
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200, 'renvoi de Brevo : pas de doublon');
    let L = (await call('/api/admin/boite?seg=tous')).j;
    assert.equal(L.total, 1);
    let t1 = await attendre(L.liste[0].id);
    assert.equal(t1.portail, '1001 salles');
    assert.equal(t1.categorie, 'devis');
    assert.equal(t1.ia.devis.envoye, true, JSON.stringify(t1.ia.devis));
    assert.equal(t1.suspens, false);
    assert.equal(t1.statut, 'attente');
    assert.equal(t1.client.email, 'gilles@client.test');
    assert.equal(t1.client.nom, 'Gilles HEBERT');
    const dv = (await call('/api/admin/devis/' + t1.ia.devis.devisId)).j;
    assert.equal(dv.statut, 'envoye');
    assert.ok(dv.lignes.some(l => l.produit === 'lieu-' + lieu.slug && l.puCents === 144000), 'tarif du lieu sur le devis, en TTC (1 200 € HT + 20 %)');
    const dem = (await call('/api/admin/demandes/' + t1.demandeId)).j;
    assert.equal(dem.devisAuto.envoye, true);
    assert.ok(!dem.priseEnCharge, 'reste dans Demandes de devis');
    assert.equal(dem.canal, '1001 salles');
    assert.equal(dem.ticketId, t1.id);
    /* mode essai (par défaut) : le devis part vers l'adresse d'essai, jamais vers le client écrit dans l'e-mail */
    assert.ok(t1.ia.devis.essai && t1.ia.devis.essai !== 'gilles@client.test', JSON.stringify(t1.ia.devis));
    assert.ok(t1.messages.some(m => m.sens === 'systeme' && /Mode essai.*PAS au client/.test(m.texte)));
    assert.equal(L.liste[0].devis?.essai || (await call('/api/admin/boite?seg=tous')).j.liste[0].devis.essai, t1.ia.devis.essai);


    /* 2) lieu inconnu : devis non envoyé, point d'exclamation avec la raison */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<m2@abcsalles.com>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Demande de devis', RawTextBody: 'Demande pour Château inconnu, Léa Martin lea@client.test' }] } });
    L = (await call('/api/admin/boite?seg=suspens')).j;
    let t2 = await attendre(L.liste.find(x => x.portail === 'ABC salles')?.id || (await call('/api/admin/boite?seg=tous')).j.liste[0].id);
    assert.equal(t2.suspens, true);
    assert.match(t2.raison, /Château inconnu/);
    assert.equal(t2.ia.devis.envoye, false);
    /* demande dont l'IA n'a laissé qu'un brouillon : elle reste dans « Nouvelles opportunités » (Jean-Luc, 2026-12-15) */
    if (t2.ia.devis.demandeId) {
      const d2 = (await call('/api/admin/demandes')).j.find(d => d.id === t2.ia.devis.demandeId);
      assert.ok(d2 && !d2.priseEnCharge && d2.statut === 'demande', JSON.stringify(d2));
      const st2 = (await call('/api/admin/stats')).j;
      assert.equal(st2.nouvellesTous, 2, 'le devis envoyé (essai) + ce brouillon sont dans Nouvelles opportunités');
    }

    /* « Suivi par » (Jean-Luc 2026-12-16) : vide tant que personne n'a pris l'opportunité (l'IA ne compte pas),
       puis le nom du commercial qui la prend, et il suit si l'opportunité change de commercial */
    assert.equal((await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === t1.id).responsable, '', 'l’IA n’est pas « Suivi par »');
    assert.equal((await call('/api/admin/actions/prendre-demande/' + t1.demandeId, { method: 'POST' })).status, 200);
    const prise = (await call('/api/admin/demandes/' + t1.demandeId)).j;
    assert.ok(prise.priseEnCharge && prise.commercial);
    assert.equal((await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === t1.id).responsable, prise.commercial);
    const t1b = (await call('/api/admin/boite/' + t1.id)).j;
    assert.equal(t1b.responsable, prise.commercial);
    assert.ok(t1b.messages.some(m => m.sens === 'systeme' && /a pris l’opportunité/.test(m.texte)));
    assert.equal((await call('/api/admin/boite?moi=1&seg=tous')).j.liste.some(x => x.id === t1.id), true, 'filtre « Mes e-mails »');
    assert.equal((await call('/api/admin/demandes/' + t1.demandeId, { method: 'PUT', body: { ...prise, commercial: 'Romain GOUJON' } })).status, 200);
    assert.equal((await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === t1.id).responsable, 'Romain GOUJON', 'suit le changement de commercial');
    /* copie d'une alerte envoyée par Magnolia (catégorie Interne) : reliée à l'opportunité par le n° de devis ou le lien du back-office (cas Jean-Luc 2026-12-16, ticket 1121) */
    const dvNum = (await call('/api/admin/devis/' + t1.ia.devis.devisId)).j.numero;
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [
      { MessageId: '<alerte1@magnolia>', From: { Name: 'Magnolia Traiteur', Address: 'infos@magnoliatraiteur.fr' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: `✨ Alerte : devis ${dvNum} envoyé par l’IA`, RawTextBody: 'Alerte équipe' },
      { MessageId: '<alerte2@magnolia>', From: { Name: 'Magnolia Traiteur', Address: 'infos@magnoliatraiteur.fr' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande', RawHtmlBody: `<a href="https://x.test/admin#/demandes/${t1.demandeId}">Ouvrir</a>` },
      { MessageId: '<alerte3@magnolia>', From: { Name: 'Magnolia Traiteur', Address: 'infos@magnoliatraiteur.fr' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Point de la semaine', RawTextBody: 'Rien à voir' }] } });
    for (const x of (await call('/api/admin/boite?seg=tous')).j.liste.filter(x => /alerte|Nouvelle demande|Point de la semaine|envoyé par l’IA/.test(x.sujet) && x.id !== t1.id)) await attendre(x.id);
    const LA = (await call('/api/admin/boite?seg=tous')).j.liste;
    assert.equal(LA.find(x => /envoyé par l’IA/.test(x.sujet)).responsable, 'Romain GOUJON', 'alerte reliée par le n° de devis');
    assert.equal(LA.find(x => x.sujet === 'Nouvelle demande').responsable, 'Romain GOUJON', 'alerte reliée par le lien du back-office');
    assert.equal(LA.find(x => x.sujet === 'Point de la semaine').responsable, '', 'e-mail sans opportunité : rien');
    /* fiche du client sur la ligne (Jean-Luc 2026-12-17) : nos alertes montrent le client, son téléphone, sa demande et le devis envoyé (👁 copie figée) */
    const fa = LA.find(x => x.sujet === 'Nouvelle demande').fiche;
    assert.equal(fa.nom, 'Gilles HEBERT', 'le client, jamais « Magnolia Traiteur »');
    assert.equal(fa.tel, '06 12 34 56 78');
    assert.equal(fa.oppId, t1.demandeId);
    assert.equal(fa.invites, 30);
    assert.equal(fa.devis.length, 1);
    assert.equal(fa.devis[0].numero, dv.numero);
    assert.equal(fa.devis[0].envoye, true);
    assert.equal(fa.devis[0].genre, 'Lieu');
    assert.equal(fa.devis[0].ttcCents, 144000 + 34000, 'lieu + nettoyage 120 € + régisseur 220 €');
    assert.ok(fa.devis[0].envoi >= 0, 'œil = copie figée de l’envoi');
    assert.equal((await call(`/api/admin/devis/${dv.id}/apercu?envoi=${fa.devis[0].envoi}`)).status, 200);
    const f1 = LA.find(x => x.id === t1.id).fiche;
    assert.equal(f1.nom, 'Gilles HEBERT');
    assert.equal(f1.demande, 'Demande de tarif pour un anniversaire');
    assert.equal(LA.find(x => x.sujet === 'Point de la semaine').fiche.nom, '', 'alerte sans client : texte de l’alerte seulement');
    /* copie d'un devis envoyé depuis Teamleader / Gmail, sans lien ni n° de devis (ticket 1122) : reliée par l'e-mail du client destinataire + la date */
    const [aa, mm, jj] = dans3mois.split('-');
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [
      { MessageId: '<tl1@jlbevent>', From: { Name: 'Jean-Luc BERNARD', Address: 'jlb@jlbevent.test' }, To: [{ Address: 'gilles@client.test' }], Cc: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: `Voici notre devis pour votre ANNIVERSAIRE du ${jj}/${mm}/${aa}`, RawTextBody: 'Bonjour, veuillez trouver notre devis en pièce jointe.' }] } });
    const tl = (await call('/api/admin/boite?seg=tous')).j.liste.find(x => /Voici notre devis/.test(x.sujet));
    await attendre(tl.id);
    const tlL = (await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === tl.id);
    assert.equal(tlL.responsable, 'Romain GOUJON', 'copie du devis envoyé au client : reliée par son e-mail');
    assert.ok(tlL.chrono && !tlL.chrono.depuis, 'chronomètre arrêté');
    await call('/api/admin/boite/' + tl.id + '/action', { method: 'POST', body: { quoi: 'archiver', v: true } });
    /* opportunité prise par un commercial : le chronomètre du ticket s'arrête (Jean-Luc 2026-12-16) */
    assert.ok(LA.find(x => x.sujet === 'Nouvelle demande').chrono && !LA.find(x => x.sujet === 'Nouvelle demande').chrono.depuis, 'chronomètre arrêté');
    assert.ok(LA.find(x => x.sujet === 'Point de la semaine').archive && !LA.find(x => x.sujet === 'Point de la semaine').chrono?.depuis, 'alerte sans rien à répondre : archivée toute seule, pas de chronomètre (Jean-Luc 2026-12-24)');

    /* 3) question d'un client, avec pièce jointe ajoutée à la main : suspens ; ✨ réponse de l'IA ; réponse envoyée → plus de « ! » */
    const fd = new FormData();
    fd.append('email', 'paul@client.test'); fd.append('nom', 'Paul Durand'); fd.append('sujet', 'Allergènes'); fd.append('texte', 'Bonjour, vos plats contiennent-ils des arachides ?');
    fd.append('pj', new Blob(['%PDF-1.4 essai'], { type: 'application/pdf' }), 'menu.pdf');
    const r3 = await call('/api/admin/boite/nouveau', { method: 'POST', form: fd });
    assert.equal(r3.status, 200, JSON.stringify(r3.j));
    let t3 = await attendre(r3.j.ticketId);
    assert.equal(t3.suspens, true);
    assert.equal(t3.categorie, 'question');
    assert.equal(t3.messages[0].pj[0].nom, 'menu.pdf');
    const pj = await fetch(base + `/api/admin/boite/${t3.id}/pj/${t3.messages[0].pj[0].fichier}`, { headers: { cookie } });
    assert.equal(pj.status, 200); assert.match(await pj.text(), /PDF/);
    assert.equal((await fetch(base + `/api/admin/boite/${t3.id}/pj/x`)).status, 401, 'pièces jointes réservées à l’équipe');
    const pr = await call(`/api/admin/boite/${t3.id}/ia-reponse`, { method: 'POST', body: {} });
    assert.match(pr.j.texte, /arachides/);
    const rep = new FormData(); rep.append('type', 'reponse'); rep.append('a', 'paul@client.test'); rep.append('texte', pr.j.texte); rep.append('pjTicket', t3.messages[0].pj[0].fichier);
    const r4 = await call(`/api/admin/boite/${t3.id}/message`, { method: 'POST', form: rep });
    assert.equal(r4.status, 200, JSON.stringify(r4.j));
    assert.equal(r4.j.suspens, false);
    assert.equal(r4.j.statut, 'attente');
    assert.ok(r4.j.responsable, 'celui qui répond devient responsable');
    const sortant = r4.j.messages.find(m => m.sens === 'sortant');
    assert.match(sortant.sujet, /^RE : Allergènes/);
    const out = (await app.locals.store.list('_outbox')).map(x => x.data).find(o => o.kind === 'email' && o.payload.subject === sortant.sujet);
    assert.ok(out, 'e-mail parti par Brevo'); assert.equal(out.payload.attachment[0].name, 'menu.pdf');

    /* 4) le client répond (In-Reply-To) : même ticket, de nouveau « ! » */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<m3@client.test>', InReplyTo: sortant.messageId, From: { Name: 'Paul Durand', Address: 'paul@client.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Re: Allergènes', RawTextBody: 'Merci pour le devis, et le gluten ?' }] } });
    t3 = await attendre(t3.id);
    assert.equal(t3.messages.filter(m => m.sens === 'entrant').length, 2, 'rangé dans le même ticket');
    assert.equal(t3.suspens, true);
    assert.equal(t3.statut, 'en_cours');

    /* 5) note interne, transfert, tâches, actions */
    const note = new FormData(); note.append('type', 'note'); note.append('texte', 'Voir avec le chef'); note.append('responsable', 'Romain GOUJON');
    const r5 = await call(`/api/admin/boite/${t3.id}/message`, { method: 'POST', form: note });
    assert.equal(r5.j.responsable, 'Romain GOUJON'); assert.equal(r5.j.suspens, true, 'une note ne vaut pas réponse');
    const tr = new FormData(); tr.append('type', 'transfert'); tr.append('a', 'chef@magnolia.test'); tr.append('texte', 'Peux-tu répondre ?');
    const r6 = await call(`/api/admin/boite/${t3.id}/message`, { method: 'POST', form: tr });
    assert.equal(r6.status, 200); assert.match(r6.j.messages.at(-1).sujet, /^TR : /);
    const r7 = await call(`/api/admin/boite/${t3.id}/tache`, { method: 'POST', body: { titre: 'Rappeler Paul', echeance: '2027-01-05', responsable: 'Romain GOUJON' } });
    assert.equal(r7.j.taches.length, 1);
    const r8 = await call(`/api/admin/boite/${t3.id}/tache`, { method: 'POST', body: { tacheId: r7.j.taches[0].id, fait: true } });
    assert.equal(r8.j.taches[0].fait, true);
    assert.equal((await call(`/api/admin/boite/${t3.id}/action`, { method: 'POST', body: { quoi: 'archiver' } })).j.archive, true);
    assert.ok(!(await call('/api/admin/boite')).j.liste.some(x => x.id === t3.id), 'archivé : sorti de la liste');
    assert.ok((await call('/api/admin/boite?seg=archives')).j.liste.some(x => x.id === t3.id));
    assert.equal((await call('/api/admin/boite?q=arachides&seg=tous')).j.total, 1, 'recherche dans le contenu');

    /* 6) pub : classée, pas de « ! » ; compteur par portail */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<m4@pub.test>', From: { Name: 'Pub', Address: 'news@pub.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Newsletter de décembre', RawTextBody: 'Promotions' }] } });
    const tp = await attendre((await call('/api/admin/boite?seg=tous&q=newsletter')).j.liste[0].id);
    assert.equal(tp.categorie, 'prospection'); assert.equal(tp.suspens, false);
    const st = (await call('/api/admin/boite/stats')).j;
    assert.deepEqual(st.portails.map(p => [p.portail, p.recus, p.envoyes]).sort(), [['1001 salles', 1, 1], ['ABC salles', 1, 0]]);
    app.locals.boite.oublierIndex(); /* la demande de Léa est dans « Nouvelles opportunités » : son e-mail s'archive tout seul dès que l'index est relu */
    const cpt = (await call('/api/admin/boite/compte')).j;
    assert.equal(cpt.suspens, 0);
    assert.ok((await call('/api/admin/boite?seg=archives')).j.liste.some(x => x.sujet === 'Demande de devis' && x.fiche?.oppId));

    /* 7) réglages : boîtes branchées */
    const rg = await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false, boites: [{ adresse: 'ia.contact.magnolia@gmail.com', nom: 'Essai' }, { adresse: 'devis@magnoliatraiteur.fr', nom: 'Devis' }] } });
    assert.equal(rg.j.auto, false); assert.equal(rg.j.boites[1].recu, 'devis@recu.magnoliatraiteur.fr');
    assert.equal((await call('/api/admin/boite/reglages', { method: 'POST', body: { boites: [{ adresse: 'pas-une-adresse' }] } })).status, 400);

    /* 8) confirmation du transfert Gmail : jamais rangée en indésirable, code mis en évidence */
    const g = { MessageId: '<fwd@google.com>', From: { Name: 'Gmail Team', Address: 'forwarding-noreply@google.com' }, To: [{ Address: 'ia.contact.magnolia@recu.magnoliatraiteur.fr' }], Subject: '(#715882094) Confirmation de transfert Gmail - Recevoir les e-mails de ia.contact.magnolia@gmail.com', RawTextBody: 'Code de confirmation : 715882094\nPour autoriser le transfert, cliquez sur le lien ci-dessous.', Spam: { Score: 9 } };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [g] } })).status, 200);
    const lg = (await call('/api/admin/boite?q=715882094')).j;
    assert.equal(lg.total, 1, 'visible dans la boîte, pas archivée');
    const tg = await attendre(lg.liste[0].id);
    assert.equal(tg.archive, false); assert.equal(tg.suspens, true);
    assert.match(tg.raison, /715882094/);

    /* 9) réception directe depuis Gmail (script Apps Script) : le script tourne avec un faux Gmail, ce qu'il envoie crée bien le ticket */
    const script = (await call('/api/admin/boite/script-gmail')).j;
    assert.match(script, /function installer\(\)/);
    assert.ok(script.includes(cle), 'adresse secrète dans le script');
    const envois = [], props = {};
    const msgG = { getDate: () => new Date(), isInTrash: () => false, getAttachments: () => [{ copyBlob: () => ({ getBytes: () => [104, 105] }), getName: () => 'menu.txt', getContentType: () => 'text/plain' }],
      getHeader: h => ({ 'Message-ID': '<gm1@mail.gmail.com>' })[h] || '', getId: () => 'x1', getFrom: () => 'Jean-Luc BERNARD <jlb@essai.test>', getTo: () => '"ia contact" <ia.contact.magnolia@gmail.com>', getCc: () => '', getReplyTo: () => '',
      getSubject: () => 'Essai script Gmail', getBody: () => '<p>Bonjour, une question sur vos buffets</p>', getPlainBody: () => 'Bonjour, une question sur vos buffets' };
    const G = { GmailApp: { search: () => [{ getMessages: () => [msgG] }] }, Session: { getEffectiveUser: () => ({ getEmail: () => 'ia.contact.magnolia@gmail.com' }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) },
      ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
      Utilities: { base64Encode: o => Buffer.from(o).toString('base64') }, UrlFetchApp: { fetch: (u, o) => { envois.push({ u, body: JSON.parse(o.payload) }); return { getResponseCode: () => 200, getContentText: () => '' }; } } };
    new Function(...Object.keys(G), script + '\ninstaller();')(...Object.values(G));
    assert.equal(envois.length, 1); assert.equal(envois[0].body.items[0].From.Address, 'jlb@essai.test');
    assert.equal((await call(new URL(envois[0].u).pathname, { method: 'POST', body: envois[0].body })).status, 200);
    const lgm = (await call('/api/admin/boite?q=' + encodeURIComponent('Essai script Gmail'))).j;
    assert.equal(lgm.total, 1);
    const tgm = await attendre(lgm.liste[0].id);
    assert.equal(tgm.messages[0].pj[0].nom, 'menu.txt'); assert.equal(tgm.messages[0].pj[0].taille, 2);

    /* 10) « 🗑 Supprimés » : l'équipe ne voit plus, l'Administrateur voit qui a supprimé quoi et peut restaurer */
    assert.equal((await call('/api/admin/boite/lot', { method: 'POST', body: { ids: [tgm.id], quoi: 'supprimer' } })).j.n, 1);
    assert.equal((await call('/api/admin/boite?q=' + encodeURIComponent('Essai script Gmail'))).j.total, 0, 'disparu de la boîte');
    assert.equal((await call('/api/admin/demandes/' + t1.demandeId, { method: 'DELETE' })).status, 200);
    let sp = (await call('/api/admin/actions/supprimes')).j;
    const spT = sp.liste.find(x => x.type === 'ticket' && x.cle === tgm.id), spD = sp.liste.find(x => x.coll === 'demandes');
    assert.ok(spT && spT.par && spT.le, JSON.stringify(sp.liste[0]));
    assert.ok(spD && /R-/.test(spD.titre) && spD.par, JSON.stringify(spD));
    assert.equal((await call('/api/admin/actions/supprimes/restaurer', { method: 'POST', body: { type: 'ticket', cle: tgm.id } })).status, 200);
    assert.equal((await call('/api/admin/actions/supprimes/restaurer', { method: 'POST', body: { type: 'corbeille', cle: spD.cle } })).status, 200);
    assert.equal((await call('/api/admin/demandes/' + t1.demandeId)).status, 200, 'demande restaurée');
    assert.equal((await call('/api/admin/boite?q=' + encodeURIComponent('Essai script Gmail'))).j.total, 1, 'e-mail restauré');
    sp = (await call('/api/admin/actions/supprimes')).j;
    assert.ok(!sp.liste.some(x => x.cle === tgm.id || x.cle === spD.cle), 'plus dans la liste une fois restaurés');

    /* 11) clôturé : disparaît de la liste, visible dans « Archivés » ; en suspens en haut */
    await call('/api/admin/boite/' + tgm.id + '/action', { method: 'POST', body: { quoi: 'statut', valeur: 'cloture' } });
    const ouv = (await call('/api/admin/boite?par=100')).j;
    assert.ok(!ouv.liste.some(x => x.id === tgm.id), 'clôturé masqué');
    assert.ok(ouv.liste.findIndex(x => !x.suspens) === -1 || ouv.liste.slice(ouv.liste.findIndex(x => !x.suspens)).every(x => !x.suspens), 'en suspens en haut');
    assert.ok((await call('/api/admin/boite?seg=archives&par=100')).j.liste.some(x => x.id === tgm.id), 'clôturé = rangé dans « Archivés » (Jean-Luc 2026-12-24)');

    /* 12) deux e-mails « demande de devis » du même expéditeur, même objet : deux tickets, deux demandes, chacun son lieu et son client */
    const essai = (k, extra = {}) => ({ MessageId: `<essai-${k}-${Date.now()}@jlb.test>`, From: { Name: 'Jean-Luc', Address: 'jlb@essai.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'demande de devis', RawTextBody: 'DEMANDE-ESSAI-' + k, ...extra });
    const iA = essai('A');
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [iA] } });
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [essai('B')] } });
    const lab = (await call('/api/admin/boite?q=' + encodeURIComponent('demande de devis') + '&seg=tous&par=100')).j.liste.filter(x => x.sujet === 'demande de devis');
    assert.equal(lab.length, 2, 'deux tickets distincts');
    const [ta, tb] = await Promise.all(lab.map(x => attendre(x.id)));
    const tA = ta.ia.resume === 'Essai A' ? ta : tb, tB = tA === ta ? tb : ta;
    assert.notEqual(tA.demandeId, tB.demandeId); assert.notEqual(tA.ia.devis.devisId, tB.ia.devis.devisId);
    assert.equal(tB.client.email, 'stephane.b@client.test');
    assert.ok(!/Bas des Champs/.test(tB.raison || ''), tB.raison);
    /* une vraie réponse dans le fil (In-Reply-To) qui est une autre demande : nouveau devis, nouveau client */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [essai('B', { MessageId: '<essai-b2@jlb.test>', Subject: 'Re: demande de devis', InReplyTo: iA.MessageId })] } });
    const tA2 = await attendre(tA.id);
    assert.equal(tA2.messages.filter(m => m.sens === 'entrant').length, 2, 'rattaché au fil');
    assert.notEqual(tA2.demandeId, tA.demandeId, 'nouvelle demande');
    assert.equal(tA2.client.email, 'stephane.b@client.test');
    assert.equal(tA2.ia.devisPrecedents.length, 1);
  } finally { srv.close(); }
});
