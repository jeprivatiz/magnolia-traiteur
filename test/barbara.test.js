'use strict';
/* Barbara, l'assistante du back-office : l'IA est simulée. On vérifie qu'elle lit le vrai CRM (avec les droits de la personne),
   qu'elle peut ouvrir une fiche et PROPOSER un e-mail sans rien envoyer, et que l'envoi ne part qu'avec la confirmation. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : briefing, recherche client, ouverture de fiche, proposition puis envoi confirmé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = [];
  let scenario = null;
  const iaChat = async ({ system, messages, tools }) => { vus.push({ system: [].concat(system).map(b => b.text ?? b).join('\n'), messages, tools }); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/admin/barbara', { method: 'POST', body: { message: 'bonjour' } })).status, 401, 'réservé à l’équipe');
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* un client + une demande du site */
    const st = app.locals.store;
    await st.set('clients/c_dup', { id: 'c_dup', nom: 'Martine DUPONT', email: 'martine@example.test', tel: '0612345678', societe: 'Dupont SA' });
    const demain = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    await st.set('demandes/d1', { id: 'd1', ref: 'MG-1', clientId: 'c_dup', statut: 'demande', createdAt: new Date().toISOString(), contact: { nom: 'Martine DUPONT', tel: '0612345678' }, evenement: { type: 'Mariage', date: demain, invites: 80, ville: 'Massy' } });

    const il3j = new Date(Date.now() - 3 * 864e5).toISOString();
    await st.set('demandes/d2', { id: 'd2', ref: 'MG-2', clientId: 'c_dup', statut: 'devis_envoye', priseEnCharge: il3j, commercial: 'Romain GOUJON', createdAt: il3j, historique: [{ statut: 'demande', at: il3j }], contact: { nom: 'Paul LEROY' }, evenement: { type: 'Anniversaire', date: demain, invites: 30 } });
    await st.set('devis/v2', { id: 'v2', numero: 'D-2', demandeId: 'd2', clientId: 'c_dup', statut: 'envoye', envoyeLe: il3j, createdAt: il3j, lignes: [{ designation: 'Buffet', qte: 30, puCents: 2000, tva: 10 }] });
    /* 1) briefing : la situation du jour est jointe d'avance ; une seule réponse de l'IA */
    scenario = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: '**Bonjour.** Une nouvelle demande : Martine Dupont, mariage de 80 personnes. Je vous ouvre la demande ?' }] });
    const b = await call('/api/admin/barbara', { method: 'POST', body: { briefing: true } });
    assert.equal(b.status, 200, JSON.stringify(b.j));
    const premier = [].concat(vus[0].messages[0].content).map(b => b.text ?? b).join('\n');
    assert.match(premier, /Situation du jour/);
    assert.match(premier, /Martine DUPONT/, 'la nouvelle demande est dans la situation');
    assert.match(premier, /pageAccueil/, 'état du site joint');
    const sc = JSON.parse(premier.split('[Situation du jour, lue à l’instant dans le CRM]\n')[1]).suiviClient;
    assert.equal(sc.equipe.enRouge, 1, 'opportunité au rouge (devis envoyé il y a 3 jours sans nouvelles)');
    assert.equal(sc.opportunitesEnRouge[0].client, 'Paul LEROY');
    assert.match(vus[0].system, /vous allez bien/);
    assert.ok(!/\*\*/.test(b.j.texte), 'pas de markdown lu à voix haute');
    assert.match(vus[0].system, /BARBARA/);
    assert.ok(vus[0].tools.some(t => t.name === 'proposer_email'));

    /* 2) « montre-moi le client Dupont » : chercher, ouvrir la fiche */
    let n = 0;
    scenario = messages => {
      n++;
      if (n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'chercher_client', input: { texte: 'dupont' } }] };
      if (n === 2) {
        const r = JSON.parse(messages[messages.length - 1].content[0].content);
        assert.equal(r.clients[0].id, 'c_dup');
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'dossier_client', input: { clientId: 'c_dup' } }, { type: 'tool_use', id: 't3', name: 'ouvrir_ecran', input: { lien: '#/clients/c_dup' } }] };
      }
      const r = JSON.parse(messages[messages.length - 1].content[0].content);
      assert.equal(r.fiche.nom, 'Martine DUPONT');
      assert.ok(r.historique.some(e => /MG-1/.test(e.quoi)), 'historique lu');
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous ouvre la fiche de Martine Dupont.' }] };
    };
    const m = await call('/api/admin/barbara', { method: 'POST', body: { message: 'montre-moi le client Dupont', historique: [{ role: 'user', texte: 'le point' }, { role: 'assistant', texte: b.j.texte }] } });
    assert.equal(m.status, 200, JSON.stringify(m.j));
    assert.deepEqual(m.j.ouvrir, { lien: '#/clients/c_dup', libelle: '' });
    assert.ok(m.j.evoques.some(e => e.id === 'c_dup'));

    /* 3) proposition d'e-mail : rien n'est envoyé */
    const avant = (await st.list('_outbox')).length;
    scenario = () => n++ % 2 === 1
      ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't9', name: 'proposer_email', input: { clientId: 'c_dup', sujet: 'Votre mariage', texte: 'Bonjour Martine,\nOù en êtes-vous ?' } }] }
      : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous ai préparé un e-mail. Je l’envoie ?' }] };
    n = 1;
    const p = await call('/api/admin/barbara', { method: 'POST', body: { message: 'propose-lui un mail', evoques: m.j.evoques } });
    assert.equal(p.status, 200, JSON.stringify(p.j));
    assert.equal(p.j.propositions.length, 1);
    assert.equal(p.j.propositions[0].email, 'martine@example.test');
    assert.equal((await st.list('_outbox')).length, avant, 'aucun envoi sans confirmation');
    assert.match(JSON.stringify(vus[vus.length - 1].messages), /c_dup/, 'dossiers évoqués rappelés à Barbara');

    /* 4) la personne dit oui : envoi + note dans l'historique */
    const e = await call('/api/admin/barbara/envoyer', { method: 'POST', body: { canal: 'email', clientId: 'c_dup', sujet: 'Votre mariage', texte: 'Bonjour Martine' } });
    assert.equal(e.status, 200, JSON.stringify(e.j));
    assert.ok((await st.list('_outbox')).length > avant);
    assert.ok(((await st.get('clients/c_dup')).journal || []).some(j => /Barbara/.test(j.texte)));

    /* écran inconnu refusé */
    scenario = messages => messages[messages.length - 1].role === 'user' && typeof messages[messages.length - 1].content === 'string'
      ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'x', name: 'ouvrir_ecran', input: { lien: 'https://evil.test' } }] }
      : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] };
    const o = await call('/api/admin/barbara', { method: 'POST', body: { message: 'ouvre', historique: [{ role: 'user', texte: 'a' }, { role: 'assistant', texte: 'b' }] } });
    assert.equal(o.j.ouvrir, null);

    /* un commercial (même avec « Voir toutes les opportunités ») ne voit avec Barbara que les siennes + les non attribuées */
    await st.set('demandes/d3', { id: 'd3', ref: 'MG-3', statut: 'devis_envoye', priseEnCharge: il3j, commercial: 'Hermine DURAND', createdAt: il3j, historique: [{ statut: 'demande', at: il3j }], contact: { nom: 'Zoé AUTRE' }, evenement: { type: 'Mariage', date: demain, invites: 50 } });
    await st.set('devis/v3', { id: 'v3', numero: 'D-3', demandeId: 'd3', statut: 'envoye', envoyeLe: il3j, createdAt: il3j, commercial: { nom: 'Hermine DURAND' }, lignes: [{ designation: 'Buffet', qte: 50, puCents: 2000, tva: 10 }] });
    assert.equal((await call('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Romain', nomFamille: 'GOUJON', email: 'romain@magnolia.test', password: 'provisoire-123', droits: { toutes: true } } })).status, 200);
    scenario = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
    let k = vus.length;
    await call('/api/admin/barbara', { method: 'POST', body: { briefing: true } });
    assert.match(JSON.stringify(vus[k].messages[0].content), /Zoé AUTRE/, 'l’administrateur voit tout');
    const cookieChef = cookie; cookie = '';
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'provisoire-123' } })).status, 200);
    k = vus.length;
    const rb = await call('/api/admin/barbara', { method: 'POST', body: { briefing: true } });
    assert.equal(rb.status, 200, JSON.stringify(rb.j));
    const vuR = JSON.stringify(vus[k].messages[0].content);
    assert.match(vuR, /Paul LEROY/, 'ses opportunités');
    assert.match(vuR, /Martine DUPONT/, 'les non attribuées');
    assert.ok(!/Zoé AUTRE|D-3/.test(vuR), 'jamais celles d’un autre commercial');
    assert.match(vus[k].system, /SES opportunités/);
    assert.equal((await call('/api/admin/demandes')).j.some(d => d.id === 'd3'), true, 'hors Barbara, la case « Voir toutes » reste valable');
    cookie = cookieChef;

    const site = await call('/api/admin/barbara/site');
    assert.equal(site.status, 200);
    assert.equal(site.j.pageAccueil.ok, true, JSON.stringify(site.j.pageAccueil));
  } finally { srv.close(); }
});
