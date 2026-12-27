'use strict';
/* Jean-Luc, 2026-12-27 : une demande faite sur l'ancien site (devis.magnoliatraiteur.fr) n'arrive chez nous que par la copie de
   l'e-mail automatique envoyé au client ; elle doit entrer dans « Nouvelles opportunités », sans rien renvoyer au client */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const BM = require('../server/boite-mail');

const mail = (x = {}) => ({ sens: 'entrant', sujet: 'Voici notre devis pour votre ANNIVERSAIRE', de: { nom: 'Romain GOUJON', email: 'contact@magnoliaforevent.fr' }, a: ['liam@client.test'], cc: ['contact@jlbevent.com'], pj: [{ nom: 'devis-MAG-2026-94045.pdf' }], ...x });

test('ancien site : seul l’e-mail automatique avec son devis est une demande', () => {
  assert.equal(BM.demandeAncienSite(mail()).email, 'liam@client.test');
  assert.equal(BM.demandeAncienSite(mail({ pj: [] })), null, 'un message écrit par Romain, sans ce devis');
  assert.equal(BM.demandeAncienSite(mail({ sujet: 'Re: Voici notre devis' })), null, 'une réponse');
  assert.equal(BM.demandeAncienSite(mail({ de: { nom: 'Liam', email: 'liam@client.test' } })), null, 'le client qui écrit');
  assert.equal(BM.demandeAncienSite(mail({ a: ['contact@jlbevent.com'] }), new Set(['contact@jlbevent.com'])), null, 'pas de client');
});

test('ancien site : opportunité créée, devis gardé en brouillon, reprise une seule fois, formulaire redirigé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const date = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let produit = null, images = null;
  const iaAsk = async (p, o) => {
    if (/Tu tries la boîte mail/.test(p)) {
      if (/ancien site/.test(p)) images = o?.images;
      /* l'IA se trompe exprès de catégorie et d'adresse, comme pour la vraie demande */
      return JSON.stringify({ categorie: 'autre', resume: 'Anniversaire', portail: '', aRepondre: false, client: { prenom: 'Liam', nom: 'Essai', email: 'contact@magnoliaforevent.fr', tel: '0612345678' }, evenement: { type: 'Anniversaire', date, invites: 52, cp: '91140', ville: 'Villebon-sur-Yvette' }, prestations: 'un cocktail pour 52 personnes' });
    }
    return JSON.stringify({ articles: [{ slug: produit.slug, qte: 52, demande: 'un cocktail pour 52 personnes' }] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://nouveau.test' }, iaAsk });
  const srv = app.listen(0), port = srv.address().port, base = 'http://127.0.0.1:' + port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    produit = c.produits.find(p => p.statut !== 'masque' && p.prixCents > 0 && p.rubrique === 'cocktails-buffets');
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: true, essai: false } });
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<ancien-1@test>', From: { Name: 'Romain GOUJON', Address: 'contact@magnoliaforevent.fr' }, To: [{ Address: 'liam@client.test' }], Cc: [{ Address: 'contact@jlbevent.com' }], Subject: 'Voici notre devis pour votre ANNIVERSAIRE', RawTextBody: 'Bonjour Liam, votre devis.', Attachments: [{ Name: 'devis-MAG-2026-94045.pdf', ContentType: 'application/pdf', Content: Buffer.from('%PDF-1.4 essai').toString('base64') }] }] } });
    let id = '';
    for (let i = 0; i < 100 && !id; i++) { const l = (await call('/api/admin/boite?seg=tous&par=100')).j; const t = (l.tickets || l.items || l.liste || []).find(x => !x.enCours && x.portail === 'Ancien site'); if (t) id = t.id; else await new Promise(r => setTimeout(r, 50)); }
    assert.ok(id, 'ticket reconnu comme demande de l’ancien site');
    const t = (await call('/api/admin/boite/' + id)).j;
    assert.equal(t.categorie, 'devis');
    assert.equal(t.clientEmail, 'liam@client.test');
    assert.match(images[0], /^pdf:/, 'le devis PDF est lu');
    assert.equal(t.ia.devis.envoye, false, 'jamais envoyé tout seul');
    assert.match(t.ia.devis.raisons.join(' '), /ancien site a déjà envoyé/);
    const d = (await call('/api/admin/devis/' + t.ia.devis.devisId)).j;
    assert.equal(d.statut, 'brouillon');
    assert.doesNotMatch(d.intro, /ancien site/i, 'rien d’interne dans le texte du client');
    assert.ok(t.demandeId);
    const vus = await app.locals.boite.reprendreAncienSite('2000-01-01');
    assert.ok(vus === null || Object.keys(vus).length === 0, 'déjà en opportunité : pas repris');
    /* copies archivées avant le correctif : seuls les tickets choisis sont repris, une fois, sans doublon, rien n'est envoyé */
    const store = app.locals.store;
    const { demandeId: _d, clientId: _c, ia: _i, portail: _p, oppId: _o, oppRefs: _r, ...vieux } = await store.get('tickets/' + id);
    const copie = (k, numero, email) => store.set('tickets/' + k, { ...vieux, id: k, numero, clientEmail: '', clientNom: '', archive: true, statut: 'cloture', createdAt: '2026-12-20T10:00:00Z', messages: vieux.messages.filter(m => m.sens !== 'systeme').map(m => ({ ...m, a: [email] })) });
    await copie('vieux1', 9001, 'valerie@client.test'); await copie('vieux2', 9002, 'autre@client.test'); await copie('vieux3', 9003, 'liam@client.test');
    const choix = { cle: '_migr/essai2', numeros: [9001, 9003] };
    assert.deepEqual(await app.locals.boite.reprendreAncienSite('', choix), { vieux1: 9001 });
    const v1 = await store.get('tickets/vieux1');
    assert.ok(v1.demandeId); assert.equal(v1.archive, false);
    assert.equal((await store.get('devis/' + v1.ia.devis.devisId)).statut, 'brouillon');
    assert.equal((await store.get('tickets/vieux2')).demandeId, undefined, 'pas choisi');
    assert.equal((await store.get('tickets/vieux3')).demandeId, undefined, 'client qui a déjà une opportunité');
    assert.equal((await store.list('_outbox')).filter(x => /client\.test/.test(JSON.stringify([x.data?.to, x.data?.a]))).length, 0, 'aucun envoi au client');
    assert.equal(await app.locals.boite.reprendreAncienSite('', choix), null, 'une seule fois');
    const loc = await new Promise((ok, ko) => http.get({ port, path: '/?gclid=abc', headers: { host: 'devis.magnoliatraiteur.fr' } }, r => { r.resume(); ok([r.statusCode, r.headers.location]); }).on('error', ko));
    assert.deepEqual(loc, [302, 'https://nouveau.test/?gclid=abc#demander-un-devis']);
  } finally { srv.close(); }
});
