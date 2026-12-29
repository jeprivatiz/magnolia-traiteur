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
const PDJ = require('./plateau-du-jour');
const DEF = require('./definitions');

const CONTENUS = [
  ['tout', 'Tout le détail de la commande'],
  ['cuisine', 'Achats et préparation (sans les coordonnées du client)'],
  ['livraison', 'Livraison (jour, heure, adresse, contact)'],
];
const HORAIRE_DEFAUT = 'entre 10 h et 12 h';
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
      plateaux: (() => { const L = [...new Set((Array.isArray(p?.plateaux) ? p.plateaux : []).map(x => s(x, 120)).filter(Boolean))], ok = L.filter(x => !slugs.size || slugs.has(x)); return ok.length ? ok : L; })(),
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

/* composition fixe d'un plateau, lue dans « Description sous le prix » (lignes « - **Plat** : … » et « Livré dans …, avec … »),
   pour le bon de commande : une ligne à cocher par élément (Jean-Luc, 2026-12-03). Les éléments au choix viennent des choix du client. */
const motCle = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^(votre choix de|votre|vos|le|la|les)\s+/, '').split(/[\s,(]+/)[0] || '';
function compoFixe(p) {
  const L = Array.isArray(p?.sousPhoto) ? p.sousPhoto : String(p?.sousPhoto || '').split('\n');
  const groupes = new Set((p?.groupes || []).flatMap(g => [motCle(g.titre), motCle(g.singulier)]).filter(Boolean));
  const out = [];
  for (const raw of L) {
    const l = String(raw || '').trim();
    const m = l.match(/^[-•]\s*\*\*(.+?)\*\*\s*:?\s*(.*)$/);
    if (m) {
      const titre = m[1].replace(/\s*:$/, '').trim(), texte = m[2].replace(/\*\*/g, '').replace(/^:\s*/, '').trim();
      if (!titre || /au choix|suppl[ée]ment|en option/i.test(titre) || groupes.has(motCle(titre))) continue;
      out.push({ titre: titre[0].toUpperCase() + titre.slice(1), label: texte.length > 115 ? texte.slice(0, 112).replace(/\s+\S*$/, '') + '…' : texte });
    } else if (/^Livr[ée]s? dans .*\bavec\b/i.test(l) && !out.some(x => x.couverts)) {
      out.push({ titre: 'Couverts et accessoires', label: l.replace(/^.*?\bavec\s+/i, '').replace(/\.$/, ''), couverts: true });
    }
  }
  if (out.length && !out.some(x => x.couverts)) out.push({ titre: 'Couverts et serviette', label: '', couverts: true });
  return out.slice(0, 8);
}

function commandeDepuis({ devis, demande = null, client = null, bySlug = new Map(), entreprise = null, menuJour = null }) {
  const e = devis.evenement || {}, a = client ? LC.adresseLivraison(client) : {}, liv = client?.livraison || {};
  const memeVille = !e.cp || !a.cp || a.cp === e.cp;
  const libres = [...(demande?.lignes || [])];
  const plateaux = [], autres = [];
  let dernier = null;
  for (const l of devis.lignes || []) {
    if (l.type === 'titre' || estLivraison(l) || l.personnel || l.promo || (l.puCents || 0) < 0) continue;
    const p = bySlug.get(l.produit);
    const qte = Math.round((Number(l.qte) || 0) * 100) / 100;
    if (l.supplement && dernier) { if (!dernier.choix.length) dernier.extras.push({ nom: String(l.designation || '').replace(/\*\*/g, ''), qte, puCents: l.puCents || 0 }); else dernier.supCents = (dernier.supCents || 0) + Math.round((l.puCents || 0) * qte); continue; }
    if (estPlateau(p)) {
      const i = libres.findIndex(x => x.slug === l.produit && Number(x.qte) === Number(l.qte));
      const ld = i >= 0 ? libres.splice(i, 1)[0] : null;
      dernier = { slug: p.slug, nom: nomPlateau(p.titre || l.designation), qte, choix: ld ? choixDe(ld, p) : [], detail: ld ? '' : s(l.detail, 400), note: s(ld?.note, 300), extras: [], puCents: l.puCents || 0, compo: compoFixe(p) };
      /* plateau du jour : la composition de sa date de livraison (figée sur la ligne quand la commande est validée) */
      if (p.slug === PDJ.DU_JOUR_SLUG && (l.menuJour || menuJour)) { dernier.menu = l.menuJour || menuJour; dernier.menuFige = !!(l.menuJour || menuJour?.fige); dernier.choix.unshift(PDJ.groupe(dernier.menu)); }
      plateaux.push(dernier);
    } else {
      dernier = null;
      autres.push({ slug: l.produit || '', nom: titreTexte(String(l.designation || '').replace(/\*\*/g, '')), qte, unite: l.unite || '', puCents: l.puCents || 0, definition: p && p.rubrique !== 'boissons' ? DEF.deFiche(p, [], l) : '' });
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
    /* livreur : ce qu'il doit encaisser (espèces), ou rien si c'est déjà réglé */
    regle: !!(devis.regle || devis.commandeDirecte?.payeLe),
    encaisserCents: devis.regle || devis.commandeDirecte?.payeLe ? 0 : (devis.paiementDemande?.especesCents || (devis.commandeDirecte?.paiement === 'especes' ? totaux(devis).ttcCents : 0)),
  };
}
/* commande de plateaux : au moins un plateau repas, ou commande passée en ligne dans le parcours des plateaux
   (coffrets à partager seuls, Jean-Luc 2026-12-03) */
/* « 3 plateaux », « 3 plateaux + 2 coffrets », ou « 2 coffrets » pour une commande de coffrets à partager seuls */
const qteTxt = cmd => { const n = cmd.nbPlateaux || 0, a = (cmd.autres || []).filter(x => !/^livraison/i.test(x.nom || '')).reduce((t, x) => t + (+x.qte || 0), 0);
  return n ? `${nb(n)} plateau${n > 1 ? 'x' : ''}` : `${nb(a)} article${a > 1 ? 's' : ''}`; };
const estCommandePlateaux = (devis, bySlug) => !!devis?.commandeDirecte || (devis?.lignes || []).some(l => estPlateau(bySlug.get(l.produit)));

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
const horaireDe = cmd => String(cmd.horaire || HORAIRE_DEFAUT).replace(/^Livraison /i, '');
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
  if (contenu === 'livraison') { if (cmd.plateaux.length) L.push(`${nb(cmd.nbPlateaux)} plateaux : ` + cmd.plateaux.map(x => `${nb(x.qte)} ${x.nom}`).join(', ')); }
  else {
    for (const x of cmd.plateaux) { const c = court ? '' : choixTexte(x); L.push(`- ${nb(x.qte)} x ${x.nom}${c ? ' (' + c + ')' : ''}`); }
    L.push(`Total : ${qteTxt(cmd)}`);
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
  const abr = { ...cmd, plateaux: cmd.plateaux.map(x => ({ ...x, choix: x.choix.map(g => ({ ...g, items: g.items.map(i => g.menu ? { ...i, label: i.label.split(',')[0].replace(/\s+(et|avec|sauce)\s.*$/i, '').slice(0, 40).trim() } : ({ ...i, label: etiquette(i.label).replace(/\s+(et|avec|à la|au|aux)\s.*$/i, '').slice(0, 22).trim() })) })) })) };
  const t2 = smsTexte(abr, contenu, lien);
  return t2.length <= 600 ? t2 : smsTexte(cmd, contenu, lien, { court: true });
}
const sujet = (cmd, contenu) => `${cmd.essai ? '[ESSAI] ' : ''}${contenu === 'livraison' ? 'Livraison' : 'Commande'} plateaux repas · ${qteTxt(cmd)} · ${cmd.date ? jourLong(cmd.date) : 'date à fixer'}`;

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
    ${nonPaye(cmd) && coord ? `<tr><td colspan="2" style="padding:10px;background:#fdecea;border-bottom:1px solid #e8b4ae;font-size:16px;color:#8a1f17"><b>⛔ Commande NON PAYÉE</b><br><span style="font-size:13px">Encaisser avant de livrer (sauf accord de Magnolia).</span></td></tr>` : ''}
    ${cmd.especesCents && coord ? `<tr><td colspan="2" style="padding:10px;background:#fff4e5;border-bottom:1px solid #e3a04a;font-size:16px;color:#9a3412"><b>💵 À encaisser en espèces à la livraison : ${euros(cmd.especesCents)}</b><br><span style="font-size:13px">Le client a choisi de payer le livreur (appoint demandé).</span></td></tr>` : ''}
    ${coord ? `<tr><td colspan="2" style="padding:10px;border-bottom:1px solid #eadfca;font-size:14px;line-height:1.5"><b>${esc(cmd.client.nom)}</b>${cmd.client.societe ? ' · ' + esc(cmd.client.societe) : ''}${cmd.client.tel ? ` · <a href="tel:${esc(cmd.client.tel.replace(/\s/g, ''))}">${esc(cmd.client.tel)}</a>` : ''}<br>📍 ${esc(adresseTexte(cmd.adresse) || 'adresse à confirmer')}${cmd.acces ? `<br>🔑 ${esc(cmd.acces)}` : ''}${cmd.contactSurPlace ? `<br>👤 Sur place : ${esc(cmd.contactSurPlace)}` : ''}</td></tr>` : `<tr><td colspan="2" style="padding:10px;border-bottom:1px solid #eadfca;font-size:14px">Client : <b>${esc(cmd.client.societe || cmd.client.nom)}</b></td></tr>`}
    ${lignes}${contenu === 'livraison' ? '' : aut}
    <tr><td colspan="2" style="padding:10px;font-size:16px"><b>Total : ${qteTxt(cmd)}</b>${cmd.filtre ? ' <span style="color:#7a6a4f;font-size:13px">(seulement les plateaux qui vous concernent)</span>' : ''}</td></tr>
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
  if (contenu !== 'livraison') return bonHtml(cmd, { R, prix: false, contenu, auto: false, retour: '' }); /* même bon à cocher que le back-office, sans les prix (Jean-Luc, 2026-12-03) */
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
function exemple(plateaux = [], date = '', choisis = []) {
  const nbG = p => (p.groupes || []).filter(g => (g.options || []).length && (!g.facultatif || g.id === 'boisson')).length;
  /* une personne qui ne reçoit que certains plateaux (ex. les 3 plateaux chinois) : l'essai contient TOUS ses plateaux,
     pour qu'elle voie bien qu'elle est prévenue pour chacun (Jean-Luc, 2026-12-03) */
  const siens = choisis.length ? plateaux.filter(p => choisis.includes(p.slug)) : [];
  /* sinon : un plateau « à composer » (entrée, plat, dessert, boisson) + un plateau simple (boisson au choix) */
  const compose = [...plateaux].sort((a, b) => Math.abs(nbG(a) - 4) - Math.abs(nbG(b) - 4))[0];
  const simple = plateaux.find(p => p !== compose && nbG(p) <= 1) || plateaux.find(p => p !== compose);
  const pick = siens.length ? siens : [compose, simple].filter(Boolean);
  if (!pick.length) pick.push({ slug: 'exemple', titre: 'Plateau repas · Tradition française', groupes: [] });
  return {
    essai: true, devisId: '', numero: '', statut: 'accepte', client: { nom: 'Claire MARTIN', societe: 'Société Exemple', tel: '06 00 00 00 00', email: '' },
    date, horaire: '', adresse: { adresse: '15 avenue de Norvège', cp: '91140', ville: 'Villebon-sur-Yvette' }, acces: 'Entreprise / bureaux · interphone', contactSurPlace: '', message: '',
    plateaux: pick.map((p, i) => {
      const q = siens.length ? 2 + (i % 3) * 2 : i ? 4 : 6;
      const choix = (p.groupes || []).filter(g => (g.options || []).length && (!g.facultatif || g.id === 'boisson')).map(g => {
        const o = g.options;
        return { titre: titreGroupe(g), items: o.length >= 2 ? [{ label: o[0].label, n: q - 2 }, { label: o[1].label, n: 2 }] : [{ label: o[0].label, n: q }] };
      });
      return { slug: p.slug, nom: nomPlateau(p.titre), qte: q, choix, detail: '', note: '', extras: [] };
    }),
    autres: [], get nbPlateaux() { return this.plateaux.reduce((t, x) => t + x.qte, 0); }, ttcCents: 0,
  };
}

/* ---------- livreurs (Jean-Luc, 2026-12-01) : chaque commande reçoit un livreur, prévenu par SMS et/ou e-mail ---------- */
const eurosTxt = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
function nettoyerLivreurs(l = []) {
  return (Array.isArray(l) ? l : []).slice(0, 50).map(p => {
    const canaux = ['sms', 'email'].filter(c => (Array.isArray(p?.canaux) ? p.canaux : []).includes(c));
    return { id: s(p?.id, 20) || 'l' + rid(6), nom: nomPropre(s(p?.nom, 80)), tel: s(p?.tel, 30), email: s(p?.email, 160).toLowerCase(), canaux: canaux.length ? canaux : ['sms'], actif: p?.actif !== false };
  }).filter(p => p.nom);
}
const boissonsDe = cmd => { const m = new Map(); for (const x of cmd.plateaux) for (const g of x.choix) if (/boisson/i.test(g.titre)) for (const i of g.items) m.set(i.label, (m.get(i.label) || 0) + (i.n || x.qte)); return [...m].map(([label, n]) => ({ label, n })); };
const adresseLivreur = a => [a.adresse, [a.cp, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const mapsUrl = a => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(adresseLivreur(a));
const wazeUrl = a => 'https://waze.com/ul?navigate=yes&q=' + encodeURIComponent(adresseLivreur(a));
/* paiement (Jean-Luc, 2026-12-02) : non payée → on n'encaisse pas au hasard, on ne livre pas sans l'accord de Magnolia ; client en compte → rien */
const nonPaye = cmd => cmd.etatPaiement === 'nonpaye';
const paiementHtml = cmd => nonPaye(cmd) ? `⛔ NON PAYÉE${cmd.resteCents ? ' (' + esc(eurosTxt(cmd.resteCents)) + ')' : ''} : ne pas livrer sans l’accord de Magnolia` : cmd.etatPaiement === 'compte' ? '💳 Client en compte : rien à encaisser (facture)' : cmd.etatPaiement === 'apres' ? `🧾 À régler après la livraison${cmd.resteCents ? ' (' + esc(eurosTxt(cmd.resteCents)) + ' TTC)' : ''} : rien à encaisser, livrer normalement` : cmd.encaisserCents > 0 ? `💶 À encaisser : ${esc(eurosTxt(cmd.encaisserCents))} en espèces` : cmd.regle || cmd.paye ? '✓ Déjà réglé : rien à encaisser' : 'Rien à encaisser';
function encaisserTexte(cmd) { if (nonPaye(cmd)) return `NON PAYEE${cmd.resteCents ? ' (' + eurosTxt(cmd.resteCents) + ')' : ''} : NE PAS LIVRER sans l'accord de Magnolia`; if (cmd.etatPaiement === 'compte') return 'Client en compte : rien a encaisser'; if (cmd.etatPaiement === 'apres') return 'A regler apres la livraison : rien a encaisser'; return cmd.encaisserCents > 0 ? `A ENCAISSER : ${eurosTxt(cmd.encaisserCents)} en especes` : cmd.regle ? 'Deja regle : rien a encaisser' : 'Rien a encaisser'; }
function livreurSms(cmd, lien = '') {
  const b = boissonsDe(cmd);
  const L = [
    `Magnolia - Livraison plateaux repas${cmd.numero ? ' (' + cmd.numero + ')' : ''}${cmd.essai ? ' - ESSAI' : ''}`,
    `${cmd.date ? jourCourt(cmd.date) : 'Date a fixer'}, ${horaireDe(cmd)}`,
    `Client : ${[cmd.client.nom, cmd.client.societe].filter(Boolean).join(' - ')}${cmd.client.tel ? ' - ' + cmd.client.tel : ''}`,
    `Adresse : ${adresseLivreur(cmd.adresse) || 'a confirmer'}`,
    cmd.acces ? 'Acces : ' + cmd.acces : '', cmd.contactSurPlace ? 'Sur place : ' + cmd.contactSurPlace : '',
    `A livrer : ${qteTxt(cmd)}${cmd.plateaux.length ? ` (${cmd.plateaux.map(x => `${nb(x.qte)} ${x.nom}`).join(', ')})` : ''}`,
    b.length ? 'Boissons : ' + b.map(x => `${x.n} ${etiquette(x.label)}`).join(', ') : '',
    cmd.autres.length ? 'Aussi : ' + cmd.autres.map(ligneAutre).join(', ') : '',
    cmd.plateaux.filter(x => x.menu).map(x => `${x.nom} : ${PDJ.texte(x.menu)}`).join('\n'),
    encaisserTexte(cmd),
    lien ? 'Itineraire, appel du client et bouton Livre : ' + lien : '',
  ];
  let t = versGsm(L.filter(Boolean).join('\n'));
  if (t.length > 600) t = versGsm(L.filter((x, i) => x && i !== 4 && i !== 5 && i !== 7).join('\n'));
  if (t.length > 600) t = versGsm(L.filter((x, i) => x && i !== 4 && i !== 5 && i !== 7 && i !== 9).join('\n'));
  return t;
}
function livreurEmailHtml(cmd, lien = '') {
  const b = boissonsDe(cmd), a = cmd.adresse;
  return `<div style="font-family:Arial,sans-serif;color:#222;max-width:640px">${cmd.essai ? '<p><b style="color:#b3261e">ESSAI : livraison imaginaire, rien à livrer.</b></p>' : ''}
    <p style="font-size:15px">Une livraison de plateaux repas vous est attribuée${cmd.numero ? ` (commande <b>${esc(cmd.numero)}</b>)` : ''}.</p>
    <table role="presentation" style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #eadfca">
      <tr><td style="padding:12px;background:#1d3b2f;color:#fff"><b style="font-size:17px">🚚 ${esc(cmd.date ? jourLong(cmd.date) : 'Date à fixer')}</b><br><span style="color:#e8d6a8">${esc(horaireDe(cmd))}</span></td></tr>
      <tr><td style="padding:12px;font-size:15px;line-height:1.6"><b>${esc(cmd.client.nom)}</b>${cmd.client.societe ? ' · ' + esc(cmd.client.societe) : ''}${cmd.client.tel ? `<br>📞 <a href="tel:${esc(cmd.client.tel.replace(/\s/g, ''))}">${esc(cmd.client.tel)}</a>` : ''}<br>📍 ${esc(adresseLivreur(a) || 'adresse à confirmer')}<br><a href="${esc(mapsUrl(a))}">Itinéraire Google Maps</a> · <a href="${esc(wazeUrl(a))}">Waze</a>${cmd.acces ? `<br>🔑 ${esc(cmd.acces)}` : ''}${cmd.contactSurPlace ? `<br>👤 Sur place : ${esc(cmd.contactSurPlace)}` : ''}</td></tr>
      <tr><td style="padding:12px;border-top:1px solid #eadfca;font-size:15px"><b>À livrer : ${qteTxt(cmd)}</b><ul style="margin:6px 0">${cmd.plateaux.map(x => `<li>${nb(x.qte)} × ${esc(x.nom)}</li>`).join('')}${cmd.autres.map(x => `<li>${esc(ligneAutre(x))}</li>`).join('')}</ul>${b.length ? `Boissons : ${b.map(x => `<b>${x.n}</b> ${esc(x.label)}`).join(' · ')}` : ''}</td></tr>
      <tr><td style="padding:12px;border-top:1px solid #eadfca;font-size:16px;${nonPaye(cmd) ? 'background:#fdecea;color:#8a1f17' : cmd.encaisserCents > 0 ? 'background:#fff4d6' : ''}"><b>${paiementHtml(cmd)}</b></td></tr>
    </table>
    ${lien ? `<p style="margin-top:16px"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Ouvrir la fiche de livraison (itinéraire, appel, « Livré »)</a></p>` : ''}</div>`;
}
/* fiche du livreur, sans connexion : gros boutons pour le téléphone */
function livreurPageHtml(cmd, { token = '', livreLe = '', livreur = '' } = {}) {
  const a = cmd.adresse, b = boissonsDe(cmd), tel = (cmd.client.tel || '').replace(/\s/g, '');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Livraison · ${esc(cmd.client.societe || cmd.client.nom)}</title>
  <style>body{margin:0;background:#f6f1e6;font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#1f2a24}main{max-width:560px;margin:0 auto;padding:14px 14px 40px}.h{background:#1d3b2f;color:#fff;border-radius:14px;padding:14px 16px}.h b{font-size:19px}.h span{color:#e8d6a8;display:block;margin-top:2px}.c{background:#fff;border:1px solid #eadfca;border-radius:14px;padding:14px 16px;margin-top:12px;font-size:16px;line-height:1.5}.c h2{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#7a6a4f;margin:0 0 6px}.bt{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.bt a,.bt button{flex:1 1 140px;text-align:center;text-decoration:none;border:0;border-radius:12px;padding:14px 10px;font-size:16px;font-weight:700;cursor:pointer;font-family:inherit}.g{background:#1d3b2f;color:#fff}.o{background:#b8913a;color:#fff}.w{background:#fff;color:#1d3b2f;border:1.5px solid #1d3b2f!important}.big{font-size:22px;font-weight:800;color:#1d3b2f}ul{margin:4px 0;padding-left:20px}.enc{background:#fff4d6;border-color:#e6c46a}.np{background:#fdecea;border-color:#e8b4ae;color:#8a1f17}.ok{background:#e6f2ea;border-color:#9cc8a9;color:#1d5b34;font-weight:700}.liv{width:100%;font-size:19px;padding:18px;margin-top:14px}</style></head>
  <body><main>
  <div class="h"><b>🚚 ${esc(cmd.date ? jourLong(cmd.date) : 'Date à fixer')}</b><span>${esc(horaireDe(cmd))}${cmd.numero ? ' · commande ' + esc(cmd.numero) : ''}</span></div>
  <div class="c"><h2>Client</h2><b>${esc(cmd.client.nom)}</b>${cmd.client.societe ? '<br>' + esc(cmd.client.societe) : ''}${cmd.contactSurPlace ? `<br>👤 Sur place : ${esc(cmd.contactSurPlace)}` : ''}${tel ? `<div class="bt"><a class="g" href="tel:${esc(tel)}">📞 Appeler ${esc(cmd.client.tel)}</a><a class="w" href="sms:${esc(tel)}">💬 SMS</a></div>` : ''}</div>
  <div class="c"><h2>Adresse</h2>📍 ${esc(adresseLivreur(a) || 'à confirmer')}${cmd.acces ? `<br>🔑 ${esc(cmd.acces)}` : ''}<div class="bt"><a class="g" href="${esc(mapsUrl(a))}">🗺 Google Maps</a><a class="w" href="${esc(wazeUrl(a))}">🚗 Waze</a></div></div>
  <div class="c"><h2>À livrer</h2><p class="big">${qteTxt(cmd)}</p><ul>${cmd.plateaux.map(x => `<li><b>${nb(x.qte)}</b> ${esc(x.nom)}${x.menu ? `<br><small style="color:#5d5444">${esc(PDJ.texte(x.menu))}</small>` : ''}</li>`).join('')}${cmd.autres.map(x => `<li>${esc(ligneAutre(x))}</li>`).join('')}</ul>${b.length ? `<p>🥤 ${b.map(x => `<b>${x.n}</b> ${esc(x.label)}`).join(' · ')}</p>` : ''}</div>
  <div class="c ${nonPaye(cmd) ? 'np' : cmd.encaisserCents > 0 ? 'enc' : ''}"><h2>Paiement</h2><b>${paiementHtml(cmd)}</b>${nonPaye(cmd) ? '<p style="margin:6px 0 0;font-size:14px">Appelez Magnolia avant de remettre les plateaux.</p>' : ''}</div>
  ${livreur ? `<p style="color:#7a6a4f;font-size:14px;margin:12px 4px 0">Livreur : ${esc(livreur)}</p>` : ''}
  <div id="etat">${livreLe ? `<div class="c ok">✅ Livré le ${esc(dateFr(livreLe, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</div>` : token ? `<div class="bt"><button class="o liv" id="livre">✅ C’est livré</button></div>` : ''}</div>
  ${token && !livreLe ? `<script>document.getElementById('livre').onclick=async function(){this.disabled=true;this.textContent='Envoi…';try{const r=await fetch('/api/livraison-plateaux/${esc(token)}/livre',{method:'POST',headers:{'x-mg':'1'}});if(!r.ok)throw 0;document.getElementById('etat').innerHTML='<div class="c ok">✅ Livré, merci ! C’est noté dans le back-office.</div>';}catch(e){this.disabled=false;this.textContent='✅ C’est livré';alert('Pas de réseau : réessayez.');}};</script>` : ''}
  </main></body></html>`;
}

/* ---------- bon de commande imprimable (Jean-Luc, 2026-12-03) : Back-office › Plateaux repas › « 🖨 Imprimer le bon de commande »,
   et fiche ouverte depuis le SMS (sans les prix). À afficher au tableau de préparation : gros blocs lisibles de loin (livraison,
   adresse, paiement, à encaisser, récupération), puis chaque plateau avec une case à cocher par élément (entrée, plat, dessert,
   couverts, chaque boisson sur sa ligne), puis « À prévoir au total » ligne par ligne, avec une case. Une commande de 1 à 3 plateaux
   tient sur une page A4. S'ouvre et lance l'impression (iPhone : feuille Imprimer). ---------- */
const PAIEMENT_MODES = { especes: '💵 Espèces à la livraison', virement: '🏦 Virement', carte: '💳 Carte bancaire', compte: '💳 Client en compte', apres: '🧾 Paiement après la livraison' };
const court = (t, n = 46) => t.length > n ? t.slice(0, n - 1).replace(/[\s,:;]+\S*$/, '') + '…' : t;
const estCaisse = t => /caisse|sac isotherme/i.test(t || '');
function lignesPlateau(x) {
  const L = [];
  for (const g of x.choix) for (const i of g.items) L.push({ k: g.menu ? '' : estCaisse(i.label) ? 'À récupérer' : g.titre, n: g.menu ? 0 : i.n, label: i.label, total: g.menu ? x.qte : (i.n || x.qte), cle: court(i.label) });
  if (!x.menu) for (const c of x.compo || []) L.push({ k: c.titre, n: 0, label: c.label, total: x.qte, cle: c.couverts ? 'Couverts et accessoires' : court(`${c.titre} : ${c.label}`), couverts: c.couverts });
  if (x.detail) for (const d of String(x.detail).split(/\n|\s·\s|;\s/).map(t => t.trim()).filter(Boolean)) L.push({ k: '', n: 0, label: d, total: x.qte, cle: court(d) });
  for (const z of x.extras || []) L.push({ k: 'En plus', n: z.qte, label: z.nom, total: z.qte, cle: z.nom });
  return L;
}
function bonHtml(cmd, { R = {}, devis = {}, livreur = null, livreLe = '', auto = true, retour = '/admin#/plateaux', prix = true, contenu = 'tout' } = {}) {
  const E = R.entreprise || {};
  const nomM = E.raisonSociale || 'Magnolia Traiteur';
  const cuisine = contenu === 'cuisine';
  const signee = cmd.statut === 'accepte';
  const px = c => c ? esc(eurosTxt(c)) : '';
  const cb = '<span class="cb" aria-hidden="true"></span>';
  /* lignes du devis hors plateaux : livraison, personnel, remises (avec les prix seulement) */
  const lignes = (devis.lignes || []).filter(l => l.type !== 'titre');
  const frais = lignes.filter(l => estLivraison(l) || l.personnel || l.promo || (l.puCents || 0) < 0).map(l => ({ nom: titreTexte(String(l.designation || '').replace(/\*\*/g, '')), qte: Math.round((Number(l.qte) || 0) * 100) / 100, puCents: l.puCents || 0 }));
  const T = devis.lignes ? totaux(devis) : { ttcCents: cmd.ttcCents, htCents: 0, tva: {} };
  /* plateaux identiques regroupés (« 3 × ») */
  const groupes = [];
  for (const x of cmd.plateaux) {
    const L = lignesPlateau(x), sig = x.slug + '|' + JSON.stringify(L.map(l => [l.k, l.label, l.n]));
    const g = groupes.find(y => y.sig === sig && !L.some(l => l.n));
    if (g) { g.qte += x.qte; g.totCents += Math.round((x.puCents || 0) * x.qte) + (x.supCents || 0); g.notes.push(x.note); }
    else groupes.push({ sig, x, qte: x.qte, L, totCents: Math.round((x.puCents || 0) * x.qte) + (x.supCents || 0) + (x.extras || []).reduce((t, z) => t + Math.round((z.puCents || 0) * z.qte), 0), notes: [x.note] });
  }
  /* à prévoir au total : une ligne par élément */
  const tot = new Map();
  const ajoute = (cle, n) => tot.set(cle, (tot.get(cle) || 0) + n);
  for (const g of groupes) for (const l of g.L) ajoute(l.cle, l.n ? l.n : (g.qte * l.total / (g.x.qte || 1)));
  const autres = cuisine ? cmd.autres.filter(a => !estCaisse(a.nom)) : cmd.autres;
  for (const a of autres) ajoute(`${a.nom}${a.unite && !/forfait|pièce|unité|bouteille/i.test(a.unite) ? ' (' + a.unite + ')' : ''}`, a.qte);
  const autresDef = autres.filter((a, i) => a.definition && !estCaisse(a.nom) && autres.findIndex(x => x.slug === a.slug) === i);
  /* récupération : caisses réfrigérées laissées chez le client */
  const caisses = [...cmd.plateaux.flatMap(x => x.choix.flatMap(g => g.items.filter(i => estCaisse(i.label)).map(i => i.n || 1))), ...cmd.plateaux.flatMap(x => (x.extras || []).filter(z => estCaisse(z.nom)).map(z => z.qte)), ...cmd.autres.filter(a => estCaisse(a.nom)).map(a => a.qte)].reduce((t, n) => t + n, 0);
  /* paiement */
  const paye = cmd.etatPaiement === 'paye' || cmd.paye || cmd.regle;
  const mode = cmd.etatPaiement === 'compte' ? PAIEMENT_MODES.compte : cmd.etatPaiement === 'apres' ? PAIEMENT_MODES.apres : PAIEMENT_MODES[cmd.paiement] || (cmd.especesCents ? PAIEMENT_MODES.especes : 'Non précisé');
  const etat = paye ? ['✅ Payée', 'ok'] : cmd.etatPaiement === 'compte' ? ['Paiement sur facture', 'info'] : cmd.etatPaiement === 'apres' ? [`À régler après la livraison${cmd.resteCents && prix ? ' : ' + eurosTxt(cmd.resteCents) + ' TTC' : ''}`, 'info'] : cmd.etatPaiement === 'especes' || cmd.encaisserCents > 0 ? ['Payé au livreur', 'enc'] : signee ? ['⛔ NON PAYÉE : encaisser avant de livrer', 'np'] : ['⏳ Pas encore signée', 'att'];
  const encCents = paye || cmd.etatPaiement === 'compte' || cmd.etatPaiement === 'apres' ? 0 : cmd.encaisserCents > 0 ? cmd.encaisserCents : signee ? (cmd.resteCents || 0) : 0;
  const encTuile = encCents && (prix || cmd.encaisserCents > 0) ? `<b class="xl">${px(encCents)}</b><span>${cmd.encaisserCents > 0 ? 'en espèces · appoint demandé' : 'avant de remettre les plateaux'}</span>` : encCents ? '<b class="lg">Montant à encaisser</b><span>voir avec Magnolia</span>' : '<b class="lg">Rien à encaisser</b>';
  const encCls = encCents ? (cmd.encaisserCents > 0 ? 'enc' : 'np') : 'ok';
  const a = cmd.adresse;
  const tuiles = cuisine
    ? `<div class="t t-date s2"><h3>📅 Livraison</h3><b class="xl">${esc(cmd.date ? jourLong(cmd.date) : 'Date à fixer')}</b><span>🕙 ${esc(horaireDe(cmd))}</span></div>
       <div class="t s2"><h3>👤 Client</h3><b class="lg">${esc(cmd.client.societe || cmd.client.nom || '—')}</b></div>`
    : `<div class="t t-date s4"><h3>📅 Livraison</h3><b class="xl">${esc(cmd.date ? jourLong(cmd.date) : 'Date à fixer')}</b><span>🕙 ${esc(horaireDe(cmd))}</span></div>
       <div class="t t-adr s4"><h3>📍 Adresse de livraison</h3><b class="lg">${esc(a.adresse || 'Adresse à confirmer')}</b><span>${esc([a.cp, a.ville].filter(Boolean).join(' '))}</span>${cmd.acces ? `<small>🔑 ${esc(cmd.acces)}</small>` : ''}${cmd.contactSurPlace ? `<small>👤 Sur place : ${esc(cmd.contactSurPlace)}</small>` : ''}</div>
       <div class="t s4 t-cli"><h3>👤 Client</h3><b class="lg">${esc(cmd.client.nom || '—')}</b>${cmd.client.societe ? `<span>${esc(cmd.client.societe)}</span>` : ''}<span>${[cmd.client.tel ? '📱 ' + esc(cmd.client.tel) : '', cmd.client.email ? '✉ ' + esc(cmd.client.email) : ''].filter(Boolean).join(' · ')}</span></div>
       <div class="t ${etat[1]}"><h3>💳 Paiement</h3><b class="lg">${esc(mode)}</b><span>${esc(etat[0])}</span></div>
       <div class="t ${encCls}"><h3>💶 À encaisser à la livraison</h3>${encTuile}</div>
       <div class="t ${caisses ? 'rec' : ''}"><h3>♻ Récupération</h3>${caisses ? `<b class="lg">${nb(caisses)} caisse${caisses > 1 ? 's' : ''} réfrigérée${caisses > 1 ? 's' : ''}</b><span>à reprendre le lendemain</span>` : '<b class="lg">Rien à récupérer</b>'}</div>
       <div class="t"><h3>🚚 Livreur</h3>${livreur ? `<b class="lg">${esc(livreur.nom)}</b>${livreur.tel ? `<span>${esc(livreur.tel)}</span>` : ''}${livreLe ? `<span>✅ livré le ${esc(dateFr(livreLe, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span>` : ''}` : '<b class="lg">À choisir</b>'}</div>`;
  const cartes = groupes.map(g => `<article class="pl">
    <div class="plh">${cb}<b class="q">${nb(g.qte)} ×</b><b class="nm">${esc(g.x.nom)}</b>${prix && g.totCents ? `<span class="px">${px(g.totCents)}</span>` : ''}</div>
    <ul>${g.L.map(l => `<li>${cb}<span>${l.k ? `<i>${esc(l.k)}${l.label ? ' :' : ''}</i> ` : ''}${l.n ? `<b>${nb(l.n)} ×</b> ` : ''}${esc(l.label)}</span></li>`).join('')}${g.notes.filter(Boolean).map(n => `<li class="nt">📝 ${esc(n)}</li>`).join('')}</ul></article>`).join('');
  const totL = [...tot].filter(([, n]) => n > 0);
  const totaux0 = prix ? `<div class="prix"><span>${frais.map(f => `${esc(f.nom)} : ${f.puCents ? px(Math.round(f.puCents * f.qte)) : 'offerte'}`).join(' · ')}</span><span>${T.htCents ? `HT ${px(T.htCents)} · ${Object.entries(T.tva || {}).filter(([, v]) => v).map(([t, v]) => `TVA ${String(t).replace('.', ',')} % ${px(v)}`).join(' · ')} · ` : ''}<b>Montant TTC ${esc(eurosTxt(cmd.ttcCents))}</b></span></div>` : '';
  const notes = cmd.message ? [['Message du client', cmd.message]] : [];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Bon de commande ${esc(cmd.numero || '')} · ${esc(cmd.client.societe || cmd.client.nom || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
@page { size: A4 portrait; margin: 7mm 8mm 7mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; -webkit-text-size-adjust: 100%; }
body { margin: 0; background: #e9e4d8; font-family: Jost, 'Helvetica Neue', Arial, sans-serif; color: #1d2a24; font-size: 9pt; line-height: 1.22; }
.barre { position: sticky; top: 0; z-index: 5; display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 16px; background: #1d3b2f; color: #f4efe3; }
.barre button, .barre a { font: 600 15px Jost, sans-serif; border: 0; border-radius: 999px; padding: 10px 20px; cursor: pointer; background: #c9a56b; color: #1d3b2f; text-decoration: none; }
.barre a { background: transparent; color: #f4efe3; border: 1px solid rgba(244,239,227,.5); }
.barre small { flex-basis: 100%; text-align: center; opacity: .8; font-size: 12px; }
.feuille { width: 210mm; max-width: 100%; margin: 16px auto; background: #fff; padding: 9mm 10mm 10mm; box-shadow: 0 4px 24px rgba(0,0,0,.12); }
.hd { display: flex; gap: 12px; align-items: center; background: #1d3b2f; color: #fff; border-radius: 10px; padding: 8px 12px; }
.hd img { height: 13mm; width: auto; max-width: 26mm; object-fit: contain; display: block; background: #fff; border-radius: 6px; padding: 3px; }
.hd .tx { flex: 1; min-width: 0; }
.hd h1 { margin: 0; font-size: 17pt; letter-spacing: .05em; font-weight: 600; }
.hd p { margin: 0; color: #e8d6a8; font-size: 8.5pt; }
.hd .num { text-align: right; font-size: 8.5pt; color: #e8d6a8; }
.hd .num b { display: block; font-size: 15pt; color: #fff; letter-spacing: .02em; }
.etat { display: inline-block; margin-top: 2px; padding: 1px 9px; border-radius: 999px; font-size: 8.5pt; font-weight: 600; background: #d8ecdf; color: #1f6a3c; }
.etat.att { background: #fbe3b0; color: #7a4d00; }
.tuiles { display: grid; grid-template-columns: repeat(12, 1fr); gap: 5px; margin: 6px 0; }
.t { grid-column: span 3; }
.t.s4 { grid-column: span 4; }
.t { border: 1.5px solid #e2d6bd; border-radius: 10px; padding: 6px 9px; background: #fbf8f1; display: flex; flex-direction: column; gap: 1px; min-width: 0; break-inside: avoid; }
.t.s2 { grid-column: span 6; }
.t h3 { margin: 0 0 1px; font-size: 7.5pt; letter-spacing: .09em; text-transform: uppercase; color: #9a7b45; font-weight: 600; }
.t .xl { font-size: 15pt; line-height: 1.1; color: #1d3b2f; font-weight: 700; }
.t .lg { font-size: 11.5pt; line-height: 1.15; color: #1d3b2f; font-weight: 600; }
.t small { font-size: 8.5pt; color: #4d4a41; }
.t-date { background: #1d3b2f; border-color: #1d3b2f; } .t-date h3 { color: #e8d6a8; } .t-date .xl, .t-date span { color: #fff; }
.t-date .xl { font-size: 14pt; } .t-date span { font-size: 11pt; font-weight: 600; }
.t-adr .lg { font-size: 12.5pt; }
.t.ok { background: #e7f3ea; border-color: #9fd0ae; } .t.ok .lg, .t.ok .xl { color: #1f6a3c; }
.t.np { background: #fdecea; border-color: #d9776d; } .t.np .lg, .t.np .xl, .t.np span { color: #8a1f17; }
.t.enc { background: #fff1dc; border-color: #e3a04a; } .t.enc .lg, .t.enc .xl, .t.enc span { color: #9a3412; }
.t.info { background: #eef3fb; border-color: #a9bfe3; } .t.info .lg { color: #24467a; }
.t.att { background: #fbf0d9; border-color: #e3c27a; }
.t.rec { background: #eef6f6; border-color: #7fb7b5; } .t.rec .lg { color: #135e5b; }
.big { display: flex; align-items: baseline; gap: 10px; margin: 5px 0 4px; border-bottom: 2px solid #1d3b2f; padding-bottom: 3px; }
.big h2 { margin: 0; font-size: 13pt; color: #1d3b2f; }
.big span { color: #6b5d43; font-size: 9pt; }
.pls { columns: 2; column-gap: 6px; }
.pl { display: inline-block; width: 100%; margin-bottom: 6px; border: 1.5px solid #e2d6bd; border-radius: 10px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
.plh { display: flex; align-items: center; gap: 7px; background: #f3ecdc; padding: 6px 9px; }
.plh .q { font-size: 15pt; color: #1d3b2f; white-space: nowrap; }
.plh .nm { font-size: 11pt; flex: 1; min-width: 0; color: #1d3b2f; }
.plh .px { font-weight: 600; white-space: nowrap; color: #6b5d43; }
.pl ul, .tot ul { list-style: none; margin: 0; padding: 4px 9px 6px; }
.pl li, .tot li { display: flex; gap: 7px; align-items: flex-start; padding: 1.5px 0; border-bottom: 1px dotted #e6dcc6; cursor: pointer; }
.pl li:last-child, .tot li:last-child { border-bottom: 0; }
.pl li i { font-style: normal; color: #8a7650; }
.pl li.nt { color: #9a5b00; cursor: default; }
.cb { flex: none; width: 4.2mm; height: 4.2mm; border: 1.6px solid #1d3b2f; border-radius: 3px; background: #fff; margin-top: .3mm; display: inline-flex; align-items: center; justify-content: center; }
.plh .cb { width: 5.2mm; height: 5.2mm; }
.on > .cb::after, .plh.on .cb::after { content: '✓'; font-weight: 700; color: #1f6a3c; font-size: 10pt; line-height: 1; }
.on { color: #8a8a80; }
.tot { margin-top: 2px; border: 1.5px solid #1d3b2f; border-radius: 10px; break-inside: avoid; }
.tot h2 { margin: 0; background: #1d3b2f; color: #fff; font-size: 10.5pt; padding: 5px 10px; border-radius: 8px 8px 0 0; }
.tot ul { columns: 3; column-gap: 12px; }
.tot li { break-inside: avoid; }
.tot li b { min-width: 7mm; color: #1d3b2f; font-size: 10.5pt; }
.def div { padding: 5px 10px; font-size: 9pt; } .def div + div { border-top: 1px dotted #e6dcc6; } .def p { margin: 1px 0 0; } .dfc { display: flex; gap: 7px; align-items: center; margin: 3px 0 1px; cursor: pointer; break-after: avoid; }
.prix { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 6px; font-size: 8.5pt; color: #4d4a41; }
.prix b { font-size: 11pt; color: #1d3b2f; }
.notes { margin-top: 6px; font-size: 9pt; break-inside: avoid; }
.notes p { margin: 0 0 2px; }
.pied { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: 6px; margin-top: 5px; break-inside: avoid; }
.pied div { border: 1px solid #e2d6bd; border-radius: 8px; height: 10mm; padding: 3px 8px; font-size: 7.5pt; letter-spacing: .09em; text-transform: uppercase; color: #9a7b45; font-weight: 600; }
footer { margin-top: 6px; font-size: 7pt; color: #8a7d64; text-align: center; }
@media screen and (max-width: 760px) {
  body { font-size: 14px; background: #fff; }
  .feuille { margin: 0; padding: 12px 12px 22px; box-shadow: none; width: 100%; }
  .hd { flex-wrap: wrap; } .hd .num { text-align: left; width: 100%; } .hd h1 { font-size: 20px; }
  .tuiles { grid-template-columns: 1fr 1fr; } .t, .t.s4 { grid-column: span 1; } .t.s2, .t-date, .t-adr, .t-cli { grid-column: span 2; }
  .t .xl { font-size: 21px; } .t-date .xl { font-size: 23px; } .t .lg { font-size: 16px; } .t h3 { font-size: 10px; }
  .pls { columns: 1; } .tot ul { columns: 1; }
  .cb { width: 20px; height: 20px; } .plh .cb { width: 24px; height: 24px; } .plh .q { font-size: 21px; } .plh .nm { font-size: 16px; }
  .pied { grid-template-columns: 1fr 1fr; } .pied div { height: 60px; font-size: 10px; }
}
@media print { body { background: #fff; font-size: 8.7pt; } .barre { display: none; } .feuille { margin: 0; padding: 0; box-shadow: none; width: auto; }
  .tuiles { grid-template-columns: repeat(12, 1fr) !important; }  .tot ul { columns: 3 !important; } .pied { grid-template-columns: 2fr 1fr 1fr 1fr !important; } }
</style></head><body>
<div class="barre"><button type="button" onclick="window.print()">🖨 Imprimer le bon de commande</button>${retour ? `<a href="${esc(retour)}">← Retour au back-office</a>` : ''}<small>Touchez une ligne pour la cocher à l’écran.</small></div>
<div class="feuille">
<header class="hd"><img src="${esc(E.logo || '/brand/monogramme.svg')}" alt=""><div class="tx"><h1>BON DE COMMANDE</h1><p>${esc(nomM)} · Plateaux repas${R.telephone ? ' · ' + esc(R.telephone) : ''} · imprimé le ${esc(dateFr(new Date().toISOString(), { day: 'numeric', month: 'short', year: 'numeric' }))}</p></div>
<div class="num">Devis<b>${esc(cmd.numero || '—')}</b>${signee ? `<span class="etat">✅ Signée${cmd.signeLe ? ' le ' + esc(dateFr(cmd.signeLe, { day: 'numeric', month: 'short' })) : ''}</span>` : '<span class="etat att">⏳ Pas encore signée</span>'}</div></header>
<div class="tuiles">${tuiles}</div>
<div class="big"><h2>🍱 ${qteTxt(cmd)} à préparer</h2><span>une case par élément : cochez au fur et à mesure</span></div>
<section class="pls">${cartes}</section>
${totL.length ? `<section class="tot"><h2>🧺 À prévoir au total</h2><ul>${totL.map(([k, n]) => `<li>${cb}<b>${nb(Math.round(n * 100) / 100)}</b><span>${esc(k)}</span></li>`).join('')}</ul></section>` : ''}
${autresDef.length ? `<section class="tot def"><h2>📦 Ce que contiennent les produits</h2>${autresDef.map(a => `<div><b>${nb(a.qte)} × ${esc(a.nom)}</b><p>${DEF.texteCases(a.definition, cb)}</p></div>`).join('')}</section>` : ''}
${totaux0}
${notes.length ? `<div class="notes">${notes.map(([t, v]) => `<p><b>📝 ${esc(t)} :</b> ${esc(v)}</p>`).join('')}</div>` : ''}
<div class="pied"><div>Remarques</div><div>Préparé par</div><div>Livré par</div><div>Reçu par le client</div></div>

</div>
<script>document.querySelectorAll('.pl li:not(.nt),.tot li,.plh,.dfc').forEach(function(l){l.addEventListener('click',function(){l.classList.toggle('on')})});</script>
${auto ? `<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print()}catch(e){}},500)})</script>` : ''}
</body></html>`;
}

module.exports = { bonHtml, compoFixe, nettoyerLivreurs, livreurSms, livreurEmailHtml, livreurPageHtml, mapsUrl, CONTENUS, HORAIRE_DEFAUT, RECAP_HEURE, estPlateau, nomPlateau, nettoyerReglages, commandeDepuis, estCommandePlateaux, pourPersonne, sms, smsTexte, sujet, emailHtml, pageHtml, corpsHtml, recapJour, recapSms, exemple };
