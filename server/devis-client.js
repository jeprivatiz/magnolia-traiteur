'use strict';
/* Tous les devis (et bons de commande) du même client au même endroit (Stéphanie et Jean-Luc, 2026-12-30).
   Même client = même fiche, même e-mail ou même téléphone : un client passé par 1001 Salles ET ABC Salles a deux fiches.
   Jamais le nom seul (homonymes). Nos propres coordonnées, et un numéro ou une adresse partagés par beaucoup de noms
   différents (numéro passe-partout), ne relient personne. */
const { norm } = require('./util');

const MAX_NOMS = 4;
const mails = v => String(v || '').toLowerCase().match(/[^\s@<>·;,/]+@[^\s@<>·;,/]+\.[^\s@<>·;,/]+/g) || [];
const tels = v => String(v || '').split(/[·;,/|]/).map(t => t.replace(/\D/g, '')).filter(t => t.length >= 9).map(t => t.slice(-9)).filter(t => !/^(\d)\1+$/.test(t.slice(1)));
const cleNom = n => norm(String(n || '')).split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');

/* devis, clients (Map id → fiche), demandes (Map id → demande), nous = textes contenant nos e-mails et téléphones
   → Map id du devis → identifiant du groupe (les devis d'un même client ont le même) */
function grouper({ devis, clients, demandes, nous = [] }) {
  const exclus = new Set(nous.flatMap(x => [...mails(x).map(m => 'm:' + m), ...tels(x).map(t => 't:' + t)]));
  const cles = new Map(), noms = new Map();
  for (const d of devis) {
    const c = clients.get(d.clientId) || {}, ct = demandes.get(d.demandeId)?.contact || {}, v = d.client || {};
    const k = [...[c.email, ct.email, v.email].flatMap(mails).map(m => 'm:' + m), ...[c.tel, c.telE164, c.telAutre, ct.tel, v.tel].flatMap(tels).map(t => 't:' + t)].filter(x => !exclus.has(x));
    const L = [...new Set(k)], nom = cleNom(c.nom || ct.nom || d.clientNom);
    for (const x of L) { if (!noms.has(x)) noms.set(x, new Set()); if (nom) noms.get(x).add(nom); }
    cles.set(d.id, [...(d.clientId ? ['c:' + d.clientId] : []), ...L]);
  }
  const parent = new Map();
  const racine = x => { while (parent.has(x) && parent.get(x) !== x) x = parent.get(x); return x; };
  const unir = (a, b) => { a = racine(a); b = racine(b); if (a !== b) parent.set(b, a); };
  for (const [id, L] of cles) for (const x of L) if (x.startsWith('c:') || noms.get(x).size <= MAX_NOMS) unir('d:' + id, x);
  return new Map(devis.map(d => [d.id, racine('d:' + d.id)]));
}

function routes(A, { store, wrap, visibles, clientsMap, totaux, lieuSeulDe }) {
  const tous = async c => (await store.list(c)).map(x => ({ ...x.data, id: x.data?.id || x.id }));
  async function charger(req) {
    const [V, dem, clients, users, R, vis] = await Promise.all([tous('devis'), tous('demandes'), clientsMap(), tous('_users'), store.get('site/reglages'), visibles(req)]);
    const nous = [R?.telephone, R?.email, ...(R?.alertes?.personnes || []).flatMap(p => [p?.email, p?.tel]), ...users.flatMap(u => [u.email, u.portable])];
    /* « seulement ses opportunités » : les devis des autres commerciaux n'apparaissent pas, même comptés */
    const L = V.filter(d => !vis || vis.devis.has(d.id));
    return { L, groupes: grouper({ devis: L, clients, demandes: new Map(dem.map(d => [d.id, d])), nous }) };
  }
  /* pour les listes : { idDevis: nombre de devis du même client }, seulement à partir de 2 */
  A.get('/actions/devis-memes-clients', wrap(async (req, res) => {
    const { L, groupes } = await charger(req), n = new Map(), out = {};
    for (const g of groupes.values()) n.set(g, (n.get(g) || 0) + 1);
    for (const d of L) { const x = n.get(groupes.get(d.id)); if (x > 1) out[d.id] = x; }
    res.set('Cache-Control', 'no-store').json(out);
  }));
  /* devis du même client que celui-ci, le plus récent d'abord, avec l'état de leur bon de commande */
  A.get('/actions/devis-du-client/:id', wrap(async (req, res) => {
    const { L, groupes } = await charger(req), id = req.params.id, moi = L.find(d => d.id === id);
    if (!moi) return res.status(404).json({ error: 'Devis introuvable.' });
    const [bons, retires, fac, seul] = await Promise.all([store.list('prepas'), store.list('prepasRetires'), store.list('factures'), lieuSeulDe()]);
    const bonDe = new Map(bons.map(b => [b.id, b.data])), ret = new Set(retires.map(x => x.id));
    const factures = new Set(fac.map(x => x.data).filter(f => f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir).map(f => f.devisId));
    const bon = d => { const b = bonDe.get(d.id); return b ? 'fait' : (d.statut === 'accepte' || factures.has(d.id)) && !ret.has(d.id) && !seul(d) ? 'afaire' : ''; };
    const devis = L.filter(d => groupes.get(d.id) === groupes.get(id)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || String(b.numero).localeCompare(String(a.numero)))
      .map(d => ({ id: d.id, numero: d.numero || '', titre: d.titre || '', client: d.clientNom || '', createdAt: d.createdAt || '', type: d.evenement?.type || '', date: d.evenement?.date || '', invites: d.evenement?.invites || '', lieu: d.evenement?.lieu || '', statut: d.statut, ttcCents: totaux(d).ttcCents, bon: bon(d) }));
    res.set('Cache-Control', 'no-store').json({ id, client: moi.clientNom || '', devis });
  }));
}
module.exports = { grouper, routes };
