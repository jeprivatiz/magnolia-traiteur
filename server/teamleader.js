'use strict';
/*
 * « Déjà traité dans Teamleader » et bascule (Jean-Luc, 2026-12-15).
 * Pendant la période parallèle, les demandes (1001 Salles, ABC Salles, clients directs…) arrivent à la fois dans Teamleader,
 * qui y répond lui-même, et dans la Boîte mail partagée (copie par le script Gmail). Pour ne pas répondre deux fois au client :
 *  - bouton « ✅ Déjà traité dans Teamleader » sur un e-mail de la boîte ou une carte de Nouvelles opportunités (un ou plusieurs) :
 *    e-mail clôturé, opportunité classée, brouillon de devis de l'IA mis aux Supprimés ; RIEN n'est envoyé au client ;
 *  - outil de bascule (administrateur) : « Classer tout ce qui est arrivé avant le … », avec aperçu et annulation.
 * Chaque élément classé garde dans `teamleader.avant` ce qu'il était, pour pouvoir annuler (un par un ou tout le lot).
 * Les opportunités déjà prises en charge par un commercial (Opportunités en cours) ne sont jamais touchées.
 */
const { rid } = require('./util');

const SOURCE_BOITE = 'E-mail (boîte partagée)';
const idOk = id => /^[\w-]{1,40}$/.test(String(id || ''));

/* même règle que « Nouvelles opportunités › À traiter » (aTraiterSrv dans server/index.js, aTraiter dans admin.js) */
const aTraiter = (d, devis) => d.type !== 'contact' && !d.classee && !d.priseEnCharge
  && (d.remiseNouvelle || d.devisAuto?.envoye || ((d.statut === 'demande' || (d.statut === 'devis_envoye' && devis.some(x => x.demandeId === d.id && x.auto))) && !devis.some(x => x.demandeId === d.id && !x.auto && !(d.devisAuto && x.statut === 'brouillon'))));
/* e-mail encore ouvert dans la boîte (pas clôturé, ou avec un « ! ») */
const ticketOuvert = t => !t.supprime && !t.archive && !t.teamleader && (t.statut !== 'cloture' || t.suspens);
/* opportunité venue de la boîte mail (donc aussi reçue par Teamleader) */
const venueDeLaBoite = d => !!(d.ticketId || d.source === SOURCE_BOITE);

/* ce qui sera classé par la bascule : tout ce qui est arrivé avant `avant` (ISO) et que personne n'a pris */
function selectionBascule(tickets, demandes, devis, avant) {
  const av = String(avant || '');
  const T = tickets.filter(t => t && ticketOuvert(t) && String(t.createdAt || '') < av);
  const D = demandes.filter(d => d && !d.teamleader && venueDeLaBoite(d) && aTraiter(d, devis) && String(d.createdAt || '') < av);
  return { tickets: T, demandes: D };
}

