'use strict';
/* Photo du produit cherchée EN DIRECT sur le site du fournisseur (Jean-Luc, 2026-12-06 : « quand tu verras un produit Metro ou Gourmanding
   rentrer sur notre back-office et que la photo n'est pas présente, va chercher directement la photo »).
   Seulement pour un produit du stock sans photo, dont le fournisseur est Gourmanding ou Metro, et seulement si le rapprochement est sûr :
   - Gourmanding : recherche du site (WordPress), même règle que la liste relevée (produitGourmanding) ;
   - Metro : recherche de shop.metro.fr ; un seul produit parmi les premiers dont le nom contient TOUS les mots du nôtre (au moins 2).
   La photo est l'adresse de l'image chez le fournisseur (pas de copie) : usage interne, jamais montrée sur le site.
   Transgourmet, DS Distribution… : catalogues réservés aux clients connectés, rien à chercher sans compte. */
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; MagnoliaStock/1.0)', Accept: 'application/json, text/html' };
const ATTENTE = 15000;
/* mots qui changent le produit : si Metro les a et pas nous, ce n'est pas sûr (« eau de source » ≠ « eau de source gazeuse ») */
const VARIANTES = new Set(['gazeuse', 'gazeu', 'petillante', 'petillant', 'plate', 'zero', 'light', 'sans', 'rouge', 'blanc', 'blanche', 'rose', 'bio', 'decafeine', 'sucre', 'sale', 'nature', 'epice', 'fume', 'cuit', 'cru', 'surgele', 'frai', 'vegan', 'vege', 'vegetarien', 'chocolat', 'vanille', 'fraise', 'framboise', 'citron', 'mangue', 'poulet', 'boeuf', 'porc', 'saumon', 'thon', 'crevette', 'canard', 'fromage', 'legume', 'jambon']);

async function lire(fetchFn, url, type = 'json') {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ATTENTE);
  try {
    const r = await fetchFn(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) return null;
    return type === 'json' ? await r.json() : await r.text();
  } catch { return null; } finally { clearTimeout(t); }
}
const html = t => String(t || '').replace(/&#8217;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&#\d+;/g, ' ');

async function existeAvec(fetchFn, url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ATTENTE);
  try { const r = await fetchFn(url, { headers: UA, signal: ctl.signal }); return r.ok && /^image\//.test(r.headers?.get?.('content-type') || 'image/'); } catch { return false; } finally { clearTimeout(t); }
}

function creer({ motsSig, produitGourmanding, fetchFn = globalThis.fetch } = {}) {
  const existe = url => existeAvec(fetchFn, url);
  async function gourmanding(nom) {
    const q = motsSig(nom).join(' '); if (!q) return null;
    const L = await lire(fetchFn, `https://www.gourmanding.com/wp-json/wp/v2/search?search=${encodeURIComponent(q)}&per_page=20`);
    const prods = (Array.isArray(L) ? L : []).filter(x => x && x.subtype === 'produit' && /^https:\/\/www\.gourmanding\.com\/produit\//.test(x.url || '')).map(x => ({ nom: html(x.title), url: x.url }));
    const g = produitGourmanding(nom, prods); if (!g) return null;
    const page = await lire(fetchFn, g.url, 'text'); if (!page) return null;
    const img = (/data-large_image="(https:\/\/[^"]+)"/.exec(page) || /<meta property="og:image" content="(https:\/\/[^"]+)"/.exec(page) || [])[1];
    return img && /^https:\/\/(www\.)?gourmanding\.com\/wp-content\//.test(img) && (await existe(img)) ? { photo: img, produit: g.nom, four: 'Gourmanding' } : null;
  }
  async function metro(nom) {
    const A = motsSig(String(nom).replace(/^plateau\s+/i, ''));
    if (A.length < 2) return null; /* « Macarons » seul : trop vague */
    const S = await lire(fetchFn, `https://shop.metro.fr/searchdiscover/articlesearch/search?storeId=00032&language=fr-FR&country=FR&query=${encodeURIComponent(A.join(' '))}&rows=10&page=1`);
    const ids = [...new Set((S?.resultIds || []).map(v => String(v).slice(0, 11)).filter(v => /^BTY-X\d{6}$/.test(v)))].slice(0, 10);
    if (!ids.length) return null;
    const D = await lire(fetchFn, `https://shop.metro.fr/evaluate.article.v1/betty-articles?ids=${ids.join(',')}&country=FR&locale=fr-FR&storeIds=00032&details=true`);
    const res = D?.result || {};
    const C = ids.map(id => {
      const art = res[id]; if (!art) return null;
      const t = JSON.stringify(art), v = Object.values(art.variants || {})[0] || {};
      const desc = v.description || (/"miscNameWebshop":"([^"]+)"/.exec(t) || [])[1] || '';
      const img = [...new Set(t.match(/https:\/\/cdn\.metro-group\.com\/fr\/fr_pim_[0-9_]+\.(?:png|jpe?g)/g) || [])][0];
      return desc && img ? { id, desc, img } : null;
    }).filter(Boolean).filter(c => { const M = motsSig(c.desc); return A.every(w => M.includes(w)) && !M.some(w => VARIANTES.has(w) && !A.includes(w)); });
    if (C.length !== 1) return null;
    const photo = C[0].img + '?w=600&h=600&format=jpg&quality=80';
    return (await existe(photo)) ? { photo, produit: C[0].desc, four: 'Metro' } : null;
  }
  return { gourmanding, metro };
}
module.exports = { creer };
