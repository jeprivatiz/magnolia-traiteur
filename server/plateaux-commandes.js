'use strict';
/*
 * Commandes de plateaux repas (Jean-Luc, 2026-12-01) — Back-office › CRM › Plateaux repas.
 * Dès qu'une commande de plateaux repas est validée (devis signé en ligne, ou accord / acompte enregistré par l'équipe),
 * les personnes choisies reçoivent le détail par SMS et/ou e-mail pour lancer achats, préparation et livraison.
 * Chaque personne reçoit ce qui la concerne :
 *   - « tout »      : tout le détail (client, adresse, plateaux, choix, boissons) ;
 *   - « cuisine »   : achats et préparation (plateaux, choix, boissons, jour et heure), sans les coordonnées du client ;
 *   - « livraison » : jour, heure, adresse, accès, contact et nombre de plateaux.
 * Une personne peut ne suivre que certains plateaux (ex. la cuisinière antillaise : « Soleil des îles »).
 * Option « récap de la veille » : à 14 h 15 (après l'heure limite de commande), tout ce qu'il faut pour le lendemain.
 * Données : réglages `plateauxAlertes/reglages`, une fiche par commande `plateauxCommandes/<devisId>` (lien sans connexion,
 * envois), récap envoyés `plateauxRecap/<date>`. Jamais de prix dans les messages.
 */
const { esc, euros, nomPropre, rid, dateFr, titreTexte } = require('./util');
const { estLivraison, totaux } = require('./devis');
const LC = require('./livraison-client');
const { versGsm } = require('./diffusion');
const PR = require('./plateaux-repas');

const CONTENUS = [
  ['tout', 'Tout le détail de la commande'],
  ['cuisine', 'Achats et préparation (sans les coordonnées du client)'],
  ['livraison', 'Livraison (jour, heure, adresse, contact)'],
];
const HORAIRE_DEFAUT = 'entre 9 h 30 et 12 h 30';
const RECAP_HEURE = '14:15';

