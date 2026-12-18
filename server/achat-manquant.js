'use strict';
/* Prix d'achat manquant, tapé directement depuis le point d'exclamation rouge de la marge (Jean-Luc, 2026-12-08 :
   « quand on appuie sur jus d'orange, qu'on arrive directement au produit pour mettre son prix, en tout cas une estimation,
   pour débloquer le devis »). Prix tapé HT, gardé en TTC (coutCents) comme partout ailleurs. 🔒 Interne, jamais côté client.
   - produit du catalogue : prix d'achat de la fiche ;
   - supplément (option payante d'une fiche, ex. boisson d'un plateau repas) : prix d'achat de l'option, sur toutes les fiches
     qui ont la même option sans prix d'achat, et sur les lignes « Supplément … » des devis qui n'en avaient pas ;
   - ligne libre d'un devis : prix d'achat de la ligne de ce devis seulement. */

const norm = s => String(s || '').replace(/\*\*/g, '').trim().toLowerCase();
const ttcDe = (htCents, tva) => Math.round(htCents * (1 + (Number(tva ?? 10) || 0) / 100));
const fige = v => ['facture', 'avoir'].includes(v?.type) || !!v?.factureId; /* une facture n'est jamais retouchée */

async function appliquer(store, body = {}) {
  const ht = Math.round(Number(String(body.achatHt ?? '').replace(/\s|€/g, '').replace(',', '.')) * 100);
  if (!(ht >= 0) || ht > 10000000) return { error: 'Prix d’achat invalide.' };
  const slug = String(body.produit || ''), opt = String(body.option || ''), devisId = String(body.devis || ''), nom = norm(body.nom);
  const now = new Date().toISOString();
  const r = { fiches: 0, options: 0, lignes: 0, devis: 0 };

  if (opt) {
    /* option payante : toutes les fiches qui ont cette option (même identifiant) sans prix d'achat, plus la fiche d'origine */
    for (const { id, data: p } of await store.list('produits')) {
      if (!p) continue; let ch = false;
      const groupes = (p.groupes || []).map(g => ({ ...g, options: (g.options || []).map(o => {
        if (o.id !== opt || !(o.supCents > 0)) return o;
        if (o.coutCents != null && p.slug !== slug && id !== slug) return o;
        ch = true; r.options++; return { ...o, coutCents: ttcDe(ht, o.tva ?? p.tva) };
      }) }));
      if (ch) { await store.set('produits/' + id, { ...p, groupes, updatedAt: now }); r.fiches++; }
    }
  } else if (slug) {
    const id = (await store.get('produits/' + slug)) ? slug : ((await store.list('produits')).find(d => d.data?.slug === slug)?.id);
    const p = id && await store.get('produits/' + id);
    if (p) { await store.set('produits/' + id, { ...p, coutCents: ttcDe(ht, p.tva), updatedAt: now }); r.fiches = 1; }
    else if (!devisId) return { error: 'Fiche introuvable.' };
  }

  /* lignes de devis encore sans prix d'achat */
  for (const { id, data: v } of await store.list('devis')) {
    if (!v || fige(v) || (!opt && id !== devisId && v.id !== devisId)) continue;
    let n = 0;
    const lignes = (v.lignes || []).map(l => {
      if (l.type === 'titre' || (l.coutCents != null && l.coutCents !== '')) return l;
      const ok = opt ? l.supplement === opt : (slug && r.fiches ? l.produit === slug : norm(l.designation) === nom); /* fiche disparue : la ligne de ce devis seulement */
      if (!ok) return l;
      n++; return { ...l, coutCents: ttcDe(ht, l.tva) };
    });
    if (n) { await store.set('devis/' + id, { ...v, lignes, updatedAt: now }); r.lignes += n; r.devis++; }
  }
  if (r.fiches) r.lignes += (await completerDevis(store)).lignes; /* lignes libres du même produit (personnel, packs…) */
  if (!r.fiches && !r.lignes) return { error: 'Rien à mettre à jour : ligne introuvable.' };
  return { ok: true, ...r };
}

