'use strict';
/* Lieu fermé → lieu de remplacement (Jean-Luc, 2026-12-15).
   « On a référencé sur notre site l'appartement terrasse des Champs-Élysées avec lequel on ne travaille plus pour l'instant.
   Quand on reçoit une demande pour ce lieu, crée un mail pour le client […] et envoie directement un devis avec le Loft de Tito. »
   La règle vit sur la fiche du lieu fermé (Back-office › Lieux › fiche, cadre « 🚧 Lieu indisponible ») :
     remplacePar        = slug du lieu proposé à la place (vide = règle coupée)
     texteRemplacement  = phrase mise en tête de l'e-mail qui accompagne le devis
   Elle sert aux demandes du site (lieu ajouté à « Ma sélection ») et à la Boîte mail partagée (portails 1001 Salles, ABC Salles…
   reconnus par le nom ou les « Autres noms » du lieu). Les interrupteurs habituels s'appliquent : envoi automatique des devis
   (Demandes de devis), réponse automatique et mode essai de la Boîte mail. */

const texteDefaut = (de, par) => `Nous sommes désolés de ne pouvoir répondre à votre demande pour ${de}, qui est actuellement en travaux. Toutefois, pour essayer de répondre au mieux à votre demande, je vous joins un devis pour un lieu de toute beauté qui pourrait peut-être vous convenir : ${par}.`;

/* texte de Jean-Luc (2026-12-15), légèrement corrigé, posé une fois sur la fiche de l'appartement des Champs-Élysées */
/* 1re version (2026-12-15 matin) : remplacée une fois par TEXTE_TITO si personne ne l'a modifiée */
const TEXTE_TITO_1 = 'Nous sommes désolés de ne pouvoir répondre à votre demande pour l’appartement terrasse des Champs-Élysées, qui est actuellement en travaux. Toutefois, pour essayer de répondre au mieux à votre demande, je vous joins un devis pour un loft de toute beauté qui pourrait peut-être vous convenir : le Loft de Tito.';
/* + « plus avantageux financièrement » (Jean-Luc, 2026-12-15) */
const TEXTE_TITO = TEXTE_TITO_1 + ' De plus, par rapport à l’appartement des Champs-Élysées, le Loft de Tito est plus avantageux financièrement : son tarif est plus doux.';

const sansAccent = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* « L’Appartement des Champs-Élysées et sa terrasse » → « L’Appartement des Champs-Élysées » (plus court sur les étiquettes) */
const nomCourt = n => String(n || '').replace(/\s+et sa terrasse\s*$/i, '').replace(/\s*\*+\s*$/, '').trim();

/* la règle d'un lieu, si elle est active et que le lieu de remplacement existe (et n'est pas masqué) */
function remplacement(lieux, lieu) {
  if (!lieu?.remplacePar) return null;
  const par = (lieux || []).find(l => l && l.slug === lieu.remplacePar && l.slug !== lieu.slug && l.statut !== 'masque');
  if (!par) return null;
  const texte = String(lieu.texteRemplacement || '').trim() || texteDefaut('« ' + nomCourt(lieu.nom) + ' »', '« ' + par.nom + ' »');
  return { de: lieu, par, texte, mention: `${nomCourt(lieu.nom)} remplacé par ${par.nom}` };
}

/* ce qui est noté sur la demande et le devis (étiquette de Nouvelles opportunités, historique) */
const trace = (r, at = new Date().toISOString()) => ({ deSlug: r.de.slug, de: nomCourt(r.de.nom), parSlug: r.par.slug, par: r.par.nom, at });

/* prix d'un lieu (Jean-Luc 2026-12-16 : « le total ne tient pas compte de la TVA ») : les lignes des devis sont TTC (TVA des lieux 20 %).
   « Prix affiché » :  « 2 640 € TTC » → 2 640 € TTC ;  « 1 500 € HT » ou « 1 500 € » (sans précision = HT, comme l'indique le Tableau des lieux)
   → 1 800 € TTC sur le devis ;  « Sur devis » → null. Avant, « 1 500 € » partait à 1 500 € TTC et « 2 388 € TTC » à 1 990 € TTC : il manquait la TVA. */
