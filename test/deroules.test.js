'use strict';
/* Déroulés clients des lieux (2026-12-12) : import (titres Teamleader), rattachement aux lieux, remplissage depuis le devis,
   envoi, accord signé en ligne, rappel. Aucun vrai déroulé ici (dépôt public). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DR = require('../server/deroules');

test('titres Teamleader → nom du lieu, standard, rattachement par nom ou autres noms', () => {
  assert.equal(DR.nomDuTitre('** .DEROULE PENICHE DE BERCY'), 'PENICHE DE BERCY');
  assert.equal(DR.nomDuTitre('**.DÉROULE PENICHE DE SURESNES (RIVE GAUCHE)'), 'PENICHE DE SURESNES (RIVE GAUCHE)');
  assert.equal(DR.nomDuTitre('** DEROULÉ DU PETIT CLUB DU 8EME'), 'PETIT CLUB DU 8EME');
  assert.ok(DR.estStandard('**** .DEROULÉ STANDARD AUTRE QUE PENICHE'));
  const lieux = [{ slug: 'bercy', nom: 'Péniche de Bercy' }, { slug: 'loft-x', nom: 'Le Loft Céleste', autresNoms: 'Loft des Batignolles\nABC 123' }, { slug: 'jardin', nom: 'Jardin flottant' }];
  assert.deepEqual(DR.lieuxPourTitre('** .DEROULE PENICHE DE BERCY', lieux), ['bercy']);
  assert.deepEqual(DR.lieuxPourTitre('** .DEROULE LE LOFT DES BATIGNOLLES', lieux), ['loft-x']);
  assert.deepEqual(DR.lieuxPourTitre('** DÉROULÉ PÉNICHE JARDIN FLOTTANT', lieux), ['jardin']);
  assert.deepEqual(DR.lieuxPourTitre('** .DEROULE PENICHE DAPHNE', lieux), [], 'inconnu : laissé de côté');
  assert.deepEqual(DR.lieuxPourTitre('**** .DEROULÉ STANDARD AUTRE QUE PENICHE', lieux), []);
});

test('collage Teamleader sans titre : lieu trouvé dans le texte, balises remplacées', () => {
  const lieux = [{ slug: 'lea', nom: 'La Petite Péniche de Léa et Hugo' }, { slug: 'aurora', nom: 'La Péniche Aurora' }];
  const t = 'Bonjour #CLIENT_FORENAME,\nNom du client : #CLIENT_NAME\nTéléphone : #CLIENT_GSM  #CLIENT_PHONE\nLieu : PENICHE DE LEA ET HUGO, de son vrai nom LA PENICHE MINUIT, jusqu’à minuit';
  assert.equal(DR.lieuxDansTexte(t, lieux).slug, 'lea');
  assert.equal(DR.lieuxDansTexte('Musique coupée à minuit', [{ slug: 'm', nom: 'Minuit' }]), null, 'un seul mot ne suffit pas');
  assert.equal(DR.lieuxDansTexte('rendez-vous Péniche Minuit', [{ slug: 'm', nom: 'X', autresNoms: 'Péniche Minuit' }]).slug, 'm');
  const b = DR.balisesTeamleader(t);
  assert.match(b, /Bonjour \{\{prenom\}\},/); assert.match(b, /\{\{client\}\}/); assert.match(b, /\{\{portable\}\}  \{\{telephone\}\}/);
  const r = DR.remplir(t, DR.valeurs({ envoi: { nomClient: 'sophie durand', tel: '0612345678' } }));
  assert.match(r, /Bonjour Sophie,/); assert.match(r, /Téléphone : 0612345678  \n/); assert.deepEqual(DR.resteACompleter(r), []);
  assert.equal(DR.remplir('Votre ((NATURE_EVENEMENT)) le {{date}}', DR.valeurs({ devis: { evenement: { type: 'Anniversaire', date: '2027-01-15' } } })), 'Votre anniversaire le vendredi 15 janvier 2027');
  assert.equal(DR.remplir('Le ((DATE_PRESTATION)) pour ((NOMBRE_PERSONNES)) personnes', DR.valeurs({ devis: { evenement: { date: '2027-01-15', invites: 40 } } })), 'Le vendredi 15 janvier 2027 pour 40 personnes');
  assert.match(DR.promptAjout('## Arrivée\n- 18 h', 'parking fermé à 23 h'), /parking fermé à 23 h/);
  { const t = DR.remplir('Lieu : ((NOM_DU_LIEU)) ; adresse : ((ADRESSE_MAPS)) ((PARKINGS))', DR.valeurs({ envoi: { lieu: 'Péniche X', adresse: '48 quai Gorse, 92100 Boulogne' } }));
    const h = DR.texteHtml(t);
    assert.match(h, /Lieu : Péniche X ; adresse : <b>Péniche X, 48 quai Gorse, 92100 Boulogne<\/b> <a class="abt sm" href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=48%20quai%20Gorse%2C%2092100/);
    assert.match(h, /🅿️ Parkings à proximité/); }
  /* adresse en 3 cases (Jean-Luc, 2026-12-13) */
  assert.equal(DR.remplir('((NOM_DU_LIEU)) | ((ADRESSE)) | ((CODE_POSTAL)) | ((VILLE)) | ((ADRESSE_COMPLETE))', DR.valeurs({ envoi: { lieu: 'Péniche X', rue: '48 quai Gorse', cp: '92100', ville: 'Boulogne', adresse: '48 quai Gorse, 92100 Boulogne' } })), 'Péniche X | 48 quai Gorse | 92100 | Boulogne | 48 quai Gorse, 92100 Boulogne');
  assert.equal(DR.remplir('((ADRESSE)) / ((VILLE))', DR.valeurs({ lieu: { nom: 'L', adresse: '1 rue A', cp: '75001', ville: 'Paris' } })), '1 rue A / Paris');
  /* propriétaire du lieu (fiche du lieu) et commercial du devis (Jean-Luc, 2026-12-13) */
  assert.equal(DR.remplir('((PROPRIETAIRE)) ((TELEPHONE_PROPRIETAIRE)) / ((COMMERCIAL)) ((TELEPHONE_COMMERCIAL))', DR.valeurs({ lieu: { proprietaire: 'Paul DURAND', telProprietaire: '06 00' }, envoi: { commercial: 'Liam BERNARD', telCommercial: '07 00' } })), 'Paul DURAND 06 00 / Liam BERNARD 07 00');
  assert.equal(DR.lireImport('Bonjour #CLIENT_FORENAME,\nA\n\nBonjour #CLIENT_FORENAME,\nB').length, 2, 'deux modèles collés à la suite');
});

