'use strict';
/* Devis signés dans le Planning des prestations (Jean-Luc, 2026-12-14) : « dès la signature et la validation d'un devis,
   voir la prestation sur le planning, même si c'est à 3 mois, 6 mois, 1 semaine, 15 jours ».
   Même règle que l'écran Bon de commande : devis accepté (signé en ligne ou accord du commercial), facturé, ou demande
   en accord / réservée / terminée ; jamais un devis refusé ou annulé (il disparaît du planning tout seul).
   Heures : celles du bon de commande (début / fin du service, sinon livraison), sinon l'horaire de la demande. */
const heure = v => { const m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i.exec(String(v || '')); if (!m || +m[1] > 23) return ''; return `${String(+m[1]).padStart(2, '0')}:${m[2] || '00'}`; };
const s = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
function prestationsSignees({ devis, bons, demandes, factures, estPlateaux = () => false }) {
  const bonDe = new Map((bons || []).map(b => [b.id, b.data || {}])), demDe = new Map((demandes || []).map(x => [x.data?.id || x.id, x.data || {}]));
  const facDe = new Set((factures || []).map(x => x.data).filter(f => f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir).map(f => f.devisId));
  const out = [];
  for (const x of devis || []) {
    const d = { ...(x.data || {}), id: x.data?.id || x.id };
    if (['refuse', 'annule'].includes(d.statut)) continue;
    const dem = demDe.get(d.demandeId) || {};
    if (dem.statut === 'refuse' || dem.statut === 'annule') continue;
    if (!(d.statut === 'accepte' || facDe.has(d.id) || ['accord', 'reserve', 'termine'].includes(dem.statut))) continue;
    const b = bonDe.get(d.id) || {}, e = d.evenement || {}, be = b.evenement || {}, h = b.horaires || {};
    const date = /^\d{4}-\d\d-\d\d$/.test(be.date || '') ? be.date : /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : /^\d{4}-\d\d-\d\d$/.test(dem.evenement?.date || '') ? dem.evenement.date : '';
    if (!date) continue;
    const plat = !!estPlateaux(d);
    const debut = heure(h.debut) || heure(h.livraison) || heure(e.horaire) || heure(dem.evenement?.horaire), fin = heure(h.debut) ? heure(h.fin) : '';
    const client = s(b.client?.nom || d.clientNom || dem.contact?.nom || 'Client', 80);
    const invites = be.invites || e.invites || dem.evenement?.invites || '';
    const quoi = [s(e.type || dem.evenement?.type, 60), invites ? invites + ' pers.' : ''].filter(Boolean).join(' · ');
    const lieu = s([be.lieu || e.lieu, [be.cp || e.cp, be.ville || e.ville || dem.evenement?.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '));
    const equipe = [...new Set(['regisseurs', 'livreurs', 'personnel'].flatMap(k => (b[k] || []).map(p => s(p?.nom, 80)).filter(Boolean)))];
    /* titre au format Teamleader (« CODE //CLIENT// détail ») : le planning sait le lire (genre, client en gras) */
    const code = `${plat ? 'LIV ' : ''}✅ DEVIS SIGNÉ ${s(d.numero, 30)}`.trim();
    const motif = `${code} //${client}// ${quoi}`.trim();
    out.push({ id: 'devis-' + d.id, type: 'devisSigne', devisId: d.id, calendrier: 'Planning des PRESTATIONS', date, heure: debut, heureFin: fin,
      titre: (debut ? debut + ' · ' : '') + motif, motif, detail: [quoi, lieu ? '📍 ' + lieu : ''].filter(Boolean).join('\n'), lieu, participants: equipe, typeImport: plat ? 'Livraison' : 'Rendez-vous',
      statut: 'signe', commerciaux: [], personnelBon: [['regisseurs', 'Régisseur'], ['personnel', 'Personnel'], ['livreurs', 'Livreur']].flatMap(([k, r]) => (b[k] || []).filter(p => p?.nom).map(p => ({ role: r, nom: s(p.nom, 80), tel: s(p.tel, 30) }))), lien: '#/devis/' + d.id, ...((b.livreurs || [])[0]?.nom ? { livreurBon: { nom: s(b.livreurs[0].nom, 80), tel: s(b.livreurs[0].tel, 30) } } : {}) });
  }
  return out;
}
module.exports = { prestationsSignees, heure };
