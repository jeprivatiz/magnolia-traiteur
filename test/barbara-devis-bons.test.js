'use strict';
/* Barbara (Jean-Luc 2026-12-12) : prend tous les renseignements avant le devis, puis prépare le bon de commande
   et le bon de livraison de l’écran Bon de commande, après le oui. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : renseignements du devis, bon de commande et bon de livraison', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null; const vus = [];
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ system, messages }) => { vus.push({ system: [].concat(system).map(b => b.text ?? b).join('\n'), messages }); return scenario(messages); }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  /* l'IA appelle l'outil, on garde ce que l'outil lui a répondu */
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Très bien.' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    assert.match(vus.length ? vus[0].system : (await parle('bonjour', () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bonjour.' }] })), vus[0].system), /DEVIS ET BONS/);

    /* 1. devis demandé sans renseignements : pas de carte, Barbara doit demander */
    let r = await parle('Fais-moi un devis', outil('proposer_devis', { consignes: 'un buffet' }));
    assert.equal(r.propositions?.length || 0, 0);
    assert.ok(retour.aDemander.includes('la date') && retour.aDemander.includes('le nombre d’invités') && retour.aDemander.includes('le prénom et le nom du client'), JSON.stringify(retour));
    /* la fiche « Devis en préparation » (à côté de Barbara sur ordinateur) dit ce qu'il reste à demander */
    assert.equal(r.dossier.type, 'devis');
    assert.ok(r.dossier.items.find(x => x.label === 'Date').aDemander);

    /* 2. tout est donné : carte avec le récapitulatif, rien de créé avant le oui */
    const infos = { prenom: 'Paul', nom: 'Martin', tel: '06 11 22 33 44', typeEvenement: 'Mariage', date: '2027-06-12', heure: '19:30', ville: 'Massy', invites: 80, prestations: 'buffet antillais' };
    /* règle Jean-Luc : produits EXACTS demandés, sinon pas de carte */
    r = await parle('Paul Martin…', outil('proposer_devis', infos));
    assert.equal(r.propositions?.length || 0, 0); assert.match(retour.erreur, /outil produit/);
    r = await parle('Le produit ?', outil('produit', { texte: 'zorglubinette' }));
    assert.equal(retour.trouve, 'aucun'); assert.match(retour.erreur, /ne trouve pas/);
    r = await parle('Le produit ?', outil('produit', { texte: 'accras' }));
    const pa = retour.produits[0];
    r = await parle('Paul Martin, 06 11 22 33 44, mariage le 12 juin 2027 à Massy, 80 invités, accras', outil('proposer_devis', { ...infos, produits: [{ produitId: pa.produitId }] }));
    const pd = r.propositions[0];
    assert.equal(pd.articles.length, 1, 'seulement le produit demandé'); assert.ok(pd.articles[0].qte >= pa.minimum);
    /* hors catalogue, ajouté au dernier moment : ligne libre avec ou sans prix */
    r = await parle('Ajoute une arche de ballons à 120 euros et 2 photophores', outil('proposer_devis', { ...infos, produits: [{ produitId: pa.produitId }], lignesLibres: [{ designation: 'Arche de ballons', prixTTC: 120 }, { designation: 'Photophores', qte: 2 }] }));
    const lib = r.propositions[0].libres;
    assert.equal(lib.length, 2); assert.equal(lib[0].puCents, 12000); assert.ok(!lib[0].prixAConfirmer);
    assert.equal(lib[1].puCents, 0); assert.ok(lib[1].prixAConfirmer); assert.equal(lib[1].qte, 2);
    assert.match(r.propositions[0].consignes, /Hors catalogue : Arche de ballons/);
    r = await parle('Seulement une arche', outil('proposer_devis', { ...infos, lignesLibres: [{ designation: 'Arche de ballons' }] }));
    assert.equal(r.propositions[0].libres.length, 1);
    r = await parle('Et ça', outil('proposer_devis', { ...infos, produits: [{ produitId: 'pas-un-produit' }] }));
    assert.match(retour.erreur, /introuvable/);
    r = await parle('Paul Martin, 06 11 22 33 44, mariage le 12 juin 2027 à Massy, 80 invités, accras', outil('proposer_devis', { ...infos, produits: [{ produitId: pa.produitId }] }));
    assert.equal(r.dossier.items.find(x => x.label === 'Date').v, '12/06/2027');
    assert.equal(pd.type, 'devis'); assert.equal(pd.client, 'Paul Martin'); assert.equal(pd.tel, '06 11 22 33 44');
    assert.match(pd.consignes, /Mariage/); assert.match(pd.consignes, /12 juin 2027 à 19 h 30/); assert.match(pd.consignes, /Invités : 80/);
    assert.equal((await app.locals.store.list('devis')).length, 0);

    /* 3. « prépare quand même » : carte avec ce qui reste à compléter */
    r = await parle('Prépare quand même', outil('proposer_devis', { prenom: 'Léa', nom: 'Petit', prestations: 'cocktail', horsCatalogue: true, manquantsAcceptes: true }));
    assert.ok(r.propositions[0].manque.includes('la date'));

    /* 4. bons : un devis signé */
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents >= 1000 && x.statut !== 'masque' && !(x.groupes || []).some(g => !g.facultatif));
    const qte = Math.max(Math.ceil(200000 / p.prixCents), p.min || 1);
    assert.equal((await call('/api/demandes', { method: 'POST', body: { nom: 'Marcel Durand', email: 'marcel@example.test', tel: '06 12 34 56 78', evenement: 'Mariage', date: '2027-06-12', invites: 80, cp: '91140', ville: 'Villebon-sur-Yvette', lignes: [{ slug: p.slug, qte }] } })).status, 200);
    const dem = (await call('/api/admin/demandes')).j.find(d => /Marcel/i.test(d.contact?.nom));
    const res = await call('/api/admin/actions/reserver/' + dem.id, { method: 'POST', body: { montantCents: 100000, moyen: 'Chèque' } });
    assert.equal(res.status, 200, JSON.stringify(res.j));
    const id = res.j.devisId;

    r = await parle('Fais le bon de livraison de Durand', outil('proposer_bons', { devis: 'Durand', bons: 'les_deux' }));
    assert.equal(r.propositions?.length || 0, 0);
    assert.ok(retour.aDemander.includes('l’heure de livraison') && retour.aDemander.includes('les allergies (ou « aucune »)'), JSON.stringify(retour));
    assert.equal(r.dossier.type, 'bons'); assert.equal(r.dossier.devisId, id, 'l’écran Bon de commande de ce devis s’ouvre à côté');
    /* une question à la fois : la première case qui manque clignote, puis la suivante */
    const p1 = r.dossier.prochaine; assert.ok(p1, JSON.stringify(r.dossier.items));
    assert.equal(retour.prochaineQuestion, r.dossier.items.find(x => x.cle === p1).label);
    assert.equal(r.dossier.items.find(x => x.cle === 'livraison').champ, 'horaires.livraison');
    r = await parle('18 h', outil('proposer_bons', { devis: 'Durand', adresse: '3 rue des Lilas', heureLivraison: '18:00' }));
    assert.notEqual(r.dossier.prochaine, p1); assert.ok(!['adresse', 'livraison'].includes(r.dossier.prochaine));
    assert.equal(r.dossier.items.find(x => x.cle === 'livraison').brut, '18 h');
    /* le numéro dit seul (« le 1 ») suffit, et l'écran ouvert à côté est connu de Barbara */
    const num = (await app.locals.store.get('devis/' + id)).numero;
    scenario = outil('proposer_bons', { devis: String(+num.match(/\d+$/)[0]) });
    r = (await call('/api/admin/barbara', { method: 'POST', body: { message: 'le ' + num, ecran: '#/prepa/' + id } })).j;
    assert.equal(r.dossier?.devisId, id, JSON.stringify(retour));
    assert.match(JSON.stringify(vus[vus.length - 1].messages), /Écran ouvert à côté de toi : l’écran Bon de commande/);
    /* case tapée à la main sur la page de gauche (Jean-Luc : « qu'elle détecte ce qu'on a tapé à l'écran ») : comptée comme dite */
    scenario = outil('proposer_bons', { devisId: id });
    r = (await call('/api/admin/barbara', { method: 'POST', body: { message: '[Tapé à l’écran] Départ du laboratoire : 16 h 30', ecran: '#/prepa/' + id, saisies: { devisId: id, champs: { 'horaires.depart': '16 h 30', 'contactSurPlace': 'Marcel 06 12 34 56 78' } } } })).j;
    assert.equal(r.dossier.items.find(x => x.cle === 'depart').v, '16 h 30');
    assert.equal(r.dossier.items.find(x => x.cle === 'contactSurPlace').v, 'Marcel 06 12 34 56 78');
    assert.ok(!retour.aDemander.some(x => /départ|contacter/.test(x)), JSON.stringify(retour.aDemander));
    assert.notEqual(r.dossier.prochaine, 'depart');
    assert.match(vus[vus.length - 1].system, /CASE TAPÉE À L’ÉCRAN/);
    /* une saisie d'un autre devis n'est pas mélangée */
    scenario = outil('proposer_bons', { devisId: id });
    r = (await call('/api/admin/barbara', { method: 'POST', body: { message: 'et alors', saisies: { devisId: 'autre', champs: { 'horaires.depart': '9 h' } } } })).j;
    assert.notEqual(r.dossier.items.find(x => x.cle === 'depart').v, '9 h');

    r = await parle('Livraison à 18 h, départ 16 h 30, 3 rue des Lilas, contact Marcel 06 12 34 56 78, rez-de-chaussée, pas d’allergie', outil('proposer_bons', { devis: 'Durand', bons: 'les_deux', heureLivraison: '18:00', heureDepart: '16h30', adresse: '3 rue des Lilas', contactSurPlace: 'Marcel Durand 06 12 34 56 78', acces: 'Rez-de-chaussée, parking devant', allergies: 'aucune', ajouts: [{ designation: 'Glaçons supplémentaires', qte: 2, unite: 'sac' }] }));
    const pb = r.propositions[0];
    assert.equal(pb.type, 'bons'); assert.equal(pb.devisId, id); assert.equal(pb.nonSigne, false);
    assert.equal(pb.champs.livraison, '18 h'); assert.equal(pb.champs.depart, '16 h 30'); assert.equal(pb.champs.date, '2027-06-12');
    assert.ok(pb.nbProduits >= 1); assert.deepEqual(pb.ajouts, [{ designation: 'Glaçons supplémentaires', qteDevis: 2, unite: 'sac' }]);
    assert.equal(await app.locals.store.get('prepas/' + id), null, 'rien d’enregistré avant le oui');

    /* le oui : ce que fait l'écran (preparerBons) */
    const g = (await call('/api/admin/prepa/' + id)).j.bon;
    Object.assign(g.evenement, { adresse: pb.champs.adresse }); Object.assign(g.horaires, { livraison: pb.champs.livraison, depart: pb.champs.depart });
    Object.assign(g, { contactSurPlace: pb.champs.contactSurPlace, acces: pb.champs.acces, allergies: pb.champs.allergies });
    assert.equal((await call('/api/admin/prepa/' + id, { method: 'PUT', body: g })).status, 200);
    const cmd = await call('/api/admin/prepa/' + id + '/document'), liv = await call('/api/admin/prepa/' + id + '/document?livraison=1');
    assert.match(cmd.j, /BON DE PRÉPARATION DE COMMANDE/); assert.match(cmd.j, /16 h 30/);
    assert.match(liv.j, /BON DE LIVRAISON/); assert.match(liv.j, /3 rue des Lilas/); assert.match(liv.j, /Rez-de-chaussée/);

    /* devis inconnu */
    await parle('Bon pour Zorglub', outil('proposer_bons', { devis: 'Zorglub' }));
    assert.match(retour.erreur, /Aucun devis/);
  } finally { srv.close(); }
});

