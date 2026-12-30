'use strict';
/* Confirmation de la date par le propriétaire du lieu (Jean-Luc, 2026-12-30) : rien ne part tout seul, ni client ni prix montrés au propriétaire */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const CL = require('../server/confirmation-lieu');
const { lieuxDuDevis } = require('../server/views');

const c = { lieux: [{ slug: 'villa-citron', nom: 'Villa Citron', emailProprietaire: 'P@ESSAI.TEST' }, { slug: 'le-loft-montmartre', nom: 'Le Loft Montmartre' }] };
const loc = slug => ({ designation: 'Location', produit: 'lieu-' + slug, qte: 1, puCents: 200000 });
const dv = (o = {}) => ({ id: 'd1', statut: 'accepte', createdAt: '1', evenement: { date: '2027-03-06' }, lignes: [loc('villa-citron')], ...o });
const etats = (devis, confirmations = [], demandes = []) => CL.lister({ devis, demandes, confirmations, c, lieuxDuDevis }).map(x => [x.id, x.etat]);

test('dossiers concernés : signés, avec un lieu loué', () => {
  assert.deepEqual(etats([dv()]), [['d1~villa-citron', 'afaire']]);
  assert.equal(CL.lister({ devis: [dv()], c, lieuxDuDevis })[0].contact.email, 'p@essai.test');
  assert.deepEqual(etats([dv({ statut: 'envoye' })]), [], 'pas signé');
  assert.deepEqual(etats([dv({ statut: 'refuse' })]), []);
  /* traiteur livré dans un de nos lieux, sans location : le propriétaire n'est pas à prévenir ici */
  assert.deepEqual(etats([dv({ evenement: { date: '2027-03-06', lieu: 'Villa Citron' }, lignes: [{ designation: 'Cocktail 12 pièces', qte: 30, puCents: 2000 }] })]), []);
  const dem = [{ id: 'o1', statut: 'accord' }];
  assert.deepEqual(etats([dv({ statut: 'envoye', demandeId: 'o1' })], [], dem), [['o1~villa-citron', 'afaire']], 'accord noté sur l’opportunité');
  assert.deepEqual(etats([dv({ demandeId: 'o1' })], [], [{ id: 'o1', statut: 'refuse' }]), []);
  assert.deepEqual(etats([dv({ lignes: [loc('villa-citron'), loc('le-loft-montmartre')] })]).length, 2, 'un propriétaire par lieu');
  assert.deepEqual(etats([dv({ evenement: { date: '2027-03-06', lieu: 'Péniche Inconnue' }, lignes: [{ designation: 'LOCATION PENICHE', qte: 1, puCents: 1 }] })]), [['d1~hors-peniche-inconnue', 'afaire']], 'lieu sans fiche');
});
test('une confirmation vaut pour une seule date', () => {
  const x = o => ({ id: 'd1~villa-citron', token: 't', date: '2027-03-06', ...o });
  assert.equal(etats([dv()], [x()])[0][1], 'attente');
  assert.equal(etats([dv()], [x({ reponse: { ok: true } })])[0][1], 'confirme');
  assert.equal(etats([dv()], [x({ reponse: { ok: false } })])[0][1], 'refuse');
  assert.equal(etats([dv({ evenement: { date: '2027-03-07' } })], [x({ reponse: { ok: true } })])[0][1], 'date');
});
test('contact proposé seulement si le nom du lieu correspond', () => {
  const C = [{ nom: 'paul essai', fonction: 'Responsable de salle', societe: 'LE LOFT MONTMARTRE (LE STUDIO)', email: 'a@b.fr' }, { nom: 'x', fonction: 'Acheteur', societe: 'Villa Citron', email: 'c@d.fr' }];
  assert.equal(CL.proposer(c.lieux[1], C)[0].nom, 'Paul ESSAI');
  assert.deepEqual(CL.proposer(c.lieux[0], C), []);
});

