'use strict';
/* Pizzaïolo à domicile (Jean-Luc, 2026-12-27). La règle (« toujours au moins un pizzaïolo ») est dans public/js/pizzaiolo.js. Ici, une seule fois chacun :
   - textesPizzaiolo : la fiche ne dit plus « Pizzaiolo à prévoir en complément » ni « 1 pour 30 personnes » ;
   - devisFourClient : devis D-2026-0381 corrigé (le pizzaïolo manquait) et renvoyé à la cliente, à la demande de Jean-Luc :
     un pizzaïolo, cuisson dans SON four à bois acceptée, photo du four demandée, prise de contact dès le lendemain. */
const PZ = require('../public/js/pizzaiolo.js');
const SEC = require('../public/js/devis-sections.js');

const REGLE = `Le pizzaïolo est ajouté automatiquement à votre devis, en plus du prix des pizzas : 1 pour ${PZ.PAR} personnes, 4 heures minimum`;
function corrige(t) {
  if (typeof t !== 'string') return t;
  return t.replace(/Le pizza[iï]olo est à prévoir en complément, à raison d['’]un pour 30 personnes\./gi, REGLE + '.')
    .replace(/Pizza[iï]olo à prévoir en complément\./gi, REGLE + '.')
    .replace(/Personnel non compris : 1 pizza[iï]olo pour 30 personnes(?:, 49,00 € TTC\/heure, \d+ heures minimum)?, Livraison/gi, REGLE + '. Livraison')
    .replace(/\b1 pizza[iï]olo pour 30 personnes/gi, `1 pizzaïolo pour ${PZ.PAR} personnes`);
}
async function textesPizzaiolo(store) {
  if (await store.get('_migr/pizzaioloAuto1')) return false;
  const p = await store.get('produits/' + PZ.PIZZAS), at = new Date().toISOString(), f = v => Array.isArray(v) ? v.map(f) : corrige(v);
  let change = false;
  if (p) {
    const q = { ...p };
    for (const k of ['extrait', 'description', 'sousPhoto', 'details', 'seoDescription']) if (p[k] != null) q[k] = f(p[k]);
    if (p.sousPhotoAuto?.texte) q.sousPhotoAuto = { ...p.sousPhotoAuto, texte: f(p.sousPhotoAuto.texte) };
    change = JSON.stringify(q) !== JSON.stringify(p);
    if (change) await store.set('produits/' + PZ.PIZZAS, { ...q, updatedAt: at });
  }
  await store.set('_migr/pizzaioloAuto1', { at, change });
  return change;
}

const DEVIS_FOUR = { id: 'v_Qi6MfvuIBC8', numero: 'D-2026-0381' }, CLE = '_migr/pizzaioloDevis0381';
const DETAIL = 'Une pizza party conviviale : pizzas à volonté pendant 1 h 30, ingrédients, stand, matériel de préparation et vaisselle inclus. Cuisson dans votre four à bois (Le Panyol ovale, 66 × 99 cm), avec votre bois ; pizzas artisanales à partager, servies au fil de la soirée.';
const PHOTO = 'Pourriez-vous nous envoyer une photo de votre four à bois, en réponse à notre e-mail ? Nous la montrerons au pizzaïolo pour préparer votre soirée.';
const message = ttc => `Le pizzaïolo n’avait pas été ajouté à votre premier devis. Voici votre devis corrigé, avec un pizzaïolo pendant 4 heures : ${ttc} TTC, livraison comprise. Il remplace le précédent.

Bonne nouvelle : nous pourrons utiliser votre four à bois, il n’y a aucun problème. ${PHOTO.replace('à notre e-mail', 'à cet e-mail')}

Nous pouvons nous mettre en relation avec vous dès demain pour parler de votre événement. Dites-nous simplement à quel moment nous pouvons vous appeler.`;

/* envoyer(devis, { message, objet }) = envoyerDevis de server/index.js */
async function devisFourClient({ store, fiche, envoyer, totaux, euros }) {
  if (await store.get(CLE)) return null;
  const note = x => store.set(CLE, { at: new Date().toISOString(), ...x });
  const d = await store.get('devis/' + DEVIS_FOUR.id);
  const pourquoi = !d || d.numero !== DEVIS_FOUR.numero ? 'devis introuvable' : d.statut !== 'envoye' ? 'devis signé, refusé ou retiré'
    : (d.lignes || []).some(l => l.produit === PZ.PERS) || (d.envois || []).length !== 1 ? 'devis déjà repris par l’équipe' : !(+fiche?.prixCents > 0) ? 'fiche Pizzaïolo sans prix' : '';
  if (pourquoi) { await note({ saute: pourquoi }); return { saute: pourquoi }; }
  await note({ enCours: true }); /* noté AVANT l'envoi : un redémarrage ne peut pas envoyer deux fois */
  const lignes = [...PZ.devis(d.lignes.map(l => l.produit === PZ.PIZZAS ? { ...l, detail: DETAIL } : l), fiche, SEC), { type: 'titre', note: true, designation: PHOTO }];
  const suite = { ...d, lignes, intro: 'Madame, Monsieur, voici votre devis corrigé pour votre anniversaire, avec le pizzaïolo.', updatedAt: new Date().toISOString() };
  await store.set('devis/' + d.id, suite);
  const dem = d.demandeId && await store.get('demandes/' + d.demandeId);
  if (dem) {
    const L = PZ.demande(dem.lignes, fiche), sous = L.reduce((t, l) => t + (l.totalCents || 0), 0);
    await store.set('demandes/' + d.demandeId, { ...dem, lignes: L, sousTotalCents: sous, totalEstimeCents: sous + (dem.livraison?.cents || 0) });
  }
  const ttcCents = totaux(suite).ttcCents;
  const { parti } = await envoyer(suite, { message: message(euros(ttcCents)), objet: `Votre devis corrigé Magnolia Traiteur ${d.numero}` });
  const erreur = parti?.error || parti?.skipped || (parti?.retenu ? 'retenu dans Envois à valider' : '');
  await note({ ttcCents, ...(erreur ? { erreur } : { envoye: true }) });
  return { ttcCents, ...(erreur ? { erreur } : { envoye: true }) };
}

module.exports = { corrige, textesPizzaiolo, devisFourClient, message, DEVIS_FOUR, DETAIL, PHOTO };