test('numéro de devis dit ou tapé', () => {
  const { numeroVa } = require('../server/barbara');
  assert.ok(numeroVa('D-2026-0012', '12')); assert.ok(numeroVa('D-2026-0012', 'numéro 2026 12')); assert.ok(numeroVa('D-2026-0012', 'D-2026-0012'));
  assert.ok(!numeroVa('D-2026-0112', '12')); assert.ok(!numeroVa('D-2026-0012', ''));
});

test('Barbara : la page de gauche montre ce dont on parle, produit et modification de fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous l’affiche à gauche.' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await app.locals.store.set('clients/c1', { id: 'c1', nom: 'Martine DUPONT', tel: '0611' });
    let r = await parle('Montre-moi le champagne', outil('produit', { texte: 'champagne' }));
    assert.ok(retour.nombre >= 1, JSON.stringify(retour));
    const pid = retour.produits[0].produitId;
    assert.equal(r.montrer.lien, '#/catalogue/' + pid);
    r = await parle('Le dossier de Martine', outil('dossier_client', { clientId: 'c1' }));
    assert.equal(r.montrer.lien, '#/clients/c1');
    r = await parle('Mon agenda', outil('agenda', { du: '2026-12-01', au: '2026-12-31' }));
    assert.equal(r.montrer.lien, '#/agenda/p/2026-12-01_2026-12-31', 'agenda : la période demandée, en colonnes');
    /* modification : carte + fiche à gauche avec avant / après, rien d'enregistré */
    const avant = (await call('/api/admin/produits/' + pid)).j;
    r = await parle('Passe-le à 99 euros', outil('proposer_modif_produit', { produitId: pid, prixTTC: 99 }));
    assert.equal(r.propositions[0].type, 'produit'); assert.equal(r.propositions[0].changements[0].cents, 9900);
    assert.equal(r.dossier.type, 'produit'); assert.equal(r.dossier.items[0].champ, 'prix');
    assert.equal(r.montrer.lien, '#/catalogue/' + pid);
    assert.equal((await call('/api/admin/produits/' + pid)).j.prixCents, avant.prixCents, 'rien d’enregistré avant le oui');
    /* liste par critère, masqués compris : produits sans prix → grille des prix manquants à gauche */
    const tous = (await call('/api/admin/produits')).j.filter(p => !p.fusionneDans);
    const sp = tous.filter(p => p.prixCents == null);
    r = await parle('Affiche-moi les produits sans prix', outil('liste_produits', { critere: 'sans_prix' }));
    assert.equal(retour.nombre, sp.length); assert.equal(retour.masques, sp.filter(p => p.statut === 'masque').length);
    assert.equal(r.montrer.lien, '#/catalogue?sansprix=1');
    r = await parle('Ceux qui ne sont pas sur le site', outil('liste_produits', { critere: 'sans_prix', site: 'masque' }));
    assert.equal(retour.nombre, sp.filter(p => p.statut === 'masque').length);
    assert.equal(r.montrer.lien, '#/catalogue?sansprix=1&site=masque');
    assert.ok(retour.produits.every(p => p.statut === 'masqué'));
  } finally { srv.close(); }
});

