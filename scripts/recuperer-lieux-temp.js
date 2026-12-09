#!/usr/bin/env node
'use strict';
/* TEMPORAIRE : copie brute des fiches lieux de magnoliatraiteur.fr (HTML + photos) dans _lieux/ pour analyse. */
const fs = require('fs'), path = require('path');
const BASE = 'https://www.magnoliatraiteur.fr';
const OUT = path.join(__dirname, '..', '_lieux');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, bin) {
  for (let i = 1; i <= 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (magnolia-recuperation)' }, redirect: 'follow' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return bin ? Buffer.from(await r.arrayBuffer()) : await r.text();
    } catch (e) { if (i === 4) { console.warn('échec', url, e.message); return null; } await sleep(1000 * i); }
  }
}
(async () => {
  fs.mkdirSync(path.join(OUT, 'html'), { recursive: true });
  const sm = await get(BASE + '/lieu-sitemap.xml');
  fs.writeFileSync(path.join(OUT, 'lieu-sitemap.xml'), sm);
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => /\/lieu\//.test(u));
  const pages = urls.filter(u => /\/lieu\/[^/]+\/$/.test(u));
  const imgsSm = [...sm.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map(m => m[1]);
  const index = {};
  for (const u of [BASE + '/lieu/', ...pages]) {
    const slug = (u.match(/\/lieu\/([^/]+)\/$/) || [, '_archive'])[1];
    const h = await get(u); if (!h) continue;
    fs.writeFileSync(path.join(OUT, 'html', slug + '.html'), h);
    if (slug === '_archive') continue;
    const srcs = new Set();
    for (const m of h.matchAll(/https?:\/\/(?:www\.)?magnoliatraiteur\.fr\/wp-content\/uploads\/[^"'\s)>,]+?\.(?:jpe?g|png|webp)/gi)) srcs.add(m[0].replace(/-\d+x\d+(\.\w+)$/, '$1').replace(/-scaled(\.\w+)$/, '$1'));
    index[slug] = { url: u, images: [...srcs] };
    console.log(slug, srcs.size);
    await sleep(300);
  }
  // photos : toutes celles citées (dédoublonnées), réduites ensuite par le workflow
  fs.mkdirSync(path.join(OUT, 'img'), { recursive: true });
  const toutes = new Set([...imgsSm, ...Object.values(index).flatMap(x => x.images)]);
  const noms = {};
  let n = 0;
  for (const src of toutes) {
    if (/logo|icon|favicon|avatar|cropped-/i.test(src)) continue;
    let b = await get(src, true);
    if (!b) { const s2 = src.replace(/(\.\w+)$/, '-scaled$1'); b = await get(s2, true); }
    if (!b) continue;
    const f = String(++n).padStart(4, '0') + path.extname(src).toLowerCase();
    fs.writeFileSync(path.join(OUT, 'img', f), b); noms[src] = f;
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ index, imagesSitemap: imgsSm, fichiers: noms }, null, 1));
  // pages de taxonomies (critères de recherche)
  for (const t of ['localisation', 'evenement', 'criteres']) { const x = await get(BASE + '/' + t + '-sitemap.xml'); if (x) fs.writeFileSync(path.join(OUT, t + '-sitemap.xml'), x); }
})();
