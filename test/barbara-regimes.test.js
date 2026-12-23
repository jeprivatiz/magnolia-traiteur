'use strict';
/* Barbara (Jean-Luc 2026-12-23) : composition des menus, allergènes et régimes ; devis sur mesure en retirant ce qui ne convient pas. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RG = require('../server/regimes');

test('juger : « ok » seulement si c’est écrit sur une fiche', () => {
  const b = RG.besoins({ allergenes: ['lactose'] });
  assert.deepEqual(b.allergenes, ['Lait']); assert.equal(RG.texteBesoins(b), 'sans lait ni lactose');
  assert.equal(RG.juger({ nom: 'Riz pilaf', allergenes: [], source: 'absent' }, b).etat, 'a_verifier', 'rien de renseigné');
  assert.equal(RG.juger({ nom: 'Magret', allergenes: ['Gluten'], source: 'auto' }, b).etat, 'a_verifier', 'coché d’office');
  assert.equal(RG.juger({ nom: 'Salade', allergenes: ['Gluten'], source: 'fiche' }, b).etat, 'ok');
  assert.equal(RG.juger({ nom: 'Riz', allergenes: [], source: 'fiche' }, b).etat, 'ok', 'aucun des 14');
  assert.equal(RG.juger({ nom: 'Gratin dauphinois', allergenes: [], source: 'absent' }, b).etat, 'non');
  assert.equal(RG.juger({ nom: 'Gratin dauphinois', allergenes: ['Gluten'], source: 'fiche' }, b).etat, 'a_verifier', 'fiche qui oublie le lait');
  assert.equal(RG.juger({ nom: 'X', allergenes: ['Lait'], source: 'fiche' }, b).etat, 'non');
});
test('juger : régimes et aliments', () => {
  const j = (nom, regime, x = {}) => RG.juger({ nom, allergenes: [], source: 'fiche', ...x }, RG.besoins({ regimes: [regime] })).etat;
  assert.equal(j('Jambon de Noël', 'sans_porc'), 'non'); assert.equal(j('Poulet rôti', 'sans_porc'), 'a_verifier');
  assert.equal(j('Poulet rôti', 'halal'), 'a_verifier'); assert.equal(j('Poulet rôti', 'halal', { halal: true }), 'ok');
  assert.equal(j('Accras de morue', 'vegetarien'), 'non'); assert.equal(j('Houmous', 'vegetarien', { regime: 'vegan' }), 'ok');
  assert.equal(j('Salade de feta', 'vegan', { regime: 'vegetarien' }), 'non'); assert.equal(j('Houmous', 'casher', { regime: 'vegan' }), 'a_verifier');
  const k = RG.besoins({ aliments: ['kiwi', 'sans gluten'], regimes: ['vegane'] });
  assert.deepEqual([k.aliments, k.allergenes, k.regimes], [['kiwi'], ['Gluten'], ['vegan']]);
  assert.equal(RG.juger({ nom: 'Tarte aux kiwis', allergenes: [], source: 'fiche' }, RG.besoins({ aliments: ['kiwi'] })).etat, 'non');
  assert.equal(RG.juger({ nom: 'Tarte aux fruits', allergenes: [], source: 'fiche' }, RG.besoins({ aliments: ['kiwi'] })).etat, 'a_verifier');
});

test('Barbara : composition, adaptation d’un devis, page du client et bon de cuisine', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '', retour = null;
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const outil = async (name, input) => { let n = 0; scenario = msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Très bien.' }] }; }; const r = await call('/api/admin/barbara', { method: 'POST', body: { message: 'question' } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const store = app.locals.store, F = { rubrique: 'carte-magnolia', statut: 'visible', tva: 10, unite: 'personne', min: 1, photos: [] };
    const O = (id, label) => ({ id, label, supCents: 0 });
    for (const p of [
      { ...F, id: 'essai-menu', slug: 'essai-menu', titre: 'Menu Essai', prixCents: 3000, allergenes: ['Lait'], groupes: [
        { id: 'entree', titre: 'Votre entrée · 1 au choix', max: 1, exact: true, options: [O('v', 'Velours de brebis essai'), O('s', 'Salade claire essai'), O('m', 'Mystère essai')] },
        { id: 'plat', titre: 'Votre plat · 1 au choix', max: 1, exact: true, options: [O('g', 'Gratin doré essai'), O('r', 'Rôti nature essai')] }] },
      { ...F, id: 'e1', slug: 'e1', titre: 'Velours de brebis essai', prixCents: 900, rangement: 'entrees', allergenes: ['Lait'] },
      { ...F, id: 'e2', slug: 'e2', titre: 'Salade claire essai', prixCents: 800, rangement: 'entrees', allergenes: ['Moutarde'] },
      { ...F, id: 'e3', slug: 'e3', titre: 'Rôti nature essai', prixCents: 1500, rangement: 'plats', sansAllergene: true, allergenes: [] },
    ]) await store.set('produits/' + p.id, p);
    app.locals.catalogue.invalidate();

    /* 1. lire la composition */
    await outil('composition', { produitId: 'essai-menu' });
    assert.equal(retour.elements.length, 5); assert.equal(retour.elements.find(e => /Mystère/.test(e.nom)).allergenes, 'non renseignés');
    await outil('composition', { produitId: 'essai-menu', allergenes: ['lactose'] });
    assert.deepEqual(retour.neConviennentPas.map(x => x.nom), ['Velours de brebis essai', 'Gratin doré essai']);
    assert.deepEqual(retour.neConviennentPas[0].remplacants[0], { nom: 'Salade claire essai', etat: 'ok', prix: 'compris dans le menu', source: 'autre choix du menu' });
    assert.ok(retour.aVerifier.some(x => /Mystère/.test(x))); assert.ok(retour.conviennent.includes('Rôti nature essai'));
    assert.match(retour.securite, /JAMAIS/);
    await outil('composition', { recherche: 'essai', allergenes: ['lactose'] });
    assert.deepEqual(retour.conviennent.map(x => x.nom).sort(), ['Rôti nature essai', 'Salade claire essai']); assert.ok(retour.menusAAdapter.some(x => x.nom === 'Menu Essai'));

    /* 2. adapter un devis */
    const v = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: {} })).j, d0 = await store.get('devis/' + v.id);
    assert.equal((await call('/api/admin/devis/' + v.id, { method: 'PUT', body: { ...d0, clientNom: 'Zoé Essai', evenement: { invites: 50 }, lignes: [{ designation: 'Menu Essai', qte: 50, unite: 'personne', puCents: 3000, tva: 10, produit: 'essai-menu' }] } })).status, 200);
    await outil('composition', { devisId: v.id, allergenes: ['Lait'] });
    assert.equal(retour.produits[0].neConviennentPas.length, 2);
    let r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', allergenes: ['lactose'], retraits: [{ element: 'Inconnu au bataillon' }] }] });
    assert.match(retour.erreur, /n’est pas dans/); assert.equal((r.propositions || []).length, 0);
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', allergenes: ['lactose'], retraits: [{ element: 'Salade claire essai', remplacant: 'Velours de brebis essai' }] }] });
    assert.match(retour.erreur, /ne convient pas non plus/);
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', allergenes: ['lactose'], retraits: [{ element: 'Velours de brebis essai' }, { element: 'Gratin doré essai', remplacant: 'Rôti nature essai', supplementTTC: 2 }] }] });
    const p = r.propositions[0], textes = p.changements.map(x => x.texte).join('\n');
    assert.match(textes, /Pour tous \(sans lait ni lactose\) : sans Velours de brebis essai ; Gratin doré essai remplacé par Rôti nature essai/); assert.match(textes, /⚠.*Mystère/);
    assert.equal(p.apresCents - p.avantCents, 10000, 'supplément 2 € × 50 ; prix du menu inchangé');
    assert.ok(!(await store.get('devis/' + v.id)).lignes[0].adaptations, 'rien avant le oui');
    const enregistre = async lignes => { const d = await store.get('devis/' + v.id); const x = await call('/api/admin/devis/' + v.id, { method: 'PUT', body: { ...d, lignes } }); assert.equal(x.status, 200, JSON.stringify(x.j)); };
    await enregistre(p.lignes);

    /* 3. page du client : ce qui est retiré n'est plus proposé */
    let h = (await call('/api/admin/devis/' + v.id + '/apercu')).j;
    assert.match(h, /Adapté à votre demande/); assert.ok(!/value="v"/.test(h) && !/value="g"/.test(h)); assert.match(h, /value="s"/); assert.match(h, /avant l’adaptation/);

    /* 4. un autre groupe s'ajoute, un complément du même groupe garde ce qui était déjà noté */
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', pour: 3, regimes: ['vegan'], retraits: [{ element: 'Rôti nature essai' }] }] });
    assert.equal(r.propositions[0].lignes[0].adaptations.length, 2); assert.match(JSON.stringify(r.propositions[0].changements), /Pour 3 personnes \(végan\)/);
    await enregistre(r.propositions[0].lignes);
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', aliments: ['kiwi'], retraits: [{ element: 'Mystère essai' }] }] });
    const ad = r.propositions[0].lignes[0].adaptations.find(a => !a.pour);
    assert.equal(ad.texte, 'sans lait ni lactose, sans kiwi'); assert.equal(ad.retraits.length, 3);
    await enregistre(r.propositions[0].lignes);

    /* un petit groupe respecte aussi l'allergie notée pour tous (sans lait), dans les deux sens */
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', pour: 5, regimes: ['vegetarien'], retraits: [{ element: 'Rôti nature essai', remplacant: 'Gratin doré essai' }] }] });
    assert.match(retour.erreur, /ne convient pas non plus/); assert.equal((r.propositions || []).length, 0);
    const garde = (await store.get('devis/' + v.id)).lignes;
    await enregistre([{ ...garde[0], adaptations: [{ besoins: { allergenes: [], regimes: ['vegetarien'], aliments: [] }, texte: 'végétarien', pour: 5, retraits: [{ nom: 'Rôti nature essai', par: 'Gratin doré essai' }] }] }]);
    await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', allergenes: ['lactose'], retraits: [{ element: 'Velours de brebis essai' }] }] });
    assert.match(retour.erreur, /pour 5 personnes, ne peut pas servir/);
    await enregistre(garde);

    /* tout retirer d'un coup : refusé s'il ne reste rien à choisir */
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', pour: 4, allergenes: ['lactose'], retirerTout: true }] });
    assert.match(retour.erreur, /Rien de plus à retirer/, 'déjà retiré pour tous');
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', pour: 4, aliments: ['salade'], retirerTout: true }] });
    assert.deepEqual(r.propositions[0].lignes[0].adaptations.find(a => a.pour === 4).retraits.map(x => x.nom), ['Salade claire essai']);
    r = await outil('proposer_modif_devis', { devisId: v.id, adaptations: [{ produitId: 'essai-menu', retraits: [{ element: 'Salade claire essai' }] }] });
    assert.match(retour.erreur, /plus rien à choisir/);
    const l1 = { adaptations: [{ retraits: [{ nom: 'Bœuf cru', par: '' }, { nom: 'Millefeuille', par: 'Sorbet' }] }] };
    assert.deepEqual(RG.surBlocs([{ titre: '', notes: [], items: ['**Entrée** : Bœuf cru, Salade.', 'Millefeuille'] }], l1)[0].items, ['**Entrée** : Salade.', 'Sorbet']);

    /* 5. bon de cuisine */
    const bon = (await call('/api/admin/prepa/' + v.id)).j.bon, l = bon.lignes.find(x => x.produit === 'essai-menu');
    assert.match(l.note, /MENU ADAPTÉ/); assert.match(l.note, /Pour 3 personnes/); assert.match(bon.allergies, /Tous les invités : sans lait ni lactose/);
    assert.equal((await call('/api/admin/prepa/' + v.id, { method: 'PUT', body: bon })).status, 200);
    assert.equal((await call('/api/admin/prepa/' + v.id)).j.bon.lignes.find(x => x.produit === 'essai-menu').note, l.note, 'consigne jamais coupée');

    /* 6. nouveau devis : l'adaptation est sur la carte */
    r = await outil('proposer_devis', { prenom: 'Zoé', nom: 'Essai', tel: '0611223344', typeEvenement: 'Mariage', date: '2027-06-12', ville: 'Massy', invites: 40, prestations: 'menu', produits: [{ produitId: 'essai-menu', adaptations: [{ allergenes: ['lactose'], pour: 2, retraits: [{ element: 'Gratin doré essai', remplacant: 'Rôti nature essai' }] }] }] });
    const a = r.propositions[0].articles[0]; assert.equal(a.adaptations[0].pour, 2); assert.match(a.phraseAdaptation, /Pour 2 personnes/); assert.ok(a.alertes.length);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