const s = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const estPlateau = p => !!p && p.slug !== PR.SAC_SLUG && (p.rubrique === PR.SLUG || (p.autresRubriques || []).includes(PR.SLUG));
const nomPlateau = t => titreTexte(String(t || '').replace(/\*\*/g, '')).replace(/^Plateau repas\s*·\s*/i, '').replace(/\s*\((?:\d+ )?(?:pièces?|portions?)[^)]*\)\s*$/i, '').trim();
const titreGroupe = g => { const t = String(g?.titre || g?.singulier || '').replace(/^(Votre|Vos|Votre choix de)\s+/i, '').replace(/\s+au choix$/i, '').trim(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const etiquette = l => String(l || '').replace(/\s*\((?:canette|bouteille)[^)]*\)/i, '').replace(/^Eau (pétillante )?/i, '').trim();

/* ---------- réglages ---------- */
function nettoyerReglages(b = {}, plateaux = []) {
  const slugs = new Set(plateaux.map(p => p.slug));
  const personnes = (Array.isArray(b.personnes) ? b.personnes : []).slice(0, 30).map(p => {
    const canaux = ['sms', 'email'].filter(c => (Array.isArray(p?.canaux) ? p.canaux : []).includes(c));
    return {
      id: s(p?.id, 20) || 'p' + rid(6), nom: nomPropre(s(p?.nom, 80)), tel: s(p?.tel, 30), email: s(p?.email, 160).toLowerCase(),
      canaux: canaux.length ? canaux : ['sms'], contenu: CONTENUS.some(([k]) => k === p?.contenu) ? p.contenu : 'tout',
      plateaux: [...new Set((Array.isArray(p?.plateaux) ? p.plateaux : []).map(x => s(x, 120)).filter(x => !slugs.size || slugs.has(x)))],
      recap: !!p?.recap, actif: p?.actif !== false,
    };
  }).filter(p => p.nom || p.tel || p.email);
  return { actif: b.actif !== false, personnes };
}

/* ---------- la commande, lue dans le devis (et les choix précis dans la demande du site) ---------- */
function choixDe(ligneDem, p) {
  const out = [];
  for (const g of p?.groupes || []) {
    const ids = ligneDem?.choix?.[g.id] || [];
    const items = [];
    for (const raw of ids) {
      const [id, n] = String(raw).split(':');
      const o = (g.options || []).find(x => x.id === id);
      if (o) items.push({ label: o.label, n: n ? Math.max(1, +n | 0) : 0 });
    }
    if (items.length) out.push({ titre: titreGroupe(g), items });
  }
  return out;
}

function commandeDepuis({ devis, demande = null, client = null, bySlug = new Map(), entreprise = null }) {
  const e = devis.evenement || {}, a = client ? LC.adresseLivraison(client) : {}, liv = client?.livraison || {};
  const memeVille = !e.cp || !a.cp || a.cp === e.cp;
  const libres = [...(demande?.lignes || [])];
  const plateaux = [], autres = [];
  let dernier = null;
  for (const l of devis.lignes || []) {
    if (l.type === 'titre' || estLivraison(l) || l.personnel || l.promo || (l.puCents || 0) < 0) continue;
    const p = bySlug.get(l.produit);
    const qte = Math.round((Number(l.qte) || 0) * 100) / 100;
    if (l.supplement && dernier) { if (!dernier.choix.length) dernier.extras.push({ nom: String(l.designation || '').replace(/\*\*/g, ''), qte }); continue; }
    if (estPlateau(p)) {
      const i = libres.findIndex(x => x.slug === l.produit && Number(x.qte) === Number(l.qte));
      const ld = i >= 0 ? libres.splice(i, 1)[0] : null;
      dernier = { slug: p.slug, nom: nomPlateau(p.titre || l.designation), qte, choix: ld ? choixDe(ld, p) : [], detail: ld ? '' : s(l.detail, 400), note: s(ld?.note, 300), extras: [] };
      plateaux.push(dernier);
    } else {
      dernier = null;
      autres.push({ slug: l.produit || '', nom: titreTexte(String(l.designation || '').replace(/\*\*/g, '')), qte, unite: l.unite || '' });
    }
  }
  const adresse = { adresse: s(e.adresse || (memeVille ? a.adresse : '') || '', 200), cp: s(e.cp || a.cp || demande?.evenement?.cp || '', 5), ville: s(e.ville || a.ville || demande?.evenement?.ville || '', 80) };
  return {
    devisId: devis.id, numero: devis.numero || '', statut: devis.statut, signeLe: devis.signature?.at || devis.accordManuel?.at || '',
    client: { nom: nomPropre(client?.nom || devis.clientNom || demande?.contact?.nom || ''), societe: s(entreprise?.nom || client?.societe || demande?.contact?.societe || '', 120), tel: s(client?.tel || demande?.contact?.tel || '', 40), email: s(client?.email || demande?.contact?.email || '', 160) },
    date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : (demande?.evenement?.date || ''),
    horaire: s(e.horaire || demande?.evenement?.horaire || a.horaire || '', 60),
    adresse, acces: s(e.livreurs || LC.infosLivreurs(liv), 400), contactSurPlace: s([liv.contact, liv.contactTel].filter(Boolean).join(' · '), 160),
    message: s(demande?.message, 600),
    plateaux, autres, nbPlateaux: plateaux.reduce((t, x) => t + x.qte, 0), ttcCents: totaux(devis).ttcCents,
    paiement: devis.commandeDirecte?.paiement || (devis.paiementDemande?.especesCents ? 'especes' : ''), especesCents: devis.paiementDemande?.especesCents || (devis.commandeDirecte?.paiement === 'especes' ? totaux(devis).ttcCents : 0),
  };
}
const estCommandePlateaux = (devis, bySlug) => (devis?.lignes || []).some(l => estPlateau(bySlug.get(l.produit)));

/* ce que voit une personne : ses plateaux seulement si elle en a choisi */
function pourPersonne(cmd, pers = {}) {
  const f = pers.plateaux || [];
  if (!f.length) return cmd;
  const plateaux = cmd.plateaux.filter(x => f.includes(x.slug));
  return { ...cmd, plateaux, autres: [], nbPlateaux: plateaux.reduce((t, x) => t + x.qte, 0), filtre: true };
}

/* ---------- textes ---------- */
const nb = n => String(n).replace('.', ',');
const jourCourt = d => dateFr(d, { weekday: 'short', day: 'numeric', month: 'short' });
const jourLong = d => dateFr(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const horaireDe = cmd => cmd.horaire || HORAIRE_DEFAUT;
const adresseTexte = a => [a.adresse, [a.cp, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const choixTexte = x => [...x.choix.map(g => g.items.map(i => (i.n ? i.n + ' x ' : '') + etiquette(i.label)).join(', ')), x.detail, x.note ? 'Note : ' + x.note : ''].filter(Boolean).join(' ; ');
const ligneAutre = x => `${nb(x.qte)} ${x.unite && !/forfait/i.test(x.unite) ? x.unite + ' ' : 'x '}${x.nom}`.replace(/\s+/g, ' ');

function smsTexte(cmd, contenu = 'tout', lien = '', { court = false } = {}) {
  const L = [];
  const ent = `Magnolia - Plateaux repas${cmd.numero ? ' (' + cmd.numero + ')' : ''}${cmd.essai ? ' - ESSAI' : ''}`;
  L.push(ent);
  L.push(`Livraison ${cmd.date ? jourCourt(cmd.date) : 'date a fixer'}, ${horaireDe(cmd)}`);
  const qui = [cmd.client.nom, cmd.client.societe].filter(Boolean).join(' - ');
  if (contenu === 'cuisine') { if (cmd.client.societe || cmd.client.nom) L.push('Client : ' + (cmd.client.societe || cmd.client.nom)); }
  else {
    L.push([qui, cmd.client.tel].filter(Boolean).join(' - '));
    const ad = adresseTexte(cmd.adresse); if (ad) L.push(ad);
    if (contenu === 'livraison' && cmd.acces && !court) L.push('Acces : ' + cmd.acces);
  }
  if (contenu === 'livraison') L.push(`${nb(cmd.nbPlateaux)} plateaux : ` + cmd.plateaux.map(x => `${nb(x.qte)} ${x.nom}`).join(', '));
  else {
    for (const x of cmd.plateaux) { const c = court ? '' : choixTexte(x); L.push(`- ${nb(x.qte)} x ${x.nom}${c ? ' (' + c + ')' : ''}`); }
    L.push(`Total : ${nb(cmd.nbPlateaux)} plateau${cmd.nbPlateaux > 1 ? 'x' : ''}`);
  }
  if (cmd.autres.length) L.push('+ ' + cmd.autres.map(ligneAutre).join(', '));
  if (cmd.especesCents && contenu !== 'cuisine') L.push(`A ENCAISSER EN ESPECES : ${euros(cmd.especesCents)}`);
  if (lien) L.push('Detail : ' + lien);
  return versGsm(L.filter(Boolean).join('\n'));
}
/* SMS : 4 parties au plus (612 caractères) ; trop long → sans le détail des choix, qui reste sur le lien */
function sms(cmd, contenu, lien) {
  const t = smsTexte(cmd, contenu, lien);
  if (t.length <= 600) return t;
  /* sinon : libellés des choix raccourcis, puis sans les choix */
  const abr = { ...cmd, plateaux: cmd.plateaux.map(x => ({ ...x, choix: x.choix.map(g => ({ ...g, items: g.items.map(i => ({ ...i, label: etiquette(i.label).replace(/\s+(et|avec|à la|au|aux)\s.*$/i, '').slice(0, 22).trim() })) })) })) };
  const t2 = smsTexte(abr, contenu, lien);
  return t2.length <= 600 ? t2 : smsTexte(cmd, contenu, lien, { court: true });
}
const sujet = (cmd, contenu) => `${cmd.essai ? '[ESSAI] ' : ''}${contenu === 'livraison' ? 'Livraison' : 'Commande'} plateaux repas · ${nb(cmd.nbPlateaux)} plateau${cmd.nbPlateaux > 1 ? 'x' : ''} · ${cmd.date ? jourLong(cmd.date) : 'date à fixer'}`;

/* bloc commun e-mail / page */
function corpsHtml(cmd, contenu = 'tout') {
  const coord = contenu !== 'cuisine';
  const lignes = cmd.plateaux.map(x => `<tr><td style="padding:8px 10px;border-bottom:1px solid #eadfca;font-size:20px;font-weight:700;color:#1d3b2f;white-space:nowrap;vertical-align:top">${nb(x.qte)} ×</td><td style="padding:8px 10px;border-bottom:1px solid #eadfca"><b style="font-size:16px">${esc(x.nom)}</b>${contenu === 'livraison' ? '' : x.choix.map(g => `<div style="margin-top:4px;font-size:14px"><span style="color:#7a6a4f">${esc(g.titre)} :</span> ${g.items.map(i => `${i.n ? `<b>${i.n} ×</b> ` : ''}${esc(i.label)}`).join(' · ')}</div>`).join('') + (x.detail ? `<div style="margin-top:4px;font-size:14px;color:#4a4a4a">${esc(x.detail)}</div>` : '') + (x.extras || []).map(z => `<div style="margin-top:4px;font-size:14px">+ ${esc(z.nom)} × ${nb(z.qte)}</div>`).join('') + (x.note ? `<div style="margin-top:4px;font-size:14px;color:#9a5b00">📝 ${esc(x.note)}</div>` : '')}</td></tr>`).join('');
  const aut = cmd.autres.length ? `<tr><td colspan="2" style="padding:10px;font-size:14px"><b>Aussi dans la commande :</b> ${cmd.autres.map(x => esc(ligneAutre(x))).join(' · ')}</td></tr>` : '';
  /* totaux par choix (boissons, entrées…) pour les achats */
  const tot = new Map();
  if (contenu !== 'livraison') for (const x of cmd.plateaux) for (const g of x.choix) for (const i of g.items) { const k = g.titre + '|' + i.label; tot.set(k, (tot.get(k) || 0) + (i.n || x.qte)); }
  const totaux = tot.size > 1 ? `<p style="margin:14px 0 4px;font-weight:700">À prévoir au total</p><p style="margin:0;font-size:14px;line-height:1.6">${[...tot].map(([k, n]) => `<span style="display:inline-block;background:#f6f1e6;border-radius:6px;padding:2px 8px;margin:2px"><b>${n} ×</b> ${esc(k.split('|')[1])}</span>`).join(' ')}</p>` : '';
  return `<table role="presentation" style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #eadfca;border-radius:8px">
    <tr><td colspan="2" style="padding:12px 10px;background:#1d3b2f;color:#fff"><b style="font-size:17px">🚚 Livraison ${esc(cmd.date ? jourLong(cmd.date) : 'date à fixer')}</b><br><span style="color:#e8d6a8">${esc(horaireDe(cmd))}</span></td></tr>
    ${cmd.especesCents && coord ? `<tr><td colspan="2" style="padding:10px;background:#fff4e5;border-bottom:1px solid #e3a04a;font-size:16px;color:#9a3412"><b>💵 À encaisser en espèces à la livraison : ${euros(cmd.especesCents)}</b><br><span style="font-size:13px">Le client a choisi de payer le livreur (appoint demandé).</span></td></tr>` : ''}
    ${coord ? `<tr><td colspan="2" style="padding:10px;border-bottom:1px solid #eadfca;font-size:14px;line-height:1.5"><b>${esc(cmd.client.nom)}</b>${cmd.client.societe ? ' · ' + esc(cmd.client.societe) : ''}${cmd.client.tel ? ` · <a href="tel:${esc(cmd.client.tel.replace(/\s/g, ''))}">${esc(cmd.client.tel)}</a>` : ''}<br>📍 ${esc(adresseTexte(cmd.adresse) || 'adresse à confirmer')}${cmd.acces ? `<br>🔑 ${esc(cmd.acces)}` : ''}${cmd.contactSurPlace ? `<br>👤 Sur place : ${esc(cmd.contactSurPlace)}` : ''}</td></tr>` : `<tr><td colspan="2" style="padding:10px;border-bottom:1px solid #eadfca;font-size:14px">Client : <b>${esc(cmd.client.societe || cmd.client.nom)}</b></td></tr>`}
    ${lignes}${contenu === 'livraison' ? '' : aut}
    <tr><td colspan="2" style="padding:10px;font-size:16px"><b>Total : ${nb(cmd.nbPlateaux)} plateau${cmd.nbPlateaux > 1 ? 'x' : ''}</b>${cmd.filtre ? ' <span style="color:#7a6a4f;font-size:13px">(seulement les plateaux qui vous concernent)</span>' : ''}</td></tr>
  </table>${totaux}${cmd.message && contenu !== 'livraison' ? `<p style="margin-top:12px;font-size:14px"><b>Message du client :</b> ${esc(cmd.message)}</p>` : ''}`;
}
function emailHtml(cmd, contenu, lien) {
  return `<div style="font-family:Arial,sans-serif;color:#222;max-width:640px">
    <p style="font-size:15px">${cmd.essai ? '<b style="color:#b3261e">ESSAI : commande imaginaire, rien à préparer.</b><br>' : ''}Nouvelle commande de plateaux repas validée${cmd.numero ? ` (devis <b>${esc(cmd.numero)}</b>)` : ''}. ${contenu === 'livraison' ? 'Voici la livraison à prévoir.' : 'Voici ce qu’il faut acheter et préparer.'}</p>
    ${corpsHtml(cmd, contenu)}
    ${lien ? `<p style="margin-top:16px"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:11px 18px;text-decoration:none;border-radius:4px;display:inline-block">Ouvrir la fiche de la commande (imprimable)</a></p>` : ''}
    <p style="color:#7a6a4f;font-size:12px">Vous recevez ce message car vous êtes dans Back-office › CRM › Plateaux repas › Qui prévenir.</p></div>`;
}
/* fiche sans connexion (lien du SMS), imprimable */
function pageHtml(cmd, contenu = 'tout', R = {}) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Plateaux repas · ${esc(cmd.date ? jourLong(cmd.date) : '')}</title>
  <style>body{margin:0;background:#f6f1e6;font-family:Arial,sans-serif;color:#222}main{max-width:720px;margin:0 auto;padding:16px}h1{font-size:22px;color:#1d3b2f;margin:8px 0 4px}.sub{color:#7a6a4f;margin:0 0 14px}.bt{display:inline-block;margin-top:14px;background:#1d3b2f;color:#fff;border:0;border-radius:6px;padding:11px 18px;font-size:15px;cursor:pointer}@media print{.bt{display:none}body{background:#fff}}</style></head>
  <body><main><h1>🍱 Commande de plateaux repas</h1><p class="sub">${esc((R.entreprise?.raisonSociale) || 'Magnolia Traiteur')}${cmd.numero ? ' · devis ' + esc(cmd.numero) : ''}${cmd.statut === 'accepte' ? ' · ✅ validée' : ' · ⏳ pas encore signée'}</p>
  ${corpsHtml(cmd, contenu)}
  <button class="bt" onclick="print()">🖨 Imprimer</button></main></body></html>`;
}

/* ---------- récap d'un jour (tous les plateaux validés à livrer ce jour-là) ---------- */
function recapJour(cmds) {
  const parPlateau = new Map(), parChoix = new Map();
  for (const c of cmds) for (const x of c.plateaux) {
    parPlateau.set(x.nom, (parPlateau.get(x.nom) || 0) + x.qte);
    for (const g of x.choix) for (const i of g.items) { const k = g.titre + ' · ' + i.label; parChoix.set(k, (parChoix.get(k) || 0) + (i.n || x.qte)); }
  }
  const tri = m => [...m].map(([nom, n]) => ({ nom, n })).sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'fr'));
  return { commandes: cmds.length, plateaux: cmds.reduce((t, c) => t + c.nbPlateaux, 0), parPlateau: tri(parPlateau), parChoix: tri(parChoix) };
}
function recapSms(date, cmds, contenu = 'tout', lien = '') {
  const r = recapJour(cmds);
  const L = [`Magnolia - Plateaux repas de demain (${jourCourt(date)})`, `${r.commandes} commande${r.commandes > 1 ? 's' : ''}, ${nb(r.plateaux)} plateaux :`, ...r.parPlateau.map(x => `- ${nb(x.n)} ${x.nom}`)];
  if (contenu !== 'livraison' && r.parChoix.length) L.push('Choix : ' + r.parChoix.map(x => `${x.n} x ${etiquette(x.nom.split(' · ').slice(1).join(' · '))}`).join(', '));
  if (contenu !== 'cuisine') L.push(...cmds.map(c => `> ${c.client.societe || c.client.nom} ${horaireDe(c) === HORAIRE_DEFAUT ? '' : horaireDe(c) + ' '}${[c.adresse.cp, c.adresse.ville].filter(Boolean).join(' ')}`.trim()));
  if (lien) L.push(lien);
  let t = versGsm(L.join('\n'));
  if (t.length > 600) t = versGsm([...L.slice(0, 2 + r.parPlateau.length), lien].filter(Boolean).join('\n'));
  return t;
}

/* commande imaginaire (menu type) pour les essais et l'aperçu : deux plateaux, avec tous leurs choix (entrée, plat, dessert, boissons) */
function exemple(plateaux = [], date = '') {
  const nbG = p => (p.groupes || []).filter(g => (g.options || []).length && (!g.facultatif || g.id === 'boisson')).length;
  /* un plateau « à composer » (entrée, plat, dessert, boisson) + un plateau simple (boisson au choix) */
  const compose = [...plateaux].sort((a, b) => Math.abs(nbG(a) - 4) - Math.abs(nbG(b) - 4))[0];
  const simple = plateaux.find(p => p !== compose && nbG(p) <= 1) || plateaux.find(p => p !== compose);
  const pick = [compose, simple].filter(Boolean);
  if (!pick.length) pick.push({ slug: 'exemple', titre: 'Plateau repas · Tradition française', groupes: [] });
  return {
    essai: true, devisId: '', numero: '', statut: 'accepte', client: { nom: 'Claire MARTIN', societe: 'Société Exemple', tel: '06 00 00 00 00', email: '' },
    date, horaire: '', adresse: { adresse: '15 avenue de Norvège', cp: '91140', ville: 'Villebon-sur-Yvette' }, acces: 'Entreprise / bureaux · interphone', contactSurPlace: '', message: '',
    plateaux: pick.map((p, i) => {
      const q = i ? 4 : 6;
      const choix = (p.groupes || []).filter(g => (g.options || []).length && (!g.facultatif || g.id === 'boisson')).map(g => {
        const o = g.options;
        return { titre: titreGroupe(g), items: o.length >= 2 ? [{ label: o[0].label, n: q - 2 }, { label: o[1].label, n: 2 }] : [{ label: o[0].label, n: q }] };
      });
      return { slug: p.slug, nom: nomPlateau(p.titre), qte: q, choix, detail: '', note: '', extras: [] };
    }),
    autres: [], get nbPlateaux() { return this.plateaux.reduce((t, x) => t + x.qte, 0); }, ttcCents: 0,
  };
}

module.exports = { CONTENUS, HORAIRE_DEFAUT, RECAP_HEURE, estPlateau, nomPlateau, nettoyerReglages, commandeDepuis, estCommandePlateaux, pourPersonne, sms, smsTexte, sujet, emailHtml, pageHtml, corpsHtml, recapJour, recapSms, exemple };
