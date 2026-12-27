'use strict';
/*
 * Relance « Un an après » (Jean-Luc, 2026-12-14) : Back-office > CRM > Relance anniversaire > onglet « 📅 Un an après ».
 * Chaque mois, un e-mail aux personnes qui nous ont DEMANDÉ une fête d'anniversaire le même mois d'une année passée
 * (on commence par les demandes de janvier 2025, puis février 2025…), en priorité celles qui sont devenues clientes :
 * « Vous nous aviez interrogés pour votre anniversaire… nous avons maintenant beaucoup plus de propositions »
 * + une bouteille de champagne offerte pour toute commande à partir de 300 € sur le site, avec le lien du site.
 *
 * - le mois retenu est celui de la DEMANDE (« Date ajoutée » de l'ancien CRM Teamleader, date d'envoi d'une demande du site),
 *   jamais celui de la fête ;
 * - clients qui ont signé et personnes qui ont seulement demandé sont séparés (deux textes, deux compteurs) ;
 * - jamais aux désinscrits, aux fiches « ne pas contacter », aux personnes sans e-mail valable, ni deux fois pour le même mois ;
 *   pas non plus à quelqu'un qui a déjà une demande récente ou un événement à venir (l'équipe est déjà en contact) ;
 * - ni aux clients retirés des relances anniversaire (`relanceAnnivStop`, « Ne plus relancer », Jean-Luc 2026-12-27) ;
 * - RIEN ne part tout seul : envoi à la main, mois par mois, après confirmation dans le back-office ;
 * - l'offre suit le lien personnel /a/<code> (même mécanisme que la Relance anniversaire, `_annivcode` avec `unAn`) ;
 *   sur la demande, elle devient `demande.cadeau` et une ligne « 🍾 … offerte » à 0 € sur le devis.
 */
const DIF = require('./diffusion');
const RMK = require('./remarketing');
const { rid } = require('./util');

const J = 864e5;
const RECENT_J = 60; /* demande ou devis de moins de 60 jours : déjà en contact */
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const VALIDITES = [15, 30, 45, 60, 90];
const MINS = [0, 200, 300, 500, 800, 1000];
const PREMIER_MOIS = '2025-01'; /* Jean-Luc : « on commence avec janvier 2025 » */

const DEFAUT = {
  offre: { type: 'cadeau', cadeau: 'une bouteille de champagne offerte', minCents: 30000, jours: 45 },
  objet: '{prenom}, un cadeau pour votre prochain anniversaire 🍾',
  titre: 'Votre anniversaire, en encore plus beau',
  corps: 'Bonjour {prenom},\n\n{souvenir}\n\nDepuis, Magnolia Traiteur a beaucoup changé : nous avons maintenant **beaucoup plus de propositions** pour votre anniversaire. Buffets antillais et saveurs du monde, cocktails, plateaux à partager, gâteaux et animations sucrées, boissons, personnel de service, DJ… Tout se choisit en quelques clics sur notre nouveau site, et nous livrons 7 j/7.\n\nPour votre prochaine fête, nous vous réservons **{offre}** passée sur notre site, jusqu’au {date_fin}. L’offre s’applique toute seule quand vous envoyez votre demande depuis le bouton ci-dessous.\n\nUne question ? Répondez simplement à cet e-mail ou appelez-nous : nous vous conseillons avec plaisir.',
  bouton: 'Découvrir toutes nos propositions',
  souvenirClient: 'En {mois_demande}, vous nous aviez confié votre fête d’anniversaire, et nous vous en remercions encore.',
  souvenirDemande: 'En {mois_demande}, vous nous aviez interrogés pour votre fête d’anniversaire.',
};