function routes(A, { store, wrap, sameSite, json, audit, peut }) {
  const lister = async col => (await store.list(col)).map(x => x.data).filter(Boolean);

  async function classerTicket(t, par, now, lot) {
    if (!t || t.supprime || t.teamleader) return false;
    const avant = { statut: t.statut, suspens: !!t.suspens, raison: t.raison || '', nonLu: !!t.nonLu };
    await store.set('tickets/' + t.id, { ...t, statut: 'cloture', suspens: false, raison: '', nonLu: false, updatedAt: now,
      teamleader: { par, at: now, ...(lot ? { lot } : {}), avant },
      messages: [...(t.messages || []), { id: rid(6), at: now, sens: 'systeme', par, texte: `✅ ${par} : déjà traité dans Teamleader. Ticket clôturé, rien n’a été envoyé au client.` }] });
    return true;
  }
  async function classerDemande(d, par, now, lot, devis) {
    if (!d || d.teamleader || d.priseEnCharge || d.classee) return false;
    /* brouillon de l'IA jamais envoyé : mis aux Supprimés (restauré si on annule) */
    const corbeille = [];
    for (const v of devis.filter(x => x.demandeId === d.id && x.statut === 'brouillon' && !(x.envois || []).length)) {
      const cle = `_corbeille/devis-${v.id}-${Date.now()}`;
      await store.set(cle, { path: 'devis/' + v.id, data: v, par: `Déjà traité dans Teamleader (${par})`, at: now });
      await store.delete('devis/' + v.id);
      corbeille.push(cle);
    }
    await store.set('demandes/' + d.id, { ...d, classee: true, classeePar: `Déjà traité dans Teamleader (${par})`,
      teamleader: { par, at: now, ...(lot ? { lot } : {}), avant: { classee: !!d.classee }, corbeille } });
    return true;
  }

  /* classe des e-mails et des opportunités ; l'opportunité d'un e-mail (et l'e-mail d'une opportunité) suit */
  async function classer({ tickets = [], demandes = [] }, par, lot) {
    const now = new Date().toISOString();
    const devis = await lister('devis');
    const tIds = new Set(tickets.filter(idOk)), dIds = new Set(demandes.filter(idOk));
    for (const id of [...tIds]) { const t = await store.get('tickets/' + id); if (t?.demandeId) dIds.add(t.demandeId); }
    for (const id of [...dIds]) { const d = await store.get('demandes/' + id); if (d?.ticketId) tIds.add(d.ticketId); }
    const n = { tickets: [], demandes: [] };
    for (const id of tIds) if (await classerTicket(await store.get('tickets/' + id), par, now, lot)) n.tickets.push(id);
    for (const id of dIds) if (await classerDemande(await store.get('demandes/' + id), par, now, lot, devis)) n.demandes.push(id);
    return n;
  }

  /* annule : chaque élément reprend son état d'avant (sauf s'il a été retouché depuis à la main : on ne rouvre que ce qui est encore classé) */
  async function annuler({ tickets = [], demandes = [] }, par, lot) {
    const now = new Date().toISOString();
    const tIds = new Set(tickets.filter(idOk)), dIds = new Set(demandes.filter(idOk));
    for (const id of [...tIds]) { const t = await store.get('tickets/' + id); if (t?.demandeId) dIds.add(t.demandeId); }
    for (const id of [...dIds]) { const d = await store.get('demandes/' + id); if (d?.ticketId) tIds.add(d.ticketId); }
    const n = { tickets: 0, demandes: 0 };
    for (const id of tIds) {
      const t = await store.get('tickets/' + id);
      if (!t?.teamleader || (lot && t.teamleader.lot !== lot)) continue;
      const { teamleader: tl, ...reste } = t, av = tl.avant || {};
      const rouvre = t.statut === 'cloture';
      await store.set('tickets/' + id, { ...reste, ...(rouvre ? { statut: av.statut || 'nouveau', suspens: !!av.suspens, raison: av.raison || '', nonLu: !!av.nonLu } : {}), updatedAt: now,
        messages: [...(t.messages || []), { id: rid(6), at: now, sens: 'systeme', par, texte: `↺ ${par} a annulé « déjà traité dans Teamleader » : le ticket revient comme avant.` }] });
      n.tickets++;
    }
    for (const id of dIds) {
      const d = await store.get('demandes/' + id);
      if (!d?.teamleader || (lot && d.teamleader.lot !== lot)) continue;
      const { teamleader: tl, classeePar, ...reste } = d;
      for (const cle of tl.corbeille || []) {
        const c = await store.get(cle);
        if (c?.path && c.data && !(await store.get(c.path))) await store.set(c.path, c.data);
        if (c) await store.delete(cle);
      }
      await store.set('demandes/' + id, { ...reste, classee: !!tl.avant?.classee });
      n.demandes++;
    }
    return n;
  }

  const ids = v => (Array.isArray(v) ? v : []).filter(idOk).slice(0, 500);
  const qui = req => req.ctx?.name || 'équipe';

  A.post('/teamleader/classer', sameSite, json, wrap(async (req, res) => {
    const n = await classer({ tickets: ids(req.body?.tickets), demandes: ids(req.body?.demandes) }, qui(req));
    audit(req.ctx, 'déjà traité dans Teamleader', 'tickets', `${n.tickets.length} e-mail(s), ${n.demandes.length} opportunité(s)`);
    res.json({ ok: true, tickets: n.tickets.length, demandes: n.demandes.length });
  }));
  A.post('/teamleader/annuler', sameSite, json, wrap(async (req, res) => {
    const n = await annuler({ tickets: ids(req.body?.tickets), demandes: ids(req.body?.demandes) }, qui(req));
    audit(req.ctx, 'annulation « déjà traité dans Teamleader »', 'tickets', `${n.tickets} e-mail(s), ${n.demandes} opportunité(s)`);
    res.json({ ok: true, ...n });
  }));

  /* ---------- bascule (administrateur) ---------- */
  const avantOk = v => { const d = new Date(String(v || '')); return isNaN(d) ? '' : d.toISOString(); };
  async function selection(avant) {
    const [tk, dm, dv] = await Promise.all([lister('tickets'), lister('demandes'), lister('devis')]);
    return selectionBascule(tk, dm, dv, avant);
  }
  const lots = async () => (await store.list('_bascule')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  A.get('/teamleader/bascule', peut('admin'), wrap(async (req, res) => {
    const avant = avantOk(req.query.avant);
    const s = avant ? await selection(avant) : { tickets: [], demandes: [] };
    res.set('Cache-Control', 'no-store').json({ avant,
      tickets: s.tickets.length, demandes: s.demandes.length,
      exemples: [...s.tickets.map(t => ({ type: 'e-mail', at: t.createdAt, nom: t.clientNom || t.de?.nom || t.de?.email || '', sujet: t.sujet || '', portail: t.portail || '' })),
        ...s.demandes.filter(d => !d.ticketId).map(d => ({ type: 'opportunité', at: d.createdAt, nom: d.contact?.nom || '', sujet: d.ref || '', portail: d.canal || '' }))]
        .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30),
      lots: (await lots()).slice(0, 10) });
  }));
  A.post('/teamleader/bascule', peut('admin'), sameSite, json, wrap(async (req, res) => {
    const avant = avantOk(req.body?.avant);
    if (!avant) return res.status(400).json({ error: 'Date de bascule manquante.' });
    if (avant > new Date(Date.now() + 5 * 60e3).toISOString()) return res.status(400).json({ error: 'La date de bascule ne peut pas être dans le futur.' });
    const s = await selection(avant), lot = 'b_' + rid(8), par = qui(req);
    const n = await classer({ tickets: s.tickets.map(t => t.id), demandes: s.demandes.map(d => d.id) }, par, lot);
    const L = { id: lot, at: new Date().toISOString(), par, avant, tickets: n.tickets, demandes: n.demandes };
    await store.set('_bascule/' + lot, L);
    audit(req.ctx, 'bascule Teamleader : classement', '_bascule/' + lot, `avant ${avant} · ${n.tickets.length} e-mail(s), ${n.demandes.length} opportunité(s)`);
    res.json({ ok: true, lot, tickets: n.tickets.length, demandes: n.demandes.length });
  }));
  A.post('/teamleader/bascule/:lot/annuler', peut('admin'), sameSite, json, wrap(async (req, res) => {
    const L = idOk(req.params.lot) && await store.get('_bascule/' + req.params.lot);
    if (!L) return res.status(404).json({ error: 'Classement introuvable.' });
    if (L.annule) return res.status(409).json({ error: 'Ce classement a déjà été annulé.' });
    const n = await annuler({ tickets: L.tickets || [], demandes: L.demandes || [] }, qui(req), L.id);
    await store.set('_bascule/' + L.id, { ...L, annule: { at: new Date().toISOString(), par: qui(req), ...n } });
    audit(req.ctx, 'bascule Teamleader : classement annulé', '_bascule/' + L.id, `${n.tickets} e-mail(s), ${n.demandes} opportunité(s)`);
    res.json({ ok: true, ...n });
  }));
}

module.exports = { routes, selectionBascule, aTraiter, ticketOuvert, SOURCE_BOITE };