test('remplissage, mise en page, import en vrac, rappel', () => {
  const t = DR.remplir('Bonjour {{client}}, arrivée à {{heure_arrivee}}. Caution {{caution}}.', DR.valeurs({ envoi: { nomClient: 'sophie durand', heureArrivee: '18:30', cautionCents: 0 } }));
  assert.match(t, /Bonjour Sophie DURAND, arrivée à 18 h 30\./);
  assert.deepEqual(DR.resteACompleter(t), ['Montant de la caution']);
  const h = DR.texteHtml('## Bruit et voisinage\n- **Musique coupée à 1 h**\n- Fenêtres fermées\nNETTOYAGE\nTexte');
  assert.match(h, /<h3>Bruit et voisinage<\/h3>\n<ul><li><b>Musique coupée à 1 h<\/b><\/li>/);
  assert.match(h, /<h3>NETTOYAGE<\/h3>/);
  assert.equal(DR.lireImport('===== A\nun\n\n===== B\ndeux').length, 2);
  assert.equal(DR.lireImport(JSON.stringify([{ titre: 'X', texte: 'y' }]))[0].titre, 'X');
  const e = { statut: 'envoye', date: '2026-12-20', envois: [{ at: '2026-12-10T10:00:00Z' }] };
  assert.equal(DR.rappelDu(e, '2026-12-16', Date.parse('2026-12-16T10:00:00Z')), true);
  assert.equal(DR.rappelDu(e, '2026-12-10', Date.parse('2026-12-10T12:00:00Z')), false, 'trop tôt');
  assert.equal(DR.rappelDu({ ...e, reponse: {} }, '2026-12-16'), false, 'déjà accepté');
  assert.equal(DR.rappelDu({ ...e, rappelLe: 'x' }, '2026-12-16'), false, 'un seul rappel');
  assert.match(DR.promptFormat({ titre: 'T', texte: 'abc' }), /Ne JAMAIS inventer/);
});

