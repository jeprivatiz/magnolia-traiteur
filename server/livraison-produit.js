'use strict';
/* Livraison propre à un produit lourd (Jean-Luc, 2026-12-12) : l'étuve chauffante se livre avec 3 personnes et un camion.
   Champ produit `livraisonProduit` { prixCents, texte } : une ligne « Livraison et reprise » à part sur le devis,
   en plus de la livraison habituelle de la commande (les autres produits ne changent pas).
   - Paris et petite couronne (75, 92, 93, 94), soit jusqu'à 10 km environ de Paris : prix fixe (150 € TTC minimum).
   - Au-delà : sur devis (ligne à 0 €, tarif à préciser, devis jamais envoyé automatiquement). */
const PROCHE = ['75', '92', '93', '94'];

/* 'proche' | 'loin' | null (code postal inconnu) */
function zone(cp) {
  const c = String(cp || '').replace(/\D/g, '');
  if (c.length !== 5) return null;
  return PROCHE.includes(c.slice(0, 2)) ? 'proche' : 'loin';
}

function ligneLivraison(p, demande) {
  const lp = p?.livraisonProduit;
  if (!lp || !(lp.prixCents > 0)) return null;
  const e = demande?.evenement || {}, z = zone(e.cp), nom = String(p.titre || '').replace(/\*\*/g, '');
  const qui = lp.texte || '3 personnes et un camion';
  if (z === 'loin') return { designation: `Livraison et reprise : ${nom} (sur devis)`, detail: `${e.ville || ''} · à plus de 10 km de Paris : tarif à préciser par l’équipe (${qui})`.replace(/^ · /, ''), qte: 1, unite: 'forfait', puCents: 0, coutCents: null, tva: 20, livraisonProduit: p.slug };
  return { designation: `Livraison et reprise : ${nom}`, detail: `${z ? (e.ville ? e.ville + ' · ' : '') + 'Paris et petite couronne' : 'Paris et petite couronne, à confirmer selon l’adresse'} · ${qui}`, qte: 1, unite: 'forfait', puCents: lp.prixCents, coutCents: null, tva: 20, livraisonProduit: p.slug };
}

/* la fiche de l'étuve : 80 € TTC la journée + livraison à part (une seule fois) */
const ETUVE = 'etuve-chauffante-ventilee-10-niveaux';
const TEXTE_ETUVE = 'Livraison et reprise de l’étuve : 150 € TTC à Paris et en petite couronne (3 personnes et un camion). À plus de 10 km de Paris : sur devis.';
async function etuveJournee(store) {
  if (await store.get('_migr/etuveJournee1')) return false;
  const p = await store.get('produits/' + ETUVE);
  if (p) {
    const details = (p.details || []).filter(d => !/^Livraison et reprise de l’étuve/.test(d));
    await store.set('produits/' + ETUVE, { ...p, prixCents: 8000, prixTexte: null, prixAffiche: null, unite: 'jour', min: 1,
      livraisonProduit: { prixCents: 15000, texte: '3 personnes et un camion' }, details: [TEXTE_ETUVE, ...details], updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/etuveJournee1', { at: new Date().toISOString(), fiche: !!p });
  return !!p;
}

module.exports = { zone, ligneLivraison, etuveJournee, ETUVE, TEXTE_ETUVE };
