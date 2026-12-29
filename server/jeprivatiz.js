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

/* où livrer, donné par leur site (jamais deviné par l'IA) : ville seulement si elle est sûre ; chezNous = un de nos lieux, à garder pour l'équipe */
const lieuDe = l => { const t = (x, n) => String(x || '').replace(/[<>]/g, '').trim().slice(0, n), cp = t(l?.cp, 5);
  return { nb: Math.max(0, +l?.nb || 0), refs: (Array.isArray(l?.refs) ? l.refs : []).slice(0, 20).map(x => t(x, 40)), ville: t(l?.ville, 80), cp: /^\d{5}$/.test(cp) ? cp : '', dept: t(l?.dept, 40), chezNous: l?.chezVous === true }; };

/* texte montré à l'IA qui compose la commande : sans le lieu, la réduction ni le code, qui ne sont pas des prestations */
const texteCommande = t => String(t || '').split('\n').filter(l => !/^\s*(?:Lieu|Secteur|Budget lieu|Réduction|Code JEPRIVATIZ)\s*:/i.test(l)).join('\n');
/* réponses toutes faites de Tara qui ne disent rien à chiffrer (« Autre ») ou ne sont pas des prestations : elles ne bloquent pas le devis */
const VIDES = /^\W*(?:autres?(?: options?| buffets?| demandes?)?|(?:location (?:du|d['’]un) )?(?:lieu|salle)|r[ée]duction.*|remise.*|code\b.*)\W*$/i;
/* options cochées sans précision : on ne devine ni le modèle ni le prix, le client le lit dans son devis */
const VAGUES = [[/^\W*(?:options? ?:? ?)?(?:location (?:de |du )?)?(?:mobilier|vaisselle)\W*$/i, x => `Location de ${/mobilier/i.test(x) ? 'mobilier' : 'vaisselle'} : modèles et quantités à préciser avec vous, non comptés dans ce devis.`],
  [/^\W*autre/i, () => 'Vous avez coché « Autre » : dites-nous ce que vous aimeriez, nous l’ajouterons à ce devis.']];
const trier = manquants => { const note = x => VAGUES.find(([re]) => re.test(x) && (re !== VAGUES[1][0] || VIDES.test(x)))?.[1](x);
  return { reste: manquants.filter(x => !VIDES.test(x) && !note(x)), notes: [...new Set(manquants.map(note).filter(Boolean))] }; };
/* observation du devis sur la livraison, quand la ville n'est pas sûre ou que le lieu peut encore changer */
const noteLivraison = () => 'Frais de livraison : à confirmer selon le lieu que vous choisirez. Ils seront ajoutés à ce devis dès que le lieu sera connu.';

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
  return { ok: true, remise: r.remise === true, demande: String(r.demande || '').slice(0, 40), lieu: lieuDe(r.lieu) };
}

/* 10 % sur le total, comme une remise faite à la main : hors livraison et hors personnel (règle des devis) */
function remise(lignes, horsRemise) {
  const base = (lignes || []).filter(l => l.type !== 'titre' && !horsRemise(l)).reduce((s, l) => s + Math.round((l.puCents || 0) * (Number(l.qte) || 0)), 0), c = Math.round(base * TAUX / 100);
  return c > 0 ? { remiseCents: c, remisePct: TAUX, remiseMotif: MOTIF } : {};
}

module.exports = { NOM, TAUX, MOTIF, codeDe, sha, verifier, remise, texteCommande, trier, noteLivraison };
