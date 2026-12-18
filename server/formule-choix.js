'use strict';
/* Formule avec des choix vendue sans les choix (devis préparé par l'IA) — règle Jean-Luc 2026-12-16 :
   « le client ne peut pas signer pour 1 500 € sans savoir ce qu'on va lui donner ». Sous la ligne : ce que comprend la formule
   (6 mezzés au choix parmi 18…) ; sur le devis (page en ligne, aperçu, e-mail) : un bandeau bien visible. */
/* 2026-12-18 : le client coche lui-même ses choix sur la page du devis (server/choix-client.js) ; le commercial peut toujours l'aider */
const TEXTE = 'Choisissez vos entrées, plats et desserts directement sur votre devis en ligne : il suffit de cocher les cases avant de signer. Votre conseiller Magnolia peut aussi les choisir avec vous par téléphone.';
const pluriel = m => /[sxz]$/.test(m) ? m : m.replace(/(eau|au)$/, '$1x').replace(/al$/, 'aux').replace(/[^x]$/, c => c + (c === 'x' ? '' : 's'));

/* « 6 mezzés au choix (parmi 18) · jusqu’à 2 plats (parmi 8) » ; vide si la fiche n'a aucun vrai choix */
function aChoisir(p) {
  const out = [];
  for (const g of p?.groupes || []) {
    const n = (g.options || []).filter(o => o && o.label).length, max = +g.max || 0;
    if (g.compris || g.facultatif || !n || (max && n <= max && g.exact)) continue; /* tout est compris : rien à choisir */
    if ((g.options || []).every(o => !o?.label || +o.supCents > 0)) continue; /* suppléments payants (boissons d'un plateau…) : pas un choix de la formule */
    const nom = g.singulier ? (max > 1 || !max ? pluriel(g.singulier) : g.singulier) : String(g.titre || '').replace(/^(vos?|votre)\s+/i, '').replace(/\s+au choix$/i, '').toLowerCase();
    out.push(`${max ? (g.exact ? max : 'jusqu’à ' + max) + ' ' : ''}${nom.replace(/^\d+\s+/, '')} au choix (parmi ${n})`);
  }
  return out.length ? 'À choisir avec vous : ' + out.join(' · ') + '.' : '';
}
const aDesChoix = d => (d?.lignes || []).some(l => l && l.choixAFaire);
const bandeauHtml = d => aDesChoix(d) ? `<div class="devis-choix" style="background:#fff4d6;border:2px solid #c9a227;border-radius:10px;padding:14px 18px;margin:14px 0;font-size:1.05em;color:#3a2d00"><b>📞 ${TEXTE}</b></div>` : '';

module.exports = { TEXTE, aChoisir, aDesChoix, bandeauHtml };
