'use strict';
/* Calculs des devis et factures. Tous les prix sont saisis et affichés TTC ; la TVA est déduite ligne par ligne. */
const { avecPortion, nomsDe, norm, titreTexte } = require('./util');
const LIVR = require('../public/js/livraison-paliers');
const GAT = require('../public/js/gateaux'); /* grands gâteaux à la place des petits fours */

/* Suppléments « par part » (Jean-Luc, 2026-11-25 : coq roussi + 5 € TTC la part dans les buffets antillais).
   Une option d'un groupe « en portions » (mode quantites) qui a un supplément ne change pas le prix par personne :
   elle s'ajoute à part, en bas, « Supplément coq roussi : 15 parts × 5 € ». Renvoie [{ id, label, n, puCents, coutCents }]. */
function supplementsParPart(l, p) {
  const out = [];
  for (const g of p?.groupes || []) {
    /* grands gâteaux plus chers que les petits fours remplacés : un forfait, avec le vrai surcoût d'achat (2026-12-30) */
    if (g.mode === 'gateaux') {
      const N = GAT.nombres(g, l.choix?.[g.id]), s = GAT.ligneSup(g, N, l.qte);
      if (s) out.push({ ...s, coutCents: Math.max(0, Math.ceil(GAT.ecart(g, N, l.qte, 'coutCents') || 0)) });
      continue;
    }
    if (g.mode !== 'quantites') continue;
    for (const id of l.choix?.[g.id] || []) {
      const [oid, n] = String(id).split(':'); const o = (g.options || []).find(x => x.id === oid);
      const nb = Math.max(0, Math.round(+n || 0));
      if (o?.supCents && nb) out.push({ id: o.id, label: o.label, n: nb, puCents: o.supCents, coutCents: o.coutCents ?? null, ...(o.ligne ? { ligne: o.ligne } : {}), ...(o.unite ? { unite: o.unite } : {}), ...(o.tva != null ? { tva: o.tva } : {}) });
    }
  }
  return out;
}
const totalSupplements = s => (s || []).reduce((t, x) => t + x.n * x.puCents, 0);
/* ligne de livraison (Jean-Luc, 2026-11-25) : vendue volontairement sous son coût (remise des paliers), jamais bloquée par le contrôle de marge,
   jamais touchée par la remise globale du devis ; montant réservé au droit « Modifier les frais de livraison » (2026-12-30) */
const estLivraison = l => !!(l && (l.livraison || l.unite === 'km'));
const FLIEU = require('../public/js/frais-lieu'); /* nettoyage + régisseur des lieux */
/* prestations vraiment vendues sur un devis (Jean-Luc 2026-12-15, demande de Marina TEP : devis parti avec la seule livraison) :
   ni titre, ni livraison (de la commande ou d'un produit lourd), ni remise, ni cadeau, ni ligne à 0 €. Un devis envoyé tout seul
   doit en contenir au moins une, sinon il reste à l'équipe. */
const lignesVendues = lignes => (lignes || []).filter(l => l && l.type !== 'titre' && !estLivraison(l) && !l.livraisonProduit && !l.cadeau && !l.fraisLieu && +l.puCents > 0 && +l.qte > 0);
/* ligne de personnel (Jean-Luc, 2026-11-25) : personnel de service, barman, maître d'hôtel, régisseur, heures supplémentaires…
   prix et remise réservés à l'administrateur, jamais touchée par la remise globale. Repérée par son drapeau `personnel`
   (posé à la création et à chaque enregistrement), ou par la rubrique Personnel de sa fiche catalogue. */
const RUB_PERSONNEL = 'personnel';
const produitPersonnel = p => !!(p && (p.rubrique === RUB_PERSONNEL || (p.autresRubriques || []).includes(RUB_PERSONNEL)));
const estPersonnel = (l, bySlug) => !!(l && l.type !== 'titre' && (l.personnel === true || (bySlug && produitPersonnel(bySlug.get(l.produit)))));
/* Prix d'achat des lignes posées sans fiche (Jean-Luc, 2026-12-08 : « prix d'achat manquant » sur tous les devis alors que
   la fiche en a un). L'option « Proposer le personnel de service » du site, le devis par l'IA, le compte rendu d'appel et
   les packs traiteur écrivent une ligne libre (sans `produit`) : elle prend le prix d'achat de la fiche du catalogue
   qui lui correspond — « Personnel de service polyvalent », la fiche du pack, ou une fiche au nom identique. */
