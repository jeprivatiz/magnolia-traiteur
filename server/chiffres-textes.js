'use strict';
/* Les chiffres écrits dans les textes d'une fiche suivent la fiche (Jean-Luc, 2026-12-05) :
   « quand on change un chiffre… il faut aussi que dans la description, ce prix soit adapté et modifié ».
   - Quand le prix de vente d'une fiche change (back-office, calcul des prix d'une spécialité), chaque fois que l'ancien prix
     est écrit dans ses textes (accroche, description, description sous le prix, détails, textes Google), il est remplacé par le nouveau.
   - Quand le contenu change (« 150 g » → « 180 g »), l'ancien poids écrit dans les textes est remplacé de la même façon.
   - Le prix d'achat n'est jamais écrit dans un texte client : rien à remplacer pour lui.
   Reprise unique (_migr/chiffresTextes1) : ligne « Tarif » des descriptions qui ne correspond plus au prix de la fiche.
   Poids des brochettes vendues à l'unité (même jour) : voir brochettesPoids plus bas. */

const CHAMPS_TEXTE = ['extrait', 'seoTitre', 'seoDescription', 'minimumTexte'];
const CHAMPS_LIGNES = ['description', 'sousPhoto', 'details'];

const ent = c => Math.round(c) % 100 === 0;
const fmt = (c, sansCentimes) => (sansCentimes && ent(c) ? String(Math.round(c) / 100) : (Math.round(c) / 100).toFixed(2).replace('.', ','));

/* « 5,90 € », « 5,90€ », « 5.90 € », « 70 € », « 70,00 € », « 5,90 euros » */
function remplacePrix(texte, avant, apres) {
  if (typeof texte !== 'string' || !(avant > 0) || !(apres > 0) || avant === apres) return texte;
  const e = Math.floor(avant / 100), c = String(Math.round(avant) % 100).padStart(2, '0');
  const nombre = ent(avant) ? `${e}(?:[,.]00)?` : `${e}[,.]${c}`;
  const re = new RegExp(`(?<![\\d,.])(${nombre})([\\s\\u00a0\\u202f]?)(€|euros?\\b)`, 'g');
  return texte.replace(re, (m, n, sep, sym) => fmt(apres, !/[,.]/.test(n)) + sep + sym);
}

const POIDS = /^(\d+(?:,\d+)?)\s*(g|gr|kg|cl|l)$/i;
function remplaceContenu(texte, avant, apres) {
  if (typeof texte !== 'string') return texte;
  const a = String(avant || '').trim(), b = String(apres || '').trim();
  if (!a || !b || a === b) return texte;
  const pa = a.match(POIDS), pb = b.match(POIDS);
  if (pa && pb && pa[2].toLowerCase() === pb[2].toLowerCase()) {
    const re = new RegExp(`(?<![\\d,.])${pa[1].replace(',', '[,.]')}([\\s\\u00a0\\u202f]?)(${pa[2]}|grammes?)\\b`, 'gi');
    return texte.replace(re, (m, sep, u) => pb[1] + sep + u);
  }
  if (a.length < 3) return texte;
  return texte.split(a).join(b);
}

function surTextes(p, f) {
  const q = { ...p };
  for (const k of CHAMPS_TEXTE) if (typeof q[k] === 'string') q[k] = f(q[k]);
  for (const k of CHAMPS_LIGNES) if (Array.isArray(q[k])) q[k] = q[k].map(l => typeof l === 'string' ? f(l) : l);
  if (q.sousPhotoAuto?.texte && Array.isArray(q.sousPhotoAuto.texte)) q.sousPhotoAuto = { ...q.sousPhotoAuto, texte: q.sousPhotoAuto.texte.map(l => typeof l === 'string' ? f(l) : l) };
  return q;
}

/* fiche enregistrée (data) comparée à la fiche d'avant : textes mis à jour, rien d'autre ne change */
function suivreChiffres(data, before) {
  if (!data || !before) return data;
  let q = data;
  if (before.prixCents > 0 && data.prixCents > 0 && before.prixCents !== data.prixCents) q = surTextes(q, t => remplacePrix(t, before.prixCents, data.prixCents));
  if ((before.contenuPortion || '') !== (data.contenuPortion || '')) q = surTextes(q, t => remplaceContenu(t, before.contenuPortion, data.contenuPortion));
  return q;
}

/* ligne « - **Tarif** : 5,90 € TTC par brochette » : prix écrit (un seul montant sur la ligne) */
const TARIF = /^- \*\*Tarif\*\* ?: ?(\d+(?:,\d{2})?) ?€ TTC (par|le|la) /;
function prixDeLaLigneTarif(p) {
  for (const l of Array.isArray(p?.sousPhoto) ? p.sousPhoto : []) {
    if (typeof l !== 'string') continue;
    const m = l.match(TARIF);
    if (m && (l.match(/€/g) || []).length === 1) return Math.round(parseFloat(m[1].replace(',', '.')) * 100);
  }
  return null;
}

