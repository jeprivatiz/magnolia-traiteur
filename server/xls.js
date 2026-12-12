'use strict';
/*
 * Lecture des anciens classeurs Excel (.xls, Excel 97-2003, format BIFF8), sans paquet : Barbara les lit comme les .xlsx
 * (Jean-Luc, 2026-12-12). Renvoie [{ nom, lignes }] comme lireClasseur (server/tableur.js).
 * 1) le fichier est une « boîte » OLE (Compound File) : on en sort le flux « Workbook » ;
 * 2) on parcourt ses enregistrements BIFF : feuilles, chaînes partagées, nombres, textes, formules, dates.
 */

const FIN = 0xfffffffe;

function flux(buf, nomVoulu) {
  if (buf.length < 512 || buf.readUInt32BE(0) !== 0xd0cf11e0) throw new Error('fichier OLE invalide');
  const tailleSec = 1 << buf.readUInt16LE(0x1e), tailleMini = 1 << buf.readUInt16LE(0x20);
  const nbFat = buf.readUInt32LE(0x2c), dir1 = buf.readUInt32LE(0x30), coupure = buf.readUInt32LE(0x38);
  const miniFat1 = buf.readUInt32LE(0x3c), difat1 = buf.readUInt32LE(0x44);
  const sec = n => { const o = 512 + n * tailleSec; return buf.subarray(o, Math.min(buf.length, o + tailleSec)); };
  /* table FAT (DIFAT : 109 cases dans l'en-tête puis secteurs chaînés) */
  const difat = [];
  for (let i = 0; i < 109; i++) { const v = buf.readUInt32LE(0x4c + i * 4); if (v < FIN) difat.push(v); }
  let d = difat1, garde = 0;
  while (d < FIN && garde++ < 10000) { const s = sec(d); for (let i = 0; i < tailleSec / 4 - 1; i++) { const v = s.readUInt32LE(i * 4); if (v < FIN) difat.push(v); } d = s.readUInt32LE(tailleSec - 4); }
  const fat = [];
  for (const n of difat.slice(0, nbFat)) { const s = sec(n); for (let i = 0; i + 4 <= s.length; i += 4) fat.push(s.readUInt32LE(i)); }
  const chaine = (debut, table, lire) => { const out = []; let n = debut, g = 0; while (n < FIN && n < table.length + 1 && g++ < 1e6) { out.push(lire(n)); n = table[n]; } return Buffer.concat(out); };
  const dir = chaine(dir1, fat, sec);
  let racine = null, cible = null;
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const lg = dir.readUInt16LE(o + 0x40), type = dir[o + 0x42];
    const nom = dir.toString('utf16le', o, o + Math.max(0, lg - 2));
    const e = { nom, type, debut: dir.readUInt32LE(o + 0x74), taille: dir.readUInt32LE(o + 0x78) };
    if (type === 5) racine = e;
    if (type === 2 && nomVoulu.includes(nom) && !cible) cible = e;
  }
  if (!cible) throw new Error('classeur introuvable dans le fichier');
  if (cible.taille >= coupure || !racine) return chaine(cible.debut, fat, sec).subarray(0, cible.taille);
  /* petit flux : dans le « mini-flux » de la racine */
  const mini = chaine(racine.debut, fat, sec);
  const miniFat = []; const mf = chaine(miniFat1, fat, sec); for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mf.readUInt32LE(i));
  return chaine(cible.debut, miniFat, n => mini.subarray(n * tailleMini, (n + 1) * tailleMini)).subarray(0, cible.taille);
}

/* nombre « RK » d'Excel */
function rk(v) {
  let n;
  if (v & 2) n = v >> 2; else { const b = Buffer.alloc(8); b.writeUInt32LE(v & 0xfffffffc, 4); n = b.readDoubleLE(0); }
  return v & 1 ? n / 100 : n;
}
const dateExcel = n => { const d = new Date(Math.round((n - 25569) * 864e5)); return isNaN(d) ? String(n) : d.toISOString().slice(0, 10); };
const nombre = n => Number.isInteger(n) ? String(n) : String(+n.toPrecision(12));

