'use strict';
/*
 * Nouveaux devis signés Romain (Jean-Luc, 2026-12-27) : des clients avaient reçu un devis automatique de l'ancien site. Leur demande est
 * reprise dans le devis préparé ici (resté en brouillon), complétée, puis envoyée par e-mail avec un mot d'excuse, UNE seule fois et
 * seulement le 27/12/2026 (le texte dit « demain, lundi 28 décembre »). Résultat par devis : _migr/nouveauxDevisRomain1.
 *
 * Le dépôt est PUBLIC : ici, seulement des identifiants internes ; nom et adresse sont lus sur le site au moment de l'envoi.
 *   ttc = total attendu du brouillon, en centimes : si quelqu'un l'a modifié entre-temps, il ne part pas.
 *   sansPrenom = prénom douteux (deux orthographes) : « Bonjour, » ;
 *   ajout = fiche du catalogue demandée par le client et absente du brouillon ; retire = ligne déjà comprise dans une autre ;
 *   note = [fiche, ancien texte, nouveau texte] ; obs = observations sans prix ; mot = phrase propre à ce client dans l'e-mail.
 */
const CLE = '_migr/nouveauxDevisRomain1';
const JOUR = '2026-12-27';
const SIGNATAIRE = 'Romain GOUJON';
const COFFRET = 'le-coffret-antillais-saveurs-pays';
const SANS_SERVICE = 'Le personnel de service et la vaisselle ne sont pas compris : dites-nous si vous souhaitez les ajouter.';
const LIEU = 'Si vous cherchez aussi un lieu de réception, dites-le-moi : nous en avons à vous proposer.';
const OFFERTE = 'En Île-de-France, la livraison vous est offerte à partir de 2 500 € TTC de commande.';
const CIBLES = [
  { id: 'v_h9DRZS-QZy8', numero: 'D-2026-0358', ttc: 114390, obs: [SANS_SERVICE], mot: LIEU },
  { id: 'v_Xv51iGNuGss', numero: 'D-2026-0357', ttc: 214900, obs: [SANS_SERVICE] },
  { id: 'v_c1ib9moB9g4', numero: 'D-2026-0356', ttc: 1458700, dejaEcrit: true, sansPrenom: true, retire: ['nappage-170-250-cm'], mot: OFFERTE,
    note: ['le-trio-affine', 'assiette de fromages affinés, 5 fromages AOP souhaités par le client', 'vous souhaitiez cinq fromages AOP, nous adapterons l’assiette avec vous'],
    obs: ['Les nappages, la vaisselle, les couverts, les serviettes, la verrerie et le chef en cuisine sont compris dans le repas. Le personnel de service en salle n’est pas compris : nous pouvons l’ajouter à votre devis.'] },
  { id: 'v_vdeD1ueq7Hg', numero: 'D-2026-0355', ttc: 250800, ajout: COFFRET, apres: 'animation-ti-punch-acras-et-boudins', mot: OFFERTE,
    obs: ['Animateur ou animatrice pour le ti punch : en option, 39,90 € TTC de l’heure, 4 heures minimum.', SANS_SERVICE] },
  { id: 'v_zDLzZ_383zs', numero: 'D-2026-0354', ttc: 227730, choix: 'buffet-antillais-entree-plat-dessert', obs: [SANS_SERVICE] },
  { id: 'v_pGA99PQjuxc', numero: 'D-2026-0353', ttc: 175200, obs: [SANS_SERVICE] },
  { id: 'v_Bz9HNIbgMRA', numero: 'D-2026-0351', ttc: 186972, ajout: COFFRET, apres: 'colombo-de-porc-antillais', obs: [SANS_SERVICE], mot: LIEU,
    note: ['mini-bokit-garni-poulet', 'garniture à confirmer (poulet, morue ou bœuf)', 'garniture à nous confirmer'] },
];

const pour = e => { const t = String(e?.type || '').trim(); return !t || /^autre$/i.test(t) ? 'événement' : t.toLowerCase(); };
const jour = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ');
const livraisonAVenir = d => (d.lignes || []).some(l => l?.type === 'titre' && l.note && /^Frais de livraison/.test(l.designation || ''));

