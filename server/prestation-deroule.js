'use strict';
/* « Ce que comprend la prestation » dans le déroulé (Hermine et Jean-Luc, 2026-12-30) : traiteur, matériel, boissons, personnel et animations,
   plus une zone de texte libre. Repris du bon de commande (sinon du devis), corrigé par l'équipe, puis figé avec l'envoi.
   Lu par le CLIENT, le régisseur et le personnel : jamais de prix, de fournisseur, d'annotation de cuisine, ni de remarque interne du bon.
   Format du texte : une ligne = un produit, « - » = ce qu'il contient, TITRE EN MAJUSCULES = rubrique du produit. */
const { esc } = require('./util');
const SEC = require('../public/js/devis-sections.js');
const DEF = require('./definitions');
const FLIEU = require('../public/js/frais-lieu.js');

const BLOCS = [['traiteur', '🍽️ Traiteur'], ['materiel', '🪑 Matériel'], ['boissons', '🥂 Boissons'], ['personnel', '🤵 Personnel et animations'], ['libre', '📝 Informations complémentaires']];
const MAX = 15000;
const norm = t => String(t || '').replace(/\*\*/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();

function nettoyer(p) {
  if (!p || typeof p !== 'object') return undefined;
  return Object.fromEntries(BLOCS.map(([k]) => [k, String(p[k] ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX)]));
}
const vide = p => !p || !BLOCS.some(([k]) => String(p[k] || '').trim());

/* ligne sans fiche ni rubrique connue (devis Teamleader, ligne libre) : rangée d'après ses mots, sinon Traiteur */
const HORS = /\b(remise|arrondi|caution|acompte|frais|livraison|privatisation|location (de |du |d )?(la |une |l )?(salle|lieu|espace|peniche|bateau|loft))\b/;
const M_REPAS = /\b(cocktails? (dinatoire|aperitif|dejeunatoire|\d+)|\d+ (pieces?|pcs)|buffets?|canapes?|verrines?|plateaux?|coffrets?|brochettes?|gateaux?|desserts?|pieces? montees?|petits? fours?|menus?)\b/;
const M_ANIM = /\b(dj|sono|sonorisation|musiciens?|groupe|orchestre|photobooth|photo booth|photographe|magicien|danseu\w*|chanteu\w*|karaoke|spectacle|artistes?|regisseurs?|vigiles?|securite|serveu\w*|barm[ae]n|maitre d hotel|cuisiniers?|personnel|hotesses?|nettoyage|vestiaire)\b/;
const M_BOISSON = /\b(boissons?|softs?|champagnes?|vins?|bieres?|eaux?|jus|sodas?|coca|planteur|punch|ti punch|bissap|rhum|whisky|vodka|gin|prosecco|cremant|open bar|bar a cocktails?|cocktails? (sans|avec) alcool|mojitos?|spritz|glacons?|cafe|the)\b/;
const M_MATERIEL = /\b(packs?|vaisselle|tables?|chaises?|mange debout|nappes?|nappage|serviettes?|verres?|assiettes?|couverts|gobelets?|etuve|chafing|vasques?|percolateur|tireuse|four|plancha|barnum|tente|parasol|rehausseurs?|bar lumineux|enceintes?|micro|videoprojecteur|deco\w*|centres? de table|chauffage|mobilier|materiel|buffet nappe)\b/;
function blocDe(l, bySlug, section, nomsLieux) {
  const k = norm(l.designation), p = bySlug.get(l.produit);
  if (/^lieu-/.test(l.produit || '') || p?.rubrique === 'lieux' || nomsLieux.has(k)) return null;
  if (l.liste === 'softs') return 'boissons';
  if (l.liste === 'nappes' || l.liste === 'materiel') return 'materiel';
  if (p?.rubrique === 'musique-animations') return 'personnel';
  const s = SEC.sectionDe({ ...l, ...(section ? { section } : {}) }, x => bySlug.get(x));
  if (s === 'lieu' || s === 'livraison') return null;
  if (!p && HORS.test(k)) return null;
  if (s === 'personnel') return 'personnel';
  if (/\bglacons?\b/.test(k) || s === 'alcool' || s === 'softs') return 'boissons';
  if (s === 'options') return !p && M_ANIM.test(k) ? 'personnel' : 'materiel';
  if (s !== 'observation' || p) return 'traiteur';
  if (/^(petit |grand )?pack\b/.test(k)) return 'materiel';
  if (M_REPAS.test(k)) return 'traiteur';
  return M_ANIM.test(k) ? 'personnel' : M_BOISSON.test(k) ? 'boissons' : M_MATERIEL.test(k) ? 'materiel' : 'traiteur';
}

const PRIX = /\s*[(–-]?\s*\d[\d\s.,]*\s*(?:€|euros?)(?:\s*(?:TTC|HT))?(?:\s*(?:\/|par)\s*\S+)?\s*\)?/gi;
/* contenu d'un produit : « - élément », rubriques en majuscules gardées, phrases mises en puces */
const contenu = t => DEF.sansPrix(String(t || '')).split('\n').map(x => x.replace(/\*\*/g, '').trim()).filter(Boolean)
  .map(x => { const m = /^[-•]\s*(.+)$/.exec(x), l = x.replace(/[^A-Za-zÀ-ÿ]/g, ''); return m ? '- ' + m[1] : l.length >= 4 && x.length <= 80 && l === l.toUpperCase() ? x : '- ' + x; });

const echappe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sansFournisseur = (nom, F) => F.reduce((n, f) => n.replace(new RegExp('(^|[\\s(·–-]+)' + echappe(f) + '(?![\\wÀ-ÿ])\\s*\\)?', 'gi'), ' '), String(nom || '')).replace(/\s+/g, ' ').trim() || 'Assortiment';

/* lignes = lignes du bon avec leur définition (DEF.ajouter) ; personnel = textes « Serveur × 2 » ; plateaux = Map ligne → plateaux du bon */
function construire({ lignes = [], personnel = [], devis = null, bySlug = new Map(), lieux = [], plateaux = new Map(), fournisseurs = [], allergies = '' } = {}) {
  const PREP = require('./prepa');
  const F = [...new Set(fournisseurs.map(x => String(x || '').trim()).filter(x => x.length > 2))].sort((a, b) => b.length - a.length);
  const nomsLieux = new Set(lieux.map(x => norm(x.nom || x.titre)).filter(Boolean));
  const sections = new Map((devis?.lignes || []).filter(l => l?.section).map(l => [norm(l.designation), l.section]));
  const out = Object.fromEntries(BLOCS.map(([k]) => [k, []])), alertes = [];
  for (const l of lignes) {
    if (!l || l.type === 'titre' || l.liste === 'kit' || l.qteDevis === 0) continue; /* packs d'organisation (kit) : internes */
    const nom = String(l.designation || '').replace(/\*\*/g, '').replace(PRIX, ' ').replace(/\s+/g, ' ').trim(); if (!nom) continue;
    const b = blocDe(l, bySlug, sections.get(norm(l.designation)), nomsLieux); if (!b) continue;
    const q = PREP.qteTexte(l), L = [nom + (q ? ' · ' + q : '')];
    let g = '';
    for (const x of (l.items || []).filter(x => x?.nom)) {
      if ((x.groupe || '') !== g) { g = x.groupe || ''; if (g) L.push(g.toUpperCase()); }
      if (l.liste === 'nappes') { L.push(`- ${x.n ? x.n + ' ' : ''}nappe${+x.n > 1 ? 's' : ''} : ${[x.nom, x.couleur, x.type].filter(Boolean).join(' · ').toLowerCase()}`); continue; }
      L.push('- ' + (x.n !== '' && x.n != null ? String(x.n).replace('.', ',') + ' × ' : '') + PREP.nomItem(x));
    }
    /* une fiche sans liste ne donne qu'une phrase (« Un assortiment de 22 pièces ») : les plateaux réellement prévus sur le bon la complètent,
       remplacements compris, sans nom de fournisseur ; une boisson à la bouteille n'a pas besoin de sa phrase de présentation */
    const liste = /^\s*[-•]/m.test(l.definition || ''), pl = (plateaux.get(l) || []).filter(x => !x.off);
    if (liste || l.defMain || b !== 'boissons' || /\b(bar|formule|pack|forfait|fontaine|cocktails?)\b/.test(norm(nom))) L.push(...contenu(l.definition));
    if (!liste && !l.defMain) L.push(...pl.map(x => '- ' + sansFournisseur(x.nom, F)));
    L.push(...contenu(l.detailBon ?? l.detail));
    out[b].push(L.filter((x, i) => !x.startsWith('- ') || L.indexOf(x) === i || L.slice(0, i).some(y => !y.startsWith('- ') && y !== L[0])).join('\n'));
    if (l.defManque) alertes.push(`Contenu non trouvé pour « ${nom} » : à écrire vous-même.`);
    else if (b === 'traiteur' && !liste && !l.defMain && !pl.length && !(l.items || []).some(x => x?.nom) && /\b(cocktails?|buffets?|formules?|menus?)\b/.test(norm(nom))) alertes.push(`« ${nom} » : la fiche ne donne pas la liste des pièces ou des plats, à écrire vous-même.`);
    if (l.defSource) alertes.push(`« ${nom} » : contenu repris de la fiche « ${l.defSource} », à vérifier.`);
    if (liste || l.defMain) for (const x of plateaux.get(l) || []) {
      if (x.remplace) alertes.push(`« ${nom} » : sur le bon de commande, le plateau « ${x.remplace} » est remplacé par « ${x.nom} ». Corrigez la composition si besoin.`);
      else if (x.off && x.rep === 'aucun') alertes.push(`« ${nom} » : sur le bon de commande, le plateau « ${x.nom} » est retiré. Corrigez la composition si besoin.`);
    }
  }
  out.personnel.unshift(...personnel.map(x => { const t = String(x).replace(PRIX, ' ').replace(/\s+/g, ' ').trim(); return PREP.REG_FORFAIT.test(t) ? t.replace(/\s*×\s*1 forfait\s*$/i, '') + '\n- ' + FLIEU.PRESENCE + '\n- Répond à toutes vos questions et règle les imprévus' : t; }).filter(Boolean));
  if (String(allergies || '').trim()) alertes.push(`Allergies ou régimes notés sur le bon : ${String(allergies).trim().replace(/\s*\n\s*/g, ' · ')}. Vérifiez que la composition en tient compte.`);
  return { prestation: nettoyer(Object.fromEntries(Object.entries(out).map(([k, L]) => [k, L.join('\n\n')]))), alertes: [...new Set(alertes)] };
}

function blocHtml(texte, libre) {
  const out = []; let ul = false;
  const ferme = () => { if (ul) { out.push('</ul>'); ul = false; } };
  for (const brut of String(texte || '').split('\n')) {
    const t = brut.trim(); if (!t) { ferme(); continue; }
    const m = /^[-•*]\s+(.+)$/.exec(t), fort = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'), l = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (m) { if (!ul) { out.push('<ul>'); ul = true; } out.push(`<li>${fort(m[1])}</li>`); continue; }
    ferme();
    out.push(libre ? `<p>${fort(t)}</p>` : l.length >= 4 && l === l.toUpperCase() && !/ · \d/.test(t) ? `<p class="ps">${esc(t)}</p>` : `<p class="pp">${fort(t)}</p>`);
  }
  ferme();
  return out.join('');
}
const html = (p, { interne = false } = {}) => vide(p) ? '' : `<section class="c pre"><h2>🎁 ${interne ? 'Ce que comprend la prestation' : 'Ce que comprend votre prestation'}</h2>${BLOCS.filter(([k]) => String(p[k] || '').trim()).map(([k, t]) => `<div class="pb"><h3>${t}</h3>${blocHtml(p[k], k === 'libre')}</div>`).join('')}</section>`;
const CSS = `.pre h3{font-family:Georgia,serif;font-weight:400;color:#1d3b2f;font-size:20px;margin:20px 0 8px;padding-bottom:4px;border-bottom:1px solid #eadbb5}.pre .pb:first-of-type h3{margin-top:0}
.pre p{margin:0 0 6px}.pre .pp{font-weight:600;margin-top:10px}.pre .ps{font-size:13px;letter-spacing:.05em;color:#8a6a2f;font-weight:600;margin:8px 0 2px}.pre ul{margin:0 0 8px;padding-left:22px}.pre li{margin:0 0 3px;break-inside:avoid}.pre li::marker{color:#b08a4f}
@media print{.c.pre{break-inside:auto}}`;

module.exports = { BLOCS, nettoyer, vide, construire, html, CSS, blocDe };
