/* Buffet chinois (Jean-Luc, 2026-12-03) : case « Contenu » des fiches à l'unité = 200 g pour tous les plats,
   300 g pour tous les accompagnements (riz, nouilles…). Affiché aux clients après le prix : « TTC par portion de 200 g ».
   Entrées, desserts et buffets non touchés. Une fiche dont le Contenu est déjà autre chose (ex. « 6 pièces », « 350 g »)
   n'est pas modifiée : elle est notée dans _migr/chinoisGrammages (autres) pour être signalée. Une fois. */
const { rangementDe } = require('./seed');

const CIBLE = { plats: '200 g', accompagnements: '300 g' };
/* valeurs posées automatiquement avant (grammagesAsie, PR #735) : remplaçables sans demander */
const ANCIENNES = ['', '250 g', '300 g', '200 g'];

function grammageCible(p) {
  if (!p || p.sous !== 'buffet-chinois' || (p.groupes || []).length) return null;
  const g = CIBLE[rangementDe(p)];
  if (!g) return null;
  const actuel = String(p.contenuPortion || '').trim();
  if (actuel === g) return { g, change: false };
  if (!ANCIENNES.includes(actuel)) return { g, change: false, autre: actuel };
  return { g, change: true };
}

async function grammagesChinois(store) {
  if (await store.get('_migr/chinoisGrammages')) return false;
  const faits = [], autres = [];
  for (const { id, data: p } of await store.list('produits')) {
    const r = grammageCible(p);
    if (!r) continue;
    if (r.autre) { autres.push([p.slug || id, r.autre]); continue; }
    if (!r.change) continue;
    await store.set('produits/' + id, { ...p, contenuPortion: r.g, updatedAt: new Date().toISOString() });
    faits.push([p.slug || id, p.contenuPortion || '', r.g]);
  }
  await store.set('_migr/chinoisGrammages', { at: new Date().toISOString(), faits, autres });
  console.log(`[demarrage] Buffet chinois : ${faits.length} fiches au bon grammage (plats 200 g, accompagnements 300 g)${autres.length ? ', laissées : ' + autres.map(a => a.join(' = ')).join(' ; ') : ''}`);
  return true;
}

module.exports = { grammagesChinois, grammageCible };
