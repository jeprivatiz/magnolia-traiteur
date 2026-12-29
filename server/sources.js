'use strict';
/* Source des demandes de devis (Jean-Luc, 2026-11-26) : par quel canal le client nous a trouvés.
   - demande envoyée depuis le site : « Site », posé automatiquement ;
   - saisie à la main (devis, fiche client, commande prise au téléphone) : liste déroulante, et l'équipe peut créer une nouvelle source ;
   - fiches reprises du fichier de l'ancien CRM : « Import ».
   Champ `canal` sur la fiche client, la demande et le devis. Un devis sans source prend celle de sa demande, puis celle du client ;
   une demande sans source prend « Site » si elle vient du site, sinon celle du client.
   (L'ancien champ technique `source` des fiches — 'site', 'import CRM', 'back-office'… — est gardé tel quel.) */

const DEFAUT = ['Site', 'Google Ads', 'Bouche à oreille', 'Ancien client', '1001 salles', 'ABC salles', 'JEPRIVATIZ', 'Google', 'Facebook', 'Instagram', 'Salon ou événement', 'Téléphone', 'Import'];
const DOC = '_sources/liste';

const propre = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

/* source d'une fiche client : celle choisie, sinon déduite de son origine */
function canalClient(c) {
  if (!c) return '';
  if (c.canal != null && propre(c.canal)) return propre(c.canal);
  if (c.source === 'site') return 'Site';
  if (c.source === 'import CRM') return 'Import';
  return '';
}
const duSite = d => !!d && !d.source && (d.historique || [])[0]?.par === 'site';
function canalDemande(d, client) {
  if (!d) return '';
  if (propre(d.canal)) return propre(d.canal);
  if (duSite(d)) return 'Site';
  return canalClient(client);
}
function canalDevis(v, demande, client) {
  if (!v) return '';
  if (propre(v.canal)) return propre(v.canal);
  return demande ? canalDemande(demande, client) : canalClient(client);
}

/* Visite d'où vient une demande du site (Jean-Luc, 2026-12-04, campagne Google Ads) : page d'arrivée, site d'où l'on vient,
   paramètres de campagne utm_… et identifiant de clic Google (gclid / gbraid / wbraid, envoyés seulement avec l'accord « publicité »).
   Depuis le 2026-12-14 : gardée 90 jours dans le navigateur (avec l'accord cookies), `clic` = « google » / « microsoft » / « meta »
   (le visiteur est arrivé par une annonce, sans son identifiant de clic) et `le` = date de la première visite. */
const CLES_VISITE = ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'entree', 'referent', 'clic', 'le'];
function visiteDe(v) {
  if (!v || typeof v !== 'object') return null;
  const o = {};
  for (const k of CLES_VISITE) { const x = String(v[k] ?? '').replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 150); if (x) o[k] = x; }
  if (o.entree && !o.entree.startsWith('/')) delete o.entree;
  if (o.clic && !['google', 'microsoft', 'meta'].includes(o.clic)) delete o.clic;
  if (o.le && !/^\d{4}-\d{2}-\d{2}/.test(o.le)) delete o.le;
  return Object.keys(o).length ? o : null;
}

/* Provenance lisible d'une visite (Jean-Luc, 2026-12-14 : savoir d'où vient chaque demande, 1001 Salles, ABC Salles, Google Ads…).
   Ordre : annonce (identifiant de clic) → paramètre utm_source du lien marqué → site d'où l'on vient (référent) → « Direct ».
   Les portails portent les mêmes noms que dans la Boîte mail partagée (PORTAILS de server/boite-mail.js). */
const PAYANT = /^(cpc|ppc|paid|paid_?search|paid_?social|sem|ads?|display|annonce|pub)$/i;
const SOURCES_UTM = [
  [/^(facebook|fb|meta)$/i, 'Facebook'], [/^(instagram|ig)$/i, 'Instagram'], [/^linkedin$/i, 'LinkedIn'], [/^tiktok$/i, 'TikTok'],
  [/^je[\s._-]*privati[sz]e?(\.fr)?$/i, 'JEPRIVATIZ'],
  [/^(brevo|sendinblue|newsletter|e-?mailing)$/i, 'Newsletter'], [/^sms$/i, 'SMS'],
  [/^(qr|qrcode|qr-?code|brochure|flyer|affiche)$/i, 'Brochure / QR code'],
  [/^(gmb|google_?business|google_?my_?business|fiche_?google)$/i, 'Fiche Google'],
];
const REFERENTS = [
  [/(^|\.)google\.[a-z.]+$/i, 'Google (naturel)'], [/(^|\.)bing\.com$/i, 'Bing (naturel)'],
  [/(^|\.)(duckduckgo\.com|qwant\.com|ecosia\.org|yahoo\.[a-z.]+|lilo\.org)$/i, 'Moteur de recherche'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/i, 'Facebook'], [/(^|\.)instagram\.com$/i, 'Instagram'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/i, 'LinkedIn'], [/(^|\.)tiktok\.com$/i, 'TikTok'],
  [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/i, 'Assistant IA'],
  [/(^|\.)jeprivatiz\.fr$/i, 'JEPRIVATIZ'],
  [/(^|\.)magnoliatraiteur\.fr$/i, 'Ancien site Magnolia'],
  [/(^|\.)(mail\.google\.com|outlook\.[a-z.]+|mail\.yahoo\.[a-z.]+|webmail)/i, 'E-mail'],
];
let PORTAILS = null;
const portail = x => { PORTAILS = PORTAILS || require('./boite-mail').PORTAILS; return (PORTAILS.find(p => p.re.test(x) || p.re.test(String(x).replace(/[_-]+/g, ' ')) || p.re.test(String(x).replace(/[_-]+/g, '.'))) || {}).nom || ''; };
const majuscule = x => x.charAt(0).toUpperCase() + x.slice(1);
function provenance(v) {
  if (!v) return '';
  if (v.gclid || v.gbraid || v.wbraid || v.clic === 'google') return 'Google Ads';
  const src = String(v.utm_source || '').trim(), med = String(v.utm_medium || '').trim();
  if (src) {
    const p = portail(src); if (p) return p;
    if (/^(google|adwords|gads)$/i.test(src)) return PAYANT.test(med) || /^(adwords|gads)$/i.test(src) ? 'Google Ads' : 'Google (naturel)';
    if (/^(bing|microsoft)$/i.test(src)) return PAYANT.test(med) ? 'Microsoft Ads' : 'Bing (naturel)';
    for (const [re, nom] of SOURCES_UTM) if (re.test(src)) return nom + (PAYANT.test(med) && ['Facebook', 'Instagram', 'LinkedIn', 'TikTok'].includes(nom) ? ' (pub)' : '');
    if (/^e-?mail$/i.test(med)) return 'Newsletter';
    return propre(majuscule(src.replace(/[_+]+/g, ' ')));
  }
  if (v.clic === 'microsoft') return 'Microsoft Ads';
  const ref = String(v.referent || '').trim().toLowerCase().replace(/^www\./, '');
  if (ref) {
    const p = portail(ref); if (p) return p;
    for (const [re, nom] of REFERENTS) if (re.test(ref)) return nom;
    if (v.clic === 'meta') return 'Facebook';
    return propre('Site ' + ref);
  }
  if (v.clic === 'meta') return 'Facebook';
  return 'Direct';
}
/* source à poser dans « Origine du contact » : la provenance, sauf une visite directe (la demande garde alors « Site · … ») */
function canalVisite(v) {
  const p = provenance(v);
  return p === 'Direct' ? '' : p;
}