async function reprendreTextes(store) {
  if (await store.get('_migr/chiffresTextes1')) return false;
  const faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    if (!p || !(p.prixCents > 0)) continue;
    const ecrit = prixDeLaLigneTarif(p);
    if (!ecrit || ecrit === p.prixCents) continue;
    await store.set('produits/' + id, { ...surTextes(p, t => remplacePrix(t, ecrit, p.prixCents)), updatedAt: new Date().toISOString() });
    faits.push([p.slug || id, ecrit, p.prixCents]);
  }
  await store.set('_migr/chiffresTextes1', { at: new Date().toISOString(), faits });
  if (faits.length) console.log(`[demarrage] Textes des fiches : prix corrigé dans ${faits.length} description(s) (${faits.map(f => f[0]).join(', ')})`);
  return true;
}

/* Poids des brochettes vendues à l'unité (Jean-Luc, 2026-12-05) : « sur la fiche le poids de la brochette ; en moyenne entre
   150 et 180 g si c'est justifié ». Choix : 150 g pour les vraies brochettes de viande ou de poisson (1 brochette à 4,90-8,90 €) ;
   petites brochettes de cocktail chinoises (1,90 € pièce) 30 g ; Chich Taouk libanais = 4 petites brochettes par portion,
   180 g au total ; mini-brochette de banane plantain 60 g. Les poids déjà donnés (agneau 90 à 100 g, gambas 150 g,
   cabillaud 150 g) ne bougent pas. Une fois (_migr/brochettesPoids1). */
const AVEC_POIDS = /\d\s*(g|gr|kg|grammes?)\b/i;
const net = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function poidsBrochette(p) {
  if (!p || p.statut === 'masque' || (p.groupes || []).length || p.prixCents == null) return null;
  const t = net(p.titre);
  if (!/brochette/.test(t) || /fruit|mozzarella|tomate|plateau|bonbon|chamallow|chocolat/.test(t)) return null;
  if (AVEC_POIDS.test(p.contenuPortion || '')) return null;
  if (/chich taouk|taouk/.test(t)) return '4 brochettes, 180 g au total';
  if (p.sous === 'buffet-chinois' || /yakitori/.test(t)) return '30 g';
  if (/banane/.test(t)) return '60 g';
  if (/mini/.test(t)) return '40 g';
  return '150 g';
}

async function brochettesPoids(store) {
  if (await store.get('_migr/brochettesPoids1')) return false;
  const faits = [];
  for (const { id, data: p } of await store.list('produits')) {
    const g = poidsBrochette(p);
    if (!g) continue;
    const avant = String(p.contenuPortion || '').trim();
    let q = { ...p, contenuPortion: g };
    /* ligne « Tarif » de la description : le contenu y est écrit entre parenthèses */
    if (Array.isArray(q.sousPhoto)) q.sousPhoto = q.sousPhoto.map(l => typeof l !== 'string' || !TARIF.test(l) ? l
      : avant && l.includes(`(${avant})`) ? l.replace(`(${avant})`, `(${g})`)
      : l.replace(/^(- \*\*Tarif\*\* ?: ?[^.(]*?)(\.?)$/, `$1 (${g})$2`));
    /* suppléments couscous : « Brochette de bœuf grillée, à ajouter… » → « … grillée de 150 g, à ajouter… » (comme l'agneau) */
    if (POIDS.test(g)) {
      const ajoute = t => typeof t === 'string' ? t.replace(/^(Brochette d[^,.]*?)(, à ajouter)/, (m, a, b) => AVEC_POIDS.test(a) ? m : `${a} de ${g}${b}`) : t;
      q.extrait = ajoute(q.extrait);
      if (Array.isArray(q.description)) q.description = q.description.map(ajoute);
      if (Array.isArray(q.sousPhoto)) q.sousPhoto = q.sousPhoto.map(ajoute);
      if (typeof q.seoDescription === 'string' && !AVEC_POIDS.test(q.seoDescription)) q.seoDescription = q.seoDescription.replace(/^(Brochette[^:(]*?) en supplément/, `$1 (${g}) en supplément`);
    }
    q.updatedAt = new Date().toISOString();
    await store.set('produits/' + id, q);
    faits.push([p.slug || id, avant, g]);
  }
  await store.set('_migr/brochettesPoids1', { at: new Date().toISOString(), faits });
  if (faits.length) console.log(`[demarrage] Poids des brochettes : ${faits.map(f => f[0] + ' = ' + f[2]).join(' ; ')}`);
  return true;
}

/* Brochette de bœuf du couscous (Jean-Luc, 2026-12-05) : son prix est 5,90 € TTC (sa liste du matin), la fiche était passée à 4,90 €.
   Fiche remise à 5,90 € (achat 3,84 € TTC, comme à la création) ; les textes suivent. Une fois (_migr/boeufCouscous590). */
async function boeufCouscous590(store) {
  if (await store.get('_migr/boeufCouscous590')) return false;
  const p = await store.get('produits/brochette-boeuf-couscous');
  if (p && p.prixCents !== 590) await store.set('produits/brochette-boeuf-couscous', { ...suivreChiffres({ ...p, prixCents: 590 }, p), prixCents: 590, coutCents: 384, updatedAt: new Date().toISOString() });
  await store.set('_migr/boeufCouscous590', { at: new Date().toISOString(), avant: p ? [p.prixCents, p.coutCents] : null });
  return true;
}

module.exports = { boeufCouscous590, remplacePrix, remplaceContenu, suivreChiffres, prixDeLaLigneTarif, reprendreTextes, poidsBrochette, brochettesPoids };