const TVA_LIEU = 20;
function montantAffiche(l) {
  const m = /(\d[\d\s  .]*)(?:,(\d{1,2}))?\s*€/.exec(String(l?.prixTexte || ''));
  if (!m) return null;
  const n = +m[1].replace(/[\s  .]/g, '');
  return n > 0 ? { cents: n * 100 + (m[2] ? +m[2].padEnd(2, '0') : 0), ttc: /TTC/i.test(l.prixTexte) } : null;
}
function prixTtcCents(l) {
  if (+l?.prixCents > 0) return Math.round(+l.prixCents);
  const a = montantAffiche(l);
  return a ? (a.ttc ? a.cents : Math.round(a.cents * (1 + TVA_LIEU / 100))) : null;
}
/* le même prix, hors taxes (Tableau des lieux, Barbara) */
function prixHtCents(l) {
  if (+l?.prixCents > 0) return Math.round(+l.prixCents / (1 + TVA_LIEU / 100));
  const a = montantAffiche(l);
  return a ? (a.ttc ? Math.round(a.cents / (1 + TVA_LIEU / 100)) : a.cents) : null;
}
/* prix d'achat du lieu : saisi HT sur la fiche (coutCents), mais les prix d'achat des lignes de devis sont TTC comme les prix de vente */
const achatTtcCents = l => (l?.coutCents == null || l.coutCents === '' ? null : Math.round(+l.coutCents * (1 + TVA_LIEU / 100)));

/* ligne « Privatisation · … » du devis (même forme que celle de la Boîte mail) */
const ligneLieu = (l, puCents) => ({ ...(+l.capacite > 0 ? { capaciteMax: +l.capacite } : {}), designation: 'Privatisation · ' + l.nom,
  detail: [l.ville, l.capacite ? 'jusqu’à ' + l.capacite + ' personnes' : ''].filter(Boolean).join(' · '), qte: 1, unite: 'forfait', puCents: puCents || 0, coutCents: achatTtcCents(l), tva: TVA_LIEU, produit: 'lieu-' + l.slug });

/* texte de l'e-mail qui accompagne le devis (après « Bonjour Prénom, ») */
const message = (r, { ttc = '', date = '', invites = 0, sansAdresse = false } = {}) => `${r.texte}\n\nVotre devis pour « ${r.par.nom} »${date ? ' le ' + date : ''}${invites ? ' (' + invites + ' invités)' : ''} : ${ttc} TTC${sansAdresse ? ' (hors frais de livraison, ajoutés dès que nous aurons l’adresse de livraison)' : ''}. Vous pouvez le consulter et le signer en ligne dès maintenant.\nN’hésitez pas à nous appeler pour toute question : nous serons ravis de vous conseiller.`;

/* reprise unique : la règle « Champs-Élysées → Loft de Tito » posée sur la fiche (rien n'est écrasé si une règle existe déjà) */
async function migrer(store) {
  if (await store.get('_migr/lieuTito1')) return { fait: false };
  const tous = await store.list('lieux');
  const champs = tous.find(x => /champs.?elysees/.test(sansAccent(x.data?.nom)) && /appartement/.test(sansAccent(x.data?.nom)));
  const tito = tous.find(x => /tito/.test(sansAccent(x.data?.nom)));
  if (champs && tito && !champs.data.remplacePar) await store.set('lieux/' + champs.id, { ...champs.data, remplacePar: tito.data.slug || tito.id, texteRemplacement: champs.data.texteRemplacement || TEXTE_TITO });
  await store.set('_migr/lieuTito1', { at: new Date().toISOString(), lieu: champs?.data?.slug || '', par: tito?.data?.slug || '' });
  return { fait: !!(champs && tito) };
}

/* texte de la fiche mis à jour une fois (s'il n'a pas été retouché au back-office) */
async function migrer2(store) {
  if (await store.get('_migr/lieuTito2')) return { fait: false };
  let n = 0;
  for (const x of await store.list('lieux')) if (x.data?.texteRemplacement === TEXTE_TITO_1) { await store.set('lieux/' + x.id, { ...x.data, texteRemplacement: TEXTE_TITO }); n++; }
  await store.set('_migr/lieuTito2', { at: new Date().toISOString(), fiches: n });
  return { fait: n > 0 };
}

/* Boréas indisponible → Péniche Croisière de Bercy (Jean-Luc, 2026-12-15) : « le bateau est indisponible pour l'instant ; proposer la
   péniche Croisière de Bercy, également navigante, mêmes capacités, beaucoup moins chère, avec une magnifique terrasse ». Posé une fois. */
