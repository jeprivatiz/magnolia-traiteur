'use strict';
/* Assistant vocal du site (Jean-Luc, 2026-12-13) : il connaît TOUT le catalogue visible, comprend « couscous partie »,
   « cocktail français », « paella partie »…, pose une question s'il hésite, ouvre la demande de devis s'il ne trouve rien,
   et ne lit jamais un nom de fournisseur. L'IA est simulée : on vérifie ce qu'on lui donne et ce qu'on garde de sa réponse. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const VOC = require('../server/vocal');

test('assistant vocal : recherche tolérante dans tout le catalogue et réponses sûres', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let reponseIa = '{}'; const prompts = [];
  const iaAsk = async p => { prompts.push(p); return reponseIa; };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let code = '';
  const dire = async (phrase, extra = {}) => {
    const r = await fetch(base + '/api/vocal', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1', 'x-vocal': code }, body: JSON.stringify({ phrase, page: '/', panier: [], ...extra }) });
    return { status: r.status, j: await r.json() };
  };
  try {
    await fetch(base + '/api/vocal/code', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: '{"code":"0000"}' }); /* le code se crée au premier usage */
    code = (await app.locals.store.get('site/reglages')).vocalCode;
    assert.match(code, /^\d{4}$/);
    /* recherche seule, sur le vrai catalogue */
    const c = await require('../server/catalogue').createCatalogue(app.locals.store).get();
    const liste = VOC.plateauxVocal(c), items = VOC.indexVocal(c, liste);
    const premier = q => VOC.chercher(items, q, 5)[0]?.id;
    const ids = q => VOC.chercher(items, q, 8).map(x => x.id);
    assert.equal(premier('Je voudrais une couscous partie'), 'page:saveurs-du-monde/couscous-party');
    assert.ok(ids('couscous partie').includes('couscous-royal'));
    assert.equal(premier('un cocktail français'), 'page:cocktails-buffets');
    assert.ok(!ids('un cocktail français').includes('page:plateaux-repas'));
    assert.equal(premier('des renseignements pour une paella partie'), 'page:saveurs-du-monde/paella-party');
    assert.equal(premier('paëlla party'), 'page:saveurs-du-monde/paella-party');
    assert.equal(premier('paela royal'), 'paella-royale'); /* faute de frappe */
    assert.equal(premier('plateaux de fruits de mer'), 'page:grand-large');
    assert.equal(premier('des sushis'), 'page:saveurs-du-monde/specialites-japonaises');
    assert.equal(premier('un buffet antillais pour 50 personnes'), 'page:saveurs-du-monde/buffet-antillais');
    assert.equal(premier('accras de morue'), VOC.chercher(items, 'acras morue', 1)[0].id);
    assert.equal(premier('louer des tables'), 'page:mobilier-a-la-location');
    assert.equal(premier('zone de livraison'), 'page:zone-de-livraison');
    assert.equal(premier('je veux un devis'), 'page:devis');
    assert.equal(premier('un gâteau d’anniversaire'), 'page:anniversaire');
    assert.ok(ids('un DJ').some(i => /^dj/.test(i)));
    assert.deepEqual(VOC.chercher(items, 'bonjour je voudrais', 5), []);

    /* « couscous partie » : la page Couscous party est donnée à l'IA, et son ouverture est acceptée */
    reponseIa = JSON.stringify({ actions: [{ type: 'ouvrir', id: 'page:saveurs-du-monde/couscous-party' }], reponse: 'Voici notre Couscous party.', question: false });
    let r = await dire('je voudrais une couscous partie');
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const p0 = prompts.at(-1);
    assert.match(p0, /page:saveurs-du-monde\/couscous-party \| Couscous party/);
    assert.match(p0, /couscous-royal \| Couscous royal \| fiche \| \d+,\d\d €/);
    assert.match(p0, /Ne dis JAMAIS « nous n'en avons pas »/);
    assert.deepEqual(r.j.actions, [{ type: 'ouvrir', href: '/saveurs-du-monde/couscous-party', nom: 'Couscous party' }]);
    /* on ne donne jamais à l'IA de prix d'achat ni de fournisseur */
    assert.ok(!/coutCents|fournisseur :|Auchan/i.test(p0.split('Règles importantes')[1].replace(/Ne cite jamais de fournisseur[^\n]*/, '')));

    /* « cocktail français » : la page Cocktails & buffets français arrive en tête de la recherche */
    reponseIa = JSON.stringify({ actions: [{ type: 'ouvrir', id: 'page:cocktails-buffets' }], reponse: 'Voici nos cocktails et buffets français.' });
    r = await dire('un cocktail français');
    const trouve = prompts.at(-1).split('Trouvé dans le catalogue')[1].split('\n')[1];
    assert.match(trouve, /^page:cocktails-buffets \| Cocktails & buffets français/);
    assert.equal(r.j.actions[0].href, '/cocktails-buffets');

    /* une fiche du catalogue événementiel s'ouvre (pas d'ajout au panier à l'aveugle) */
    reponseIa = JSON.stringify({ actions: [{ type: 'ajouter', slug: 'paella-royale', qte: 40 }], reponse: 'C’est noté.' });
    r = await dire('ajoute une paella royale pour 40');
    assert.equal(r.j.actions[0].type, 'ouvrir'); assert.equal(r.j.actions[0].href, '/saveurs-du-monde/paella-royale');
    assert.match(r.j.reponse, /choisissez la quantité/);

    /* question de précision : gardée, et la réponse du client est comprise avec la phrase d'avant */
    reponseIa = JSON.stringify({ actions: [], reponse: 'Plutôt un cocktail, un buffet ou un repas à table ?', question: true });
    r = await dire('c’est pour un mariage');
    assert.equal(r.j.question, true); assert.deepEqual(r.j.actions, []);
    reponseIa = JSON.stringify({ actions: [{ type: 'ouvrir', id: 'page:cocktails-buffets' }], reponse: 'Voici nos cocktails.' });
    r = await dire('un cocktail', { historique: [{ d: 'c’est pour un mariage', r: 'Plutôt un cocktail, un buffet ou un repas à table ?' }] });
    assert.match(prompts.at(-1), /Client : c’est pour un mariage\nToi : Plutôt un cocktail/);

    /* rien de faisable et pas de question : on ouvre la demande de devis au lieu de laisser le client sans réponse */
    reponseIa = JSON.stringify({ actions: [], reponse: 'Je ne suis pas sûr.' });
    r = await dire('un éléphant rose pour samedi');
    assert.deepEqual(r.j.actions, [{ type: 'devis' }]);
    assert.match(r.j.reponse, /demande de devis/);
    reponseIa = JSON.stringify({ actions: [{ type: 'ouvrir', id: 'page:devis' }], reponse: 'Voici le formulaire.' });
    assert.deepEqual((await dire('je veux un devis')).j.actions, [{ type: 'devis' }]);

    /* identifiants inventés rejetés ; un nom de fournisseur n'est jamais lu */
    reponseIa = JSON.stringify({ actions: [{ type: 'ouvrir', id: 'page:inconnue' }, { type: 'ouvrir', id: 'paella-royale' }], reponse: 'Notre paëlla vient de chez Metro.' });
    r = await dire('d’où vient la paella');
    assert.deepEqual(r.j.actions.map(a => a.href), ['/saveurs-du-monde/paella-royale']);
    assert.ok(!/metro/i.test(r.j.reponse));
  } finally { srv.close(); }
});
