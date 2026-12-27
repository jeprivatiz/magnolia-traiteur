'use strict';
/*
 * Clôturer ou annuler une opportunité (Jean-Luc, 2026-12-23) :
 *  - « Clôturer » : l'affaire est finie, MÊME s'il manque un règlement. La fiche passe en « Terminé » (champ `cloture`) et quitte
 *    « En cours » ; plus d'alerte rouge de paiement. Une facture non réglée reste dans Factures : clôturer n'efface pas une dette.
 *  - « Annuler » : la prestation n'aura pas lieu, même après un règlement. La fiche passe au statut `refuse` avec le champ `annulee`
 *    (motif, reçu, remboursé, gardé, avoirs) et ses devis en `refuse` : planning, bons de commande, stock, relances, chiffre d'affaires
 *    signé et demandes d'avis ignorent déjà tout ce qui est refusé.
 *  - remboursement : seulement NOTÉ (`remboursements` sur la facture), aucun argent n'est rendu ici (banque ou Stripe à faire à part).
 *  - une facture émise ne se supprime pas : si tout est remboursé (ou si rien n'a été reçu), un avoir l'annule. Si Magnolia garde une
 *    partie de l'argent, pas d'avoir total : la facture est marquée `annulation` et ne réclame plus rien.
 *  - « Rouvrir » remet la fiche, ses devis et ses factures comme avant ; un avoir déjà créé reste (il est définitif).
 */
const FAC = require('./factures');
const { totaux } = require('./devis');

const MOTIFS = ['Événement annulé par le client', 'Événement reporté', 'Le client a changé d’avis', 'Problème de paiement', 'Annulé par Magnolia', 'Commande en double ou erreur'];
const euros = c => (Math.round(c || 0) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const actives = (factures, devisIds) => factures.filter(f => f && devisIds.has(f.devisId) && f.type !== 'avoir' && !f.annuleeParAvoir);

/* où en est l'argent d'une opportunité : reçu (remboursements déduits), reste dû, factures encore valables */
function argent(devis, factures) {
  const fs = actives(factures, new Set(devis.map(v => v.id)));
  const recuCents = fs.reduce((t, f) => t + FAC.etat(f).regleCents, 0);
  const signe = devis.find(v => v.statut === 'accepte');
  let resteCents = fs.reduce((t, f) => t + FAC.etat(f).resteCents, 0);
  if (!fs.length && signe && !signe.regle && !signe.commandeDirecte?.payeLe) resteCents = totaux(signe).ttcCents;
  return { fs, recuCents, resteCents, signe: signe || null };
}

/* répartit un remboursement sur les factures réglées, la plus récente d'abord */
function repartir(fs, montantCents) {
  const out = []; let reste = montantCents;
  for (const f of [...fs].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))) {
    const m = Math.min(reste, FAC.etat(f).regleCents);
    if (m > 0) { out.push({ f, montantCents: m }); reste -= m; }
  }
  return out;
}

