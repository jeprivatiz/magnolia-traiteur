'use strict';
/* « 🏷 Modification prix et produit » (Jean-Luc, 2026-12-18) : Romain (et toute l'équipe qui a les droits « Gérer les produits »
   ou « Modifier les prix ») peut créer une fiche ou changer un prix ; chaque geste est noté ici pour que l'Administrateur vérifie
   chaque jour dans Équipe & activité : qui, quand, quel produit, prix de départ → prix d'arrivée, et ce qui manque
   (photo, prix d'achat, marge, description…).
   Une ligne = un produit touché par une personne ; plusieurs enregistrements de la même fiche par la même personne
   en moins de 30 minutes sont regroupés (le prix de départ reste celui d'avant le premier geste). */

const DOSSIER = '_journalProduits';
const REGROUPER_MS = 30 * 60 * 1000;

/* champs ignorés : techniques, remplis automatiquement, ou bougés par d'autres écrans */
const IGNORES = new Set(['updatedAt', 'createdAt', '_maj', 'id', 'slug', 'seoTitre', 'seoDescription', 'seoAuto', 'sousPhotoAuto', 'stock', 'stockMajLe', 'stockSaisi', 'ordre', 'ordres', 'maison', 'allergenesAuto', 'canalAuto']);
const LIBELLES = {
  titre: 'Nom', nom: 'Nom', photos: 'Photos', videos: 'Vidéos', description: 'Description', sousPhoto: 'Description sous le prix', statut: 'Visible / masqué',
  rubrique: 'Rubrique', autresRubriques: 'Autres rubriques', unite: 'Unité', min: 'Minimum', max: 'Maximum', allergenes: 'Allergènes', sansAllergene: 'Allergènes',
  groupes: 'Choix et options', variantes: 'Variantes', details: 'Détails', sections: 'Contenu', fournisseurs: 'Fournisseur', nomFournisseur: 'Nom chez le fournisseur',
  tags: 'Mots-clés', tva: 'TVA', regles: 'Règles (packs, personnel)', liees: 'Fiches liées', contenuPortion: 'Contenu d’une portion', prixAffiche: 'Prix affiché',
  sousTitre: 'Sous-titre', resume: 'Résumé', fiche: 'Fiche technique',
};
const lib = k => LIBELLES[k] || k;

/* tous les montants « prix… » / « cout… » / « …Cents » d'une fiche, avec un nom lisible et un chemin stable */
function montants(p) {
  const out = new Map();
  if (!p || typeof p !== 'object') return out;
  const met = (cle, libelle, v, genre) => { if (v == null || v === '') return; out.set(cle, { libelle, v, genre }); };
  met('prixCents', 'Prix de vente', p.prixCents, 'vente');
  met('coutCents', 'Prix d’achat', p.coutCents, 'achat');
  if (p.prixAffiche) met('prixAffiche', 'Prix affiché', String(p.prixAffiche), 'texte');
  (Array.isArray(p.groupes) ? p.groupes : []).forEach(g => (Array.isArray(g?.options) ? g.options : []).forEach(o => {
    if (!o) return;
    const n = String(o.label || o.nom || o.id || '?').replace(/\*\*/g, '').slice(0, 80), id = 'g:' + (g.id || g.titre || g.label || '') + ':' + (o.id || n);
    met(id + ':sup', `Supplément « ${n} »`, o.supCents, 'vente');
    met(id + ':cout', `Prix d’achat « ${n} »`, o.coutCents, 'achat');
    if (o.prixCents != null) met(id + ':prix', `Prix « ${n} »`, o.prixCents, 'vente');
  }));
  (Array.isArray(p.variantes) ? p.variantes : []).forEach((v, i) => {
    if (!v) return;
    const n = String(v.label || v.nom || v.titre || 'variante ' + (i + 1)).replace(/\*\*/g, '').slice(0, 80);
    met('v:' + n + ':prix', `Prix « ${n} »`, v.prixCents, 'vente');
    met('v:' + n + ':cout', `Prix d’achat « ${n} »`, v.coutCents, 'achat');
  });
  return out;
}

/* différences entre deux états d'une fiche : montants changés + autres champs changés */
function differences(avant, apres) {
  const A = montants(avant), B = montants(apres), prix = [];
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(k), b = B.get(k);
    if (String(a?.v ?? '') === String(b?.v ?? '')) continue;
    prix.push({ cle: k, libelle: (b || a).libelle, genre: (b || a).genre, avant: a ? a.v : null, apres: b ? b.v : null });
  }
  const champs = [];
  if (avant) {
    const sansMontants = o => JSON.stringify(o, (k, v) => (/prix|cout|supCents/i.test(k) && (v == null || typeof v !== 'object') ? undefined : v));
    for (const k of new Set([...Object.keys(avant), ...Object.keys(apres || {})])) {
      if (IGNORES.has(k) || /^(prix|cout)/i.test(k) || k === 'prixAffiche') continue;
      if (sansMontants(avant[k] ?? null) !== sansMontants((apres || {})[k] ?? null)) { const l = lib(k); if (!champs.includes(l)) champs.push(l); }
    }
  }
  return { prix, champs };
}

/* fusion de deux listes de changements de prix : on garde le tout premier « avant » et le dernier « après » */
function fusionPrix(anciens, nouveaux) {
  const m = new Map((anciens || []).map(x => [x.cle, { ...x }]));
  for (const n of nouveaux) { const o = m.get(n.cle); m.set(n.cle, o ? { ...o, apres: n.apres, libelle: n.libelle } : n); }
  return [...m.values()].filter(x => String(x.avant ?? '') !== String(x.apres ?? ''));
}

