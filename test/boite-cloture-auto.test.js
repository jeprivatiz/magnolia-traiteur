'use strict';
/* Clôture automatique des e-mails déjà traités (Jean-Luc, 2026-12-17) : devis vraiment parti au client → e-mail clôturé
   (jamais supprimé, toujours relié à l'opportunité) ; mode essai → reste ouvert ; le client répond → l'e-mail se rouvre ;
   reprise unique des anciens e-mails « En attente du client » dont le devis est parti, sans aucun envoi. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const BM = require('../server/boite-mail');

test('statut après envoi : clôturé seulement si le client a vraiment reçu', () => {
  assert.equal(BM.statutApresEnvoi({ envoye: true }), 'cloture');
  assert.equal(BM.statutApresEnvoi({ envoye: true, essai: 'moi@magnolia.test' }), 'attente');
  assert.equal(BM.statutApresEnvoi({ envoye: false }), 'attente');
});

test('boîte mail : devis parti au client → clôturé, réponse du client → rouvert, reprise sans envoi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let lieu = null;
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) {
      if (/Merci pour le devis/.test(p)) return JSON.stringify({ categorie: 'reponse', resume: 'Le client pose une question sur le devis', aRepondre: true });
      if (/Nouvelle demande/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande de tarif pour un anniversaire', portail: '1001 Salles', aRepondre: true, client: { prenom: 'gilles', nom: 'hebert', email: 'gilles@client.test', tel: '06 12 34 56 78' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 30 }, lieu: lieu.nom, prestations: '' });
      return JSON.stringify({ categorie: 'question', resume: 'Question', aRepondre: true, client: { prenom: 'Paul', nom: 'Durand', email: 'paul@client.test' } });
    }
    return JSON.stringify({ articles: [] });
  };
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  let app = await createApp({ env, iaAsk, noTimers: true, log });
  let srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const attendre = async id => { for (let i = 0; i < 100; i++) { const t = (await call('/api/admin/boite/' + id)).j; if (!t.enCours) return t; await new Promise(r => setTimeout(r, 50)); } throw new Error('analyse trop longue'); };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    lieu = c.lieux.find(l => l.statut !== 'masque' && l.capacite >= 30) || c.lieux[0];
    const lv = (await call('/api/admin/lieux/' + lieu.slug)).j;
    assert.equal((await call('/api/admin/lieux/' + lieu.slug, { method: 'PUT', body: { ...lv, prixTexte: '1 200 €', capacite: Math.max(30, lv.capacite || 0), statut: 'visible' } })).status, 200);
    const reg = (await call('/api/admin/boite/reglages')).j;
    const cle = reg.url.split('/').pop();
    assert.equal((await call('/api/admin/boite/reglages', { method: 'POST', body: { essai: false, auto: true } })).status, 200);

    /* 1) demande de portail complète, mode essai coupé : devis parti au client → e-mail clôturé tout seul */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<m1@1001salles.com>', From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour ' + lieu.nom, RawTextBody: `Nouvelle demande via 1001 Salles\nLieu : ${lieu.nom}\nClient : Gilles Hebert, gilles@client.test, 06 12 34 56 78\nAnniversaire, 30 personnes` }] } });
    let L = (await call('/api/admin/boite?seg=tous')).j;
    let t1 = await attendre(L.liste[0].id);
    assert.equal(t1.ia.devis.envoye, true, JSON.stringify(t1.ia.devis));
    assert.ok(!t1.ia.devis.essai);
    assert.equal(t1.statut, 'cloture');
    assert.equal(t1.suspens, false);
    assert.ok(t1.demandeId, 'toujours relié à l’opportunité');
    assert.ok(t1.messages.some(m => m.sens === 'systeme' && m.texte.includes(BM.CLOTURE_AUTO)));
    assert.ok(!(await call('/api/admin/boite')).j.liste.some(x => x.id === t1.id), 'sorti de la liste par défaut');
    for (const seg of ['nonlus', 'devis', 'portails', 'cloture', 'attente']) assert.ok(!(await call('/api/admin/boite?seg=' + seg)).j.liste.some(x => x.id === t1.id), 'absent du filtre ' + seg);
    assert.ok((await call('/api/admin/boite?seg=archives')).j.liste.some(x => x.id === t1.id), 'retrouvé dans les archivés');
    const ar = await app.locals.store.get('tickets/' + t1.id);
    assert.equal(ar.archive, true); assert.equal(ar.nonLu, false); assert.ok(!ar.supprime);

    /* 2) le client répond dans le fil : l'e-mail revient, avec son « ! » */
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<m2@client.test>', InReplyTo: '<m1@1001salles.com>', From: { Name: 'Gilles Hebert', Address: 'gilles@client.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Re: Nouvelle demande', RawTextBody: 'Merci pour le devis, peut-on ajouter un DJ ?' }] } });
    t1 = await attendre(t1.id);
    assert.equal(t1.statut, 'en_cours');
    assert.equal(t1.suspens, true);
    assert.ok((await call('/api/admin/boite')).j.liste.some(x => x.id === t1.id), 'de retour dans la boîte');

    /* 2 bis) copie de notre alerte équipe (« Interne ») reliée à l'opportunité : archivée toute seule, une seule fois */
    const now0 = new Date().toISOString();
    await app.locals.store.set('tickets/t_alerte', { id: 't_alerte', numero: 950, createdAt: now0, updatedAt: now0, statut: 'nouveau', categorie: 'interne', sujet: 'Magnolia : nouvelle demande',
      messages: [{ id: 'z', at: now0, sens: 'entrant', de: { email: 'infos@magnoliatraiteur.fr' }, texte: 'L’IA a envoyé le devis. Ouvrir la demande : https://site/admin#/demandes/' + t1.demandeId }] });
    await app.locals.store.set('tickets/t_alerte2', { id: 't_alerte2', numero: 951, createdAt: now0, updatedAt: now0, statut: 'nouveau', categorie: 'interne', sujet: 'Magnolia : autre alerte', messages: [{ id: 'z', at: now0, sens: 'entrant', texte: 'Alerte sans opportunité' }] });
    const refD = (await app.locals.store.get('demandes/' + t1.demandeId)).ref;
    await app.locals.store.set('tickets/t_alerte3', { id: 't_alerte3', numero: 952, createdAt: now0, updatedAt: now0, statut: 'nouveau', categorie: 'interne', sujet: '⚠ Nouvelle demande ANNIVERSAIRE ' + refD + ' : Gilles HEBERT', messages: [{ id: 'z', at: now0, sens: 'entrant', texte: 'Devis à préparer à la main.' }] });
    await new Promise(r => setTimeout(r, 5100)); /* index des opportunités gardé 5 s */
    L = (await call('/api/admin/boite')).j;
    assert.ok(!L.liste.some(x => x.id === 't_alerte'), 'alerte reliée à l’opportunité : sortie de la boîte');
    assert.ok(!L.liste.some(x => x.id === 't_alerte2') && (await app.locals.store.get('tickets/t_alerte2')).archive, 'alerte sans opportunité : rien à répondre, archivée aussi (Jean-Luc 2026-12-24)');
    assert.ok(!L.liste.some(x => x.id === 't_alerte3'), 'alerte qui cite la référence R- de l’opportunité : sortie aussi');
    let al = await app.locals.store.get('tickets/t_alerte');
    assert.equal(al.archive, true); assert.ok(al.archiveAuto); assert.ok(al.messages.some(m => m.texte === BM.ARCHIVE_INTERNE));
    assert.ok((await call('/api/admin/boite?seg=archives')).j.liste.some(x => x.id === 't_alerte'));
    await call('/api/admin/boite/t_alerte/action', { method: 'POST', body: { quoi: 'desarchiver' } });
    assert.ok((await call('/api/admin/boite')).j.liste.some(x => x.id === 't_alerte'), 'désarchivée à la main : elle reste');

    /* 3) reprise : anciens e-mails « En attente du client » */
    const st = app.locals.store, now = new Date().toISOString();
    const base0 = { createdAt: now, updatedAt: now, sujet: 'x', categorie: 'devis', messages: [{ id: 'a', at: now, sens: 'entrant', texte: 'x' }] };
    await st.set('tickets/t_envoye', { ...base0, id: 't_envoye', numero: 901, statut: 'attente', demandeId: 'd1', ia: { devis: { envoye: true, devisId: 'v1' } } });
    await st.set('tickets/t_renvoye', { ...base0, id: 't_renvoye', numero: 902, statut: 'attente', ia: { devis: { envoye: false, renvoye: { par: 'IA' } } } });
    await st.set('tickets/t_essai', { ...base0, id: 't_essai', numero: 903, statut: 'attente', ia: { devis: { envoye: true, essai: 'moi@magnolia.test' } } });
    await st.set('tickets/t_bloque', { ...base0, id: 't_bloque', numero: 904, statut: 'nouveau', suspens: true, ia: { devis: { envoye: false } } });
    await st.set('tickets/t_question', { ...base0, id: 't_question', numero: 905, statut: 'attente', categorie: 'question' });
    await st.delete('_migr/clotureDevisEnvoyes1');
    const avant = (await st.list('_outbox')).length;
    srv.close(); await st.flush();
    app = await createApp({ env, iaAsk, noTimers: true, log });
    srv = app.listen(0); base = 'http://127.0.0.1:' + srv.address().port;
    const s2 = app.locals.store;
    assert.equal((await s2.get('tickets/t_envoye')).statut, 'cloture');
    assert.equal((await s2.get('tickets/t_renvoye')).statut, 'cloture');
    assert.equal((await s2.get('tickets/t_essai')).statut, 'attente', 'mode essai : le client n’a rien reçu');
    assert.equal((await s2.get('tickets/t_bloque')).statut, 'nouveau');
    assert.equal((await s2.get('tickets/t_question')).statut, 'attente');
    assert.ok(!(await s2.get('tickets/t_envoye')).supprime && !(await s2.get('tickets/t_envoye')).archive, 'jamais supprimé ni archivé');
    assert.deepEqual((await s2.get('_migr/clotureDevisEnvoyes1')).clotures.sort(), [901, 902]);
    assert.equal((await s2.list('_outbox')).length, avant, 'rien envoyé');
  } finally { srv.close(); }
});
