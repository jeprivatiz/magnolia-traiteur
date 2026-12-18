'use strict';
/* Paiement par carte avec le montant déjà rempli (Jean-Luc, 2026-12-03).
   - Avec la clé Stripe (variable Railway STRIPE_SECRET_KEY) : le bouton « Payer X € par carte » passe par /payer/…,
     qui crée une page de paiement Stripe Checkout au montant exact TTC (calculé ici, jamais pris de l'adresse),
     avec le n° de devis/commande et l'e-mail du client. Au retour (et par le webhook Stripe s'il est branché),
     le serveur redemande à Stripe si c'est payé, puis enregistre le règlement « Carte bancaire » tout seul.
   - Sans clé : on garde le lien de Mon entreprise › Banque et paiement (montant libre), on y ajoute le n° de commande
     et l'e-mail (paramètres acceptés par les liens Stripe), et on affiche en grand « Montant à saisir » + bouton Copier. */
const { esc, euros } = require('./util');

let CLE = '', SITE = '';
const configurer = ({ cle = '', site = '' } = {}) => { CLE = /^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(String(cle).trim()) ? String(cle).trim() : ''; SITE = String(site || '').replace(/\/$/, ''); klarnaCache = { t: 0, v: null }; };
const site = () => SITE;
const actif = () => !!CLE;

const https = u => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';
const refPropre = r => String(r || '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 200);

/* lien de paiement à montant libre : on ajoute le n° (client_reference_id) et l'e-mail (prefilled_email) si c'est un lien Stripe */
function lienPrerempli(base, { ref = '', email = '' } = {}) {
  const b = https(base); if (!b) return '';
  let u; try { u = new URL(b); } catch { return b; }
  if (!/(^|\.)stripe\.com$/.test(u.hostname)) return b;
  if (ref && !u.searchParams.has('client_reference_id')) u.searchParams.set('client_reference_id', refPropre(ref));
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !u.searchParams.has('prefilled_email')) u.searchParams.set('prefilled_email', email);
  if (!u.searchParams.has('locale')) u.searchParams.set('locale', 'fr');
  return u.toString();
}

/* adresse du bouton « Payer par carte » : Stripe Checkout (montant rempli) si la clé est là, sinon le lien libre complété */
function lien({ base = '', type = 'devis', token = '', ref = '', email = '' } = {}) {
  if (actif() && token) return `/payer/${type === 'facture' ? 'facture' : 'devis'}/${encodeURIComponent(token)}`;
  return lienPrerempli(base, { ref, email });
}

/* rappel du montant à taper sur la page de paiement (seulement sans Stripe Checkout) */
function rappelMontant(cents, { mail = false } = {}) {
  if (actif() || !(cents > 0)) return '';
  const m = euros(cents);
  if (mail) return `<p style="margin:8px 0 0;font-size:15px">Sur la page de paiement, saisissez le montant : <b style="font-size:18px;color:#1d3b2f">${esc(m)}</b></p>`;
  const brut = (cents / 100).toFixed(2).replace('.', ',');
  return `<div class="pay-montant"><p>Montant à saisir sur la page de paiement :</p><p class="pay-montant-l"><b>${esc(m)}</b><button type="button" class="btn btn-line pay-copier" data-copier="${esc(brut)}">Copier</button></p></div>`;
}
const texteMontant = cents => actif() || !(cents > 0) ? '' : `Montant à saisir sur la page de paiement : ${euros(cents)}`;

/* ---------- Stripe (API en direct, sans paquet) ---------- */
function formulaire(o, pre = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(o)) {
    if (v == null || v === '') continue;
    const cle = pre ? `${pre}[${k}]` : k;
    if (typeof v === 'object') formulaire(v, cle, out); else out.append(cle, String(v));
  }
  return out;
}
async function stripe(chemin, { method = 'GET', body, fetchImpl = fetch } = {}) {
  if (!CLE) throw new Error('Clé Stripe absente.');
  const r = await fetchImpl('https://api.stripe.com/v1/' + chemin, {
    method, headers: { authorization: 'Bearer ' + CLE, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? formulaire(body).toString() : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || 'Stripe a refusé la demande (' + r.status + ').');
  return j;
}

/* page de paiement Stripe au montant exact */
async function creerSession({ montantCents, nom, ref, email, type, id, retour, annuler, fetchImpl, klarna = false }) {
  return stripe('checkout/sessions', {
    method: 'POST', fetchImpl,
    body: {
      mode: 'payment', ...(klarna ? { payment_method_types: { 0: 'klarna' } } : {}), locale: 'fr', client_reference_id: refPropre(ref), customer_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') ? email : '',
      line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: Math.round(montantCents), product_data: { name: String(nom || ('Magnolia Traiteur ' + ref)).slice(0, 250) } } } },
      payment_intent_data: { description: String(nom || ref).slice(0, 250), metadata: { type, id, numero: ref } },
      metadata: { type, id, numero: ref, ...(klarna ? { mode: 'klarna' } : {}) },
      success_url: retour, cancel_url: annuler,
    },
  });
}
/* Klarna activé dans Stripe ? (paiement en plusieurs fois, server/paiement-4fois.js) : true / false / null (inconnu), gardé 1 h */
let klarnaCache = { t: 0, v: null };
async function klarnaDispo({ fetchImpl, now = Date.now() } = {}) {
  if (!CLE) return false;
  if (now - klarnaCache.t < 36e5) return klarnaCache.v;
  let v = null;
  try {
    const j = await stripe('payment_method_configurations?limit=20', { fetchImpl });
    const confs = (j.data || []).filter(x => x && x.active !== false);
    const c = confs.find(x => x.is_default) || confs[0];
    if (c && c.klarna) v = !!c.klarna.available;
  } catch { v = null; } /* clé restreinte sans ce droit : on ne sait pas */
  klarnaCache = { t: now, v };
  return v;
}
const oublierKlarna = () => { klarnaCache = { t: 0, v: null }; };
const klarnaConnu = () => (CLE ? klarnaCache.v : false); /* dernier état lu (null = pas encore lu ou inconnu) */
const lireSession = (sid, o = {}) => stripe('checkout/sessions/' + encodeURIComponent(sid), o);
const sessionValide = sid => /^cs_(live|test)_[A-Za-z0-9]+$/.test(String(sid || ''));

module.exports = { configurer, actif, site, lienPrerempli, lien, rappelMontant, texteMontant, creerSession, lireSession, sessionValide, refPropre, klarnaDispo, oublierKlarna, klarnaConnu };