function createJournal(store, { log = console } = {}) {
  let file = Promise.resolve();
  /* type : 'creation' | 'modification' | 'suppression' */
  function noter(ctx, id, avant, apres, { type, origine = '' } = {}) {
    file = file.then(async () => {
      const t = type || (avant ? 'modification' : 'creation');
      const d = t === 'suppression' ? { prix: [], champs: [] } : differences(avant, apres);
      if (t === 'modification' && !d.prix.length && !d.champs.length) return;
      const now = new Date(), par = (ctx && (ctx.name || ctx.email)) || 'Système', uid = ctx?.uid || '';
      const titre = String((apres || avant || {}).titre || (apres || avant || {}).nom || id).replace(/\*\*/g, '').slice(0, 160);
      /* même personne, même fiche, moins de 30 min : on complète la ligne d'avant */
      if (t === 'modification') {
        const L = (await store.list(DOSSIER)).map(x => x.data).filter(x => x && x.produitId === id && x.par === par && !x.verifie && x.type !== 'suppression' && now - new Date(x.maj || x.at) < REGROUPER_MS);
        const der = L.sort((a, b) => String(b.maj || b.at).localeCompare(String(a.maj || a.at)))[0];
        if (der) {
          const champs = [...new Set([...(der.champs || []), ...d.champs])];
          await store.set(DOSSIER + '/' + der.id, { ...der, titre, maj: now.toISOString(), prix: fusionPrix(der.prix, d.prix), champs, n: (der.n || 1) + 1 });
          return;
        }
      }
      const cle = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 17) + '_' + Math.random().toString(36).slice(2, 7);
      const prix = t === 'creation' ? [...montants(apres).entries()].map(([k, x]) => ({ cle: k, libelle: x.libelle, genre: x.genre, avant: null, apres: x.v })) : d.prix;
      await store.set(DOSSIER + '/' + cle, { id: cle, at: now.toISOString(), maj: now.toISOString(), par, uid, produitId: id, titre, type: t, prix, champs: t === 'creation' ? [] : d.champs, origine: String(origine).slice(0, 80), n: 1 });
    }).catch(e => log.error?.('[journal produits]', e.message));
    return file;
  }

  /* lignes du tableau, avec l'état ACTUEL de la fiche (photo, prix, achat, marge…) */
  async function lignes({ du, au, par } = {}, catalogue) {
    const tous = (await store.list(DOSSIER)).map(x => x.data).filter(Boolean);
    const dDu = du ? new Date(du + 'T00:00:00') : null, dAu = au ? new Date(au + 'T23:59:59.999') : null;
    const personnes = [...new Set(tous.map(x => x.par))].sort((a, b) => a.localeCompare(b, 'fr'));
    const rubs = new Map((catalogue?.rubriques || []).map(r => [r.slug, r.nom]));
    const out = tous.filter(x => (!par || x.par === par) && (!dDu || new Date(x.maj || x.at) >= dDu) && (!dAu || new Date(x.at) <= dAu))
      .sort((a, b) => String(b.maj || b.at).localeCompare(String(a.maj || a.at)))
      .map(x => {
        const p = catalogue?.byId?.get(x.produitId) || catalogue?.bySlug?.get(x.produitId) || null;
        const tva = +(p?.tva ?? 10) || 10;
        const venteHt = p?.prixCents != null && p.prixCents !== '' ? Math.round(+p.prixCents / (1 + tva / 100)) : null;
        const achatHt = p?.coutCents != null && p.coutCents !== '' ? Math.round(+p.coutCents / (1 + tva / 100)) : null;
        const margePct = venteHt && achatHt != null ? Math.round(1000 * (venteHt - achatHt) / venteHt) / 10 : null;
        const alertes = [];
        if (!p) alertes.push(x.type === 'suppression' ? 'supprime' : 'introuvable');
        else {
          if (!(p.photos || []).length) alertes.push('photo');
          if (p.prixCents == null || p.prixCents === '') alertes.push('prix');
          if (achatHt == null) alertes.push('achat');
          if (margePct != null && margePct < 0) alertes.push('margeNeg');
          const desc = [].concat(p.description || []).join(' ').trim() + String(p.sousPhoto || '').trim();
          if (!desc) alertes.push('description');
          if (!p.rubrique) alertes.push('rubrique');
          if (!p.unite && p.prixCents != null) alertes.push('unite');
        }
        return {
          ...x,
          produit: p ? { id: x.produitId, titre: String(p.titre || '').replace(/\*\*/g, ''), photo: p.photos?.[0]?.src || '', nbPhotos: (p.photos || []).length, rubrique: rubs.get(p.rubrique) || p.rubrique || '', statut: p.statut || 'visible', unite: p.unite || '', min: p.min || null, prixCents: p.prixCents ?? null, prixAffiche: p.prixAffiche || '', tva, venteHtCents: venteHt, achatHtCents: achatHt, margePct, fournisseur: (p.fournisseurs || [])[0] || '' } : null,
          alertes,
        };
      });
    return { lignes: out, personnes };
  }

  async function verifier(id, ctx, oui = true) {
    const d = await store.get(DOSSIER + '/' + id);
    if (!d) return false;
    const n = { ...d }; if (oui) n.verifie = { par: ctx?.name || ctx?.email || '', at: new Date().toISOString() }; else delete n.verifie;
    await store.set(DOSSIER + '/' + id, n);
    return true;
  }
  return { noter, lignes, verifier, attendre: () => file };
}

module.exports = { createJournal, differences, montants, fusionPrix, DOSSIER };
