'use strict';
/* Le client coche ses choix de formule sur son devis (Jean-Luc, 2026-12-18) :
   « un buffet 6 mezzés + 1 plat + 1 dessert : il faut que les gens choisissent 6 mezzés, un plat et un dessert.
     Ils cochent ce qu'ils veulent, et quand ils valident, on sait exactement ce qu'ils ont commandé. »
   - Sous chaque ligne de formule à choix (buffets libanais, antillais, chinois, indiens, africains, italiens, menus de La carte…),
     la page du devis montre les cases à cocher de la fiche produit (groupes `groupes` : mezzés, plats, accompagnements, desserts).
   - Un compteur dit ce qu'il reste à choisir ; la signature n'est possible qu'une fois tout choisi (vérifié aussi par le serveur).
   - Les choix sont gardés sur le devis (`choixFormules`, clé = produit + rang de la ligne parmi celles du même produit, pour qu'un
     enregistrement du back-office ou un déplacement de ligne ne les perde pas). Le commercial peut les modifier (écran Devis).
   - Tant que rien n'est enregistré, les choix déjà écrits sur la ligne (note de l'IA, choix faits sur le site) sont cochés d'office.
   - Option avec supplément (ex. lambi +4 €) : montrée, pas cochable par le client (le prix du devis ne bouge jamais tout seul).
   Les plateaux repas et coffrets (commande directe) ne sont pas concernés. */
const { esc } = require('./util');