const SLUG_PERSONNEL_SERVICE = 'personnel-de-service-polyvalent';
const SLUG_PACKS = { petit: 'petit-pack-traiteur-eco-responsable', grand: 'grand-pack-traiteur-vaisselle-en-dur' };
const cle = t => norm(String(t || '').replace(/\*\*/g, '')).replace(/[^a-z0-9]+/g, ' ').trim();
const sansAchat = l => l && (l.coutCents == null || l.coutCents === '');
const ligneLibre = l => !!(l && l.type !== 'titre' && !l.produit && !l.supplement && !estLivraison(l));
const ligneServiceLibre = l => ligneLibre(l) && l.unite === 'heure' && /^personnel de service\b/.test(cle(l.designation));
function fichePersonnelService(catalogue = {}) {
  const by = catalogue.bySlug; if (!by) return null;
  if (by.get(SLUG_PERSONNEL_SERVICE)) return by.get(SLUG_PERSONNEL_SERVICE);
  const lab = cle(catalogue.reglages?.tarifs?.personnel?.label || 'Personnel de service polyvalent');
  for (const p of by.values()) if (p && cle(p.titre) === lab) return p;
  return null;
}
/* coût TTC de la fiche « Personnel de service polyvalent » (null si elle n'a pas de prix d'achat) */
const achatPersonnelService = (catalogue = {}) => fichePersonnelService(catalogue)?.coutCents ?? null;
/* coût TTC d'un pack traiteur : celui du réglage « Tarifs communs », sinon celui de sa fiche produit */
const achatPack = (pk, catalogue = {}) => pk ? (pk.coutCents ?? catalogue.bySlug?.get(pk.slug || SLUG_PACKS[pk.id])?.coutCents ?? null) : null;
/* coût TTC trouvé pour une ligne libre sans prix d'achat, ou null */
function achatLigneLibre(l, catalogue = {}) {
  if (!ligneLibre(l) || !sansAchat(l)) return null;
  if (ligneServiceLibre(l)) return achatPersonnelService(catalogue);
  const k = cle(l.designation); if (!k) return null;
  const pk = (catalogue.reglages?.tarifs?.packs || []).find(x => cle(x.label) === k);
  if (pk) return achatPack(pk, catalogue);
  let trouve = null;
  for (const p of catalogue.bySlug?.values() || []) if (p && (nomsDe(p).some(t => cle(t) === k) || cle(avecPortion(p.titre)) === k)) { if (trouve && trouve !== p) return null; trouve = p; }
  return trouve?.coutCents ?? null; /* deux fiches du même nom : on ne devine pas */
}
/* Prix d'achat des plateaux de « Gestion des plateaux » posés sur un devis (Jean-Luc, 2026-12-18 : « quand Stéphanie demande à
   Barbara des plateaux ou des produits du catalogue, la case prix d'achat reste vide… c'est l'outil qui doit la remplir »).
   Ligne reconnue par son plateau (`plateauMetro`) ou par le nom exact d'un plateau (un seul) ; prix d'achat HT de l'offre
   retenue, passé en TTC (TVA de la ligne). Ligne vendue au plateau (unité « plateau », « boîte »…) = prix du plateau ;
   vendue à la pièce = prix du plateau ÷ pièces par plateau. */
function plateauDeLigne(l, plateaux) {
  if (!Array.isArray(plateaux) || !plateaux.length || !l || l.type === 'titre') return null;
  if (l.plateauMetro) return plateaux.find(x => x && x.id === l.plateauMetro) || null;
  const k = cle(l.designation); if (!k) return null;
  const L = plateaux.filter(x => x && cle(x.nom) === k);
  const actifs = L.filter(x => !x.archive);
  return (actifs.length === 1 ? actifs[0] : L.length === 1 ? L[0] : null); /* deux plateaux du même nom : on ne devine pas */
}
function achatPlateauLigne(l, plateaux) {
  const x = plateauDeLigne(l, plateaux); if (!x) return null;
  const PM = require('./plateaux-metro'), o = PM.offreRetenue(x);
  if (!o || o.prixCents == null || !(+o.prixCents >= 0)) return null;
  const tva = [5.5, 10, 20].includes(+l.tva) ? +l.tva : PM.TVA_PLATEAUX || 10, ttc = +o.prixCents * (1 + tva / 100);
  const pieces = +o.pieces || +x.pieces || 0, u = cle(l.unite);
  const auPlateau = !u || /plateau|boite|carton|lot|forfait|bac|saladier|plaque|caisse/.test(u) || pieces <= 1;
  return Math.round(auPlateau ? ttc : ttc / pieces);
}
/* prix d'achat TTC à poser sur une ligne qui n'en a pas : fiche du produit, plateau, ou fiche au même nom ; null sinon */
function achatManquant(l, catalogue = {}) {
  if (!l || l.type === 'titre' || !sansAchat(l) || estLivraison(l)) return null;
  if (l.produit) {
    const p = catalogue.bySlug?.get(l.produit);
    return p && p.coutCents != null ? coutLigne(l, p) : null; /* ligne du catalogue : prix d'achat de sa fiche */
  }
  if (l.supplement) return null;
  const pl = achatPlateauLigne(l, catalogue.plateaux);
  if (pl != null) return pl;
  return achatLigneLibre(l, catalogue);
}
function completerAchatLibres(lignes, catalogue = {}) {
  return (lignes || []).map(l => { const c = achatManquant(l, catalogue); return c == null ? l : { ...l, coutCents: c }; });
}
/* lignes protégées : hors remise globale */
const horsRemise = l => estLivraison(l) || l?.personnel === true || !!(l?.promo && (l.puCents || 0) < 0); /* ligne « Offre promo » en euros : déjà une remise */
/* part de chaque ligne après la remise sur le total : la remise ne porte que sur les lignes hors livraison et hors personnel */
function ratioRemise(lignes, remiseCents) {
  const hors = lignes.filter(l => !horsRemise(l)).reduce((s, l) => s + Math.round((l.puCents || 0) * (Number(l.qte) || 0)), 0);
  const remise = Math.min(hors, Math.max(0, Math.round(remiseCents || 0)));
  const r = hors ? (hors - remise) / hors : 1;
  return { remise, ratio: l => (horsRemise(l) ? 1 : r) };
}

/* l'IA (devis préparé au téléphone) ne coche pas les portions : on retrouve dans sa note les plats à supplément
   (« plats : colombo de poulet × 20, coq roussi × 20 ») ; sans nombre, toutes les parts de la ligne. */
