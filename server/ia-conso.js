'use strict';
/*
 * Compteur des dépenses de l'IA (Jean-Luc, 2026-12-11 : « un compteur qui me dise chaque jour combien j'ai dépensé,
 * ou à chaque moment, ou la semaine dernière, ou le mois dernier », visible SEULEMENT sur son compte, en temps réel).
 *
 * Anthropic ne facture pas à la minute mais au « jeton » (token, environ 3/4 d'un mot) : ce que l'IA lit (question,
 * catalogue, photos…) et ce qu'elle écrit (réponse + réflexion). Chaque réponse de l'API donne ces nombres (usage) :
 * on les additionne par jour (heure de Paris), par usage (Barbara, Devis avec l'IA…) et par personne.
 * Stockage : _iaConso/<AAAA-MM-JJ> = totaux du jour ; _iaConso/_reglages = taux du dollar.
 */
const { AsyncLocalStorage } = require('async_hooks');

/* prix publics Anthropic en dollars par million de jetons (lecture, écriture, lecture du cache, écriture du cache) */
const PRIX = {
  'claude-opus-5-5': { in: 4, out: 20, cr: 0.2, cw: 5 },
  'claude-opus-5': { in: 5, out: 25, cr: 0.5, cw: 6.25 },
  'claude-opus-4-8': { in: 5, out: 25, cr: 0.5, cw: 6.25 },
  'claude-sonnet-5-5': { in: 2, out: 10, cr: 0.1, cw: 2.5 },
  'claude-sonnet-5': { in: 2, out: 10, cr: 0.2, cw: 2.5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cr: 0.01, cw: 0.125 },
  'claude-fable-5-2': { in: 8, out: 40, cr: 0.2, cw: 10 },
};
const TAUX_DEFAUT = 0.86; /* 1 $ = 0,86 € (modifiable sur l'écran) */

/* écran du back-office → nom lisible de l'usage */
const USAGES = [
  [/^\/api\/admin\/barbara/, 'Barbara'],
  [/^\/api\/admin\/(ia\/(fiche|produits|modifier-devis)|actions\/commande-ia)/, 'Devis avec l’IA'],
  [/^\/api\/admin\/appel/, 'Devis par appel téléphonique'],
  [/^\/api\/admin\/actions\/envoyer-paiement/, 'Devis automatiques'],
  [/^\/api\/admin\/ia\/relance/, 'Relances de devis'],
  [/^\/api\/admin\/ia\/diffusion/, 'E-mails et SMS groupés'],
  [/^\/api\/admin\/(ia\/(seo|texte-produit)|catalogue|produits)/, 'Textes du catalogue'],
  [/^\/api\/admin\/(ia\/blog|blog)/, 'Blog · reportages'],
  [/^\/api\/(admin\/)?photo/, 'Reportages photo'],
  [/^\/api\/admin\/boite/, 'Boîte mail partagée'],
  [/^\/api\/admin\/stocks/, 'Gestion des stocks'],
  [/^\/api\/admin\/prepa/, 'Bon de commande'],
  [/^\/api\/admin\/actions\/discussion/, 'Discussions clients'],
  [/heures/, 'Heures du personnel'],
  [/^\/api\/vocal/, 'Assistant vocal du site'],
  [/^\/api\/(demande|devis|contact)/, 'Demandes du site'],
];
const usageDe = chemin => { for (const [re, nom] of USAGES) if (re.test(chemin)) return nom; return chemin ? 'Autre (' + chemin.replace(/^\/api\/(admin\/)?/, '').split('/')[0] + ')' : 'Tâches automatiques'; };

const jourParis = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const ajoutJours = (j, n) => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function coutUsd(model, u = {}) {
  const p = PRIX[model] || PRIX[String(model).replace(/-\d{8}$/, '')] || PRIX['claude-opus-5-5'];
  /* cache gardé 1 h : écriture à 2 × le prix de lecture (au lieu de 1,25 ×) ; vitesse rapide (speed fast, Barbara éclair) : tout × 2 */
  const h1 = Math.min(u.cache_creation?.ephemeral_1h_input_tokens || 0, u.cache_creation_input_tokens || 0);
  const usd = ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out + (u.cache_read_input_tokens || 0) * p.cr + ((u.cache_creation_input_tokens || 0) - h1) * p.cw + h1 * p.in * 2) / 1e6;
  return u.speed === 'fast' ? usd * 2 : usd;
}

/* cache : jetons relus dans la mémoire d'Anthropic (20 fois moins chers) ; rapide : échanges en vitesse rapide (prix × 2) — 2026-12-16, pour voir d'où vient le coût */
const vide = () => ({ n: 0, lu: 0, ecrit: 0, usd: 0 }); /* cache et rapide : absents des jours comptés avant le 2026-12-16 */
function ajoute(t, e) { t.n += 1; t.lu += e.lu; t.ecrit += e.ecrit; t.cache = (t.cache || 0) + (e.cache || 0); t.rapide = (t.rapide || 0) + (e.rapide ? 1 : 0); t.usd = Math.round((t.usd + e.usd) * 1e6) / 1e6; return t; }
function fusion(a, b) { return { n: a.n + b.n, lu: a.lu + b.lu, ecrit: a.ecrit + b.ecrit, ...(a.cache != null || b.cache != null ? { cache: (a.cache || 0) + (b.cache || 0), rapide: (a.rapide || 0) + (b.rapide || 0) } : {}), usd: Math.round((a.usd + b.usd) * 1e6) / 1e6 }; }