function routes(A, { store, sameSite, json, wrap, audit, voitDoc, priseDe, creerAvoir, rid }) {
  const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const tous = async coll => (await store.list(coll)).map(x => x.data && { ...x.data, id: x.data.id || x.id }).filter(Boolean);
  async function charger(req, res) {
    const d = await store.get('demandes/' + req.params.id);
    if (!d || !(await voitDoc(req, 'demandes', req.params.id))) { res.status(404).json({ error: 'Opportunité introuvable.' }); return null; }
    if (d.type === 'contact') { res.status(400).json({ error: 'Ce message n’est pas une opportunité.' }); return null; }
    const devis = (await tous('devis')).filter(v => v.demandeId === req.params.id);
    return { d: { ...d, id: req.params.id }, devis, ...argent(devis, await tous('factures')) };
  }
  async function noterClient(d, texte, par, at) {
    const c = d.clientId && await store.get('clients/' + d.clientId);
    if (c) await store.set('clients/' + d.clientId, { ...c, journal: [...(c.journal || []), { id: rid(6), at, type: 'note', texte, par }] });
  }
  /* les factures non annulées par avoir redeviennent normales */
  async function rouvrirFactures(demandeId) {
    const ids = new Set((await tous('devis')).filter(v => v.demandeId === demandeId).map(v => v.id));
    for (const f of await tous('factures')) if (f.annulation && ids.has(f.devisId)) { const { annulation, ...x } = f; await store.set('factures/' + f.id, FAC.resume(x)); }
  }

  /* tout ce que la fenêtre montre avant de valider */
  A.get('/actions/fin-opportunite/:id', wrap(async (req, res) => {
    const x = await charger(req, res); if (!x) return;
    const accord = !!x.signe || ['accord', 'reserve', 'termine'].includes(x.d.statut);
    res.set('Cache-Control', 'no-store').json({ statut: x.d.statut, accord, recuCents: x.recuCents, resteCents: x.resteCents, devisNumero: x.signe?.numero || '',
      factures: x.fs.map(f => { const e = FAC.etat(f); return { id: f.id, numero: f.numero, regleCents: e.regleCents, resteCents: e.resteCents }; }),
      annulee: x.d.annulee || null, peutAvoir: !!req.ctx.droits?.factures, motifs: MOTIFS, moyens: FAC.MOYENS });
  }));

  A.post('/actions/cloturer-opportunite/:id', sameSite, json, wrap(async (req, res) => {
    const x = await charger(req, res); if (!x) return;
    const { d } = x, par = req.ctx.name || req.ctx.email || '', at = new Date().toISOString();
    if (d.statut === 'refuse') return res.status(400).json({ error: 'Cette opportunité est déjà refusée ou annulée.' });
    if (d.cloture) return res.status(400).json({ error: 'Cette opportunité est déjà clôturée.' });
    const note = s(req.body?.note, 300);
    const cloture = { at, par, note, ancien: d.statut || 'demande', recuCents: x.recuCents, resteCents: x.resteCents, factures: x.fs.filter(f => FAC.etat(f).resteCents > 0).map(f => f.numero) };
    await store.set('demandes/' + d.id, priseDe({ ...d, statut: 'termine', cloture, historique: [...(d.historique || []), { at, statut: 'termine', par }] }, par, 'clôture'));
    await noterClient(d, `✓ Opportunité ${d.ref || ''} clôturée${x.resteCents ? ` sans le règlement complet (reste ${euros(x.resteCents)})` : ''}.${note ? ' ' + note : ''}`, par, at);
    audit(req.ctx, 'opportunité clôturée', 'demandes/' + d.id, `${d.ref || ''}${x.resteCents ? ' · reste ' + euros(x.resteCents) : ''}`);
    res.json({ ok: true, resteCents: x.resteCents });
  }));

  /* une fiche déjà annulée peut revenir ici pour noter un remboursement fait plus tard */
  A.post('/actions/annuler-opportunite/:id', sameSite, json, wrap(async (req, res) => {
    const x = await charger(req, res); if (!x) return;
    const { d } = x, b = req.body || {}, par = req.ctx.name || req.ctx.email || '', at = new Date().toISOString(), deja = d.annulee || null;
    if (d.statut === 'refuse' && !deja) return res.status(400).json({ error: 'Cette opportunité est déjà classée en refusé.' });
    const motif = deja ? deja.motif : s(b.motif, 120);
    if (!motif) return res.status(400).json({ error: 'Choisissez la raison de l’annulation.' });
    let r = null;
    if (b.rembourse) {
      try { r = FAC.nouveauReglement({ montantCents: b.montantCents, date: b.date, moyen: b.moyen, note: b.note }, par, rid); } catch { return res.status(400).json({ error: 'Indiquez le montant remboursé.' }); }
      if (x.fs.length && r.montantCents > x.recuCents) return res.status(400).json({ error: x.recuCents ? `Le client a réglé ${euros(x.recuCents)} : le remboursement ne peut pas être plus élevé.` : 'Aucun règlement n’est noté sur la facture : notez-le d’abord dans Factures.' });
    } else if (deja) return res.status(400).json({ error: 'Indiquez le montant remboursé.' });

    /* 1. remboursement noté sur les factures */
    let fs = x.fs;
    if (r) for (const p of repartir(fs, r.montantCents)) {
      /* ancienne facture « payée » sans détail : le règlement est écrit pour que le compte tombe juste */
      const base = (p.f.reglements || []).length ? p.f : { ...p.f, reglements: [{ id: 'r_' + rid(6), montantCents: FAC.etat(p.f).regleCents, date: String(p.f.payeeLe || p.f.date || at).slice(0, 10), moyen: p.f.moyen || 'Autre', note: '', par: '', at: p.f.payeeLe || at }] };
      const n = FAC.resume({ ...base, remboursements: [...(base.remboursements || []), { ...r, id: 'rb_' + rid(6), montantCents: p.montantCents }] });
      await store.set('factures/' + n.id, n);
      fs = fs.map(f => f.id === n.id ? n : f);
    }
    const garde = fs.reduce((t, f) => t + FAC.etat(f).regleCents, 0);
    /* 2. avoir si plus rien n'est gardé ; sinon la facture reste, mais ne réclame plus rien */
    const avoirs = [], sansAvoir = [], faire = b.avoir !== false && garde === 0 && !!req.ctx.droits?.factures;
    for (const f of fs) {
      const n = FAC.resume({ ...f, annulation: f.annulation || { at, par, motif } });
      await store.set('factures/' + f.id, n);
      if (faire) { const a = await creerAvoir(n, motif, req.ctx); avoirs.push({ id: a.id, numero: a.numero, factureNumero: f.numero }); } else sansAvoir.push(f.numero);
    }
    /* 3. devis : ils quittent le planning, les bons de commande, le stock et le chiffre signé */
    for (const v of x.devis) if (['accepte', 'envoye'].includes(v.statut)) await store.set('devis/' + v.id, { ...v, statut: 'refuse', annulation: { at, par, motif, ancien: v.statut } });
    /* 4. fiche */
    const annulee = { ...(deja || { at, par, motif, ancien: d.statut || 'demande', recuCents: x.recuCents, rembourseCents: 0, ...(d.cloture ? { cloture: d.cloture } : {}) }), gardeCents: garde, sansAvoir, factures: fs.length ? fs.map(f => ({ id: f.id, numero: f.numero })) : deja?.factures || [], avoirs: [...(deja?.avoirs || []), ...avoirs] };
    if (r) { annulee.rembourseCents += r.montantCents; annulee.remboursements = [...(deja?.remboursements || []), { montantCents: r.montantCents, date: r.date, moyen: r.moyen, note: r.note, par, at }]; }
    const { cloture: _c, ...reste } = d;
    await store.set('demandes/' + d.id, priseDe({ ...reste, statut: 'refuse', motifRefus: motif, motifRefusClient: false, annulee, historique: deja ? d.historique : [...(d.historique || []), { at, statut: 'refuse', annule: true, par, motif }] }, par, 'annulation'));
    const txt = [r ? `remboursement noté : ${euros(r.montantCents)} (${r.moyen})` : '', avoirs.length ? `avoir ${avoirs.map(a => a.numero).join(', ')}` : ''].filter(Boolean).join(' · ');
    await noterClient(d, `✕ Opportunité ${d.ref || ''} ${deja ? 'annulée, suite' : 'annulée : ' + motif}${txt ? ' · ' + txt : ''}.`, par, at);
    audit(req.ctx, deja ? 'remboursement noté' : 'opportunité annulée', 'demandes/' + d.id, [d.ref, motif, txt].filter(Boolean).join(' · '));
    res.json({ ok: true, avoirs, sansAvoir, gardeCents: garde, rembourseCents: annulee.rembourseCents });
  }));

  A.post('/actions/rouvrir-opportunite/:id', sameSite, json, wrap(async (req, res) => {
    const x = await charger(req, res); if (!x) return;
    const { d } = x, m = d.annulee || d.cloture, par = req.ctx.name || req.ctx.email || '', at = new Date().toISOString();
    if (!m) return res.status(400).json({ error: 'Cette opportunité n’est ni clôturée ni annulée.' });
    const { annulee, cloture, ...reste } = d, statut = m.ancien || 'demande';
    if (annulee) {
      for (const v of x.devis) if (v.statut === 'refuse' && v.annulation?.ancien) { const { annulation, ...w } = v; await store.set('devis/' + v.id, { ...w, statut: annulation.ancien }); }
      await rouvrirFactures(d.id);
    }
    await store.set('demandes/' + d.id, { ...reste, statut, ...(annulee ? { motifRefus: '', reactiveeLe: at, ...(annulee.cloture ? { cloture: annulee.cloture } : {}) } : {}), historique: [...(d.historique || []), { at, statut, reouverture: true, par }] });
    await noterClient(d, `↺ Opportunité ${d.ref || ''} rouverte (elle était ${annulee ? 'annulée' : 'clôturée'}).`, par, at);
    audit(req.ctx, 'opportunité rouverte', 'demandes/' + d.id, d.ref || '');
    res.json({ ok: true, statut, avoirs: annulee?.avoirs || [] });
  }));
  return { rouvrirFactures };
}

module.exports = { routes, argent, repartir, MOTIFS };
