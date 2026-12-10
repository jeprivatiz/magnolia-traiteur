'use strict';
/* Chauffeur privé (Jean-Luc, 2026-12-10) : la fiche était « Sur devis ». Prix de vente 39 € TTC de l'heure,
   prix d'achat 22 € TTC de l'heure (coutCents est stocké TTC, 🔒 jamais montré au client).
   Minimum de 4 heures, comme les autres fiches du personnel. Posé UNE fois : un prix tapé ensuite dans le back-office reste. */
const PRIX = 3900, ACHAT = 2200, MIN = 4;
const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
async function prix(store) {
  if (await store.get('_migr/chauffeurPrix1')) return false;
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !(p.slug === 'chauffeur-prive-berlines-et-vans' || /^chauffeur prive/.test(net(p.titre)))) continue;
    await store.set('produits/' + id, { ...p, prixCents: PRIX, coutCents: ACHAT, prixTexte: null, unite: 'heure', min: MIN,
      minimumTexte: `Minimum de ${MIN} heures`, regles: { ...(p.regles || {}), horaire: true }, updatedAt: new Date().toISOString() });
    n++;
  }
  await store.set('_migr/chauffeurPrix1', { at: new Date().toISOString(), n });
  return n > 0;
}
module.exports = { prix, PRIX, ACHAT, MIN };
