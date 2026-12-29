'use strict';
/*
 * La facture (ou l'avoir) en vrai fichier PDF A4 (Jean-Luc, 2026-12-27 : Stéphanie ne pouvait ni télécharger ni partager une facture).
 * Fabriqué par le serveur avec la copie de jsPDF déjà livrée dans public/vendor/pdf : même fichier sur iPhone, Android et ordinateur,
 * texte sélectionnable, sans passer par la fenêtre d'impression. Mêmes informations que views.facturePage ; jamais un prix d'achat.
 */
const fs = require('fs');
const path = require('path');
const { jsPDF } = require('../public/vendor/pdf/jspdf.umd.min.js');
const FAC = require('./factures');
const { euros, dateFr, titreTexte, qteUnite } = require('./util');
const { adaptationsDe, phrase } = require('./regimes');

const VERT = [29, 59, 47], OR = [166, 124, 60], GRIS = [95, 100, 94], NOIR = [31, 42, 36], ROUGE = [165, 42, 36], LIGNE = [226, 216, 195], CREME = [249, 245, 236];
const G = 16, D = 194, L = D - G, BAS = 276; /* marges et bas de page, en mm */

/* les polices standard du PDF ne connaissent que l'alphabet latin (Windows-1252) : espaces fines, signes et émojis sont adaptés */
const net = x => String(x ?? '').replace(/[\u00a0\u2000-\u200a\u202f\u205f]/g, ' ').replace(/[\u2212\u2010\u2011]/g, '-').replace(/\r/g, '').replace(/\t/g, ' ').normalize('NFC')
  .replace(/[^\n\u0020-\u007e\u00a1-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, c => { const s = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /^[\u0020-\u007e]+$/.test(s) ? s : ''; }).replace(/ {2,}/g, ' ').trim();

const nomFichier = f => `${f.type === 'avoir' ? 'Avoir' : 'Facture'}-${String(f.numero || '').replace(/[^0-9A-Za-z-]+/g, '-')}-Magnolia-Traiteur.pdf`;

/* logo de Mon entreprise (PNG ou JPEG envoyé dans la médiathèque), sinon le monogramme doré */
function logo(E, uploadDir) {
  const essais = [], m = /^\/media\/([^/?#]+\.(?:png|jpe?g))$/i.exec(String(E.logo || ''));
  if (m && uploadDir) essais.push(path.join(uploadDir, path.basename(m[1])));
  essais.push(path.join(__dirname, '..', 'public', 'brand', 'monogramme-or.png'));
  for (const p of essais) { try { return { data: new Uint8Array(fs.readFileSync(p)), perso: essais.length > 1 && p === essais[0] }; } catch { /* suivant */ } }
  return null;
}

/* I = views.entrepriseInfos(R) ; t = totaux(f) */
function facturePdf(R, I, f, t, { uploadDir = '', site = '' } = {}) {
  const e = FAC.etat(f), regs = FAC.libelles(f), avoir = f.type === 'avoir', ech = FAC.echeance(f, R.tarifs || {}), P = R.paiement || {};
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: net(`${avoir ? 'Avoir' : 'Facture'} ${f.numero}`), author: net(I.nom), subject: net(f.objet || '') });
  let y = 16;
  const style = (taille, gras = false, coul = NOIR) => { doc.setFont('helvetica', gras ? 'bold' : 'normal'); doc.setFontSize(taille); doc.setTextColor(...coul); };
  const lignes = (txt, larg) => net(txt) ? doc.splitTextToSize(net(txt), larg) : [];
  const ecrire = (txt, x, larg, h, opt) => { for (const s of lignes(txt, larg)) { place(h); doc.text(s, x, y, opt); y += h; } };
  const page = () => { doc.addPage(); y = 20; };
  const place = h => { if (y + h > BAS) { page(); return true; } return false; };
  const trait = yy => { doc.setDrawColor(...LIGNE); doc.setLineWidth(0.25); doc.line(G, yy, D, yy); };

  /* en-tête */
  const im = logo(R.entreprise || {}, uploadDir); let x0 = G;
  if (im) try {
    const p = doc.getImageProperties(im.data), h = Math.min(20, 50 * p.height / p.width), w = h * p.width / p.height;
    doc.addImage(im.data, p.fileType, G, y - 4, w, h, undefined, 'FAST'); x0 = G + w + 4;
  } catch { /* logo illisible : la facture sort quand même */ }
  const yHaut = y;
  if (!im?.perso) { style(17, true, VERT); doc.text('Magnolia', x0, y + 3); style(9, false, OR); doc.text(net(R.sousNom || 'Traiteur'), x0, y + 8); }
  y = yHaut + 21; style(8.5, false, GRIS);
  ecrire(R.adresse, G, 95, 4); ecrire([R.telephone, R.email].filter(Boolean).join(' · '), G, 95, 4);
  const yG = y; y = yHaut + 2;
  style(19, true, VERT); doc.text(net(`${avoir ? 'Avoir' : 'Facture'} ${f.numero || ''}`), D, y, { align: 'right' }); y += 7;
  style(9.5, false, NOIR);
  for (const s of [`Émis${avoir ? '' : 'e'} le ${dateFr(f.date)}`, f.devisNumero ? `Devis ${f.devisNumero}` : '', avoir ? `Annule la facture ${f.factureNumero || ''}` : '', !avoir && ech && e.resteCents ? `Échéance du solde : ${dateFr(ech)}` : ''].filter(Boolean)) { doc.text(net(s), D, y, { align: 'right' }); y += 4.8; }
  const [etat, coul] = avoir ? ['Avoir', VERT] : f.annuleeParAvoir ? ['Annulée par avoir', ROUGE] : f.annulation ? ['Annulée', ROUGE] : e.payee ? ['Acquittée', VERT] : e.regleCents ? ['Acompte reçu', OR] : ['À régler', OR];
  style(10, true, coul); doc.text(net(etat), D, y + 1, { align: 'right' }); y += 6;
  y = Math.max(y, yG) + 2; trait(y); y += 7;

  /* client et objet */
  const yB = y, mil = G + L / 2 + 4;
  style(8, true, OR); doc.text('CLIENT', G, y); doc.text('OBJET', mil, y); y += 5;
  style(10.5, true); ecrire(f.client?.nom, G, L / 2 - 4, 4.8);
  style(9.5); for (const s of [f.client?.societe, ...String(f.client?.adresse || '').split('\n'), f.client?.email]) ecrire(s, G, L / 2 - 4, 4.5);
  const yC = y; y = yB + 5; style(9.5); ecrire(f.objet, mil, L / 2 - 4, 4.5); if (f.livraison) ecrire('Livraison : ' + f.livraison, mil, L / 2 - 4, 4.5);
  y = Math.max(y, yC) + 4;
  if (f.annuleeParAvoir) { style(9.5, true, ROUGE); ecrire(`Cette facture est annulée par l’avoir ${f.annuleeParAvoir.numero}.`, G, L, 5); y += 2; }

  /* lignes */
  const C = { q: 136, pu: 164, tot: D - 2 };
  const entete = () => { doc.setFillColor(...VERT); doc.rect(G, y, L, 7, 'F'); style(8.5, true, [255, 255, 255]); doc.text('Désignation', G + 2, y + 4.7); doc.text('Qté', C.q, y + 4.7, { align: 'right' }); doc.text('PU TTC', C.pu, y + 4.7, { align: 'right' }); doc.text('Total TTC', C.tot, y + 4.7, { align: 'right' }); y += 7; };
  const placeT = h => { if (y + h > BAS) { page(); entete(); } };
  place(24); entete();
  for (const l of f.lignes || []) {
    if (l.type === 'titre') {
      const T = l.note ? `Observation : ${String(l.designation || '').trim()}` : l.designation;
      if (!net(l.designation)) continue;
      style(l.note ? 8.5 : 9.5, !l.note, VERT); const s = lignes(T, L - 4), h = s.length * 4.4 + 3;
      placeT(l.note ? h : h + 10); style(l.note ? 8.5 : 9.5, !l.note, VERT);
      doc.setFillColor(...CREME); doc.rect(G, y, L, h, 'F'); s.forEach((z, i) => doc.text(z, G + 2, y + 4.6 + i * 4.4)); y += h; continue;
    }
    const pct = String(l.remisePct ?? '').replace('.', ','), offert = (l.offert || +l.remisePct >= 100) && !l.promo, baisse = l.remisePct && l.puBaseCents > l.puCents;
    const A = adaptationsDe(l);
    const petits = [l.detail, A.length ? `Adapté à votre demande : ${A.map(phrase).join(' ; ')}.` : '', offert ? 'Offert' : baisse ? `${l.promo ? 'Offre promo' : 'Remise'} -${pct} % (prix habituel ${euros(l.puBaseCents)})` : l.promo && l.puCents < 0 ? 'Offre promo' : ''].filter(Boolean);
    const larg = 98; style(9.5); const a = lignes(titreTexte(l.designation), larg); style(8); const b = petits.flatMap(x => lignes(x, larg));
    /* une ligne au très long détail peut dépasser la page : elle est alors coupée proprement */
    const h = a.length * 4.4 + b.length * 3.7 + 3.4; placeT(Math.min(h, 60)); let yy = y + 4.6;
    style(9.5); doc.text(net(qteUnite(l.qte, l.unite)), C.q, yy, { align: 'right' });
    doc.text(offert && !+l.puCents ? 'Offert' : net(euros(l.puCents)), C.pu, yy, { align: 'right' });
    doc.text(offert && !+l.puCents ? 'Offert' : net(euros(Math.round(l.puCents * l.qte))), C.tot, yy, { align: 'right' });
    const suite = pas => { yy += pas; if (yy > BAS) { page(); entete(); yy = y + 4.6; } };
    for (const z of a) { doc.text(z, G + 2, yy); suite(4.4); }
    for (const z of b) { style(8, false, GRIS); doc.text(z, G + 2, yy); suite(3.7); }
    y = yy - 1.2; trait(y);
  }
  y += 6;

  /* totaux et règlements : un bloc de lignes « libellé … montant » à droite */
  const paire = (lib, val, { gras = false, petit = false } = {}) => {
    const taille = gras ? 11 : petit ? 8.5 : 9.5; style(taille, gras, gras ? VERT : petit ? GRIS : NOIR);
    const s = lignes(lib, 74), h = s.length * 4.4 + 1.2; if (place(h)) style(taille, gras, gras ? VERT : petit ? GRIS : NOIR);
    doc.text(net(val), C.tot, y, { align: 'right' }); s.forEach((z, i) => doc.text(z, 92, y + i * 4.4)); y += h;
  };
  const filet = () => { doc.setDrawColor(...LIGNE); doc.line(92, y - 3.6, D, y - 3.6); y += 1; };
  place(30);
  if (avoir) paire('Montant de l’avoir (TTC)', '- ' + euros(e.ttcCents - (f.dejaRegleCents || 0)), { gras: true });
  else {
    if (t.remiseCents) { paire('Sous-total', euros(t.brutCents)); paire(`Remise${t.remisePct ? ' ' + String(t.remisePct).replace('.', ',') + ' %' : ''}${t.remiseMotif ? ` (${t.remiseMotif})` : ''}`, '- ' + euros(t.remiseCents)); }
    for (const [taux, v] of Object.entries(t.tva)) if (v) paire(`dont TVA ${String(taux).replace('.', ',')} %`, euros(v), { petit: true });
    paire('Total HT', euros(t.htCents), { petit: true }); filet(); paire('Total TTC', euros(t.ttcCents), { gras: true });
    if (regs.length || f.dejaRegleCents || (f.remboursements || []).length) {
      y += 2;
      if (f.dejaRegleCents) paire(f.dejaRegleLibelle || 'Déjà réglé (facture d’acompte)', '- ' + euros(f.dejaRegleCents));
      for (const r of regs) paire(`${r.libelle} versé le ${dateFr(r.date)} (${r.moyen})`, '- ' + euros(r.montantCents));
      for (const r of f.remboursements || []) paire(`Remboursé le ${dateFr(r.date)} (${r.moyen})`, '+ ' + euros(r.montantCents));
      filet(); paire(e.resteCents ? 'Solde restant dû' : 'Solde', euros(e.resteCents), { gras: true });
    }
    if (e.payee && !e.resteCents && !f.annuleeParAvoir && !f.annulation) { place(6); style(9.5, true, VERT); doc.text(net(`Facture entièrement réglée${regs.length ? ' le ' + dateFr(regs[regs.length - 1].date) : ''}. Merci !`), C.tot, y + 1, { align: 'right' }); y += 7; }
  }

  /* règlement du solde */
  if (!avoir && !f.annuleeParAvoir && e.resteCents) {
    y += 3; place(26); style(9.5, true, VERT); ecrire(`Règlement du solde${ech ? ' : au plus tard le ' + dateFr(ech) : ''}`, G, L, 5); style(9);
    if (P.iban) { ecrire(`Par virement · Titulaire : ${P.titulaire || 'Magnolia Traiteur'}`, G, L, 4.5); ecrire(`IBAN : ${P.iban}${P.bic ? '   BIC : ' + P.bic : ''}`, G, L, 4.5); ecrire(`Référence à indiquer : ${f.numero}`, G, L, 4.5); }
    if (/^https:\/\//.test(P.lien || '') && site) ecrire(`Par carte bancaire : ${site}/facture/${f.token}`, G, L, 4.5);
    if (!P.iban && !/^https:\/\//.test(P.lien || '')) ecrire(`Pour régler le solde de ${euros(e.resteCents)}, appelez-nous au ${R.telephone || ''}.`, G, L, 4.5);
  }
  y += 4; style(8, false, GRIS);
  ecrire(f.mentions || (avoir ? 'Avoir valant annulation de la facture citée ci-dessus.' : 'En cas de retard de paiement, pénalités au taux légal et indemnité forfaitaire de 40 € pour frais de recouvrement (clients professionnels). Pas d’escompte pour paiement anticipé.'), G, L, 3.8);

  /* pied de chaque page : mentions légales et numéro de page */
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); trait(281); style(7, false, GRIS);
    lignes(I.mentions, L - 26).slice(0, 3).forEach((s, k) => doc.text(s, G, 284.5 + k * 3.1));
    doc.text(net(`${f.numero || ''} · ${i}/${n}`), D, 284.5, { align: 'right' });
  }
  return Buffer.from(doc.output('arraybuffer'));
}

module.exports = { facturePdf, nomFichier };