function creerSources({ store }) {
  async function liste() {
    const doc = await store.get(DOC);
    const l = Array.isArray(doc?.liste) ? doc.liste.map(propre).filter(Boolean) : DEFAUT.slice();
    return [...new Set(l)];
  }
  async function ajouter(nom) {
    nom = propre(nom);
    if (!nom) throw Object.assign(new Error('Indiquez le nom de la source.'), { status: 400 });
    const l = await liste();
    const deja = l.find(x => x.toLowerCase() === nom.toLowerCase());
    if (deja) return { liste: l, nom: deja };
    const next = [...l, nom];
    await store.set(DOC, { liste: next, updatedAt: new Date().toISOString() });
    return { liste: next, nom };
  }
  async function retirer(nom) {
    nom = propre(nom).toLowerCase();
    const next = (await liste()).filter(x => x.toLowerCase() !== nom);
    await store.set(DOC, { liste: next, updatedAt: new Date().toISOString() });
    return next;
  }
  return { liste, ajouter, retirer };
}

/* « D'où viennent nos clients » (Statistiques) : sur les 12 derniers mois, par source :
   demandes reçues, devis envoyés, devis signés, taux de signature, chiffre d'affaires TTC et HT signé */
function parSource({ demandes = [], devis = [], clients = new Map(), totaux, maintenant = new Date() }) {
  const depuis = new Date(maintenant.getTime() - 365 * 86400e3).toISOString();
  demandes = require('./opps-jointes').recues(demandes); /* demandes regroupées dans une même opportunité : chacune garde sa source */
  const demById = new Map(demandes.filter(Boolean).map(d => [d.id, d]));
  const acc = new Map();
  const get = k => { k = k || ''; if (!acc.has(k)) acc.set(k, { source: k, demandes: 0, devis: 0, envoyes: 0, signes: 0, caTtcCents: 0, caHtCents: 0, clients: new Set() }); return acc.get(k); };
  for (const d of demandes) {
    if (!d || d.type === 'contact' || String(d.createdAt || '') < depuis) continue;
    const a = get(canalDemande(d, clients.get(d.clientId)));
    a.demandes++; if (d.clientId) a.clients.add(d.clientId);
  }
  for (const v of devis) {
    if (!v || !v.numero || v.modele) continue;
    const signe = v.statut === 'accepte', t = String((signe && (v.signature?.at || v.accepteLe)) || v.envoyeLe || v.createdAt || '');
    if (t < depuis) continue;
    const dem = (v.demandeOrigine && demById.get(v.demandeOrigine)) || (v.demandeId ? demById.get(v.demandeId) : null);
    const a = get(canalDevis(v, dem, clients.get(v.clientId)));
    a.devis++;
    if (v.statut !== 'brouillon') a.envoyes++;
    if (v.clientId) a.clients.add(v.clientId);
    if (signe) {
      a.signes++;
      const T = totaux ? totaux(v) : null;
      a.caTtcCents += T?.ttcCents ?? T?.totalCents ?? 0;
      a.caHtCents += T?.htCents ?? 0;
    }
  }
  const l = [...acc.values()].map(a => ({ ...a, clients: a.clients.size, taux: a.envoyes ? Math.round(100 * a.signes / a.envoyes) : null }));
  l.sort((x, y) => (!x.source) - (!y.source) || y.caTtcCents - x.caTtcCents || y.demandes - x.demandes || y.devis - x.devis);
  const somme = k => l.reduce((t, x) => t + x[k], 0);
  return { depuis: depuis.slice(0, 10), lignes: l, total: { demandes: somme('demandes'), devis: somme('devis'), envoyes: somme('envoyes'), signes: somme('signes'), caTtcCents: somme('caTtcCents'), caHtCents: somme('caHtCents') } };
}

module.exports = { visiteDe, canalVisite, provenance, DEFAUT, canalClient, canalDemande, canalDevis, creerSources, parSource, propre };
