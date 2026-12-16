'use strict';
/*
 * Lien « application » de la Gestion des stocks (Jean-Luc, 2026-12-06) :
 * « un lien, comme si c'était une application, pour la personne qui s'occupera du stock, sans passer par le back-office ».
 * /stock/<jeton> ouvre le même écran Gestion des stocks, seul (pas de menu, pas d'autre page), installable sur l'iPhone.
 * La personne n'a pas de compte : son nom est noté sur chaque bon. « Nouveau lien » coupe l'ancien, « Retirer » coupe tout.
 */
const { rid, sha, pourRecherche } = require('./util');
/* même personne : nom comparé sans accents, tirets ni majuscules (« Jean Luc BERNARD » = « Jean-Luc Bernard ») */
const memeNom = (a, b) => { const k = x => pourRecherche(String(x || '')).replace(/[^a-z0-9]+/g, ' ').trim(); return !!k(a) && k(a) === k(b); };

const s = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const COOKIE = 'mg_st';
const DUREE_J = 365;
/* ce que la personne du stock peut appeler : la gestion des stocks et l'envoi de photos, rien d'autre */
const AUTORISE = /^\/api\/(session$|voix(\/etat)?$|ecoute$|admin\/stocks(\/|$)|admin\/actions\/(upload|presence)$)/;

/* session « stock » : req.ctx limité au droit stock, au nom de la personne */
async function ctxStock(store, req) {
  const st = req.cookies?.[COOKIE]; if (!st) return null;
  const ses = await store.get('_stsessions/' + sha(st));
  if (!ses || ses.expires < Date.now()) return null;
  const L = await store.get('stockLiens/' + ses.lien);
  if (!L || L.jetonSha !== ses.jetonSha) return null; /* lien retiré ou remplacé */
  /* lien d'une personne de l'équipe : le journal porte le nom de son compte (sans « (lien Stock) ») */
  const u = L.compteId ? await store.get('_users/' + L.compteId) : null;
  /* dernière utilisation du lien, notée au plus une fois par heure (montrée dans Équipe › Lien application) */
  if (!L.utiliseLe || Date.now() - Date.parse(L.utiliseLe) > 3600e3) await store.set('stockLiens/' + L.id, { ...L, utiliseLe: new Date().toISOString() });
  return { uid: L.compteId || 'stock-' + ses.lien, role: 'collab', name: u?.name || L.nom, email: u?.email || L.email || '', droits: { stock: true }, stockSeul: true, compte: !!u, lien: ses.lien, session: 'st-' + sha(st) };
}
const refuseHorsStock = req => !!req.ctx?.stockSeul && req.path.startsWith('/api/') && !AUTORISE.test(req.path);