test('parcours : relire, envoyer, réponse en ligne, date changée, réponse notée avec document', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), partis = [];
  const brevo = { live: true, sendEmail: async o => { partis.push({ k: 'email', ...o }); return { ok: 1 }; }, sendSms: async o => { partis.push({ k: 'sms', ...o }); return { ok: 1 }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), PRIVATE_DIR: path.join(dir, 'prive'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', SITE_URL: 'https://essai.test', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, form, sans } = {}) => { const r = await fetch(base + u, { method, headers: { 'x-mg': '1', ...(form ? {} : { 'content-type': 'application/json' }), cookie: sans ? '' : cookie }, body: form || (body ? JSON.stringify(body) : undefined) }); const sc = r.headers.get('set-cookie'); if (sc && !sans) cookie = sc.split(';')[0]; const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* page */ } return { status: r.status, j, t, h: r.headers }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const lieu = (await call('/api/admin/lieux')).j.find(l => l.statut !== 'masque');
    const cl = (await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie SECRETE', email: 'sophie@client.test', tel: '0612345678' } })).j;
    const corps = { clientId: cl.id, statut: 'accepte', evenement: { date: '2099-03-06', type: 'Anniversaire', invites: 40 }, lignes: [{ designation: 'Location ' + lieu.nom, produit: 'lieu-' + lieu.slug, qte: 1, unite: '', puCents: 123400, tva: 20 }], commercial: { nom: 'Romain ESSAI', email: 'romain@magnolia.test', tel: '0600000009' } };
    const d = { id: 'dv_essai' }, cree = await call('/api/admin/devis/dv_essai', { method: 'PUT', body: { ...corps, id: 'dv_essai', numero: 'D-ESSAI', createdAt: new Date().toISOString() } });
    assert.equal(cree.status, 200, cree.t);
    const lire = async () => (await call('/api/admin/proprietaires?devis=' + d.id)).j.liste[0];
    const x = await lire(); assert.equal(x.etat, 'afaire');
    assert.equal(partis.filter(p => p.to === 'proprio@lieu.test').length, 0, 'rien tout seul');
    const u = '/api/admin/proprietaires/' + encodeURIComponent(x.id), p = (await call(u + '/preparer')).j;
    assert.match(p.texte, /a été validé par un de nos clients pour le vendredi 6 mars 2099/); assert.match(p.sms, /\[lien\]/);
    const env = { nom: 'marc essai', email: 'proprio@lieu.test', tel: '0611111111', objet: p.objet, texte: p.texte, sms: p.sms, horaire: '19 h' };
    const n0 = partis.length, ap = (await call(u + '/apercu', { method: 'POST', body: env })).j;
    assert.match(ap.page, /Je confirme/); assert.equal(partis.length, n0); assert.equal((await lire()).etat, 'afaire');
    assert.equal((await call(u + '/envoyer', { method: 'POST', body: { ...env, email: '', tel: '' } })).status, 400);
    const e1 = await call(u + '/envoyer', { method: 'POST', body: env }); assert.equal(e1.status, 200, e1.t); assert.equal(e1.j.x.etat, 'attente');
    const [mail, sms] = partis.slice(n0); assert.equal(mail.to, 'proprio@lieu.test'); assert.equal(sms.to, '0611111111');
    const lien = e1.j.x.conf.lien.replace('https://essai.test', ''); assert.ok(sms.content.includes(lien) && mail.html.includes(lien));
    const page = await call(lien, { sans: true });
    for (const t of [page.t, mail.html, mail.text, sms.content]) assert.doesNotMatch(t, /SECRETE|sophie@|0612345678|1\s?234|1234|marge/i, 'ni client ni prix');
    const fl = (await call('/api/admin/lieux')).j.find(l => l.slug === lieu.slug); assert.equal(fl.emailProprietaire, 'proprio@lieu.test'); assert.equal(fl.proprietaire, 'Marc ESSAI');
    assert.doesNotMatch((await call('/lieux/' + lieu.slug, { sans: true })).t, /proprio@lieu\.test|0611111111/, 'jamais sur le site');
    assert.ok((await lire()).conf.vuLe);
    /* relance : même lien */
    assert.equal((await call(u + '/envoyer', { method: 'POST', body: { ...env, parSms: false } })).j.x.conf.lien.endsWith(lien), true);
    const api = '/api' + lien;
    assert.equal((await call(api, { method: 'POST', sans: true, body: { ok: true } })).status, 400);
    const n1 = partis.length;
    assert.equal((await call(api, { method: 'POST', sans: true, body: { ok: true, prenom: 'marc', nomFamille: 'essai' } })).status, 200);
    assert.equal((await call(api, { method: 'POST', sans: true, body: { ok: false, prenom: 'a', nomFamille: 'b' } })).status, 409);
    await new Promise(r => setTimeout(r, 200));
    assert.ok(partis.slice(n1).some(q => q.to === 'romain@magnolia.test' && /Date confirmée/.test(q.subject)), 'commercial prévenu');
    assert.equal((await lire()).etat, 'confirme'); assert.match((await call(lien, { sans: true })).t, /Je soussigné\(e\) <b>Marc ESSAI<\/b> confirme/);
    assert.equal((await call(u + '/envoyer', { method: 'POST', body: env })).status, 409);
    assert.equal((await call(u + '/recu', { method: 'DELETE' })).status, 400, 'réponse en ligne gardée');
    /* la date change : l'ancienne confirmation ne vaut plus */
    const dd = (await call('/api/admin/devis/' + d.id)).j;
    const m = await call('/api/admin/devis/' + d.id, { method: 'PUT', body: { ...dd, evenement: { ...dd.evenement, date: '2099-03-07' } } }); assert.equal(m.status, 200, m.t);
    assert.equal((await lire()).etat, 'date'); assert.match((await call(lien, { sans: true })).t, /n’est plus à jour/);
    /* réponse reçue par e-mail, avec son document */
    const form = new FormData(); form.set('ok', '1'); form.set('moyen', 'email'); form.set('fichier', new Blob(['%PDF-1.4 essai']), 'accord été.pdf');
    const r = await call(u + '/recu', { method: 'POST', form }); assert.equal(r.status, 200, r.t); assert.equal(r.j.x.etat, 'confirme'); assert.equal(r.j.x.conf.reponse.fichier, 'accord été.pdf');
    const f = await call(u + '/fichier'); assert.equal(f.h.get('content-type'), 'application/pdf'); assert.match(f.t, /%PDF/);
    assert.equal((await call(u + '/fichier', { sans: true })).status, 401);
    assert.equal((await call(u + '/recu', { method: 'DELETE' })).j.x.etat, 'afaire');
    const mauvais = new FormData(); mauvais.set('fichier', new Blob(['x']), 'page.html'); assert.equal((await call(u + '/recu', { method: 'POST', form: mauvais })).status, 400);
  } finally { srv.close(); }
});