test('Barbara : modifier un devis déjà fait, effacer un devis raté (oui obligatoire, signé verrouillé)', async () => {
  let ajout = '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), iaAsk: async () => JSON.stringify({ operations: [{ op: 'quantite', ligne: 0, qte: 20 }, ...(ajout ? [{ op: 'ajouter', slug: ajout, qte: 10 }] : [])], explication: 'Accras passés à 20.' }), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je modifie le devis ?' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const L = [{ designation: 'Accras de morue', qte: 10, unite: 'pièce', puCents: 150, tva: 10 }];
    await app.locals.store.set('devis/v_a', { id: 'v_a', numero: 'D-2026-0101', statut: 'envoye', clientNom: 'Paul MARTIN', lignes: L, evenement: { date: '2027-01-10', invites: 10, lieu: 'Massy' }, createdAt: '2026-12-01' });
    await app.locals.store.set('devis/v_s', { id: 'v_s', numero: 'D-2026-0102', statut: 'accepte', clientNom: 'Léa PETIT', lignes: L, evenement: {}, createdAt: '2026-12-01' });
    let r = await parle('Dans le devis 101, mets 20 accras et déplace au 12 janvier', outil('proposer_modif_devis', { devis: '101', consigne: 'mets 20 accras', date: '2027-01-12' }));
    const p = r.propositions[0];
    assert.equal(p.type, 'devis_modif'); assert.equal(p.devisId, 'v_a');
    assert.ok(p.changements.some(c => /quantité 10 → 20/.test(c.texte)) && p.changements.some(c => /Date : 10\/01\/2027 → 12\/01\/2027/.test(c.texte)), JSON.stringify(p.changements));
    assert.equal(p.avantCents, 1500); assert.equal(p.apresCents, 3000); assert.equal(p.evenement.date, '2027-01-12');
    assert.equal(r.montrer.lien, '#/devis/v_a'); assert.equal(r.dossier.type, 'devis_modif');
    assert.equal((await app.locals.store.get('devis/v_a')).lignes[0].qte, 10, 'rien d’enregistré avant le oui');
    /* l'IA ajoute un produit non demandé : retiré et signalé ; demandé exactement : gardé */
    const pv = (await app.locals.catalogue.get()).produits.find(x => x.statut !== 'masque' && x.prixCents > 0);
    ajout = pv.slug;
    r = await parle('Dans le devis 101, mets 20 accras', outil('proposer_modif_devis', { devis: '101', consigne: 'mets 20 accras' }));
    assert.deepEqual(retour.nonAjoutes.length, 1); assert.ok(!r.propositions[0].lignes.some(l => l.produit === pv.slug));
    r = await parle('Ajoute ce produit', outil('proposer_modif_devis', { devis: '101', consigne: 'ajoute ' + pv.titre, produits: [{ produitId: pv.id || pv.slug }] }));
    assert.ok(r.propositions[0].lignes.some(l => l.produit === pv.slug) && !retour.nonAjoutes);
    r = await parle('Ajoute un gâteau de la pâtisserie, sans prix', outil('proposer_modif_devis', { devis: '101', lignesLibres: [{ designation: 'Gâteau de la pâtisserie' }] }));
    assert.ok(r.propositions[0].lignes.some(l => l.designation === 'Gâteau de la pâtisserie' && l.prixAConfirmer && l.puCents === 0));
    assert.ok(r.propositions[0].changements.some(c => /prix à confirmer/.test(c.texte)));
    /* frais de livraison : pas au catalogue, mais posés sur le devis (Jean-Luc 2026-12-30) */
    for (const input of [{ fraisLivraison: 85 }, { lignesLibres: [{ designation: 'Frais de livraison', prixTTC: 85 }] }]) {
      r = await parle('Ajoute 85 € de livraison', outil('proposer_modif_devis', { devis: '101', ...input }));
      const lv = r.propositions[0].lignes.filter(l => l.livraison); assert.equal(lv.length, 1); assert.equal(lv[0].puCents, 8500); assert.equal(lv[0].tva, 20);
      assert.ok(r.propositions[0].changements.some(c => /Frais de livraison : 85/.test(c.texte)));
    }
    r = await parle('Livraison offerte', outil('proposer_modif_devis', { devis: '101', livraisonOfferte: true }));
    assert.ok(r.propositions[0].lignes.some(l => l.livraison && l.offert));
    /* commercial : Barbara ne change pas le montant ; elle offre seulement si la marge reste d'au moins 40 % (Jean-Luc 2026-12-30) */
    { const chef = cookie, st = app.locals.store, va = await st.get('devis/v_a');
      await call('/api/admin/actions/equipe', { method: 'POST', body: { nom: 'romain goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: { toutes: true } } });
      cookie = ''; await call('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'provisoire-123' } });
      const poser = cout => st.set('devis/v_a', { ...va, lignes: [{ designation: 'Buffet', qte: 10, unite: 'pièce', puCents: 5000, coutCents: cout, tva: 10 }, { designation: 'Livraison et reprise', qte: 20, unite: 'km', puCents: 80, coutCents: 100, tva: 20, livraison: true }] });
      for (const [cout, input, re] of [[2000, { fraisLivraison: 20 }, /Seuls Jean-Luc et Stéphanie/], [2000, { fraisLivraison: 0 }, /Seuls Jean-Luc/], [4000, { livraisonOfferte: true }, /au moins 40 %/]]) { await poser(cout); r = await parle('livraison', outil('proposer_modif_devis', { devis: '101', ...input })); assert.match(retour.erreur, re); assert.ok(!(r.propositions || []).length); }
      await poser(2000); r = await parle('Offre la livraison', outil('proposer_modif_devis', { devis: '101', livraisonOfferte: true })); assert.ok(r.propositions[0].lignes.some(l => l.offerteCom && l.puCents === 0), JSON.stringify(retour));
      await st.set('devis/v_a', va); cookie = chef; }
    ajout = '';
    r = await parle('Modifie le devis 102', outil('proposer_modif_devis', { devis: '102', consigne: 'mets 20 accras' }));
    assert.ok(retour.verrouille && !(r.propositions || []).length);
    /* effacer : carte, rien avant le oui ; signé refusé */
    r = await parle('Efface le devis 101, il est faux', outil('proposer_effacer_devis', { devis: '101', raison: 'devis faux' }));
    assert.equal(r.propositions[0].type, 'devis_effacer'); assert.ok(await app.locals.store.get('devis/v_a'));
    assert.equal((await call('/api/admin/devis/v_a', { method: 'DELETE' })).status, 200);
    r = await parle('Efface le devis 102', outil('proposer_effacer_devis', { devis: '102' }));
    assert.ok(retour.verrouille && !(r.propositions || []).length);
  } finally { srv.close(); }
});