function routes({ app, A, store, wrap, sameSite, json, audit, brevo, SITE, setCookie, adminHtml, nomPropre = x => x }) {
  const lienDe = t => SITE + '/stock/' + t;
  const noStore = res => res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').set('Referrer-Policy', 'no-referrer');
  const liens = async () => (await store.list('stockLiens')).map(x => x.data).filter(Boolean).sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
  const parJeton = async t => /^[\w-]{20,60}$/.test(String(t || '')) ? (await liens()).find(l => l.jeton === t) || null : null;
  const vue = l => ({ id: l.id, prenom: l.prenom, nomFamille: l.nomFamille, nom: l.nom, portable: l.portable, email: l.email || '', compte: !!l.compteId, lien: lienDe(l.jeton), at: l.at, par: l.par, envoyeLe: l.envoyeLe || '', envoyeMailLe: l.envoyeMailLe || '', utiliseLe: l.utiliseLe || '' });
  const mailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  /* même e-mail qu'un compte de l'équipe : le lien est relié à ce compte (journal et temps passé au même nom) */
  const compteDe = async (email, nom) => { const us = await store.list('_users'); const u = (email && us.find(x => String(x.data?.email || '').toLowerCase() === email)) || (nom && us.find(x => memeNom(x.data?.name, nom))); return u ? u.id : ''; };
  /* liens créés avant : reliés au compte de l'équipe qui porte le même nom (une fois au démarrage) */
  (async () => { try { for (const { data: l } of await store.list('stockLiens')) if (l?.id && !l.compteId) { const c = await compteDe(l.email, l.nom); if (c) await store.set('stockLiens/' + l.id, { ...l, compteId: c }); } } catch (e) { console.error('stockLiens compte', e.message); } })();
  /* gérer les liens : seulement un administrateur (ou le droit Équipe), jamais depuis le lien lui-même */
  const gerant = (req, res, next) => (!req.ctx.stockSeul && (req.ctx.droits?.admin || req.ctx.droits?.equipe) ? next() : res.status(403).json({ error: 'Seul un administrateur gère les liens de la gestion des stocks.' }));
  const nouveauJeton = () => { const jeton = rid(24); return { jeton, jetonSha: sha(jeton) }; };

  A.get('/stocks/liens', gerant, wrap(async (req, res) => { res.set('Cache-Control', 'no-store').json((await liens()).map(vue)); }));
  A.post('/stocks/liens', sameSite, json, gerant, wrap(async (req, res) => {
    const prenom = s(req.body?.prenom, 40), nomFamille = s(req.body?.nomFamille, 60).toUpperCase(), portable = s(req.body?.portable, 30), email = s(req.body?.email, 120).toLowerCase();
    if (!prenom) return res.status(400).json({ error: 'Tapez le prénom de la personne.' });
    if (!nomFamille) return res.status(400).json({ error: 'Tapez le nom de la personne : tout ce qu’elle fera sera noté à son nom.' });
    if (email && !mailOk(email)) return res.status(400).json({ error: 'L’adresse e-mail n’est pas valable.' });
    const id = 'sl_' + rid(8), l = { id, prenom, nomFamille, nom: nomPropre([prenom, nomFamille].filter(Boolean).join(' ')), portable, email, compteId: await compteDe(email, nomPropre([prenom, nomFamille].filter(Boolean).join(' '))), ...nouveauJeton(), at: new Date().toISOString(), par: req.ctx.name || '' };
    await store.set('stockLiens/' + id, l);
    audit(req.ctx, 'stock : lien application créé', 'stockLiens/' + id, l.nom);
    res.json(vue(l));
  }));
  A.post('/stocks/liens/:id/nouveau', sameSite, json, gerant, wrap(async (req, res) => {
    const l = await store.get('stockLiens/' + req.params.id); if (!l) return res.status(404).json({ error: 'Lien introuvable.' });
    const n = { ...l, ...nouveauJeton(), envoyeLe: '' }; await store.set('stockLiens/' + l.id, n);
    audit(req.ctx, 'stock : nouveau lien application (l’ancien ne marche plus)', 'stockLiens/' + l.id, l.nom);
    res.json(vue(n));
  }));
  A.post('/stocks/liens/:id/sms', sameSite, json, gerant, wrap(async (req, res) => {
    const l = await store.get('stockLiens/' + req.params.id); if (!l) return res.status(404).json({ error: 'Lien introuvable.' });
    const to = s(req.body?.portable, 30) || l.portable;
    if (!to) return res.status(400).json({ error: 'Indiquez le portable de la personne.' });
    if (!brevo) return res.status(400).json({ error: 'Les SMS ne sont pas branchés.' });
    const r = await brevo.sendSms({ to, lien: false, content: `Magnolia Traiteur : bonjour ${l.prenom}, voici votre lien pour la gestion des stocks : ${lienDe(l.jeton)} Sur iPhone : Partager puis « Sur l'écran d'accueil ». Ne le transmettez à personne.` }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return res.status(400).json({ error: r.error || r.skipped });
    await store.set('stockLiens/' + l.id, { ...l, portable: to, envoyeLe: new Date().toISOString() });
    audit(req.ctx, 'stock : lien application envoyé par SMS', 'stockLiens/' + l.id, l.nom + ' · ' + to);
    res.json({ ok: true });
  }));
  A.post('/stocks/liens/:id/email', sameSite, json, gerant, wrap(async (req, res) => {
    const l = await store.get('stockLiens/' + req.params.id); if (!l) return res.status(404).json({ error: 'Lien introuvable.' });
    const to = s(req.body?.email, 120).toLowerCase() || l.email;
    if (!to || !mailOk(to)) return res.status(400).json({ error: 'Indiquez une adresse e-mail valable.' });
    if (!brevo) return res.status(400).json({ error: 'Les e-mails ne sont pas branchés.' });
    const lien = lienDe(l.jeton), esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const r = await brevo.sendEmail({ to, name: l.nom, subject: 'Votre lien pour la gestion des stocks · Magnolia Traiteur', html: `<p>Bonjour ${esc(l.prenom)},</p><p>Voici votre lien personnel pour la gestion des stocks de Magnolia Traiteur :</p><p><a href="${esc(lien)}">${esc(lien)}</a></p><p>Sur iPhone : ouvrez-le dans Safari, touchez Partager puis « Sur l’écran d’accueil ».</p><p>Ce lien est à votre nom : tout ce que vous enregistrez y est noté. Ne le transmettez à personne.</p>`, text: `Bonjour ${l.prenom}, voici votre lien personnel pour la gestion des stocks : ${lien} Ce lien est à votre nom, ne le transmettez à personne.` }).catch(e => ({ error: e.message }));
    if (r?.error || r?.skipped) return res.status(400).json({ error: r.error || r.skipped });
    const compteId = l.compteId || await compteDe(to);
    await store.set('stockLiens/' + l.id, { ...l, email: to, compteId, envoyeMailLe: new Date().toISOString() });
    audit(req.ctx, 'stock : lien application envoyé par e-mail', 'stockLiens/' + l.id, l.nom + ' · ' + to);
    res.json({ ok: true });
  }));
  A.delete('/stocks/liens/:id', sameSite, gerant, wrap(async (req, res) => {
    const l = await store.get('stockLiens/' + req.params.id); if (!l) return res.status(404).json({ error: 'Lien introuvable.' });
    await store.delete('stockLiens/' + l.id);
    for (const x of await store.list('_stsessions')) if (x.data?.lien === l.id) await store.delete('_stsessions/' + x.id);
    audit(req.ctx, 'stock : lien application retiré', 'stockLiens/' + l.id, l.nom);
    res.json({ ok: true });
  }));

  /* l'application elle-même */
  app.get('/stock/:t/manifest.webmanifest', wrap(async (req, res) => {
    if (!(await parJeton(req.params.t))) return res.status(404).end();
    noStore(res).type('application/manifest+json').send(JSON.stringify({ name: 'Stock · Magnolia', short_name: 'Stock Magnolia', start_url: '/stock/' + req.params.t, scope: '/stock/' + req.params.t, display: 'standalone', background_color: '#f6f1e6', theme_color: '#1f3b2d', lang: 'fr', icons: [{ src: '/stock-icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/stock-icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/stock-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }));
  }));
  app.get('/stock/:t', wrap(async (req, res) => {
    const l = await parJeton(req.params.t);
    noStore(res).type('html');
    if (!l) return res.status(404).send('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Lien plus valable</title><style>body{font:17px/1.5 system-ui,sans-serif;background:#f6f1e6;color:#1f3b2d;display:grid;place-items:center;min-height:90vh;margin:0;padding:20px;text-align:center}</style></head><body><div><h1>Ce lien ne marche plus</h1><p>Demandez un nouveau lien à Magnolia Traiteur.</p></div></body></html>');
    /* une session par appareil, liée à ce jeton : « Nouveau lien » ou « Retirer » la coupe */
    const ok = await ctxStock(store, req);
    if (!ok || ok.lien !== l.id) {
      const tok = rid(32);
      await store.set('_stsessions/' + sha(tok), { lien: l.id, jetonSha: l.jetonSha, expires: Date.now() + DUREE_J * 86400e3, at: new Date().toISOString() });
      setCookie(res, COOKIE, tok, DUREE_J * 86400);
    }
    const t = encodeURIComponent(req.params.t);
    res.send(adminHtml().replace(/<!--icone-->[\s\S]*?<!--\/icone-->/, '')
      .replace(/<title>[^<]*<\/title>/, '<title>Stock · Magnolia Traiteur</title>')
      .replace('</head>', `<link rel="manifest" href="/stock/${t}/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/stock-icon-180.png"><link rel="icon" type="image/png" sizes="192x192" href="/stock-icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Stock Magnolia"><meta name="theme-color" content="#1f3b2d">\n</head>`));
  }));
}

module.exports = { routes, ctxStock, refuseHorsStock, COOKIE };
