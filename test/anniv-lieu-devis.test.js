'use strict';
/* Jean-Luc 2026-12-21 (R-2026-0131 Bruno, R-2026-0132 Marine) : deux demandes de la page Anniversaire avec des cases cochées
   (« Lieu de réception », « Buffet », « Antillais »…) restées sans devis, parce que le lieu de réception n'est pas un produit
   du catalogue et qu'un « groupe de danseurs antillais » introuvable bloquait tout. Désormais : un de nos lieux entre dans le
   devis estimatif, ce qui est introuvable est cité dans l'e-mail, et le devis part. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Anniversaire : lieu de réception et demande introuvable n’empêchent plus le devis estimatif', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, reponse = null;
  const iaAsk = async p => { if (!/compose sa commande/.test(p)) return '{}'; const l = p.split('Prestations :')[1].split('\n').find(x => /\d+,\d\d\s*€/.test(x) && /^buffet-antillais/.test(x)); return JSON.stringify(reponse(l.split('|')[0].trim(), p)); };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const date = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10);
  const demande = async (rep, body) => {
    reponse = rep; tache = null;
    const r = await call('/api/demandes', { method: 'POST', body: { email: 'client@example.test', tel: '0611223344', date, anniversaire: true, lignes: [], ...body } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    const l = (await call('/api/admin/demandes')).j;
    return (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
  };
  const devis = async id => { const j = (await call('/api/admin/devis/' + id)).j; return j.devis || j; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    let prompt = '';
    /* Bruno : seulement « Lieu de réception », petit budget, 50 pers., 91350 → devis avec un de nos lieux */
    const b = await demande((slug, p) => { prompt = p; return { articles: [], introuvables: ['lieu de réception'] }; },
      { prenom: 'bruno', nomFamille: 'fahrasmane', evenement: 'Anniversaire de mariage', invites: '50', cp: '91350', envies: ['Lieu de réception'], budget: 'Petit budget' });
    assert.doesNotMatch(prompt.split('Prestations :')[0], /Cases que le client a cochées lui-même : Lieu de réception/, 'la case lieu n’est pas envoyée à l’IA comme un produit');
    assert.equal(b.devisAuto.envoye, true, JSON.stringify(b.devisAuto));
    const db = await devis(b.devisAuto.devisId);
    const lieu = db.lignes.find(l => /^lieu-/.test(l.produit || ''));
    assert.ok(lieu && lieu.puCents > 0, 'un lieu avec son prix dans le devis');
    assert.ok(!(lieu.capaciteMax < 50), 'lieu assez grand');
    /* Marine : Buffet + Antillais + Lieu, danseurs antillais introuvables → devis buffet antillais + lieu, danseurs cités */
    let dj = '';
    const m = await demande((slug, p) => { dj = p.split('Prestations :')[1].split('\n').map(x => x.split('|')[0].trim()).find(x => /(^|-)dj(-|$)/.test(x)); return { articles: [{ slug, qte: 100, demande: 'Antillais' }], introuvables: ['lieu de réception pour 100 personnes avec espace extérieur (91, 94, 77)', 'groupe de danseurs antillais'] }; },
      { prenom: 'marine', nomFamille: 'bessol', evenement: 'Anniversaire', invites: '100', envies: ['Buffet', 'Antillais', 'Paëlla', 'Lieu de réception'], budget: 'Je verrai selon le devis', message: 'Bonjour je souhaiterais organiser une belle fête avec un groupe de danseurs antillais' });
    assert.equal(m.devisAuto.envoye, true, JSON.stringify(m.devisAuto));
    assert.deepEqual(m.devisAuto.aProposer, ['groupe de danseurs antillais']);
    const dm = await devis(m.devisAuto.devisId);
    assert.ok(dm.lignes.some(l => /^lieu-/.test(l.produit || '')), 'lieu dans le devis');
    assert.ok(dm.lignes.some(l => /buffet-antillais/.test(l.produit || '')), 'buffet antillais dans le devis');
    assert.ok(!dm.lignes.some(l => l.produit === dj), 'rien mis à la place des danseurs');
    assert.ok(dm.lignes.some(l => l.note && /danseurs antillais.*nous revenons vers vous pour vous donner l’information/.test(l.designation)), 'explication au client sur le devis');
    /* rien de trouvé du tout, pas de lieu demandé : toujours à faire à la main */
    const r = await demande(() => ({ articles: [], introuvables: ['groupe de danseurs antillais'] }),
      { prenom: 'leo', nomFamille: 'roy', evenement: 'Anniversaire', invites: '30', envies: ['DJ et animation'], message: 'Un groupe de danseurs antillais' });
    assert.equal(r.devisAuto.envoye, false);
    assert.match(r.devisAuto.raisons.join(' '), /danseurs antillais/);
    /* reprise du 21/12 : la demande R-2026-0132 restée sans devis reçoit le sien, une seule fois */
    const st = app.locals.store;
    const x = (await st.list('demandes')).find(y => y.data.ref === r.ref);
    await st.set('demandes/' + x.id, { ...x.data, ref: 'R-2026-0132', envies: ['Buffet', 'Antillais', 'Lieu de réception'], evenement: { ...x.data.evenement, invites: 100 } });
    reponse = slug => ({ articles: [{ slug, qte: 100, demande: 'Antillais' }], introuvables: ['groupe de danseurs antillais'] });
    const faits = await app.locals.renvoyerAnniv1221();
    assert.equal(faits.length, 1); assert.equal(faits[0].envoye, true, JSON.stringify(faits));
    assert.equal(await app.locals.renvoyerAnniv1221(), null, 'une seule fois');
  } finally { srv.close(); }
});
