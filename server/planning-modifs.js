/* Modifications du Planning des prestations (Jean-Luc, 2026-12-14) :
   - depuis le back-office (type / couleur choisi pour un événement) ;
   - par Barbara, sur demande, après le « Oui » de la personne (déplacer, changer l'heure, le titre, le lieu, les notes, le livreur, le type, ajouter, supprimer).
   Fonctions pures, testées dans test/planning-modifs.test.js ; la route est POST /api/admin/planning/maj (server/index.js). */
'use strict';
const CAL = 'Planning des PRESTATIONS';
/* types qu'on peut choisir à la main pour un événement (chacun a sa couleur dans le planning) */
const TYPES = {
  prestation: '🍽 Prestation',
  livraison: '🚚 Livraison',
  retrait: '♻ Récupération de matériel (après la prestation)',
  partenaire: '🛒 Récupération chez un partenaire (restaurateur, pâtissier… avant l’événement)',
  cc: '🛍 Click & Collect',
  materiel: '📦 Matériel seul',
  tache: '✓ Tâche interne',
};
const net = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const heure = h => { const m = /^(\d{1,2})[:h](\d{2})$/.exec(String(h || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? String(m[1]).padStart(2, '0') + ':' + m[2] : ''; };
const estDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(Date.parse(d + 'T12:00:00Z'));
const estPlanning = r => /prestation/i.test(String(r?.calendrier || ''));
const titreDe = r => String(r?.motif || r?.titre || '').split('\n')[0].replace(/^🔔 /, '').replace(/^\d{1,2}:\d{2} · /, '').trim();
const notesDe = r => String(r?.motif || '').split('\n').slice(1).join('\n').trim() || String(r?.description || '').trim();

/* champs acceptés, nettoyés ; undefined = on ne touche pas ; '' = on vide (heure de fin, lieu, notes, livreur) */
function nettoyer(c = {}) {
  const o = {}, err = [];
  if (c.date !== undefined) { if (estDate(c.date)) o.date = c.date; else err.push('date (AAAA-MM-JJ)'); }
  for (const k of ['heure', 'heureFin']) if (c[k] !== undefined) { if (c[k] === '' || c[k] === null) o[k] = ''; else if (heure(c[k])) o[k] = heure(c[k]); else err.push(k === 'heure' ? 'heure de début (HH:MM)' : 'heure de fin (HH:MM)'); }
  if (c.titre !== undefined) { const t = String(c.titre || '').split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 200); if (t) o.titre = t; else err.push('titre'); }
  if (c.notes !== undefined) o.notes = String(c.notes || '').trim().slice(0, 2000);
  if (c.lieu !== undefined) o.lieu = net(c.lieu, 200);
  if (c.livreurNom !== undefined) { o.livreurNom = net(c.livreurNom, 80); o.livreurTel = net(c.livreurTel, 30); if (o.livreurNom && !o.livreurTel) err.push('téléphone du livreur'); }
  if (c.type !== undefined) { if (c.type === '' || TYPES[c.type]) o.type = c.type || ''; else err.push('type'); }
  return { champs: o, erreurs: err };
}
/* nouvel état d'une ligne importée / ajoutée (collection rdv), au même format que le formulaire « Modifier » de l'agenda */
function appliquer(r, c) {
  const titre = c.titre ?? titreDe(r), notes = c.notes ?? notesDe(r);
  const date = c.date ?? r.date, h = c.heure !== undefined ? c.heure : (r.heure || ''), hf = c.heureFin !== undefined ? c.heureFin : (r.heureFin || ''), lieu = c.lieu !== undefined ? c.lieu : (r.lieu || '');
  const bouge = date !== r.date || h !== (r.heure || '');
  return { ...r, date, heure: h, heureFin: hf, lieu, titre: (h ? h + ' · ' : '') + titre, motif: [titre, notes].filter(Boolean).join('\n'), description: notes, detail: [notes, lieu ? '📍 ' + lieu : ''].filter(Boolean).join('\n'), ...(bouge ? { rappels: {} } : {}) };
}
function nouveau(c, par) {
  return appliquer({ date: c.date, calendrier: CAL, commerciaux: [], participants: [], statut: 'rdv', source: 'Barbara', par: par || '', createdAt: new Date().toISOString() }, c);
}
/* ce qui change, pour la carte « avant → après » de Barbara ; x = ligne telle que /actions/agenda la donne */
function changements(x, c) {
  const L = [], add = (label, avant, apres) => { if (String(avant || '') !== String(apres || '')) L.push({ label, avant: avant || '', apres: apres || '(vide)' }); };
  const jour = d => d ? d.split('-').reverse().join('/') : '';
  if (c.date !== undefined) add('Jour', jour(x?.date), jour(c.date));
  if (c.heure !== undefined) add('Début', x?.heure, c.heure);
  if (c.heureFin !== undefined) add('Fin', x?.heureFin, c.heureFin);
  if (c.titre !== undefined) add('Titre', x ? titreDe(x) : '', c.titre);
  if (c.lieu !== undefined) add('Adresse', x?.lieu, c.lieu);
  if (c.notes !== undefined) add('Notes', x ? notesDe(x) : '', c.notes);
  if (c.livreurNom !== undefined) add('Livreur', x?.livreur?.nom ? x.livreur.nom + (x.livreur.tel ? ' · ' + x.livreur.tel : '') : '', c.livreurNom ? c.livreurNom + ' · ' + c.livreurTel : '');
  if (c.type !== undefined) add('Type (couleur)', x?.genreChoisi ? TYPES[x.genreChoisi] : '', c.type ? TYPES[c.type] : 'selon le titre');
  return L;
}
module.exports = { CAL, TYPES, nettoyer, appliquer, nouveau, changements, estPlanning, titreDe, notesDe };