const RUB = new Set(['cocktails-buffets', 'saveurs-du-monde', 'carte-magnolia', 'traiteur-vegetarien-vegan', 'menu-de-noel', 'animations-salees', 'douceurs', 'petits-dejeuners']);
const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ancre = cle => 'fc-' + String(cle).replace(/[^A-Za-z0-9_-]/g, '-');
const euros = c => (c / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' €';

/* groupes à cocher d'une fiche : vrais choix seulement (pas « compris », pas facultatif, pas une liste de suppléments payants) */
function groupes(p) {
  if (!p || !RUB.has(p.rubrique)) return [];
  const out = [];
  for (const g of p.groupes || []) {
    const options = (g.options || []).filter(o => o && o.id && o.label);
    if (g.compris || g.facultatif || options.length < 2) continue;
    if (options.every(o => +o.supCents > 0)) continue;
    if (/dur[ée]e|heure/i.test(g.titre || g.id || '')) continue;
    const libres = options.filter(o => !(+o.supCents > 0)).length;
    let max = +g.max > 0 ? Math.min(+g.max, options.length) : options.length;
    let min = g.exact && +g.max > 0 ? max : 1;
    min = Math.min(min, libres); max = Math.max(max, min);
    if (min === max && max === options.length && libres === options.length) continue; /* tout est pris : rien à choisir */
    out.push({ id: String(g.id), titre: String(g.titre || 'Vos choix').replace(/\s+·\s+.*$/, ''), min, max,
      singulier: g.singulier || '',
      options: options.map(o => ({ id: String(o.id), label: String(o.label), supCents: +o.supCents > 0 ? +o.supCents : 0 })) });
  }
  return out;
}
const consigne = g => g.min === g.max ? `Choisissez-en ${g.max}` : g.min <= 1 && g.max > 1 ? `Choisissez-en 1 à ${g.max}` : `Choisissez-en ${g.min} à ${g.max}`;

/* clé stable d'une ligne : produit + rang parmi les lignes du même produit */
function cles(d) {
  const vu = new Map();
  return (d?.lignes || []).map(l => { if (!l || l.type === 'titre' || !l.produit) return null; const n = vu.get(l.produit) || 0; vu.set(l.produit, n + 1); return l.produit + '#' + n; });
}
/* choix déjà écrits sur la ligne (note, détail du site) : cochés d'office s'ils tiennent dans le maximum */
function lusDansLigne(l, gs) {
  const txt = ' ' + norm([l.detail, l.note].filter(Boolean).join(' ')) + ' ';
  const out = {};
  for (const g of gs) {
    const trouves = g.options.filter(o => !o.supCents && [o.label, o.label.split(/\s+[:(]/)[0]].some(x => norm(x).length >= 4 && txt.includes(' ' + norm(x) + ' ')));
    const ids = [...new Set(trouves.map(o => o.id))];
    if (ids.length && ids.length <= g.max) out[g.id] = ids;
  }
  return out;
}
function propre(gs, choix) {
  const out = {};
  for (const g of gs) {
    const ids = [...new Set((Array.isArray(choix?.[g.id]) ? choix[g.id] : []).map(String))].filter(id => g.options.some(o => o.id === id && !o.supCents)).slice(0, g.max);
    out[g.id] = ids;
  }
  return out;
}
const manques = (gs, choix) => gs.map(g => ({ g, n: (choix[g.id] || []).length })).filter(x => x.n < x.g.min || x.n > x.g.max);

/* menu adapté (régime, allergie, 2026-12-23) : une option retirée pour tous n'est plus proposée au client ; son remplaçant prend sa place */
function sansRetires(gs, l) {
  const RG = require('./regimes');
  if (!RG.adaptationsDe(l).some(a => !RG.partielle(a))) return gs;
  return gs.map(g => {
    const options = [];
    for (const o of g.options) {
      const r = RG.retraitDe(l, o.label);
      if (!r) options.push(o);
      else if (r.par && !g.options.some(x => RG.memes(x.label, r.par))) options.push({ id: o.id + '-r', label: r.par, supCents: 0 });
    }
    const libres = options.filter(o => !o.supCents).length, min = Math.min(g.min, libres);
    return { ...g, options, min, max: Math.max(min, Math.min(g.max, options.length)) };
  }).filter(g => g.options.length);
}
/* formules à choix d'un devis : [{ cle, i, designation, qte, groupes, choix, enregistre, complet }] */
function formules(d, bySlug) {
  const K = cles(d), out = [];
  (d?.lignes || []).forEach((l, i) => {
    if (!K[i]) return;
    const gs = sansRetires(groupes(bySlug?.get?.(l.produit)), l); if (!gs.length) return;
    const st = d.choixFormules?.[K[i]];
    const choix = propre(gs, st ? st.groupes : lusDansLigne(l, gs));
    out.push({ cle: K[i], i, designation: String(l.designation || ''), qte: l.qte, groupes: gs, choix, enregistre: st ? { par: st.par || '', at: st.at || '' } : null, complet: !manques(gs, choix).length });
  });
  return out;
}
const aCocher = (d, bySlug) => formules(d, bySlug).filter(f => !f.complet);

/* « Mezzés : Houmous, Taboulé… · Plat : Kefta » */
const nomGroupe = g => g.titre.replace(/^(vos|votre)\s+/i, '').replace(/^\d+\s+/, '').replace(/\s+au choix$/i, '').replace(/^./, c => c.toUpperCase());
const texte = f => f.groupes.map(g => (f.choix[g.id] || []).length ? `${nomGroupe(g)} : ${(f.choix[g.id]).map(id => g.options.find(o => o.id === id)?.label).filter(Boolean).join(', ')}` : '').filter(Boolean).join(' · ');

/* enregistrement venu du client ou du commercial : seulement des options de la fiche, jamais plus que le maximum */
function enregistrer(d, bySlug, cle, choix, par) {
  const f = formules(d, bySlug).find(x => x.cle === cle);
  if (!f) return null;
  const propres = propre(f.groupes, choix);
  return { ...(d.choixFormules || {}), [cle]: { groupes: propres, par: String(par || '').slice(0, 80), at: new Date().toISOString() } };
}
/* à la signature : les choix cochés d'office (lus sur la ligne) sont gardés pour de bon */
function figer(d, bySlug, par) {
  const out = { ...(d.choixFormules || {}) };
  for (const f of formules(d, bySlug)) if (!out[f.cle]) out[f.cle] = { groupes: f.choix, par, at: new Date().toISOString() };
  return out;
}

/* bloc sous la ligne du devis. mode : 'client' (cases actives), 'lecture' (devis signé : la liste), 'apercu' (cases grisées) */
function blocHtml(f, mode) {
  if (mode === 'lecture') {
    const t = f.groupes.map(g => (f.choix[g.id] || []).length ? `<li><b>${esc(nomGroupe(g))} :</b> ${esc(f.choix[g.id].map(id => g.options.find(o => o.id === id)?.label).filter(Boolean).join(', '))}</li>` : '').join('');
    return t ? `<div class="fc fc-lu"><p class="fc-t">✅ Vos choix</p><ul>${t}</ul></div>` : '';
  }
  const off = mode !== 'client';
  const grp = g => {
    const n = (f.choix[g.id] || []).length, radio = g.max === 1;
    return `<fieldset class="fc-g" data-fcg="${esc(g.id)}" data-min="${g.min}" data-max="${g.max}"><legend><b>${esc(g.titre)}</b> <span class="fc-cons">${esc(consigne(g))}</span> <span class="fc-cpt" data-fccpt></span></legend>
      <div class="fc-opts">${g.options.map(o => `<label class="fc-o${o.supCents ? ' fc-sup' : ''}"><input type="${radio ? 'radio' : 'checkbox'}" name="fc-${esc(f.cle)}-${esc(g.id)}" value="${esc(o.id)}"${(f.choix[g.id] || []).includes(o.id) ? ' checked' : ''}${off || o.supCents ? ' disabled' : ''}><span>${esc(o.label)}${o.supCents ? ` <small>(+${esc(euros(o.supCents))} par personne : demandez-le à votre conseiller)</small>` : ''}</span></label>`).join('')}</div></fieldset>`.replace('data-fccpt></span>', `data-fccpt>${n}/${g.max}</span>`);
  };
  return `<div class="fc${f.complet ? ' fc-ok' : ''}" id="${ancre(f.cle)}" data-fc="${esc(f.cle)}"${off ? ' data-fc-off' : ''}><p class="fc-t">☑️ Cochez vos choix <span class="fc-etat" data-fcetat>${f.complet ? '✓ Tout est choisi' : 'À compléter avant de signer'}</span></p>${f.groupes.map(grp).join('')}<p class="fc-msg small" data-fcmsg>${off ? 'Aperçu : les cases sont actives sur le devis du client.' : f.enregistre ? '✓ Vos choix sont enregistrés.' : 'Vos choix sont enregistrés à chaque case cochée.'}</p></div>`;
}
/* bandeau du haut de la page devis quand des choix restent à faire */
function bandeauHtml(fs) {
  const reste = fs.filter(f => !f.complet);
  if (!reste.length) return '';
  return `<div class="devis-choix fc-band"><b>☑️ Avant de signer : cochez vos choix</b> (${esc(reste.map(f => f.groupes.map(g => g.min === g.max ? g.max + ' ' + nomGroupe(g).toLowerCase() : nomGroupe(g).toLowerCase()).join(', ')).join(' ; '))}) directement dans le devis ci-dessous. <a href="#${ancre(reste[0].cle)}">Choisir maintenant ↓</a></div>`;
}

module.exports = { groupes, formules, aCocher, enregistrer, figer, texte, blocHtml, bandeauHtml, consigne, nomGroupe, RUB };
