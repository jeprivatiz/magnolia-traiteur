'use strict';
/* Stock des plateaux repas (Jean-Luc, 2026-12-05).
   - Chaque fiche de plateau peut recevoir un « nombre de plateaux en stock » (champ produit `stock`, vide = non renseigné).
   - Chaque commande validée (devis « accepte » : commande en ligne, signature, back-office) retire ses plateaux du stock,
     une seule fois par commande (document plateauxStockMvt/<devisId>).
   - Site : stock à 0 → « Tous nos plateaux ont été commandés » (plus commandable) ; à 10 et moins → compteur visible ;
     à 5 et moins → alerte clignotante « Plus que N plateaux disponibles ».
   - Le compteur s'active / se désactive par plateau (champ `stockCompteur`, false = caché ; l'épuisement reste appliqué).
   - Option générale (réglage site `plateauxSansStockMasques`) : un plateau sans stock renseigné n'est pas affiché sur le site. */

const SEUIL_COMPTEUR = 10, SEUIL_ALERTE = 5;
const PR_SLUG = 'plateaux-repas';

/* plateau repas (même règle que plateaux-commandes.estPlateau, sans dépendance circulaire) */
const estPlateau = p => { if (!p) return false; const SAC = require('./plateaux-repas').SAC_SLUG; return p.slug !== SAC && (p.rubrique === PR_SLUG || (p.autresRubriques || []).includes(PR_SLUG)); };

/* '' / null / texte → null (non renseigné) ; sinon entier ≥ 0 */
function normStock(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Math.floor(Number(String(v).replace(',', '.')));
  return Number.isFinite(n) ? Math.max(0, Math.min(100000, n)) : null;
}
const suivi = p => estPlateau(p) && normStock(p?.stock) != null;

/* plateau de la semaine (section « plateaux-prestige », badge « De la semaine ») et plateau du jour : compteur TOUJOURS visible
   (Jean-Luc, 2026-12-05 : « Plus que [carré avec le nombre] plateaux à la vente ») */
const estSemaine = p => !!p && (p.rangement === 'plateaux-prestige' || p.slug === 'plateau-repas-du-jour');
/* ce que le site affiche pour un plateau */
function etat(p) {
  if (!suivi(p)) return null;
  const restants = normStock(p.stock), compteur = p.stockCompteur !== false, semaine = estSemaine(p);
  return { restants, epuise: restants <= 0, compteur: compteur && restants > 0 && (semaine || restants <= SEUIL_COMPTEUR), alerte: compteur && restants > 0 && restants <= SEUIL_ALERTE, ...(semaine ? { semaine: true } : {}) };
}
const pl = n => `plateau${n > 1 ? 'x' : ''}`;
const texte = e => !e ? '' : e.epuise ? 'Tous nos plateaux ont été commandés' : e.semaine && e.compteur ? `Plus que ${e.restants} ${pl(e.restants)} à la vente` : e.alerte ? `Plus que ${e.restants} ${pl(e.restants)} disponible${e.restants > 1 ? 's' : ''}` : e.compteur ? `Encore ${e.restants} ${pl(e.restants)} disponible${e.restants > 1 ? 's' : ''}` : '';

/* le site masque-t-il ce plateau (option générale + aucun stock renseigné) ? */
const masqueSansStock = (p, reglages) => !!reglages?.plateauxSansStockMasques && estPlateau(p) && normStock(p.stock) == null;

/* commande du site : une ligne dépasse-t-elle le stock ? (message clair, sinon '') */
function manque(lignes, bySlug, nom = p => p.titre) {
  const voulu = new Map();
  for (const l of lignes || []) { const p = bySlug.get(l.slug); if (suivi(p)) voulu.set(p, (voulu.get(p) || 0) + (Number(l.qte) || 0)); }
  for (const [p, q] of voulu) {
    const r = normStock(p.stock);
    if (r <= 0) return { slug: p.slug, message: `Tous nos ${nom(p)} ont été commandés : retirez-le de votre sélection, puis validez à nouveau.` };
    if (q > r) return { slug: p.slug, restants: r, message: `Il ne nous reste que ${r} ${nom(p)} : réduisez la quantité à ${r} au plus, puis validez à nouveau.` };
  }
  return null;
}

/* date à laquelle la commande a été validée */
const valideLe = d => d.commandeDirecte?.at || d.accepteLe || d.signature?.at || d.updatedAt || d.createdAt || '';

/* retire du stock les plateaux d'une commande validée (une seule fois ; seulement les commandes validées après la mise en service) */
async function decompter(store, devisId, cat) {
  const d = await store.get('devis/' + devisId);
  if (!d || d.statut !== 'accepte') return null;
  if (await store.get('plateauxStockMvt/' + devisId)) return null;
  const debut = (await store.get('plateauxStock/debut'))?.at || '';
  if (!debut || String(valideLe(d)) < debut) return null;
  const c = await cat.get(), voulu = new Map();
  for (const l of d.lignes || []) { const p = c.bySlug.get(l.produit); if (estPlateau(p)) voulu.set(p.slug, (voulu.get(p.slug) || 0) + (Number(l.qte) || 0)); }
  const mvt = {};
  if (voulu.size) {
    const docs = await store.list('produits');
    for (const [slug, q] of voulu) {
      const doc = docs.find(x => (x.data?.slug || x.id) === slug); if (!doc) continue;
      const f = await store.get('produits/' + doc.id); const avant = normStock(f?.stock); if (avant == null || !q) continue;
      const apres = Math.max(0, avant - q);
      await store.set('produits/' + doc.id, { ...f, stock: apres, stockMajLe: new Date().toISOString() });
      mvt[slug] = { qte: q, avant, apres };
    }
  }
  await store.set('plateauxStockMvt/' + devisId, { at: new Date().toISOString(), numero: d.numero || '', mvt });
  if (Object.keys(mvt).length) cat.invalidate();
  return mvt;
}

/* mise en service : les commandes validées avant ne touchent pas au stock */
async function initDebut(store) { if (!(await store.get('plateauxStock/debut'))) await store.set('plateauxStock/debut', { at: new Date().toISOString() }); }

module.exports = { estSemaine, SEUIL_COMPTEUR, SEUIL_ALERTE, normStock, suivi, etat, texte, masqueSansStock, manque, decompter, initDebut, estPlateau };