/* Boissons sans alcool en supplément des plateaux repas (Coca, Coca Zéro, Evian 50 cl, San Pellegrino 50 cl, jus d'orange canette) :
   aucune n'avait de prix d'achat → marge des devis « partielle ». Estimation posée UNE fois : 0,55 € HT la canette / petite bouteille,
   la même que les fiches techniques des plateaux (server/fiches-estimations.js, prix grossistes Île-de-France). À corriger avec
   les factures : le point d'exclamation de la marge ou la fiche. Bières et options déjà chiffrées : inchangées. */
const SOFT_ACHAT_HT = 55;
async function softsAchat(store) {
  if (await store.get('_migr/plateauxSoftsAchat1')) return false;
  let n = 0;
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !(p.groupes || []).some(g => g.id === 'boisson')) continue;
    let ch = false;
    const groupes = p.groupes.map(g => g.id !== 'boisson' ? g : { ...g, options: (g.options || []).map(o =>
      (o.supCents > 0 && o.coutCents == null && !/biere|asahi|tsingtao|kingfisher|vin|champagne|cidre/i.test(o.id)) ? (ch = true, { ...o, coutCents: ttcDe(SOFT_ACHAT_HT, o.tva ?? p.tva) }) : o) });
    if (ch) { await store.set('produits/' + id, { ...p, groupes, updatedAt: new Date().toISOString() }); n++; }
  }
  /* devis déjà faits : lignes « Supplément … » de ces boissons sans prix d'achat */
  const ids = new Set();
  for (const { data: p } of await store.list('produits')) for (const g of p?.groupes || []) if (g.id === 'boisson') for (const o of g.options || []) if (o.coutCents === ttcDe(SOFT_ACHAT_HT, o.tva ?? p.tva) && o.supCents > 0) ids.add(o.id);
  for (const { id, data: v } of await store.list('devis')) {
    if (!v || fige(v)) continue; let k = 0;
    const lignes = (v.lignes || []).map(l => (l.supplement && ids.has(l.supplement) && l.coutCents == null) ? (k++, { ...l, coutCents: ttcDe(SOFT_ACHAT_HT, l.tva) }) : l);
    if (k) await store.set('devis/' + id, { ...v, lignes });
  }
  await store.set('_migr/plateauxSoftsAchat1', { at: new Date().toISOString(), n });
  return n > 0;
}

/* Lignes libres des devis (sans fiche) encore sans prix d'achat alors que le catalogue en a un (Jean-Luc, 2026-12-08 :
   « Personnel de service polyvalent », « Grand Pack Traiteur · vaisselle en dur »…) : elles prennent le prix d'achat de la
   fiche qui leur correspond (server/devis.js, achatLigneLibre). Passé à chaque démarrage et après chaque prix tapé depuis le
   point d'exclamation rouge, pour rattraper aussi les prix d'achat ajoutés plus tard. Seules les lignes SANS prix d'achat
   bougent ; factures et avoirs jamais ; un devis déjà facturé ne reçoit que ce prix interne (montants client inchangés). */
async function completerDevis(store) {
  const D = require('./devis');
  const produits = (await store.list('produits')).map(x => x.data).filter(Boolean);
  const reglages = await store.get('site/reglages');
  const c = { bySlug: new Map(produits.map(p => [p.slug, p])), reglages: reglages || {}, plateaux: (await store.get('metro/plateaux'))?.plateaux || [] };
  let devis = 0, lignes = 0;
  for (const { id, data: v } of await store.list('devis')) {
    if (!v || ['facture', 'avoir'].includes(v.type) || !Array.isArray(v.lignes)) continue;
    const L = D.completerAchatLibres(v.lignes, c);
    const m = L.filter((l, i) => l !== v.lignes[i]).length;
    if (m) { await store.set('devis/' + id, { ...v, lignes: L }); devis++; lignes += m; }
  }
  if (lignes) console.log(`[achat] ${lignes} ligne(s) libre(s) de ${devis} devis ont repris le prix d'achat du catalogue`);
  return { devis, lignes };
}

module.exports = { appliquer, softsAchat, completerDevis, SOFT_ACHAT_HT, ttcDe };