/* devis complété (nouvel objet) ; bySlug = catalogue ; com = Romain { nom, tel, email } */
function completer(d, c, bySlug, com) {
  let L = (d.lignes || []).filter(l => !(c.retire || []).includes(l.produit)).map(l => {
    const n = { ...l };
    if (n.detail) n.detail = n.detail.replace(/\s*Le choix de votre formule est à préciser lors de l[’']ajout au panier\./, '');
    if (c.note && n.produit === c.note[0]) n.detail = n.detail.replace(c.note[1], c.note[2]);
    if (c.choix && n.produit === c.choix) n.choixAFaire = true; /* cases à cocher sur la page du devis, et bandeau */
    return n;
  });
  L = L.filter((l, i) => !(l.type === 'titre' && !l.note && (i === L.length - 1 || L[i + 1].type === 'titre'))); /* titre resté sans ligne */
  if (c.ajout) {
    const p = bySlug.get(c.ajout);
    if (!(+p?.prixCents > 0) || p.statut === 'masque') throw new Error('fiche à ajouter introuvable : ' + c.ajout);
    const i = L.findIndex(l => l.produit === c.apres);
    if (i < 0) throw new Error('ligne introuvable : ' + c.apres);
    L.splice(i + 1, 0, { designation: p.titre, detail: p.extrait || '', qte: 1, unite: p.unite || 'coffret', puCents: p.prixCents, coutCents: p.coutCents ?? null, tva: p.tva ?? 10, produit: p.slug });
  }
  const fin = L.findIndex(l => l.livraison || (l.type === 'titre' && /^(Livraison$|Frais de livraison)/.test(l.designation || '')));
  L.splice(fin < 0 ? L.length : fin, 0, ...(c.obs || []).map(designation => ({ type: 'titre', note: true, designation })));
  return { ...d, lignes: L, commercial: com, intro: `Madame, Monsieur, merci pour votre demande. Voici notre nouvelle proposition pour votre ${pour(d.evenement)}.`, updatedAt: new Date().toISOString() };
}

function message(d, c, { ttc, portable }) {
  const e = d.evenement || {}, avenir = livraisonAVenir(d);
  return [
    `${c.dejaEcrit ? 'À la suite de mon message de cet après-midi, je reviens vers vous au sujet de votre demande. ' : ''}Vous avez reçu récemment un premier devis, envoyé par notre ancien logiciel. Je vous prie de nous en excuser.`,
    `Nous avons repris votre demande avec notre nouveau logiciel. Voici votre nouveau devis pour votre ${pour(e)} du ${jour(e.date)}, pour ${e.invites} personnes : ${ttc} TTC, ${avenir ? 'hors frais de livraison' : 'livraison comprise'}. Il correspondra mieux à votre demande et remplace le précédent.`,
    ...(avenir ? [`Pour compléter le devis avec la livraison, il nous faut l’adresse de votre réception : vous pouvez me la donner en réponse à cet e-mail.${c.mot === OFFERTE ? ' ' + OFFERTE : ''}`] : []),
    ...(c.mot && c.mot !== OFFERTE ? [c.mot] : []),
    `Pour tout renseignement, vous pouvez m’appeler dès demain, lundi 28 décembre, au ${portable}.`,
  ].join('\n\n');
}

/* envoyer(devis, options) = envoyerDevis de server/index.js ; com = Romain { nom, tel, email } */
async function envoyerTous({ store, bySlug, com, portable, envoyer, totaux, controleMarge, euros, cibles = CIBLES, now = new Date() }) {
  if (now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) !== JOUR || await store.get(CLE)) return null;
  if (!portable || !com?.nom) return null;
  const refs = {}, noter = () => store.set(CLE, { at: new Date().toISOString(), refs });
  await noter(); /* noté AVANT : jamais envoyé deux fois */
  for (const c of cibles) {
    try {
      const d = await store.get('devis/' + c.id), dem = d?.demandeId && await store.get('demandes/' + d.demandeId), cl = d?.clientId && await store.get('clients/' + d.clientId);
      const tk = d?.ticketId && await store.get('tickets/' + d.ticketId);
      const saute = !d || d.numero !== c.numero ? 'devis introuvable' : d.statut !== 'brouillon' || (d.envois || []).length ? 'devis déjà envoyé'
        : totaux(d).ttcCents !== c.ttc ? 'devis modifié par l’équipe' : !dem || dem.statut !== 'demande' || dem.priseEnCharge || dem.archive ? 'demande déjà traitée'
        : (tk?.messages || []).filter(m => m.sens === 'entrant').length > 1 ? 'le client a répondu entre-temps'
        : !/^\S+@\S+\.\S+$/.test(cl?.email || '') ? 'pas d’e-mail' : cl.aucunEnvoi || cl.nePasContacter || cl.desinscrit?.email ? 'ne plus rien envoyer' : '';
      if (saute) { refs[c.numero] = { saute }; await noter(); continue; }
      const suite = completer(d, c, bySlug, com), marge = controleMarge(suite);
      if (marge.length) { refs[c.numero] = { saute: 'marge : ' + marge.join(' ') }; await noter(); continue; }
      const ttcCents = totaux(suite).ttcCents;
      refs[c.numero] = { enCours: true }; await noter();
      await store.set('devis/' + d.id, suite);
      const { parti } = await envoyer(suite, { canaux: ['email'], par: com.nom, de: com.nom + ' · Magnolia Traiteur', objet: `Votre nouveau devis Magnolia Traiteur ${d.numero}`, ...(c.sansPrenom ? { sansPrenom: true } : {}), message: message(suite, c, { ttc: euros(ttcCents), portable }) });
      const erreur = parti?.error || parti?.skipped || (parti?.retenu ? 'retenu dans Envois à valider' : '');
      refs[c.numero] = { ttcCents, ...(erreur ? { erreur } : { envoye: true, messageId: parti?.messageId || '' }) };
    } catch (e) { refs[c.numero] = { ...refs[c.numero], erreur: e.message }; }
    await noter();
  }
  return refs;
}

module.exports = { envoyerTous, completer, message, livraisonAVenir, CIBLES, CLE, SIGNATAIRE };