function lireXls(buf, { maxFeuilles = 30 } = {}) {
  const wb = flux(buf, ['Workbook', 'Book']);
  if (wb.length < 8 || wb.readUInt16LE(0) !== 0x0809) throw new Error('classeur Excel non reconnu');
  const version = wb.readUInt16LE(4);
  if (version !== 0x0600) throw new Error('classeur Excel trop ancien (antérieur à Excel 97)');
  /* enregistrements */
  const recs = [];
  for (let o = 0; o + 4 <= wb.length;) { const type = wb.readUInt16LE(o), lg = wb.readUInt16LE(o + 2); recs.push({ type, o: o + 4, lg, pos: o }); o += 4 + lg; }
  const data = r => wb.subarray(r.o, r.o + r.lg);
  /* chaînes partagées (SST + CONTINUE) : à chaque CONTINUE, une chaîne coupée repart avec un nouvel octet d'options */
  const sst = [];
  const iSst = recs.findIndex(r => r.type === 0xfc);
  if (iSst >= 0) {
    const morceaux = [data(recs[iSst])];
    for (let j = iSst + 1; j < recs.length && recs[j].type === 0x3c; j++) morceaux.push(data(recs[j]));
    const B = Buffer.concat(morceaux), bornes = new Set(); let acc = 0; for (const m of morceaux) { acc += m.length; bornes.add(acc); }
    const total = B.readUInt32LE(4); let p = 8;
    for (let k = 0; k < total && p < B.length; k++) {
      const cch = B.readUInt16LE(p); let opt = B[p + 2]; p += 3;
      let runs = 0, ext = 0;
      if (opt & 8) { runs = B.readUInt16LE(p); p += 2; }
      if (opt & 4) { ext = B.readUInt32LE(p); p += 4; }
      let s = '', reste = cch;
      while (reste > 0 && p < B.length) {
        let fin = B.length; for (const b of bornes) if (b > p && b < fin) fin = b;
        const large = opt & 1, dispo = Math.floor((fin - p) / (large ? 2 : 1)), n = Math.min(reste, dispo);
        s += large ? B.toString('utf16le', p, p + n * 2) : B.toString('latin1', p, p + n);
        p += n * (large ? 2 : 1); reste -= n;
        if (reste > 0) { opt = B[p]; p += 1; } /* suite dans le CONTINUE suivant */
      }
      p += runs * 4 + ext;
      sst.push(s);
    }
  }
  /* formats de date */
  const formats = new Map(), xfDate = [];
  for (const r of recs) {
    if (r.type === 0x41e) { const d = data(r), id = d.readUInt16LE(0), cch = d.readUInt16LE(2), large = d[4] & 1; formats.set(id, large ? d.toString('utf16le', 5, 5 + cch * 2) : d.toString('latin1', 5, 5 + cch)); }
    if (r.type === 0xe0) { const id = data(r).readUInt16LE(2), code = formats.get(id) || ''; xfDate.push((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (!!code && /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')))); }
  }
  const valeurNum = (n, xf) => xfDate[xf] && n > 0 && n < 2958466 ? dateExcel(n) : nombre(n);
  /* feuilles */
  const feuilles = recs.filter(r => r.type === 0x85).map(r => { const d = data(r), cch = d[6], large = d[7] & 1; return { debut: d.readUInt32LE(0), cachee: d[4] & 3, type: d[5], nom: large ? d.toString('utf16le', 8, 8 + cch * 2) : d.toString('latin1', 8, 8 + cch) }; })
    .filter(f => f.type === 0);
  const out = [];
  for (const f of feuilles.slice(0, maxFeuilles)) {
    const i0 = recs.findIndex(r => r.pos === f.debut);
    if (i0 < 0) continue;
    const lignes = [];
    const poser = (l, c, v) => { while (lignes.length <= l) lignes.push([]); const L = lignes[l]; while (L.length < c) L.push(''); L[c] = v; };
    let enAttente = null;
    for (let j = i0 + 1; j < recs.length && recs[j].type !== 0x0a; j++) {
      const r = recs[j], d = data(r);
      if (r.type === 0xfd && d.length >= 10) poser(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? '');
      else if (r.type === 0x203 && d.length >= 14) poser(d.readUInt16LE(0), d.readUInt16LE(2), valeurNum(d.readDoubleLE(6), d.readUInt16LE(4)));
      else if (r.type === 0x27e && d.length >= 10) poser(d.readUInt16LE(0), d.readUInt16LE(2), valeurNum(rk(d.readInt32LE(6)), d.readUInt16LE(4)));
      else if (r.type === 0xbd && d.length >= 6) { const l = d.readUInt16LE(0), c0 = d.readUInt16LE(2), n = (d.length - 6) / 6; for (let k = 0; k < n; k++) poser(l, c0 + k, valeurNum(rk(d.readInt32LE(4 + k * 6 + 2)), d.readUInt16LE(4 + k * 6))); }
      else if (r.type === 0x204 && d.length >= 9) { const cch = d.readUInt16LE(6), large = d[8] & 1; poser(d.readUInt16LE(0), d.readUInt16LE(2), large ? d.toString('utf16le', 9, 9 + cch * 2) : d.toString('latin1', 9, 9 + cch)); }
      else if (r.type === 0x205 && d.length >= 8) poser(d.readUInt16LE(0), d.readUInt16LE(2), d[7] ? '#ERREUR' : d[6] ? 'VRAI' : 'FAUX');
      else if (r.type === 0x06 && d.length >= 14) {
        const l = d.readUInt16LE(0), c = d.readUInt16LE(2);
        if (d.readUInt16LE(12) === 0xffff) { const t = d[6]; if (t === 0) enAttente = [l, c]; else if (t === 1) poser(l, c, d[8] ? 'VRAI' : 'FAUX'); }
        else poser(l, c, valeurNum(d.readDoubleLE(6), d.readUInt16LE(4)));
      } else if (r.type === 0x207 && enAttente && d.length >= 3) { const cch = d.readUInt16LE(0), large = d[2] & 1; poser(enAttente[0], enAttente[1], large ? d.toString('utf16le', 3, 3 + cch * 2) : d.toString('latin1', 3, 3 + cch)); enAttente = null; }
    }
    out.push({ nom: f.nom, lignes });
  }
  if (!out.length) throw new Error('aucune feuille lisible');
  return out;
}

module.exports = { lireXls };
