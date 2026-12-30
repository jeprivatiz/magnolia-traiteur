'use strict';
/* Deux adresses sur les devis (Jean-Luc, 2026-12-29) : facturation et livraison, et adresse / date modifiables sur un devis signé.
   - livraison : `evenement.adresse / cp / ville` du devis (comme avant) ;
   - facturation : `facturation` du devis { identique, adresse, cp, ville } ; absente = celle de la fiche client. */
const s = (v, n) => String(v ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, n);

/* undefined = rien d'écrit : c'est l'adresse de la fiche client qui sert */
function nette(f) {
  if (!f || typeof f !== 'object') return undefined;
  if (f.identique === true || f.identique === 'on') return { identique: true, adresse: '', cp: '', ville: '' };
  const o = { identique: false, adresse: s(f.adresse, 300), cp: s(f.cp, 10), ville: s(f.ville, 80) };
  return o.adresse || o.cp || o.ville ? o : undefined;
}
const lignes = a => [...String(a?.adresse || '').split('\n').map(x => x.trim()), [a?.cp, a?.ville].filter(Boolean).join(' ')].filter(Boolean);
const enLigne = a => lignes(a).join(', ');
const livraison = d => { const e = d?.evenement || {}; return { adresse: e.adresse || '', cp: e.cp || '', ville: e.ville || '' }; };
/* adresse de facturation à montrer : celle du devis, sinon celle de la fiche client */
function facturation(d, cl) {
  const f = nette(d?.facturation);
  if (f?.identique) return { ...livraison(d), identique: true };
  if (f) return f;
  return { identique: false, adresse: cl?.adresse || '', cp: cl?.cp || '', ville: cl?.ville || '' };
}
const memes = (a, b) => enLigne(a).toLowerCase() === enLigne(b).toLowerCase();

/* Une seule adresse de livraison par opportunité (Jean-Luc, 2026-12-30) : comparée sans tenir compte des espaces, retours à la ligne et majuscules */
const LIV = ['adresse', 'cp', 'ville'];
const cleLiv = e => LIV.map(k => String(e?.[k] ?? '').replace(/\s+/g, ' ').trim().toLowerCase()).join('|');
const memeLiv = (a, b) => cleLiv(a) === cleLiv(b);
const partieLiv = e => Object.fromEntries(LIV.map(k => [k, e?.[k] ?? '']));
const CHAMPS = ['type', 'date', 'invites', 'lieu', 'adresse', 'cp', 'ville', 'horaire'];
const NOMS = { type: 'Type d’événement', date: 'Date', invites: 'Nombre de personnes', lieu: 'Lieu', horaire: 'Horaire de livraison' };
const jour = v => /^\d{4}-\d\d-\d\d$/.test(v || '') ? new Date(v + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
/* ce qui change entre deux versions d'un devis : champs, et phrases « avant → après » (rue, code postal et ville en une seule) */
function changements(avant, apres, cl) {
  const a = avant?.evenement || {}, b = apres?.evenement || {};
  const champs = CHAMPS.filter(k => String(a[k] ?? '') !== String(b[k] ?? '')), phrases = [];
  const dire = (nom, x, y) => phrases.push(`${nom} : ${x || 'non renseigné'} → ${y || 'non renseigné'}`);
  for (const k of champs) if (NOMS[k]) dire(NOMS[k], k === 'date' ? jour(a[k]) : a[k], k === 'date' ? jour(b[k]) : b[k]);
  if (champs.some(k => ['adresse', 'cp', 'ville'].includes(k))) dire('Adresse de livraison', enLigne(livraison(avant)), enLigne(livraison(apres)));
  const fa = facturation(avant, cl), fb = facturation(apres, cl), fact = !memes(fa, fb);
  if (fact) dire('Adresse de facturation', enLigne(fa), enLigne(fb));
  return { champs, fact, phrases };
}
module.exports = { LIV, memeLiv, partieLiv, nette, lignes, enLigne, livraison, facturation, memes, changements, CHAMPS };
