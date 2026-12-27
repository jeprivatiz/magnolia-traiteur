'use strict';
/* Bascule de magnoliatraiteur.fr sur le nouveau site (Jean-Luc, 2026-12-27 : « changer le nom de nouveau.magnoliatraiteur en magnoliatraiteur »).
   Rien à régler ici : tout se met en route quand SITE_URL (Railway) passe à https://www.magnoliatraiteur.fr, et s'arrête si on revient
   en arrière (SITE_URL = https://nouveau.magnoliatraiteur.fr).
   - nouveau.magnoliatraiteur.fr (devis, SMS, brochure, QR codes, publicités déjà envoyés) mène à la même page sur le nom définitif.
     Renvoi 302 sans mise en cache, exprès : un 301 resterait dans le navigateur des clients et empêcherait un retour en arrière.
     L'adresse d'essai n'a jamais été dans Google (noindex) : aucun référencement à transmettre.
   - restent servis sur nouveau. : l'API (script Gmail de la boîte partagée, paiements), le back-office et les applications de l'équipe
     installées sur les téléphones (sessions et raccourcis attachés à l'ancienne adresse).
   - les paramètres de suivi (gclid, utm…) survivent à tous les renvois 301 du site : sans eux, un clic Google Ads arrivé sur une
     ancienne adresse ne serait plus reconnu.
   - les fichiers de l'ancien WordPress (/wp-content/…, logos et images des anciens e-mails) sont relus sur magnoliatraiteur.fr sans www,
     qui reste chez OVH. */

const DEFINITIF = /^(www\.)?magnoliatraiteur\.fr$/;
const ESSAI = 'nouveau.magnoliatraiteur.fr';
const RESTE_ICI = /^\/(api|admin|connexion|barbara|stock|heures|heures-recap|photos|media|site|robots\.txt|sante)(\/|$)/;
const SUIVI = /^(gclid|gbraid|wbraid|gclsrc|gad_[a-z]+|dclid|msclkid|fbclid|utm_[a-z_]+)$/i;

const hoteDe = site => { try { return new URL(site).hostname.toLowerCase(); } catch { return ''; } };

/* adresse interne + paramètres de suivi de la demande d'origine (jamais en double, #ancre gardée) */
function avecSuivi(cible, urlDemandee) {
  const t = String(cible || '');
  if (!/^\/(?!\/)/.test(t)) return t;
  const i = String(urlDemandee || '').indexOf('?');
  if (i < 0) return t;
  const [sansAncre, ...ancre] = t.split('#'), [chemin, q = ''] = sansAncre.split('?');
  const p = new URLSearchParams(q);
  let n = 0;
  for (const [k, v] of new URLSearchParams(String(urlDemandee).slice(i + 1))) if (SUIVI.test(k) && !p.has(k)) { p.append(k, v); n++; }
  return n ? chemin + '?' + p + (ancre.length ? '#' + ancre.join('#') : '') : t;
}

function domaine(site) {
  const hote = hoteDe(site), bascule = DEFINITIF.test(hote), base = String(site || '').replace(/\/$/, '');
  return {
    bascule,
    /* tout en haut : suivi gardé dans les 301 ; adresses secondaires (nouveau., railway.app) hors de Google */
    entete(req, res, next) {
      const r = res.redirect.bind(res);
      res.redirect = (code, cible) => (cible === undefined ? r(code) : r(code, code === 301 ? avecSuivi(cible, req.originalUrl) : cible));
      if (bascule && (req.hostname === ESSAI || /\.railway\.app$/.test(req.hostname || ''))) res.set('X-Robots-Tag', 'noindex');
      next();
    },
    /* après les fichiers du site : pages demandées sur l'adresse d'essai → nom définitif */
    renvoi(req, res, next) {
      if (!bascule || !/^(GET|HEAD)$/.test(req.method)) return next();
      const equipe = req.ctx?.role === 'manager' || req.ctx?.role === 'collab' || req.ctx?.stockSeul;
      if (req.hostname === ESSAI && !equipe && !RESTE_ICI.test(req.path)) return res.set('Cache-Control', 'no-store').redirect(302, base + req.originalUrl);
      /* ?ancien=1 : le WordPress nous renvoie les fichiers qu'il n'a plus ; on s'arrête là au lieu de tourner en rond */
      if (hote.startsWith('www.') && DEFINITIF.test(req.hostname || '') && /^\/wp-content\/(uploads|themes)\/./.test(req.path) && !req.query.ancien) {
        return res.set('Cache-Control', 'no-store').redirect(302, 'https://magnoliatraiteur.fr' + req.path + '?ancien=1');
      }
      next();
    },
  };
}

module.exports = { domaine, avecSuivi };
