'use strict';
/*
 * Documents envoyés à Barbara avec le bouton 📎 (Jean-Luc, 2026-12-12 : « je voudrais que Barbara puisse lire les tableaux Excel
 * et tous les contenus des documents qu'on lui enverra pour qu'elle puisse les traiter »).
 * - Excel (.xlsx, toutes les feuilles), CSV, Word (.docx), PowerPoint (.pptx), OpenDocument (.ods/.odt), texte (.txt, .md, .json, .html…) :
 *   le texte et les tableaux sont tirés ici, sans paquet (zip lu par server/tableur.js).
 * - PDF et images : envoyés tels quels à Claude (blocs document / image), qui lit aussi les scans et les photos.
 * - Anciens classeurs .xls (Excel 97-2003) : lus par server/xls.js.
 * - Anciens formats .doc / .ppt, Pages / Numbers : message clair (les enregistrer en .xlsx / .docx / PDF).
 * Chaque document est gardé 7 jours dans le dossier privé du serveur, par compte : Barbara peut y revenir à chaque question
 * de la conversation (et après une mise en ligne, qui redémarre le serveur).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { lireClasseur, lireCsv, lireZip } = require('./tableur');
const { lireXls } = require('./xls');

const MAX_OCTETS = 15 * 1024 * 1024;      /* 15 Mo par fichier */
const MAX_TEXTE = 150000;                 /* caractères gardés par document (≈ 40 000 mots) */
const DUREE = 7 * 864e5;
const IMAGES = { 'image/jpeg': 1, 'image/png': 1, 'image/gif': 1, 'image/webp': 1 };

const ext = nom => (String(nom || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/) || [])[1] || '';
const deXml = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e.toLowerCase()]);
const erreur = texte => Object.assign(new Error(texte), { code: 'bad', texte });