const s = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const estMois = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
const moisTexte = m => (estMois(m) ? `${MOIS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : '');
const ajoute = (jour, n) => new Date(Date.parse(jour + 'T12:00:00Z') + n * J).toISOString().slice(0, 10);
const estAnniv = t => /anniv/i.test(t || '');

function normaliser(b = {}) {
  const o = b.offre || {};
  return {
    offre: {
      type: 'cadeau', cadeau: s(o.cadeau, 120) || DEFAUT.offre.cadeau,
      minCents: MINS.includes(Math.round(+o.minCents / 100)) ? Math.round(+o.minCents) : DEFAUT.offre.minCents,
      jours: VALIDITES.includes(+o.jours) ? +o.jours : DEFAUT.offre.jours,
    },
    ...Object.fromEntries(['objet', 'titre', 'corps', 'bouton', 'souvenirClient', 'souvenirDemande'].map(k => [k, b[k] == null ? DEFAUT[k] : s(b[k], k === 'corps' ? 4000 : k === 'bouton' ? 40 : 300)])),
    majLe: b.majLe || '', majPar: b.majPar || '',
  };
}

/* ---------- qui a demandé un anniversaire, et quel mois ----------
   Fonction pure (testée). Une personne = une fiche client (ou, sans fiche, un e-mail) ; si elle a fait plusieurs demandes
   le même mois, une seule ligne. `signe` = au moins une de ces demandes est devenue une commande. */
function demandesAnniv({ affaires = [], demandes = [], devis = [] }) {
  const out = [];
  for (const a of affaires) {
    if (!a || !estAnniv(a.evenement)) continue;
    const jour = a.ajouteLe || a.accepteLe || a.refuseLe || '';
    if (!/^\d{4}-\d{2}-\d{2}/.test(jour)) continue;
    out.push({ mois: jour.slice(0, 7), jour: jour.slice(0, 10), clientId: a.clientId || '', email: a.email || '', nom: a.client || '', tel: a.tel || '',
      signe: a.statut === 'gagnee' || a.statut === 'facture', dateFete: a.dateEvt || '', montantHtCents: a.montantHtCents || 0, source: 'Ancien CRM (Teamleader)' });
  }
  const signees = new Set(devis.filter(v => v && v.statut === 'accepte').map(v => v.demandeId));
  for (const d of demandes) {
    if (!d || !(estAnniv(d.evenement?.type) || estAnniv(d.sujet))) continue;
    const jour = String(d.createdAt || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) continue;
    out.push({ mois: jour.slice(0, 7), jour, clientId: d.clientId || '', email: d.contact?.email || '', nom: d.contact?.nom || '', tel: d.contact?.tel || '',
      signe: signees.has(d.id) || ['accord', 'reserve', 'termine'].includes(d.statut), dateFete: d.evenement?.date || '', montantHtCents: 0, source: 'Demande du site' });
  }
  return out;
}

/* personnes d'un mois de demande, prêtes à afficher : signé / simple demande, joignable ou pourquoi pas */
function calculerMois({ clients, affaires = [], demandes = [], devis = [], mois, aujourdHui, isEmail = e => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e || '') }) {
  const toutes = demandesAnniv({ affaires, demandes, devis });
  const ici = toutes.filter(x => x.mois === mois);
  /* déjà en contact : demande ou devis récent, événement à venir */
  const limite = ajoute(aujourdHui, -RECENT_J), enContact = new Map();
  const note = (id, quoi) => { if (id && !enContact.has(id)) enContact.set(id, quoi); };
  for (const d of demandes) if (d?.clientId && ((d.evenement?.date || '') >= aujourdHui || String(d.createdAt || '').slice(0, 10) >= limite)) note(d.clientId, (d.evenement?.date || '') >= aujourdHui ? `Événement prévu le ${d.evenement.date}` : 'Demande récente en cours');
  for (const v of devis) if (v?.clientId && String(v.createdAt || v.creeLe || '').slice(0, 10) >= limite) note(v.clientId, 'Devis récent en cours');
  for (const a of affaires) if (a?.clientId && a.statut !== 'perdue' && (a.dateEvt || '') >= aujourdHui) note(a.clientId, `Événement prévu le ${a.dateEvt}`);
  /* a recommandé depuis (information seulement) */
  const apres = (id, jour) => affaires.some(a => a?.clientId === id && (a.statut === 'gagnee' || a.statut === 'facture') && (a.ajouteLe || a.accepteLe || '') > jour);

  const parPers = new Map();
  for (const x of ici) {
    const k = x.clientId || 'e:' + String(x.email).toLowerCase();
    if (k === 'e:') continue;
    const p = parPers.get(k);
    if (!p) parPers.set(k, { ...x, demandes: 1 });
    else { p.demandes++; p.signe = p.signe || x.signe; if (x.jour < p.jour) { p.jour = x.jour; } if (x.montantHtCents > p.montantHtCents) p.montantHtCents = x.montantHtCents; if (!p.dateFete) p.dateFete = x.dateFete; }
  }
  const out = [];
  for (const [k, x] of parPers) {
    const c = x.clientId ? clients.get(x.clientId) : null;
    const nom = c?.nom || [c?.prenom, c?.nomFamille].filter(Boolean).join(' ') || x.nom;
    const email = String(c?.email || x.email || '').trim();
    const deja = c?.relanceUnAn?.[mois] || null;
    const bloque = !c ? 'Pas de fiche client (importez l’historique commercial)'
      : c.nePasContacter ? 'Ne pas contacter'
      : c.relanceAnnivStop ? 'Relance arrêtée pour ce client' /* même exclusion que l'onglet « Anniversaires à venir » */
      : c.desinscrit?.email ? 'Désinscrit des e-mails'
      : !isEmail(email) ? 'Pas d’e-mail valable'
      : deja?.emailAt ? '' : enContact.get(x.clientId) || '';
    out.push({
      id: x.clientId || k, nom, prenom: c?.prenom || DIF.prenomDe(nom), societe: c?.societe || '', email, tel: c?.tel || x.tel || '',
      signe: !!x.signe, jourDemande: x.jour, dateFete: x.dateFete, montantHtCents: x.montantHtCents, demandes: x.demandes, source: x.source,
      recommande: !!(x.clientId && apres(x.clientId, x.jour)), bloque, arrete: !!c?.relanceAnnivStop, envoye: deja,
    });
  }
  return out.sort((a, b) => (b.signe - a.signe) || String(a.nom).localeCompare(String(b.nom), 'fr'));
}

/* compteurs mois par mois, depuis janvier 2025 jusqu'au mois dernier */
function resume({ clients, affaires, demandes, devis, aujourdHui, isEmail }) {
  const fin = aujourdHui.slice(0, 7), L = [];
  for (let m = PREMIER_MOIS; m < fin; m = (() => { const [y, mm] = m.split('-').map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; })()) {
    const P = calculerMois({ clients, affaires, demandes, devis, mois: m, aujourdHui, isEmail });
    L.push({ mois: m, texte: moisTexte(m), personnes: P.length, clients: P.filter(x => x.signe).length, demandesSeules: P.filter(x => !x.signe).length,
      envoyables: P.filter(x => !x.bloque && !x.envoye?.emailAt).length, envoyes: P.filter(x => x.envoye?.emailAt).length });
  }
  return L;
}

/* ---------- texte de l'e-mail ---------- */
function message(R, x, { mois, lien, finOffre }) {
  const prenom = x.prenom && x.prenom.length > 1 ? x.prenom : '';
  const souvenir = String(x.signe ? R.souvenirClient : R.souvenirDemande).replace(/\{mois_demande\}/gi, moisTexte(mois));
  const v = { prenom, souvenir, offre: RMK.texteOffre(R.offre), date_fin: finOffre ? RMK.dateLongue(finOffre) : '', lien, mois_demande: moisTexte(mois) };
  const remplir = t => String(t || '').replace(/\{(prenom|souvenir|offre|date_fin|lien|mois_demande)\}/gi, (m, k) => v[k.toLowerCase()] ?? '')
    .replace(/Bonjour\s+,/i, 'Bonjour,').replace(/^\s*,\s*/, '').replace(/ +([,.])/g, '$1');
  const premiere = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  return { objet: premiere(remplir(R.objet).trim()), titre: premiere(remplir(R.titre).trim()), corps: remplir(R.corps), bouton: R.bouton ? { texte: R.bouton, lien } : null };
}

/* ======================================================================== */
function creerRelanceUnAn({ store, cat, brevo, SITE, isEmail, lienDesinscription, affairesToutes, log = console, photo = () => '' }) {
  const reglages = async () => normaliser((await store.get('_relanceUnAn/reglages')) || {});
  const aujourdhui = (now = Date.now()) => DIF.heureParis(new Date(now)).jour;
  async function donnees() {
    const [cl, dem, dv] = await Promise.all(['clients', 'demandes', 'devis'].map(k => store.list(k)));
    const clients = new Map(cl.map(x => [x.id, x.data ? { ...x.data, id: x.id } : null]).filter(x => x[1]));
    return { clients, demandes: dem.map(x => x.data).filter(Boolean), devis: dv.map(x => x.data).filter(Boolean), affaires: await affairesToutes() };
  }
  const html = (m, Rs, lStop, apercu = false) => DIF.emailHtml({ ...m, photo: photo(), prenom: '', R: Rs, site: SITE, lienDesinscription: lStop, apercu })
    .replace('Vous recevez cet e-mail car vous êtes client ou avez demandé un devis à Magnolia Traiteur.', 'Vous recevez cet e-mail car vous avez déjà demandé un devis à Magnolia Traiteur.');
  const exemple = signe => ({ id: 'exemple', nom: 'Alexandra MARTIN', prenom: 'Alexandra', signe });

  async function envoyer(x, mois, R, { now = Date.now(), par = '', essai = null } = {}) {
    const Rs = (await cat.get()).reglages;
    const code = essai ? 'EXEMPLE' : 'A' + rid(9);
    const offre = { ...R.offre, jusquau: ajoute(aujourdhui(now), R.offre.jours) + 'T21:59:59Z' };
    const lien = `${SITE}/a/${code}`;
    const m = message(R, x, { mois, lien, finOffre: offre.jusquau });
    const to = essai ? essai.email : x.email;
    if (!to || !isEmail(to)) return { email: 'pas d’e-mail' };
    const c0 = essai ? null : await store.get('clients/' + x.id);
    if (!essai && (!c0 || c0.nePasContacter || c0.relanceAnnivStop || c0.desinscrit?.email)) return { email: 'désinscrit ou à ne pas contacter' };
    if (!essai && c0.relanceUnAn?.[mois]?.emailAt) return { email: 'déjà envoyé pour ce mois' };
    const lStop = essai ? SITE + '/desinscription' : await lienDesinscription(x.id);
    const res = await brevo.sendEmail({ to, name: x.nom, subject: (essai ? '[ESSAI] ' : '') + m.objet, replyTo: Rs.email, tags: ['relance-un-an'],
      headers: { 'List-Unsubscribe': `<${lStop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, html: html(m, Rs, lStop),
      text: DIF.emailTexte({ ...m, prenom: '', R: Rs, site: SITE, lienDesinscription: lStop }) }).catch(err => ({ error: err.message }));
    if (res?.error || res?.skipped) return { email: 'non parti : ' + (res.error || res.skipped) };
    const at = new Date(now).toISOString();
    if (essai) return { emailAt: at };
    const c = await store.get('clients/' + x.id);
    await store.set('clients/' + x.id, { ...c, relanceUnAn: { ...(c.relanceUnAn || {}), [mois]: { emailAt: at, code, offre, par } },
      journal: [...(c.journal || []), { id: rid(6), at, type: 'anniv', texte: `🍾 Relance « Un an après » (demande d’anniversaire de ${moisTexte(mois)}) envoyée par e-mail : ${RMK.texteOffre(offre)}, jusqu’au ${RMK.dateLongue(offre.jusquau)}. Objet : « ${m.objet} »`, par: par || '' }] });
    await store.set('_annivcode/' + code, { code, clientId: x.id, date: '', unAn: mois, offre, creeLe: at, clics: 0 });
    return { emailAt: at };
  }

  async function statistiques(D) {
    const codes = (await store.list('_annivcode')).map(x => x.data).filter(k => k?.unAn);
    const dem = D.demandes.filter(d => String(d.relance?.panierId || '').startsWith('unan:'));
    const ids = new Set(dem.map(d => d.id));
    return { envoyes: codes.length, clics: codes.filter(k => k.clics).length, demandes: dem.length, signes: D.devis.filter(v => v.statut === 'accepte' && ids.has(v.demandeId)).length };
  }

  function routes(app, A, { sameSite, json, wrap, audit, peut }) {
    A.get('/relance-un-an', wrap(async (req, res) => {
      const D = await donnees(), auj = aujourdhui();
      const mois = estMois(req.query.mois) ? req.query.mois : PREMIER_MOIS;
      res.set('Cache-Control', 'no-store').json({
        reglages: await reglages(), aujourdHui: auj, mois, moisTexte: moisTexte(mois),
        resume: resume({ ...D, aujourdHui: auj, isEmail }), personnes: calculerMois({ ...D, mois, aujourdHui: auj, isEmail }),
        stats: await statistiques(D), brevo: brevo.live, listes: { VALIDITES, MINS }, moi: { email: req.ctx.email || '' },
      });
    }));
    A.put('/relance-un-an/reglages', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const R = normaliser({ ...(req.body || {}), majLe: new Date().toISOString(), majPar: req.ctx.name || '' });
      await store.set('_relanceUnAn/reglages', R);
      audit(req.ctx, 'réglages', '_relanceUnAn/reglages', 'texte et offre de la relance Un an après');
      res.json({ ok: true, reglages: R });
    }));
    A.post('/relance-un-an/apercu', sameSite, json, wrap(async (req, res) => {
      const R = normaliser(req.body?.reglages || (await reglages()));
      const mois = estMois(req.body?.mois) ? req.body.mois : PREMIER_MOIS, x = exemple(req.body?.signe !== false);
      const offre = { ...R.offre, jusquau: ajoute(aujourdhui(), R.offre.jours) + 'T21:59:59Z' };
      const m = message(R, x, { mois, lien: `${SITE}/a/EXEMPLE`, finOffre: offre.jusquau });
      res.json({ objet: m.objet, html: html(m, (await cat.get()).reglages, SITE + '/desinscription', true) });
    }));
    A.post('/relance-un-an/essai', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const R = normaliser(req.body?.reglages || (await reglages()));
      const email = s(req.body?.email, 160);
      if (!isEmail(email)) return res.status(400).json({ error: 'Indiquez votre e-mail pour recevoir l’essai.' });
      const mois = estMois(req.body?.mois) ? req.body.mois : PREMIER_MOIS;
      const r = await envoyer(exemple(req.body?.signe !== false), mois, R, { essai: { email } });
      res.json({ ok: true, email: r.emailAt ? 'envoyé' : r.email, brevo: brevo.live });
    }));
    /* envoi à la main aux personnes cochées d'un mois (après confirmation dans le back-office) */
    A.post('/relance-un-an/envoyer', sameSite, json, peut('diffusion'), wrap(async (req, res) => {
      const mois = s(req.body?.mois, 7);
      if (!estMois(mois)) return res.status(400).json({ error: 'Mois inconnu.' });
      const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => s(x, 40)).slice(0, 2000));
      if (!ids.size) return res.status(400).json({ error: 'Cochez au moins une personne.' });
      const R = await reglages(), D = await donnees();
      const L = calculerMois({ ...D, mois, aujourdHui: aujourdhui(), isEmail }).filter(x => ids.has(x.id));
      const bilan = { envoyes: 0, ignores: [] };
      for (const x of L) {
        if (x.bloque) { bilan.ignores.push(`${x.nom} : ${x.bloque}`); continue; }
        if (x.envoye?.emailAt) { bilan.ignores.push(`${x.nom} : déjà envoyé`); continue; }
        try { const r = await envoyer(x, mois, R, { par: req.ctx.name || req.ctx.email || '' }); if (r.emailAt) bilan.envoyes++; else bilan.ignores.push(`${x.nom} : ${r.email}`); }
        catch (e) { log.error?.('[relance un an]', e); bilan.ignores.push(`${x.nom} : erreur`); }
      }
      audit(req.ctx, 'relance un an après', '_relanceUnAn', `${moisTexte(mois)} : ${bilan.envoyes} e-mail(s) envoyé(s)`);
      res.json({ ok: true, ...bilan, brevo: brevo.live });
    }));
  }
  return { reglages, routes, envoyer };
}

module.exports = { creerRelanceUnAn, calculerMois, demandesAnniv, resume, message, normaliser, moisTexte, DEFAUT, PREMIER_MOIS };