function createConso({ store, log = console, env = process.env }) {
  const als = new AsyncLocalStorage();
  let file = Promise.resolve();
  const abonnes = new Set(); /* écrans ouverts du compteur (temps réel) */

  /* à placer après la lecture de la session : chaque appel IA saura qui l'a demandé et depuis quel écran */
  const middleware = (req, res, next) => als.run({ chemin: req.path, qui: req.ctx?.name || req.ctx?.email || '' }, next);

  /* appelé par server/ia.js après chaque réponse de l'IA */
  function noter(model, usage, { usage: quoi, auto } = {}) {
    if (!usage) return;
    const c = als.getStore() || {};
    const e = {
      lu: (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0),
      ecrit: usage.output_tokens || 0,
      cache: usage.cache_read_input_tokens || 0,
      rapide: usage.speed === 'fast',
      usd: coutUsd(model, usage),
    };
    const u = quoi || usageDe(c.chemin || '');
    const qui = auto || !c.qui ? 'Automatique (site, tâches de fond)' : c.qui;
    const jour = jourParis();
    file = file.then(async () => {
      const d = (await store.get('_iaConso/' + jour)) || { jour, total: vide(), parUsage: {}, parPersonne: {}, dernier: null };
      ajoute(d.total, e);
      ajoute(d.parUsage[u] ||= vide(), e);
      ajoute(d.parPersonne[qui] ||= vide(), e);
      d.dernier = { at: new Date().toISOString(), usage: u, qui, usd: e.usd, lu: e.lu, ecrit: e.ecrit, model };
      await store.set('_iaConso/' + jour, d);
      for (const f of abonnes) { try { f(d.dernier); } catch { /* */ } }
    }).catch(err => log.error?.('[ia conso]', err.message));
    return file;
  }

  async function taux() { const r = await store.get('_iaConso/_reglages'); return +r?.taux > 0 ? +r.taux : +env.IA_TAUX_EURO || TAUX_DEFAUT; }

  /* totaux des périodes demandées par Jean-Luc */
  async function resume(maintenant = new Date()) {
    await file;
    const auj = jourParis(maintenant);
    const dow = (new Date(auj + 'T12:00:00Z').getUTCDay() + 6) % 7; /* lundi = 0 */
    const lundi = ajoutJours(auj, -dow);
    const mois = auj.slice(0, 7) + '-01';
    const moisAvant = (() => { const d = new Date(mois + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();
    const docs = new Map((await store.list('_iaConso')).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d.id) && d.data).map(d => [d.id, d.data]));
    const periode = (de, a) => {
      const r = { total: vide(), parUsage: {}, parPersonne: {} };
      for (const [j, d] of docs) {
        if (j < de || j > a) continue;
        r.total = fusion(r.total, d.total || vide());
        for (const [k, v] of Object.entries(d.parUsage || {})) r.parUsage[k] = fusion(r.parUsage[k] || vide(), v);
        for (const [k, v] of Object.entries(d.parPersonne || {})) r.parPersonne[k] = fusion(r.parPersonne[k] || vide(), v);
      }
      return { de, a, ...r };
    };
    const jours = [];
    for (let i = 29; i >= 0; i--) { const j = ajoutJours(auj, -i); jours.push({ jour: j, usd: docs.get(j)?.total?.usd || 0, n: docs.get(j)?.total?.n || 0 }); }
    const premier = [...docs.keys()].sort()[0] || null;
    return {
      taux: await taux(),
      depuis: premier,
      dernier: docs.get(auj)?.dernier || [...docs.values()].sort((a, b) => String(b.dernier?.at).localeCompare(String(a.dernier?.at)))[0]?.dernier || null,
      periodes: {
        aujourdhui: periode(auj, auj),
        hier: periode(ajoutJours(auj, -1), ajoutJours(auj, -1)),
        semaine: periode(lundi, auj),
        semaineDerniere: periode(ajoutJours(lundi, -7), ajoutJours(lundi, -1)),
        mois: periode(mois, auj),
        moisDernier: periode(moisAvant, ajoutJours(mois, -1)),
        tout: periode('0000-00-00', '9999-99-99'),
      },
      jours,
      prix: PRIX[env.AI_MODEL || 'claude-opus-5-5'] || PRIX['claude-opus-5-5'],
      modele: env.AI_MODEL || 'claude-opus-5-5',
    };
  }

  return { middleware, noter, resume, taux, abonnes, als };
}

/* le compteur n'est montré qu'au propriétaire : le compte créé avec ADMIN_EMAIL (Jean-Luc), ou IA_COMPTEUR_EMAIL */
function estProprio(ctx, env = process.env) {
  const em = String(ctx?.email || '').toLowerCase();
  const autorises = [env.IA_COMPTEUR_EMAIL, env.ADMIN_EMAIL].filter(Boolean).flatMap(x => String(x).toLowerCase().split(',')).map(x => x.trim()).filter(Boolean);
  return !!em && autorises.includes(em);
}

module.exports = { createConso, estProprio, coutUsd, usageDe, jourParis, PRIX, TAUX_DEFAUT };