function decoderTexte(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
/* tableau → lignes lisibles « L3 : a | b | c » (lignes vides et cases vides de fin retirées) */
function tableauTexte(lignes, max = 4000) {
  const out = []; let n = 0;
  lignes.forEach((l, i) => {
    const c = (l || []).map(x => String(x ?? '').replace(/\s+/g, ' ').trim());
    while (c.length && !c[c.length - 1]) c.pop();
    if (!c.length) return;
    n++;
    if (out.length < max) out.push('L' + (i + 1) + ' : ' + c.join(' | '));
  });
  return { texte: out.join('\n'), lignes: n, coupe: n > out.length };
}
/* Word : paragraphes et tableaux dans l'ordre du document */
function docxTexte(buf) {
  const lire = lireZip(buf);
  const xml = lire('word/document.xml');
  if (!xml) throw erreur('Ce fichier Word est illisible (word/document.xml introuvable).');
  const para = p => deXml(p.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<[^>]+>/g, (m, t) => t ?? '')).trim();
  const out = [];
  const corps = (xml.match(/<w:body>([\s\S]*)<\/w:body>/) || [, xml])[1];
  for (const m of corps.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
    const b = m[0];
    if (b.startsWith('<w:tbl>')) {
      const lignes = [...b.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map(r => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c => [...c[0].matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(p => para(p[0])).filter(Boolean).join(' / ')));
      if (lignes.length) out.push('[Tableau]\n' + lignes.map(l => l.join(' | ')).join('\n') + '\n[Fin du tableau]');
    } else { const t = para(b); if (t) out.push((/<w:pStyle w:val="(Titre|Heading)/i.test(b) ? '## ' : '') + t); }
  }
  return out.join('\n');
}
/* PowerPoint : texte de chaque diapositive */
function pptxTexte(buf) {
  const lire = lireZip(buf), out = [];
  for (let i = 1; i <= 300; i++) {
    const x = lire('ppt/slides/slide' + i + '.xml'); if (!x) break;
    const t = [...x.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)].map(p => deXml([...p[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(m => m[1]).join(''))).filter(s => s.trim());
    out.push('## Diapositive ' + i + '\n' + t.join('\n'));
  }
  if (!out.length) throw erreur('Cette présentation ne contient aucune diapositive lisible.');
  return out.join('\n\n');
}
/* OpenDocument (LibreOffice) : texte (.odt) ou tableur (.ods) */
function odfTexte(buf, tableur) {
  const x = lireZip(buf)('content.xml');
  if (!x) throw erreur('Ce fichier OpenDocument est illisible.');
  const txt = s => deXml(s.replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n').replace(/<text:s(?: text:c="(\d+)")?\/>/g, (m, n) => ' '.repeat(+n || 1)).replace(/<[^>]+>/g, ''));
  if (!tableur) return [...x.matchAll(/<text:(h|p)\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:\1>)/g)].map(m => (m[1] === 'h' ? '## ' : '') + txt(m[2] || '')).filter(s => s.trim()).join('\n');
  const feuilles = [];
  for (const t of x.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    const nom = deXml((t[1].match(/table:name="([^"]*)"/) || [])[1] || 'Feuille');
    const lignes = [];
    for (const r of t[2].matchAll(/<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
      const rep = Math.min(+((r[1].match(/number-rows-repeated="(\d+)"/) || [])[1] || 1), 50);
      const cells = [];
      for (const c of (r[2] || '').matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
        const n = Math.min(+((c[1].match(/number-columns-repeated="(\d+)"/) || [])[1] || 1), 100);
        const v = c[2] ? [...c[2].matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map(p => txt(p[1])).join(' / ') : '';
        for (let k = 0; k < n; k++) cells.push(v);
      }
      for (let k = 0; k < rep; k++) lignes.push(cells);
    }
    feuilles.push({ nom, lignes });
  }
  return feuilles;
}
function feuillesTexte(feuilles) {
  let total = 0, coupe = false;
  const parts = feuilles.map(f => { const t = tableauTexte(f.lignes); total += t.lignes; coupe = coupe || t.coupe; return '## Feuille « ' + f.nom + ' » (' + t.lignes + ' ligne' + (t.lignes > 1 ? 's' : '') + ' remplie' + (t.lignes > 1 ? 's' : '') + (t.coupe ? ', seules les 4 000 premières sont lues' : '') + ')\n' + (t.texte || '(vide)'); });
  return { texte: parts.join('\n\n'), apercu: feuilles.length + ' feuille' + (feuilles.length > 1 ? 's' : '') + ' · ' + total.toLocaleString('fr-FR') + ' ligne' + (total > 1 ? 's' : '') + (coupe ? ' (tableau très long : début lu)' : '') };
}

/* XML Excel 2003 (SpreadsheetML) : <Worksheet ss:Name><Table><Row><Cell ss:Index><Data> */
function spreadsheetMl(t) {
  const x = t.replace(/<(\/?)[A-Za-z][\w.-]*:(?=[A-Za-z])/g, '<$1');
  return [...x.matchAll(/<Worksheet\b([^>]*)>([\s\S]*?)<\/Worksheet>/g)].map(w => {
    const lignes = []; let li = 0;
    for (const r of w[2].matchAll(/<Row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Row>)/g)) {
      const ix = +((r[1].match(/\bIndex="(\d+)"/) || [])[1] || 0); li = ix ? ix - 1 : li;
      const cells = []; let c = 0;
      for (const k of (r[2] || '').matchAll(/<Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/g)) {
        const ci = +((k[1].match(/\bIndex="(\d+)"/) || [])[1] || 0); c = ci ? ci - 1 : c;
        cells[c] = deXml(((k[2] || '').match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/) || [])[1] || '').replace(/<[^>]+>/g, '').replace(/T00:00:00(\.000)?$/, '');
        c++;
      }
      lignes[li] = Array.from(cells, v => v ?? ''); li++;
    }
    return { nom: deXml((w[1].match(/\bName="([^"]*)"/) || [])[1] || 'Feuille'), lignes: Array.from(lignes, l => l || []) };
  });
}
/* tableau(x) d'une page HTML */
function tablesHtml(t) {
  const cel = s => deXml(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  return [...t.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((tb, i) => ({ nom: 'Tableau ' + (i + 1), lignes: [...tb[0].matchAll(/<tr\b[\s\S]*?(?=<tr\b|<\/table>)/gi)].map(r => [...r[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi)].map(c => cel(c[1]))) })).filter(f => f.lignes.some(l => l.some(Boolean)));
}

/* fichier reçu → document prêt pour Barbara : { genre, texte } ou { genre, bloc } (pdf / image en base64) */
function lireDocument({ nom = '', type = '', octets }) {
  const buf = Buffer.isBuffer(octets) ? octets : Buffer.from(octets || '');
  if (!buf.length) throw erreur('Le fichier « ' + nom + ' » est vide.');
  if (buf.length > MAX_OCTETS) throw erreur('Le fichier « ' + nom + ' » est trop lourd (' + Math.round(buf.length / 1048576) + ' Mo) : 15 Mo au maximum. Envoyez une partie, ou enregistrez-le en PDF plus léger.');
  const e = ext(nom), zip = buf[0] === 0x50 && buf[1] === 0x4b, pdf = buf.subarray(0, 5).toString('latin1') === '%PDF-';
  const u32 = buf.length >= 4 ? buf.readUInt32BE(0) : 0, ole = u32 === 0xd0cf11e0; /* anciens fichiers Office (.xls, .doc, .ppt) */
  const mime = String(type || '').toLowerCase();
  const img = buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : u32 === 0x89504e47 ? 'image/png' : buf.subarray(0, 4).toString('latin1') === 'GIF8' ? 'image/gif' : buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : '';
  try {
    if (pdf) return { genre: 'pdf', bloc: { media: 'application/pdf', data: buf.toString('base64') }, apercu: 'PDF · ' + Math.max(1, (buf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length) + ' page(s)' };
    if (img) return { genre: 'image', bloc: { media: img, data: buf.toString('base64') }, apercu: 'image' };
    if (/^(heic|heif)$/.test(e) || /heic|heif/.test(mime)) throw erreur('Cette photo est au format HEIC (iPhone) et n’a pas pu être convertie : envoyez-la depuis Safari, ou faites une capture d’écran de la photo.');
    if (ole && buf.includes(Buffer.from('EncryptedPackage', 'utf16le'))) throw erreur('« ' + nom + ' » est protégé par un mot de passe : ouvrez-le, retirez le mot de passe (Fichier › Informations › Protéger le classeur), enregistrez, puis renvoyez-le.');
    if (ole && e !== 'doc' && e !== 'ppt') { try { const f = feuillesTexte(lireXls(buf)); return { genre: 'excel', texte: f.texte, apercu: f.apercu }; } catch (x) { if (e === 'xls') throw erreur('Je n’ai pas pu lire ce vieux classeur Excel « ' + nom + ' » (' + x.message + '). Ouvrez-le et faites Fichier › Enregistrer sous › Classeur Excel (.xlsx), puis renvoyez-le.'); } }
    if (ole) throw erreur('« ' + nom + ' » est un ancien format Office (' + (e ? '.' + e : 'xls / doc / ppt') + ') que je ne sais pas lire. Ouvrez-le et faites Fichier › Enregistrer sous › ' + (e === 'doc' ? 'Document Word (.docx)' : e === 'ppt' ? 'Présentation PowerPoint (.pptx) ou PDF' : 'Classeur Excel (.xlsx)') + ', puis renvoyez-le.');
    if (/^(pages|numbers|key)$/.test(e)) throw erreur('« ' + nom + ' » vient d’Apple ' + { pages: 'Pages', numbers: 'Numbers', key: 'Keynote' }[e] + ' : exportez-le en ' + { pages: 'Word ou PDF', numbers: 'Excel', key: 'PDF' }[e] + ' (Fichier › Exporter vers), puis renvoyez-le.');
    if (zip) {
      if (e === 'docx' || e === 'docm' || e === 'dotx' || (!e && lireZip(buf)('word/document.xml'))) return { genre: 'word', texte: docxTexte(buf) };
      if (e === 'pptx' || e === 'pptm') return { genre: 'powerpoint', texte: pptxTexte(buf) };
      if (e === 'odt') return { genre: 'texte', texte: odfTexte(buf, false) };
      if (e === 'ods') { const f = feuillesTexte(odfTexte(buf, true)); return { genre: 'excel', texte: f.texte, apercu: f.apercu }; }
      if (e === 'xlsx' || e === 'xlsm' || e === 'xltx' || lireZip(buf)('xl/workbook.xml') || lireZip(buf)('_rels/.rels')) {
        let feuilles;
        try { feuilles = lireClasseur(buf); } catch (x) { throw erreur('Je n’ai pas pu ouvrir le classeur « ' + nom + ' » (' + String(x.message || x).slice(0, 120) + '). Ouvrez-le dans Excel et faites Fichier › Enregistrer sous › Classeur Excel (.xlsx), ou envoyez-le en PDF.'); }
        const f = feuillesTexte(feuilles);
        if (!feuilles.some(x => x.lignes.some(l => l.some(v => String(v ?? '').trim())))) throw erreur('Le classeur « ' + nom + ' » s’ouvre mais je n’y trouve aucune case remplie (' + feuilles.length + ' feuille' + (feuilles.length > 1 ? 's' : '') + '). S’il contient seulement des images ou des graphiques, envoyez-le en PDF.');
        return { genre: 'excel', texte: f.texte, apercu: f.apercu };
      }
      throw erreur('« ' + nom + ' » est une archive que je ne sais pas ouvrir. Envoyez plutôt un Excel, un Word, un PDF ou une image.');
    }
    if (e === 'csv' || e === 'tsv' || /csv/.test(mime)) { const f = feuillesTexte([{ nom: nom || 'CSV', lignes: lireCsv(buf) }]); return { genre: 'excel', texte: f.texte, apercu: f.apercu }; }
    /* texte : on refuse ce qui ressemble à un fichier binaire */
    const t = decoderTexte(buf);
    /* « faux » Excel : export de logiciel ou de site en XML Excel 2003 ou en page HTML, souvent nommé .xls */
    if (/<Workbook\b[^>]*urn:schemas-microsoft-com:office:spreadsheet/i.test(t.slice(0, 5000))) { const f = feuillesTexte(spreadsheetMl(t)); return { genre: 'excel', texte: f.texte, apercu: f.apercu }; }
    if (/<table\b/i.test(t) && (/^(xls|xlsx)$/.test(e) || /<html\b/i.test(t.slice(0, 3000)))) { const f = tablesHtml(t); if (f.length) { const r = feuillesTexte(f); return { genre: 'excel', texte: r.texte, apercu: r.apercu }; } }
    if (/^(xlsx|xlsm)$/.test(e)) throw erreur('« ' + nom + ' » porte le nom d’un Excel mais n’en est pas un (fichier abîmé ou mal téléchargé). Ouvrez-le dans Excel et faites Fichier › Enregistrer sous › Classeur Excel (.xlsx), ou envoyez-le en PDF.');
    const bizarres = (t.slice(0, 4000).match(/[\u0000-\u0008\u000e-\u001f�]/g) || []).length;
    if (bizarres > 20) throw erreur('Je ne sais pas lire « ' + nom + ' ». Envoyez un Excel (.xlsx, .csv), un Word (.docx), un PDF, une image ou un texte.');
    const html = e === 'html' || e === 'htm' || /html/.test(mime);
    return { genre: 'texte', texte: html ? deXml(t.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim() : t };
  } catch (err) {
    if (err.code === 'bad') throw err;
    throw erreur('Je n’ai pas pu lire « ' + nom + ' » (' + String(err.message || err).slice(0, 120) + '). Essayez de l’enregistrer en PDF, puis renvoyez-le.');
  }
}

/* rangement par compte, dans le dossier privé (jamais servi au public) */
function createDocuments({ dir, log = console }) {
  const dossier = uid => path.join(dir, String(uid || 'x').replace(/[^A-Za-z0-9_-]/g, '_'));
  function nettoyer(uid) {
    try { for (const f of fs.readdirSync(dossier(uid))) { const p = path.join(dossier(uid), f); if (Date.now() - fs.statSync(p).mtimeMs > DUREE) fs.unlinkSync(p); } } catch { /* */ }
  }
  function ajouter(uid, { nom, type, octets }) {
    const lu = lireDocument({ nom, type, octets });
    let texte = lu.texte != null ? String(lu.texte).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim() : null;
    if (texte != null && !texte) throw erreur('Le fichier « ' + nom + ' » ne contient aucun texte lisible. Si c’est un scan, envoyez-le en PDF ou en photo.');
    const long = texte != null ? texte.length : 0;
    if (texte != null && texte.length > MAX_TEXTE) texte = texte.slice(0, MAX_TEXTE) + '\n[… document coupé ici : il est trop long pour être lu en entier]';
    const id = 'doc_' + crypto.randomBytes(9).toString('base64url');
    const doc = { id, nom: String(nom || 'document').slice(0, 160), genre: lu.genre, at: new Date().toISOString(), octets: (Buffer.isBuffer(octets) ? octets : Buffer.from(octets || '')).length, apercu: lu.apercu || (texte != null ? long.toLocaleString('fr-FR') + ' caractères' : lu.genre), ...(texte != null ? { texte } : { bloc: lu.bloc }) };
    nettoyer(uid);
    fs.mkdirSync(dossier(uid), { recursive: true });
    fs.writeFileSync(path.join(dossier(uid), id + '.json'), JSON.stringify(doc));
    log.info?.('[barbara] document lu : ' + doc.genre + ', ' + doc.apercu);
    return doc;
  }
  function lire(uid, id) {
    if (!/^doc_[A-Za-z0-9_-]{6,30}$/.test(String(id || ''))) return null;
    try { return JSON.parse(fs.readFileSync(path.join(dossier(uid), id + '.json'), 'utf8')); } catch { return null; }
  }
  return { ajouter, lire };
}

/* blocs à joindre au message pour Claude : PDF / image tels quels, le reste en texte */
function blocsPourIa(docs) {
  const blocs = []; let nImg = 0;
  for (const d of docs) {
    const tete = `[Document joint par la personne : « ${d.nom} » (${d.genre === 'image' && d.bloc ? 'image n° ' + ++nImg : d.genre}${d.apercu ? ', ' + d.apercu : ''})]`;
    if (d.bloc && d.genre === 'pdf') blocs.push({ type: 'text', text: tete }, { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.bloc.data }, title: d.nom.slice(0, 200) });
    else if (d.bloc && IMAGES[d.bloc.media]) blocs.push({ type: 'text', text: tete }, { type: 'image', source: { type: 'base64', media_type: d.bloc.media, data: d.bloc.data } });
    else blocs.push({ type: 'text', text: tete + '\n' + (d.texte || '') + '\n[Fin du document « ' + d.nom + ' »]' });
  }
  return blocs;
}

module.exports = { lireDocument, createDocuments, blocsPourIa, MAX_OCTETS, docxTexte, tableauTexte };