function choixDepuisNote(note, p, qte) {
  const choix = {}, txt = ' ' + norm(note).replace(/[’']/g, ' ') + ' ';
  for (const g of p?.groupes || []) {
    /* « Fraisier 32 parts × 1 » écrit par l'IA */
    if (g.mode === 'gateaux') {
      for (const o of GAT.gateaux(g)) {
        const lab = norm(o.label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), m = new RegExp('(?:(\\d+)\\s*[×x]?\\s*)?\\b' + lab + '\\b(?:\\s*[×x:(]\\s*(\\d+))?').exec(txt);
        if (m) (choix[g.id] = choix[g.id] || []).push(o.id + ':' + Math.max(1, +(m[2] || m[1]) || 1));
      }
      continue;
    }
    if (g.mode !== 'quantites') continue;
    for (const o of g.options || []) {
      if (!o.supCents) continue;
      const lab = norm(o.label).replace(/[’']/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp('\\b' + lab + '\\b').test(txt)) continue;
      const m = new RegExp(lab + '\\s*(?:[×x:(]\\s*)(\\d+)').exec(txt) || new RegExp('(\\d+)\\s*(?:parts?|portions?)?\\s*(?:de\\s+|du\\s+)?' + lab).exec(txt);
      const n = Math.min(qte, m ? +m[1] : qte);
      if (n > 0) (choix[g.id] = choix[g.id] || []).push(o.id + ':' + n);
    }
  }
  return choix;
}

function totaux(doc) {
  const lignes = (doc.lignes || []).filter(l => l.type !== 'titre');
  const brutCents = lignes.reduce((s, l) => s + Math.round((l.puCents || 0) * (Number(l.qte) || 0)), 0);
  const { remise: remiseCents, ratio } = ratioRemise(lignes, doc.remiseCents);
  const tva = {};
  let htCents = 0;
  for (const l of lignes) {
    const ttc = Math.round((l.puCents || 0) * (Number(l.qte) || 0) * ratio(l));
    const taux = Number(l.tva ?? 10);
    const ht = Math.round(ttc / (1 + taux / 100));
    htCents += ht;
    tva[taux] = (tva[taux] || 0) + (ttc - ht);
  }
  const coutCents = lignes.reduce((s, l) => s + Math.round((l.coutCents || 0) * (Number(l.qte) || 0)), 0);
  const ttcCents = brutCents - remiseCents;
  const m = marge(doc);
  return { brutCents, remiseCents, remisePct: remiseCents && doc.remisePct ? Number(doc.remisePct) : null, ...(remiseCents && doc.remiseMotif ? { remiseMotif: String(doc.remiseMotif) } : {}), ttcCents, htCents, tva, coutCents, margeCents: m.margeHtCents, marge: m };
}

/* Marge d'un devis (Jean-Luc, 2026-11-25) — INTERNE, jamais montrée au client.
   Prix de vente et prix d'achat sont saisis TTC ; la marge est calculée HORS TAXES (la TVA n'est pas un gain) :
   vente HT (après remise) − achat HT, avec le taux de TVA de la ligne pour les deux.
   Une ligne sans prix d'achat n'est PAS comptée à 0 : elle est listée « prix d'achat manquant » et laissée hors du calcul. */
function marge(doc) {
  const lignes = (doc.lignes || []).filter(l => l.type !== 'titre');
  const { ratio } = ratioRemise(lignes, doc.remiseCents);
  let venteHtCents = 0, achatHtCents = 0, achatTtcCents = 0, venteTtcCents = 0;
  const manquants = [];
  for (const l of lignes) {
    const qte = Number(l.qte) || 0;
    if (!qte) continue;
    const taux = Number(l.tva ?? 10);
    if (l.coutCents == null || l.coutCents === '') { manquants.push(String(l.designation || 'Ligne sans nom').replace(/\*\*/g, '')); continue; }
    const vTtc = Math.round((l.puCents || 0) * qte * ratio(l)), aTtc = Math.round(l.coutCents * qte);
    venteTtcCents += vTtc; achatTtcCents += aTtc;
    venteHtCents += Math.round(vTtc / (1 + taux / 100)); achatHtCents += Math.round(aTtc / (1 + taux / 100));
  }
  const margeHtCents = venteHtCents - achatHtCents;
  return { venteHtCents, venteTtcCents, achatHtCents, achatTtcCents, margeHtCents, pct: venteHtCents ? Math.round(1000 * margeHtCents / venteHtCents) / 10 : null, manquants, connu: lignes.length > manquants.length };
}

/* prix d'achat d'une ligne venant du site : prix d'achat de la fiche + prix d'achat des options payantes choisies.
   null (= « prix d'achat manquant ») si la fiche n'en a pas, ou si une option avec supplément n'a pas le sien. */
function coutLigne(l, p) {
  if (!p || p.coutCents == null) return null;
  const qte = Math.max(1, Number(l.qte) || 1);
  let cout = p.coutCents;
  for (const g of p.groupes || []) {
    if (g.mode === 'gateaux') continue; /* surcoût des gâteaux : sur la ligne du supplément */
    for (const id of l.choix?.[g.id] || []) {
      const [oid, n] = String(id).split(':'); const o = (g.options || []).find(x => x.id === oid);
      if (!o) continue;
      if (g.mode === 'quantites' && o.supCents) continue; /* supplément par part : prix d'achat sur sa propre ligne */
      if (o.coutCents == null) { if (o.supCents) return null; continue; }
      cout += n ? Math.round(o.coutCents * n / qte) : o.coutCents;
    }
  }
  return cout;
}

/* ligne offerte au client (bouton « 🎁 Offrir » ou remise de 100 %, Jean-Luc 2026-12-17) : 0 € pour le client,
   son prix d'achat reste compté dans la marge ; geste commercial voulu, donc pas bloqué comme « vendu sous son coût » */
const estOffert = l => !!(l && l.type !== 'titre' && (l.offert || +l.remisePct >= 100));

/* marge négative bloquée : une ligne vendue sous son coût (sauf ligne offerte), ou un total sous le coût total */
function controleMarge(doc) {
  const erreurs = [];
  for (const l of doc.lignes || []) {
    if (l.type === 'titre' || estLivraison(l) || estOffert(l)) continue;
    if (l.coutCents != null && l.coutCents > 0 && (l.puCents || 0) < l.coutCents) erreurs.push(`« ${l.designation} » est vendu sous son coût.`);
  }
  const t = totaux({ ...doc, lignes: (doc.lignes || []).filter(l => !estLivraison(l) && !l.bon) }); /* livraison offerte/remisée et bon d'achat offert (2026-12-18) : charges assumées, hors contrôle */
  if (t.coutCents > 0 && t.margeCents < 0) erreurs.push('La remise rend la marge totale négative.');
  return erreurs;
}

/* Règle d'acompte (Jean-Luc, 2026-11-24) : commande sous 800 € TTC = paiement de la totalité à la signature ;
   à partir de 800 € TTC = acompte de 50 %. Un devis peut forcer un autre pourcentage (champ acomptePct). */
function regleAcompte(ttcCents, doc = {}, T = {}, now = new Date()) {
  const seuil = T.seuilAcompteCents ?? 80000, delai = T.delaiDeuxFoisJours ?? 10;
  const force = doc.acomptePct != null && doc.acomptePct !== '' && !Number.isNaN(+doc.acomptePct);
  /* événement dans moins de 10 jours (à la signature, ou aujourd'hui si pas encore signé) : pas de paiement en 2 fois */
  const ref = doc.signature?.at ? new Date(doc.signature.at) : now;
  const ev = doc.evenement?.date ? new Date(doc.evenement.date + 'T12:00:00') : null;
  const proche = !!ev && !Number.isNaN(+ev) && (ev - ref) / 86400e3 < delai;
  const raison = force ? '' : ttcCents < seuil ? 'seuil' : proche ? 'proche' : '';
  const pct = force ? +doc.acomptePct : raison ? 100 : (T.acomptePct ?? 50);
  return { pct, auto: !force, seuil, delai, raison, cents: Math.round(ttcCents * pct / 100), total: pct >= 100 };
}

/* un numéro à la fois (Jean-Luc, 2026-12-27) : deux demandes reçues au même instant lisaient le même compteur et prenaient
   le même numéro ; chacune attend maintenant que la précédente ait enregistré le sien */
const filesNumeros = new WeakMap();
function chacunSonTour(store, fn) {
  const r = (filesNumeros.get(store) || Promise.resolve()).then(fn);
  filesNumeros.set(store, r.catch(() => {}));
  return r;
}
const prochainNumero = (store, type) => chacunSonTour(store, () => calculerNumero(store, type));
async function calculerNumero(store, type) {
  const an = new Date().getFullYear();
  const key = `compteurs/${type}-${an}`;
  const c = (await store.get(key)) || { n: 0 };
  c.n += 1;
  await store.set(key, c);
  return `${type === 'devis' ? 'D' : type === 'facture' ? 'F' : type === 'avoir' ? 'A' : 'R'}-${an}-${String(c.n).padStart(4, '0')}`;
}

/* une demande du site (lignes de sélection) devient des lignes de devis */
function lignesDepuisDemande(demande, catalogue, tarifs = {}) {
  const out = [];
  for (const l of demande.lignes || []) {
    const p = catalogue.bySlug.get(l.slug);
    /* offre promo en pourcentage (server/promos.js), figée au moment de la demande : prix barré + remise sur la ligne */
    const pr = l.promo?.pct > 0 ? l.promo : null;
    const promoPu = pu => pr ? { puCents: Math.round(pu * (1 - pr.pct / 100)), puBaseCents: pu, remisePct: pr.pct, promo: { id: pr.id, nom: pr.nom } } : { puCents: pu };
    out.push({
      designation: avecPortion(l.titre) + (l.variante ? ' · ' + l.variante : ''),
      detail: [l.resume, l.note ? 'Note : ' + l.note : ''].filter(Boolean).join(' — '),
      qte: Number(l.qte) || 1, unite: l.unite || p?.unite || '',
      ...promoPu((l.prixCents ?? p?.prixCents ?? 0) + (l.supCents || 0)), coutCents: coutLigne(l, p),
      tva: p?.tva ?? 10, produit: l.slug, ...(produitPersonnel(p) ? { personnel: true } : {}), ...(l.choixAFaire ? { choixAFaire: true } : {}),
    });
    for (const x of supplementsParPart(l, p)) {
      out.push({ designation: x.ligne || 'Supplément ' + x.label.toLowerCase(), detail: `${titreTexte(l.titre)} · ${x.n} ${x.unite || 'part'}${x.n > 1 ? 's' : ''} × ${(x.puCents / 100).toLocaleString('fr-FR')} € TTC`, qte: x.n, unite: x.unite || 'part', ...promoPu(x.puCents), coutCents: x.coutCents, tva: x.tva ?? p?.tva ?? 10, supplement: x.id });
    }
    if (l.personnel?.nb) {
      out.push({ designation: tarifs.personnel?.label || 'Personnel de service', detail: `${l.personnel.nb} pers. × ${l.personnel.heures} h`, qte: l.personnel.nb * l.personnel.heures, unite: 'heure', personnel: true, puCents: tarifs.personnel?.heureCents || 4188, coutCents: achatPersonnelService(catalogue), tva: 20 });
    }
    if (l.pack?.id) {
      const pk = (tarifs.packs || []).find(x => x.id === l.pack.id);
      if (pk) out.push({ designation: pk.label, detail: pk.detail, qte: l.pack.nb || l.qte, unite: 'personne', puCents: pk.prixCents, coutCents: achatPack(pk, catalogue), tva: 20 });
    }
    /* produit lourd livré à part (étuve : 3 personnes et un camion), en plus de la livraison de la commande : server/livraison-produit.js */
    const lv = require('./livraison-produit').ligneLivraison(p, demande);
    if (lv && !out.some(x => x.livraisonProduit === lv.livraisonProduit)) out.push(lv);
  }
  /* offre promo en euros (« 20 € offerts dès 300 € ») : une ligne en négatif, hors remise globale */
  for (const m of demande.promoMontants || []) {
    if (m.cents > 0 && m.bon) out.push({ designation: '🎁 ' + m.nom, detail: demande.bonAchat?.deLaPart && demande.bonAchat.deLaPart !== 'Magnolia Traiteur' ? `Offert par ${demande.bonAchat.deLaPart}` : 'Bon d’achat offert par Magnolia Traiteur', qte: 1, unite: 'forfait', puCents: -m.cents, coutCents: 0, tva: m.tva ?? 10, promo: { id: m.id, nom: m.nom }, bon: true, ...(m.avecMin ? { avecMin: true } : {}) });
    else if (m.cents > 0) out.push({ designation: 'Offre promo : ' + m.nom, detail: 'Remise appliquée automatiquement à la commande sur le site', qte: 1, unite: 'forfait', puCents: -m.cents, coutCents: 0, tva: m.tva ?? 10, promo: { id: m.id, nom: m.nom } });
  }
  /* cadeau d'une relance (« Un an après » : bouteille de champagne offerte dès 300 €) : ligne à 0 €, pour que l'équipe le prévoie */
  if (demande.cadeau?.nom) out.push({ designation: '🍾 ' + demande.cadeau.nom, detail: 'Cadeau offert avec la commande (offre reçue par e-mail)', qte: 1, unite: 'cadeau', puCents: 0, coutCents: null, tva: 20, cadeau: true });
  if (demande.livraison?.km) {
    /* prix du km du palier de la commande (Jean-Luc, 2026-11-25) : celui enregistré avec la demande, sinon recalculé */
    if (demande.livraison.horsZone || LIVR.horsZone(demande.evenement?.cp)) {
      out.push({ designation: 'Livraison hors Île-de-France (sur consultation)', detail: `${demande.evenement?.ville || ''} · environ ${demande.livraison.km} km aller-retour · tarif à préciser par l’équipe`, qte: 1, unite: 'forfait', puCents: 0, coutCents: null, tva: 20 });
      return out;
    }
    /* plateaux repas : forfait de la zone (Jean-Luc, 2026-12-03) ; coût réel (km × coût du km) compté dans la marge */
    const fz = demande.livraison.forfaitPlateaux;
    if (fz) {
      const zoneTxt = fz.zone === 0 ? 'moins de 8 km de notre laboratoire' : `zone de ${fz.de} à ${fz.a} km de notre laboratoire`;
      out.push({ designation: fz.fraisCents ? 'Livraison des plateaux repas' : 'Livraison des plateaux repas (offerte)',
        detail: `${demande.evenement?.ville || ''} · ${zoneTxt}`, qte: 1, unite: 'livraison', puCents: fz.fraisCents || 0,
        coutCents: demande.livraison.km * LIVR.coutKmCents(tarifs), tva: 20, livraison: true });
      return out;
    }
    const pu = demande.livraison.kmCents ?? (demande.livraison.offerte ? 0 : LIVR.kmCents(tarifs, demande.sousTotalCents || 0));
    /* coût réel de la livraison pour Magnolia (Jean-Luc, 2026-11-25) : 1 € TTC du km (livreur + véhicule), compté dans la marge ;
       la ligne montre ce plein tarif avec la remise du palier (20, 50, 70 ou 100 %) au lieu de 0 €. */
    const { base, remisePct } = prixLivraison(tarifs, pu);
    const offerte = pu === 0;
    const des = LIVR.offerteDes(tarifs);
    out.push({ designation: offerte ? 'Livraison et reprise (offerte)' : 'Livraison et reprise', detail: `${demande.evenement?.ville || ''} · ${demande.livraison.km} km aller-retour${offerte ? (demande.livraison.relance ? ' · offerte (offre spéciale envoyée au client)' : demande.livraison.zonePlateaux ? ' · offerte (plateaux repas, moins de 8 km de notre laboratoire)' : des != null ? ` · offerte au-delà de ${LIVR.eur(des)} TTC de commande` : '') : remisePct ? ' · remise selon le montant de la commande' : ''}`,
      qte: demande.livraison.km, unite: 'km', puCents: pu, ...(remisePct ? { puBaseCents: base, remisePct } : {}), coutCents: LIVR.coutKmCents(tarifs), tva: 20, livraison: true });
  }
  return out;
}

/* plein tarif (coût réel du km) et remise du palier pour un prix du km donné */
function prixLivraison(tarifs, pu) {
  const base = Math.max(pu, LIVR.coutKmCents(tarifs));
  return { base, remisePct: base > pu ? Math.round(1000 * (1 - pu / base)) / 10 : 0 };
}

/* Ligne de livraison (Jean-Luc, 2026-12-30), pour les personnes qui ont le droit « Modifier les frais de livraison » (les autres :
   verrouFrais) : elles l'ajoutent, en changent le montant, la mettent à 0 € ou l'offrent. Sans le droit Administrateur, une ligne déjà enregistrée ne se supprime pas (« pas les retirer, les mettre à 0 »),
   son prix d'achat (coût réel du km) et sa TVA ne se tapent pas. Renvoie { lignes } corrigées, ou { erreur }. */
function verrouLivraison(avant, lignes, tarifs = {}) {
  const cle = l => JSON.stringify([+l.qte || 0, l.puCents ?? null, l.puBaseCents ?? null, l.remisePct ?? null, l.coutCents ?? null, l.tva ?? null]);
  const anciennes = ((avant && avant.lignes) || []).filter(l => l && l.type !== 'titre' && estLivraison(l));
  const liv = (lignes || []).filter(l => l && l.type !== 'titre' && estLivraison(l));
  if (liv.length < anciennes.length) return { erreur: 'La ligne de livraison ne se supprime pas : mettez-la à 0 € ou offrez-la. Seul un administrateur peut la retirer.' };
  const restantes = [...anciennes], out = [...(lignes || [])], changees = [];
  out.forEach((l, i) => {
    if (!l || l.type === 'titre' || !estLivraison(l)) return;
    const k = restantes.findIndex(a => cle(a) === cle(l));
    if (k >= 0) restantes.splice(k, 1); else changees.push(i);
  });
  for (const i of changees) {
    const l = out[i], a = restantes.shift(), qte = Math.max(0, Number(l.qte) || 0), km = LIVR.kmLigne(l) || LIVR.kmLigne(a);
    const n = { ...l, qte, livraison: true, puCents: Math.max(0, Math.round(+l.puCents || 0)), tva: 20 };
    n.coutCents = l.unite === 'km' ? LIVR.coutKmCents(tarifs) : km && qte ? Math.round(km * LIVR.coutKmCents(tarifs) / qte) : a?.coutCents ?? null;
    out[i] = n;
  }
  return { lignes: out };
}

/* Livraison offerte par un commercial : il faut que la marge du devis, livraison offerte comprise, reste d'au moins 40 %
   (même objectif que la marge verte de l'écran Devis). Marge inconnue (un prix d'achat manque) = pas d'offre. */
const MARGE_OFFRIR = 40;
function peutOffrirLivraison(doc) {
  const m = marge(doc), pct = String(m.pct ?? '').replace('.', ',');
  if (m.manquants.length) return { ok: false, pct: m.pct, raison: `marge inconnue, prix d’achat manquant : ${m.manquants.slice(0, 3).join(', ')}` };
  if (m.pct == null) return { ok: false, pct: null, raison: 'le devis n’a pas encore de prestation' };
  return m.pct >= MARGE_OFFRIR ? { ok: true, pct: m.pct, raison: '' } : { ok: false, pct: m.pct, raison: `la marge du devis serait de ${pct} %, il faut au moins ${MARGE_OFFRIR} %` };
}
const FRAIS_RESERVES = 'Seuls Jean-Luc et Stéphanie peuvent modifier les frais de livraison.';
/* Frais de livraison réservés (Jean-Luc, 2026-12-30) : pour une personne sans le droit « Modifier les frais de livraison ».
   Une ligne déjà enregistrée garde son montant ; une ligne ajoutée ou recalculée prend le prix du palier et la vraie distance (kmDe, async) ;
   l'offrir demande une marge suffisante. Renvoie { lignes } ou { erreur }. */
async function verrouFrais(avant, doc, tarifs = {}, kmDe = async () => 0) {
  const PRIX = ['designation', 'qte', 'unite', 'puCents', 'puBaseCents', 'remisePct', 'coutCents', 'tva', 'offert', 'livraison', 'manuel', 'km', 'offerteCom', 'avantOffre'];
  const estF = l => !!(l && l.type !== 'titre' && (estLivraison(l) || LIVR.estFrais(l)));
  const cle = l => JSON.stringify([+l.qte || 0, l.unite || '', l.puCents || 0, l.remisePct ? l.puBaseCents ?? null : null, +l.remisePct || 0]);
  const comme = (l, a) => { const n = { ...l }; for (const k of PRIX) { delete n[k]; if (a[k] !== undefined) n[k] = a[k]; } return n; };
  const out = [...(doc.lignes || [])], anciennes = ((avant && avant.lignes) || []).filter(estF), noms = new Set(((avant && avant.lignes) || []).map(l => String(l?.designation || '')));
  /* « Livraison Paris 12 » tapée en ligne libre : même chose que des frais tapés à la main */
  if (out.some(l => l && l.type !== 'titre' && !estF(l) && !l.produit && !l.produitTl && !l.livraisonProduit && !noms.has(String(l.designation || '')) && /^\W*(frais de )?livraison\b/i.test(String(l.designation || '')))) return { erreur: FRAIS_RESERVES + ' Ajoutez la livraison avec « Calculer selon la distance ».' };
  const idx = out.map((l, i) => (estF(l) ? i : -1)).filter(i => i >= 0);
  if (idx.length < anciennes.length) return { erreur: 'La ligne de livraison ne se supprime pas. ' + FRAIS_RESERVES };
  const restantes = [...anciennes], changees = [];
  for (const i of idx) { const k = restantes.findIndex(a => cle(a) === cle(out[i])); if (k >= 0) out[i] = comme(out[i], restantes.splice(k, 1)[0]); else changees.push(i); }
  const horsLiv = out.filter(l => l && l.type !== 'titre' && !estF(l)).reduce((t, l) => t + Math.round((l.puCents || 0) * (+l.qte || 0)), 0);
  let refusOffre = null, offreEnCours = out.some(l => estF(l) && l.offerteCom);
  const calculee = async (l, a) => {
    const km = await kmDe(LIVR.kmLigne(l), LIVR.kmLigne(a)); if (!km) return null;
    const pu = LIVR.kmCents(tarifs, horsLiv), { base, remisePct } = prixLivraison(tarifs, pu), ville = String(doc.evenement?.ville || '').trim();
    return { ...comme(l, {}), designation: pu === 0 ? 'Livraison et reprise (offerte)' : 'Livraison et reprise', detail: `${ville ? ville + ' · ' : ''}${km} km aller-retour${pu === 0 ? '' : remisePct ? ' · remise selon le montant de la commande' : ''}`,
      qte: km, unite: 'km', puCents: pu, ...(remisePct ? { puBaseCents: base, remisePct } : {}), coutCents: LIVR.coutKmCents(tarifs), tva: 20, livraison: true };
  };
  for (const i of changees) {
    const l = out[i], a = restantes.shift(), fige = !!(a && (a.manuel || (a.unite !== 'km' && !(/sur consultation/.test(a.designation || '') && !(+a.puCents > 0))))); /* « hors Île-de-France » à 0 € : pas encore un montant */
    if (a?.offerteCom && !LIVR.estOfferte(l)) { out[i] = comme(l, LIVR.retablirLigne(a)); continue; } /* « Ne plus offrir » : montant d'avant */
    if (LIVR.estOfferte(l)) {
      if (a && LIVR.estOfferte(a)) { out[i] = comme(l, a); continue; }
      const base = fige ? comme(l, a) : (await calculee(l, a)) || (a ? comme(l, a) : null);
      if (!base) return { erreur: 'Pour offrir la livraison, ajoutez-la d’abord avec « Calculer selon la distance » (il faut l’adresse de livraison).' };
      if (LIVR.estOfferte(base)) { out[i] = base; continue; } /* déjà offerte par le palier de la commande */
      out[i] = LIVR.offrirLigne(base); offreEnCours = true; refusOffre = refusOffre || { nouvelle: true }; continue;
    }
    if (!a && !(+l.puCents > 0) && l.unite !== 'km' && LIVR.horsZone(doc.evenement?.cp)) { out[i] = { ...comme(l, {}), designation: 'Livraison hors Île-de-France (sur consultation)', qte: 1, unite: 'forfait', puCents: 0, coutCents: null, tva: 20 }; continue; }
    if (fige || l.unite !== 'km') return { erreur: FRAIS_RESERVES + (a ? ' Le montant de ce devis reste comme il est.' : ' Ajoutez la livraison avec « Calculer selon la distance ».') };
    const n = await calculee(l, a);
    if (!n) return { erreur: 'La distance n’a pas pu être vérifiée : contrôlez le code postal et la ville de livraison, puis réessayez.' };
    out[i] = n;
  }
  if (offreEnCours) {
    const p = peutOffrirLivraison({ ...doc, lignes: out });
    /* offre déjà enregistrée : bloquée seulement si ce changement fait baisser la marge sous le minimum */
    const av = refusOffre ? null : marge(avant || {}).pct;
    if (!p.ok && (refusOffre || p.pct == null || av == null || p.pct < av)) return { erreur: `Livraison offerte impossible : ${p.raison}. ${refusOffre ? 'Demandez à Jean-Luc ou à Stéphanie.' : 'Touchez « Ne plus offrir », ou demandez à Jean-Luc ou à Stéphanie.'}` };
  }
  return { lignes: out };
}

/* Personnel verrouillé (Jean-Luc, 2026-11-25) : sans le droit Administrateur, le prix, la remise, le prix d'achat et la TVA
   d'une ligne de personnel ne changent pas. Le nombre (personnes × heures) reste libre, la ligne peut être retirée.
   Une ligne déjà enregistrée garde ses prix ; une nouvelle prend le prix du catalogue (ou le tarif horaire du personnel). */
function verrouPersonnel(avant, lignes, catalogue = {}, tarifs = {}) {
  const bySlug = catalogue.bySlug || new Map();
  const id = l => l.produit ? 'p:' + l.produit : 'd:' + String(l.designation || '').trim().toLowerCase();
  const prix = l => ({ puCents: l.puCents ?? 0, puBaseCents: l.puBaseCents, remisePct: l.remisePct, coutCents: l.coutCents ?? null, tva: l.tva });
  const anciens = new Map();
  for (const l of (avant && avant.lignes) || []) if (estPersonnel(l, bySlug) && !anciens.has(id(l))) anciens.set(id(l), prix(l));
  return (lignes || []).map(l => {
    if (!estPersonnel(l, bySlug)) return l;
    const n = { ...l, personnel: true };
    delete n.puBaseCents; delete n.remisePct; delete n.offert;
    const a = anciens.get(id(l));
    if (a) { Object.assign(n, { puCents: a.puCents, coutCents: a.coutCents, tva: a.tva }); if (a.remisePct) Object.assign(n, { puBaseCents: a.puBaseCents, remisePct: a.remisePct }); return n; }
    if (FLIEU.estRegisseur(l)) return Object.assign(n, FLIEU.tarif(tarifs, 'regisseur')); /* régisseur d'un lieu : forfait, pas le tarif horaire */
    const p = bySlug.get(l.produit);
    if (p) Object.assign(n, { puCents: p.prixCents ?? 0, coutCents: p.coutCents ?? null, tva: p.tva ?? 20 });
    else Object.assign(n, { puCents: tarifs.personnel?.heureCents || 4188, tva: 20 });
    return n;
  });
}
/* drapeau `personnel` posé sur les lignes venues de la rubrique Personnel (pour la remise globale et l'écran Devis) */
function marquerPersonnel(lignes, catalogue = {}) {
  const bySlug = catalogue.bySlug || new Map();
  return completerAchatLibres(lignes, catalogue).map(l => (l.personnel !== true && estPersonnel(l, bySlug) ? { ...l, personnel: true } : l));
}

/* estimation d'une ligne de sélection (contrôle serveur du total affiché au client) */
function estimerLigne(l, p, tarifs = {}) {
  const qte = Math.max(1, Math.min(100000, Math.round(Number(l.qte) || 1)));
  const base = p?.prixCents ?? null;
  let sup = 0;
  for (const g of p?.groupes || []) {
    const choisis = (l.choix?.[g.id] || []);
    if (g.mode === 'quantites') continue; /* suppléments par part : comptés à part */
    for (const id of choisis) { const [oid] = String(id).split(':'); const o = (g.options || []).find(x => x.id === oid); if (o?.supCents) sup += o.supCents; }
  }
  const supplements = supplementsParPart(l, p);
  let total = base == null ? 0 : (base + sup) * qte + totalSupplements(supplements);
  if (l.personnel?.nb) total += (tarifs.personnel?.heureCents || 4188) * l.personnel.nb * Math.max(tarifs.personnel?.minHeures || 4, l.personnel.heures || 0);
  if (l.pack?.id) { const pk = (tarifs.packs || []).find(x => x.id === l.pack.id); if (pk) total += pk.prixCents * (l.pack.nb || qte); }
  return { qte, supCents: sup, supplements, totalCents: total, surDevis: base == null };
}

/* Envoi automatique du devis (Jean-Luc, 2026-11-24) : une demande du site part toute seule, devis compris,
   seulement si TOUT est connu. Renvoie la liste des raisons qui obligent l'équipe à la traiter à la main (vide = envoi automatique). */
function raisonsDevisManuel(demande, catalogue, T = {}, now = new Date()) {
  const r = [];
  if (demande.type !== 'devis') return ['message, pas une demande de devis'];
  const lignes = demande.lignes || [];
  if (!lignes.length) r.push('sélection vide');
  for (const l of lignes) {
    const p = catalogue.bySlug.get(l.slug), nom = `« ${String(l.titre || l.slug || '').replace(/\*\*/g, '')} »`;
    if (!p || p.statut === 'masque') { r.push(`${nom} n’est pas dans le catalogue (à créer ou à rechercher)`); continue; }
    if (p.prixCents == null || l.prixCents == null || l.surDevis) { r.push(`${nom} n’a pas de prix (sur devis)`); continue; }
    if (p.aCompleter) r.push(`${nom} est une fiche à compléter`);
    if (p.livraisonProduit && require('./livraison-produit').zone(demande.evenement?.cp) !== 'proche') r.push(`${nom} : livraison sur devis au-delà de 10 km de Paris`);
    if ((Number(l.qte) || 0) < Math.max(1, +p.min || 1)) r.push(`${nom} : quantité sous le minimum (${p.min})`);
    for (const g of p.groupes || []) {
      if (g.mode === 'gateaux') { const pb = GAT.probleme(g, l.choix?.[g.id], l.qte); if (pb) r.push(`${nom} : ${pb}`); else if (GAT.ecart(g, GAT.nombres(g, l.choix?.[g.id]), l.qte, 'valCents') == null) r.push(`${nom} : prix d’achat d’un gâteau inconnu, supplément à calculer`); continue; }
      if (g.compris || g.facultatif || (g.options || []).length < 2 && !g.mode) continue;
      if ((g.variantes || []).length && (p.variantes || []).length && !g.variantes.includes(l.variante)) continue; /* groupe d'une autre formule */
      const ch = l.choix?.[g.id] || [];
      if (g.mode === 'quantites') { const n = ch.reduce((t, x) => t + (+String(x).split(':')[1] || 0), 0); if (n !== +l.qte * (g.parPieces && +g.parPersonne > 1 ? +g.parPersonne : 1)) r.push(`${nom} : choix « ${g.titre || 'options'} » incomplets`); continue; }
      if (!ch.length) r.push(`${nom} : aucun choix pour « ${g.titre || 'options'} »`);
      else if (g.exact && g.max && ch.length !== +g.max) r.push(`${nom} : il faut ${g.max} choix pour « ${g.titre || 'options'} »`);
    }
  }
  const e = demande.evenement || {};
  const DL = require('./regles-traiteur');
  const jours = Math.max(+(T.devisAutoDelaiJours ?? 2), DL.aDuTraiteur(lignes.map(l => l.slug), catalogue.bySlug) ? DL.delaiJours(T) : 0); /* du traiteur : 4 jours au moins (Jean-Luc, 2026-12-23) */
  const ev = /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? Date.parse(e.date + 'T12:00:00') : NaN;
  const auj = Date.parse(new Date(now).toISOString().slice(0, 10) + 'T12:00:00');
  if (Number.isNaN(ev)) r.push('date de l’événement manquante');
  else if ((ev - auj) / 86400e3 < jours) r.push(`événement dans moins de ${jours} jours : disponibilité à vérifier`);
  if (!(+e.invites > 0)) r.push('nombre d’invités manquant');
  /* audit téléphone (Jean-Luc 2026-12-10) : un client avait 30 invités mais 5 personnes dans sa sélection → devis faux envoyé tout seul.
     Une prestation « par personne » commandée pour moins de personnes que d'invités : pas d'envoi automatique, l'équipe vérifie avec le client. */
  else for (const l of lignes) {
    const p = catalogue.bySlug.get(l.slug);
    if (p && /personne/.test(p.unite || l.unite || '') && (Number(l.qte) || 0) < +e.invites) r.push(`« ${String(l.titre || l.slug || '').replace(/\*\*/g, '')} » pour ${Number(l.qte) || 0} personnes alors que ${+e.invites} invités sont annoncés : quantité à vérifier avec le client`);
    const cap = p && require('./ice-rolls').capacite(p, l); /* forfait limité en personnes (stand de ice rolls, 2026-12-31) */
    if (cap && cap < +e.invites) r.push(`« ${String(l.titre || l.slug || '').replace(/\*\*/g, '')} » prévu pour ${cap} personnes alors que ${+e.invites} invités sont annoncés : supplément à vérifier avec le client`);
  }
  /* une ville ou un code postal suffit (Jean-Luc, 2026-12-15) : le nom de la rue n'est pas nécessaire pour les frais de livraison */
  if (!(e.ville || /^\d{5}$/.test(String(e.cp || '')))) r.push('ville ou code postal du lieu manquant (frais de livraison impossibles à calculer)');
  else if (!(+demande.livraison?.km > 0)) r.push('distance de livraison introuvable pour cette ville / ce code postal (à vérifier)');
  if (LIVR.horsZone(e.cp)) r.push('livraison hors Île-de-France : tarif à proposer au client');
  if (!String(demande.contact?.tel || '').replace(/\D/g, '')) r.push('pas de téléphone pour rappeler le client');
  return [...new Set(r)];
}

module.exports = { horsRemise, ratioRemise, estOffert, lignesVendues, achatPersonnelService, achatPack, achatLigneLibre, achatManquant, achatPlateauLigne, completerAchatLibres, estLivraison, estPersonnel, verrouPersonnel, marquerPersonnel, verrouLivraison, verrouFrais, peutOffrirLivraison, FRAIS_RESERVES, prixLivraison, raisonsDevisManuel, regleAcompte, totaux, controleMarge, prochainNumero, chacunSonTour, lignesDepuisDemande, estimerLigne, marge, coutLigne, supplementsParPart, totalSupplements, choixDepuisNote };
