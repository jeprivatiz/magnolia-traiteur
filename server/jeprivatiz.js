'use strict';
/*
 * Demandes traiteur envoyées par JEPRIVATIZ (Jean-Luc, 2026-12-29) : 10 % sur le devis, « uniquement ceux qui ont payé la formule Sérénité ».
 * L'e-mail porte un code « JPZ-… ». Ce qui est ÉCRIT dans l'e-mail ne suffit jamais : le code est montré à jeprivatiz.fr, qui répond si
 * la réduction est due et pour quelle adresse e-mail (empreinte). Faux code, autre client ou site injoignable : pas de réduction,
 * et le devis attend une personne au lieu de partir tout seul.
 */
const crypto = require('crypto');
const SITE = 'https://jeprivatiz.fr', TAUX = 10, NOM = 'JEPRIVATIZ', MOTIF = 'Formule Sérénité JEPRIVATIZ';
const sha = s => crypto.createHash('sha256').update(String(s || '').trim().toLowerCase()).digest('hex');
const codeDe = texte => (String(texte || '').match(/\bJPZ-([a-f0-9]{24})\b/i)?.[1] || '').toLowerCase();

/* null : pas un e-mail de JEPRIVATIZ ; { ok, remise, demande } : vérifié ; { ok: false, raison } : à vérifier par une personne
   (panne : leur site ne répond pas ; la demande garde quand même l'origine JEPRIVATIZ) */
async function verifier(texte, email, { fetch: f = fetch } = {}) {
  const code = codeDe(texte); if (!code) return null;
  let r;
  try {
    const x = await f(`${SITE}/api/traiteur/code/${code}`, { redirect: 'error', signal: AbortSignal.timeout(6000) });
    if (x.status === 404) return { ok: false, raison: 'code JEPRIVATIZ inconnu : cet e-mail ne vient peut-être pas de JEPRIVATIZ, aucune réduction appliquée' };
    if (!x.ok) throw new Error('HTTP ' + x.status);
    r = await x.json();
  } catch { return { ok: false, panne: true, raison: 'JEPRIVATIZ injoignable : vérifier si le client a droit aux 10 % de la formule Sérénité' }; }
  if (r?.ok !== true || r.email !== sha(email)) return { ok: false, raison: 'le code JEPRIVATIZ ne correspond pas à l’e-mail de ce client : aucune réduction appliquée' };
  return { ok: true, remise: r.remise === true, demande: String(r.demande || '').slice(0, 40) };
}

/* 10 % sur le total, comme une remise faite à la main : hors livraison et hors personnel (règle des devis) */
function remise(lignes, horsRemise) {
  const base = (lignes || []).filter(l => l.type !== 'titre' && !horsRemise(l)).reduce((s, l) => s + Math.round((l.puCents || 0) * (Number(l.qte) || 0)), 0), c = Math.round(base * TAUX / 100);
  return c > 0 ? { remiseCents: c, remisePct: TAUX, remiseMotif: MOTIF } : {};
}

module.exports = { NOM, TAUX, MOTIF, codeDe, sha, verifier, remise };
