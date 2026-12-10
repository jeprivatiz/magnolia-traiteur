'use strict';
/* Mémoire des adresses des QR codes (Jean-Luc, 2026-12-10 : « si le produit n'est plus en ligne, le QR code arrivera dans le vide ? »).
   Chaque adresse de fiche déjà vue (/b/<adresse>) est notée ici avec le numéro de la fiche, sa rubrique, sa spécialité et son titre,
   et n'est jamais oubliée. Ainsi un QR code imprimé retrouve toujours sa fiche, même renommée, et sinon la page de sa rubrique
   (fiche masquée ou supprimée), avec le bandeau « … n'est plus proposé ». Document unique : site/qrMemoire { slugs: { <adresse>: {…} } }. */
const DOC = 'site/qrMemoire';

function fiche(id, p) {
  return { id: String(id || ''), rubrique: String(p.rubrique || ''), sous: String(p.sous || ''), titre: String(p.titre || '').slice(0, 160) };
}

/* note les adresses de toutes les fiches (actuelles + supprimées au back-office) ; renvoie le nombre d'adresses changées */
async function memoriser(store) {
  const doc = (await store.get(DOC)) || {};
  const m = { ...(doc.slugs || {}) };
  let n = 0;
  const noter = (slug, v, siAbsente) => {
    slug = String(slug || '').toLowerCase();
    if (!/^[a-z0-9-]{1,120}$/.test(slug) || !v.id) return;
    if (siAbsente && m[slug]) return;
    const a = m[slug];
    if (a && a.id === v.id && a.rubrique === v.rubrique && a.sous === v.sous && a.titre === v.titre) return;
    m[slug] = { ...v, vu: new Date().toISOString().slice(0, 10) }; n++;
  };
  const actuels = await store.list('produits');
  for (const d of actuels) {
    if (!d.data) continue;
    const v = fiche(d.id, d.data);
    noter(d.data.slug || d.id, v);
    if (d.data.slug && d.data.slug !== d.id) noter(d.id, v, true);
  }
  /* fiches supprimées au back-office : leur contenu complet est gardé dans _effacementsProduits (bouton « Remettre ») */
  for (const d of await store.list('_effacementsProduits')) for (const f of (d.data && d.data.fiches) || []) if (f && f.data) noter(f.data.slug || f.id, fiche(f.id, f.data), true);
  if (n) await store.set(DOC, { slugs: m, majLe: new Date().toISOString() });
  return n;
}

async function lire(store) { return ((await store.get(DOC)) || {}).slugs || {}; }

module.exports = { DOC, memoriser, lire };