test('déroulés : import, modèle, envoi depuis le devis, accord en ligne', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sans = false } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: sans ? '' : cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !sans) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const d0 = (await call('/api/admin/deroules')).j;
    assert.equal(d0.modeles.length, 0);
    const lieu = d0.lieux.find(l => l.statut !== 'masque' && l.nom.length >= 8);
    assert.ok(lieu, 'des lieux dans le catalogue');
    const imp = (await call('/api/admin/deroules/import', { method: 'POST', body: { texte: `===== ** .DEROULE ${lieu.nom.toUpperCase()}\n## Arrivée\n- Arrivée à {{heure_arrivee}}\n- Caution {{caution}}\n\n===== **** .DEROULÉ STANDARD AUTRE QUE PENICHE\nLieu de la prestation : ${lieu.nom}\n## Bruit\n- Musique coupée à 1 h\n\n===== ** .DEROULE LIEU INCONNU ZZZ\nTexte` } })).j;
    assert.equal(imp.crees, 3); assert.equal(imp.rattaches, 1); assert.deepEqual(imp.nonRattaches.length, 1);
    const imp2 = (await call('/api/admin/deroules/import', { method: 'POST', body: { texte: `Bonjour #CLIENT_FORENAME,\nLieu de la prestation : ${lieu.nom.toUpperCase()}\nArrivée à 18 h` } })).j;
    assert.equal(imp2.rattaches, 1, 'collage sans titre : lieu lu dans le texte');
    const m2 = (await call('/api/admin/deroules')).j.modeles.find(x => x.lot === imp2.lot);
    assert.equal(m2.titre, lieu.nom); assert.match(m2.texte, /Bonjour \{\{prenom\}\}/);
    await call('/api/admin/deroules', { method: 'POST', body: { id: m2.id, caution: '300' } }); /* retouché à la main */
    const imp3 = (await call('/api/admin/deroules/import', { method: 'POST', body: { texte: 'Bonjour #CLIENT_FORENAME,\nUn autre lieu, arrivée 19 h' } })).j;
    assert.equal(imp3.crees, 1, 'un 2e collage sans titre est bien importé');
    const imp4 = (await call('/api/admin/deroules/import', { method: 'POST', body: { texte: `Bonjour #CLIENT_FORENAME,\nLieu de la prestation : ${lieu.nom.toUpperCase()}\nArrivée à 18 h` } })).j;
    assert.equal(imp4.gardes, 1, 'même texte recollé : pas de doublon, le retouché est gardé');
    for (const x of (await call('/api/admin/deroules')).j.modeles.filter(x => x.lot === imp3.lot)) await call('/api/admin/deroules/' + x.id, { method: 'DELETE' });
    await call('/api/admin/deroules/' + m2.id, { method: 'DELETE' });
    const L = (await call('/api/admin/deroules')).j.modeles;
    const m = L.find(x => x.lieux.includes(lieu.slug)); assert.ok(m); assert.ok(L.find(x => x.standard)); assert.deepEqual(L.find(x => x.standard).lieux, [], 'le standard ne se rattache à aucun lieu');
    await call('/api/admin/deroules', { method: 'POST', body: { id: m.id, caution: '1 500', heureArrivee: '18:00' } });
    /* devis avec ce lieu */
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test', tel: '0612345678' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const dv = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...dv, evenement: { ...(dv.evenement || {}), date: '2027-01-15', invites: 60, lieu: lieu.nom } } });
    const pr = await call('/api/admin/prepa/' + id, { method: 'PUT', body: { regisseurs: [{ nom: 'Paul MARTIN', tel: '0611223344' }] } });
    const p = (await call('/api/admin/deroules/preparer?devis=' + id)).j;
    assert.equal(pr.status, 200, JSON.stringify(pr.j));
    assert.match(p.envoi.regisseur, /Paul MARTIN/, 'régisseur repris du bon de commande');
    assert.equal(p.envoi.regisseur, 'Paul MARTIN'); assert.equal(p.envoi.telRegisseur, '0611223344');
    assert.equal(DR.remplir('((REGISSEUR)) : ((TELEPHONE_REGISSEUR))', DR.valeurs({ envoi: p.envoi })), 'Paul MARTIN : 0611223344');
    assert.equal(DR.remplir('Régisseur : ((REGISSEUR))', DR.valeurs({ envoi: { regisseur: 'Paul MARTIN (0611223344)' } })), 'Régisseur : Paul MARTIN (0611223344)');
    assert.equal(p.envoi.modeleId, m.id); assert.equal(p.envoi.cautionCents, 150000); assert.equal(p.envoi.nomClient, 'Sophie DURAND');
    /* par le numéro tapé, en partant du bon de préparation (par défaut) ou du devis (Jean-Luc, 2026-12-13) */
    { await call('/api/admin/prepa/' + id, { method: 'PUT', body: { regisseurs: [{ nom: 'Paul MARTIN', tel: '0611223344' }], evenement: { type: 'Mariage', date: '2027-01-16', invites: 80, lieu: lieu.nom } } });
      const pn = (await call('/api/admin/deroules/preparer?numero=' + encodeURIComponent(dv.numero.toLowerCase()))).j;
      assert.equal(pn.envoi.devisId, id); assert.equal(pn.source, 'bon'); assert.equal(pn.envoi.nature, 'Mariage'); assert.equal(pn.envoi.date, '2027-01-16'); assert.equal(String(pn.envoi.invites), '80'); assert.match(pn.envoi.regisseur, /Paul MARTIN/);
      const pd = (await call('/api/admin/deroules/preparer?source=devis&numero=' + encodeURIComponent(dv.numero))).j;
      assert.equal(pd.source, 'devis'); assert.equal(pd.envoi.date, '2027-01-15'); assert.equal(String(pd.envoi.invites), '60');
      const fin = String(dv.numero).match(/(\d+)\D*$/)[1];
      assert.equal((await call('/api/admin/deroules/preparer?numero=' + fin)).j.envoi.devisId, id, 'derniers chiffres');
      assert.equal((await call('/api/admin/deroules/preparer?numero=' + String(+fin))).j.envoi.devisId, id, 'sans les zéros');
      assert.equal((await call('/api/admin/deroules/preparer?numero=ZZZ-999999')).status, 404); }
    const r = (await call('/api/admin/deroules/remplir', { method: 'POST', body: p.envoi })).j;
    assert.match(r.texte, /Arrivée à 18 h/); assert.match(r.texte, /1\s500,00\s€/);
    assert.equal((await call('/api/admin/deroules/envois', { method: 'POST', body: { ...p.envoi, texte: 'Arrivée à [Heure d’arrivée à compléter]' } })).status, 400, 'variable vide refusée');
    /* aperçu « comme le client » : e-mail + page + SMS, même sans e-mail ni portable, rien n'est créé */
    { const nb = (await call('/api/admin/deroules')).j.envois.length; const av = (await call('/api/admin/deroules/envois', { method: 'POST', body: { ...p.envoi, email: '', tel: '', texte: r.texte + '\n((PARKINGS))', adresse: '48 quai Gorse, Boulogne', apercu: true, forcer: true } })).j;
      assert.match(av.email, /Lire et accept/); assert.match(av.html, /Parkings à proximité/); assert.match(av.sms, /deroule\/apercu/); assert.doesNotMatch(av.html, /\/acces\/apercu/, 'pas de lien invités dans l’aperçu'); assert.match(av.html, /une fois le déroulé envoyé/); assert.deepEqual(av.manque, []);
      assert.equal((await call('/api/admin/deroules')).j.envois.length, nb, 'aperçu : rien enregistré'); }
    /* 💾 brouillon : sauvegardé, retrouvé, mis à jour, effacé à l'envoi (Jean-Luc, 2026-12-13) */
    const brA = (await call('/api/admin/deroules/brouillons', { method: 'POST', body: { ...p.envoi, texte: r.texte, nature: 'Mariage' } })).j; assert.ok(brA.id);
    const brB = (await call('/api/admin/deroules/brouillons', { method: 'POST', body: { ...p.envoi, texte: r.texte, nature: 'Baptême', brouillonId: brA.id } })).j; assert.equal(brB.id, brA.id, 'même brouillon mis à jour');
    const lu = (await call('/api/admin/deroules/brouillons/' + brA.id)).j; assert.equal(lu.nature, 'Baptême'); assert.equal(lu.texte, r.texte);
    assert.equal((await call('/api/admin/deroules/brouillons')).j.brouillons.length, 1);
    const env = await call('/api/admin/deroules/envois', { method: 'POST', body: { ...p.envoi, texte: r.texte, brouillonId: brA.id } });
    assert.equal((await call('/api/admin/deroules/brouillons')).j.brouillons.length, 0, 'brouillon effacé une fois envoyé');
    assert.equal(env.status, 200); const tok = env.j.envoi.token;
    const pg = await (await fetch(base + '/deroule/' + tok)).text();
    assert.match(pg, /google\.com\/maps\/search\/\?api=1&amp;query=/); assert.match(pg, /Parkings à proximité/); assert.match(pg, /maps\.google\.com\/maps\?q=[^"]*output=embed/, 'carte avec épingle'); assert.match(pg, /<svg class="qr-svg"/); assert.ok(pg.includes('/acces/' + tok));
    const acc = await fetch(base + '/acces/' + tok); const acch = await acc.text();
    assert.equal(acc.status, 200); assert.match(acch, /Comment venir/); assert.ok(acch.includes(lieu.nom.replace(/'/g, '&#39;')) || acch.includes(lieu.nom)); assert.doesNotMatch(acch, /caution|Sophie/i, 'rien du déroulé pour les invités');
    assert.match(pg, /Déroulé de votre événement/); assert.match(pg, /Arrivée à 18 h/); assert.match(pg, /J’accepte le déroulé/);
    const sig = 'data:image/png;base64,' + 'A'.repeat(2000);
    assert.equal((await call('/api/deroule/' + tok, { method: 'POST', body: { nom: 'Sophie', signature: sig }, sans: true })).status, 400);
    assert.doesNotMatch(pg, /id="pad"|Signez/, 'plus de signature au doigt'); assert.match(pg, /name="prenom"/); assert.match(pg, /name="nomFamille"/);
    assert.equal((await call('/api/deroule/' + tok, { method: 'POST', body: { accepte: true, prenom: 'Sophie', nomFamille: '' }, sans: true })).status, 400, 'nom obligatoire');
    assert.equal((await call('/api/deroule/' + tok, { method: 'POST', body: { accepte: true, prenom: 'sophie', nomFamille: 'durand', commentaire: 'Parfait' }, sans: true })).status, 200);
    assert.equal((await call('/api/deroule/' + tok, { method: 'POST', body: { accepte: true, nom: 'x', signature: sig }, sans: true })).status, 409);
    const e2 = (await call('/api/admin/deroules')).j.envois[0];
    assert.equal(e2.statut, 'accepte'); assert.equal(e2.reponse.nom, 'Sophie DURAND'); assert.equal(e2.reponse.signature, undefined);
    assert.match(await (await fetch(base + '/deroule/' + tok)).text(), /Déroulé accepté/);
    const fiche = (await call('/api/admin/clients/' + cl.j.id)).j;
    assert.ok((fiche.journal || []).some(x => /Déroulé accepté/.test(x.texte)), 'noté dans l’historique du client');
    const ann = (await call(`/api/admin/deroules/import/${imp.lot}/annuler`, { method: 'POST' })).j;
    assert.equal(ann.effaces, 2, 'le modèle retouché est gardé');
  } finally { srv.close(); }
});

test('puces : les listes après « : » (une ligne = une puce), les phrases d’intro et de conclusion en texte (Jean-Luc, 2026-12-13)', () => {
  const DR = require('../server/deroules');
  const h = DR.texteHtml(`Bonjour Paul,\n\nDÉFINITION DES TACHES DU RÉGISSEUR\nLe régisseur aura pour tâche le bon déroulement de votre événement dans sa globalité. Il sera le responsable sur site. Ses tâches seront :\nLa réception du client sur le lieu de l’événement.\nRemise en place du mobilier\n\nDÉFINITION DU TRAVAIL DU VIGILE\nIl est sous la responsabilité du régisseur dont il dépend.\nIl surveillera\nLes entrées\nLe voisinage\n\nIMPORTANT : INTERDICTIONS LORS DE VOTRE ÉVÈNEMENT :\nSont interdits pendant votre événement :\n\nDe danser un verre à la main\nLes feux d’artifices\nDe sabrer des bouteilles de champagne\n\nNous vous rappelons que nous ne sommes pas responsables des objets perdus.`);
  assert.match(h, /<p>Le régisseur aura pour tâche[^<]*Ses tâches seront :<\/p>\n<ul><li>La réception du client sur le lieu de l’événement\.<\/li><li>Remise en place du mobilier<\/li><\/ul>/);
  assert.match(h, /Il surveillera<\/p>\n<ul><li>Les entrées<\/li><li>Le voisinage<\/li><\/ul>/);
  assert.match(h, /<h3>IMPORTANT : INTERDICTIONS LORS DE VOTRE ÉVÈNEMENT :<\/h3>/);
  assert.match(h, /<ul><li>De danser un verre à la main<\/li><li>Les feux d’artifices<\/li><li>De sabrer des bouteilles de champagne<\/li><\/ul>\n<p>Nous vous rappelons/);
  assert.match(h, /<p>Bonjour Paul,<\/p>/);
});

test('le modèle standard ne garde jamais de lieu (Jean-Luc, 2026-12-13)', () => {
  const DR = require('../server/deroules');
  assert.deepEqual(DR.nettoyerModele({ titre: 'Déroulé standard', standard: true, lieux: ['le-loft-seven', 'singing-studio'] }).lieux, []);
  assert.deepEqual(DR.nettoyerModele({ titre: 'Péniche', standard: false, lieux: ['peniche'] }).lieux, ['peniche']);
});