const TEXTE_BOREAS = 'Nous sommes désolés de ne pouvoir répondre à votre demande pour le Boréas, qui est malheureusement indisponible pour le moment. Toutefois, pour répondre au mieux à votre demande, nous vous joignons un devis pour la Péniche Croisière de Bercy : c’est elle aussi une péniche navigante, avec les mêmes capacités que le Boréas et une magnifique terrasse, à un tarif bien plus abordable.';
async function migrerBoreas(store) {
  if (await store.get('_migr/lieuBoreas1')) return { fait: false };
  const tous = await store.list('lieux');
  const boreas = tous.find(x => /\bboreas\b/.test(sansAccent(x.data?.nom)) || x.data?.slug === 'boreas');
  const bercy = tous.find(x => x.data?.slug === 'peniche-croisiere-de-bercy') || tous.find(x => /croisiere de bercy/.test(sansAccent(x.data?.nom)) && !/seminaire/.test(sansAccent(x.data?.nom)));
  const ok = !!(boreas && bercy && !boreas.data.remplacePar);
  if (ok) await store.set('lieux/' + boreas.id, { ...boreas.data, remplacePar: bercy.data.slug || bercy.id, texteRemplacement: boreas.data.texteRemplacement || TEXTE_BOREAS });
  await store.set('_migr/lieuBoreas1', { at: new Date().toISOString(), lieu: boreas?.data?.slug || '', par: bercy?.data?.slug || '' });
  return { fait: ok };
}

/* La Petite Péniche en Bas des Champs (nom de l'annonce 1001 Salles) → péniche de Nicolas (Jean-Luc, 2026-12-22) : « leur dire que la péniche
   a été déplacée et maintenant elle se trouve à Boulogne, et envoyer la petite péniche de Nicolas à la place, systématiquement ».
   Elle n'a pas de fiche chez nous : on en crée une MASQUÉE (jamais sur le site), qui sert seulement à reconnaître son nom. Une fois. */
const SLUG_CHAMPS = 'petite-peniche-en-bas-des-champs';
const TEXTE_CHAMPS = 'Merci pour votre demande concernant la Petite Péniche en Bas des Champs. Nous vous informons que cette péniche a été déplacée : elle se trouve maintenant à Boulogne. Pour répondre au mieux à votre demande, nous vous proposons à la place la petite péniche de Nicolas, « Le Loft flottant de Nicolas », amarrée à Boulogne-Billancourt, et nous vous joignons son devis.';
async function migrerPenicheChamps(store) {
  if (await store.get('_migr/lieuPenicheChamps1')) return { fait: false };
  const tous = await store.list('lieux');
  const nicolas = tous.find(x => x.data?.slug === 'la-peniche-de-nicolas') || tous.find(x => /(peniche|loft flottant) de nicolas/.test(sansAccent(x.data?.nom)));
  const deja = tous.find(x => x.data?.slug === SLUG_CHAMPS || /peniche.*bas des champs/.test(sansAccent(x.data?.nom)));
  if (nicolas && !deja?.data.remplacePar) {
    const regle = { remplacePar: nicolas.data.slug || nicolas.id, texteRemplacement: deja?.data.texteRemplacement || TEXTE_CHAMPS };
    await store.set('lieux/' + (deja?.id || SLUG_CHAMPS), deja ? { ...deja.data, ...regle } : {
      slug: SLUG_CHAMPS, nom: 'La Petite Péniche en Bas des Champs', statut: 'masque', maison: false, ordre: 999, type: 'Péniche à quai',
      description: '', adresse: '', ville: 'Boulogne-Billancourt', departement: '92', capacite: null, equipements: [], evenements: [], photos: [], avis: [], prixTexte: 'Sur devis',
      autresNoms: 'Petite péniche des Champs\nPéniche des Champs-Élysées\nPéniche en bas des Champs-Élysées', ...regle });
  }
  /* la fiche de Nicolas disait « Paris » alors que son adresse est à Boulogne : l'e-mail se contredisait */
  if (nicolas && /^paris$/i.test(String(nicolas.data.ville || '').trim()) && /boulogne/i.test(nicolas.data.adresse || '')) await store.set('lieux/' + nicolas.id, { ...nicolas.data, ville: 'Boulogne-Billancourt' });
  await store.set('_migr/lieuPenicheChamps1', { at: new Date().toISOString(), par: nicolas?.data?.slug || '' });
  return { fait: !!nicolas };
}

/* seulement l'explication (« la péniche a été déplacée… »), sans la phrase qui annonce le devis : e-mail « petit budget » */
const annonce = r => { const L = String(r?.texte || '').split(/(?<=[.!?])\s+/), k = L.findIndex(p => /devis/i.test(p)); return (k < 0 ? L : L.slice(0, k)).join(' '); };

module.exports = { migrerPenicheChamps, SLUG_CHAMPS, annonce, migrerBoreas, TEXTE_BOREAS, migrer2, remplacement, message, trace, prixTtcCents, prixHtCents, achatTtcCents, ligneLieu, nomCourt, texteDefaut, TEXTE_TITO, migrer };
