'use strict';
/* TEMPORAIRE : API WordPress des lieux (taxonomies critères / événements / localisation) -> _lieux/api/ */
const fs = require('fs'), path = require('path');
const B = 'https://www.magnoliatraiteur.fr/wp-json/wp/v2/';
const OUT = path.join(__dirname, '..', '_lieux', 'api'); fs.mkdirSync(OUT, { recursive: true });
async function all(t, extra = '') {
  const r = [];
  for (let p = 1; p < 20; p++) {
    const res = await fetch(`${B}${t}?per_page=100&page=${p}${extra}`, { headers: { 'user-agent': 'Mozilla/5.0 (magnolia-recuperation)' } });
    if (!res.ok) { console.log(t, p, res.status); break; }
    const j = await res.json(); r.push(...j); if (j.length < 100) break;
  }
  fs.writeFileSync(path.join(OUT, t.replace(/\W/g, '_') + '.json'), JSON.stringify(r, null, 1)); console.log(t, r.length);
}
(async () => {
  await all('lieu', '&status=publish');
  const types = await (await fetch(B + 'taxonomies')).json(); fs.writeFileSync(path.join(OUT, 'taxonomies.json'), JSON.stringify(types, null, 1));
  for (const k of Object.keys(types)) if (types[k].rest_base) await all(types[k].rest_base);
})();
