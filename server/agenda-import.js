'use strict';
/* Import d'agendas dans l'Agenda du CRM (Jean-Luc, 2026-12-11 : passage de Teamleader au CRM Magnolia).
   Deux formats :
   - l'export PDF du calendrier de Teamleader (« Agenda_<nom du calendrier>_(…).pdf », tableau Date / Heure / Type / Description) ;
   - un fichier .ics (Google Agenda, iPhone, Outlook… : Teamleader se synchronise avec Google Agenda).
   Chaque fichier va dans l'agenda d'un commercial ou de toute l'équipe (commerciaux vides = toute l'équipe).
   Sans doublon : chaque rendez-vous a un identifiant tiré de sa date, son heure et son titre (le même rendez-vous
   importé deux fois, ou présent dans deux calendriers, reste un seul rendez-vous ; les personnes s'additionnent).
   Annulable : chaque import garde la liste des rendez-vous créés et l'état d'avant de ceux qu'il a modifiés.
   Les rendez-vous importés n'ont pas de client : aucun rappel SMS ne part pour eux (rappelsRdv ne traite que les appels/visios clients). */
const zlib = require('zlib');
const crypto = require('crypto');

/* ---------- PDF (produit par FPDF chez Teamleader : texte simple « x y Td (texte) Tj », polices WinAnsi) ---------- */
const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
function chainePdf(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (c === '\\') {
      const n = s[++i];
      if (n === undefined) break;
      if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1] || '')) o += s[++i]; c = String.fromCharCode(parseInt(o, 8) & 255); }
      else if (n === '\r' || n === '\n') { if (n === '\r' && s[i + 1] === '\n') i++; continue; }
      else c = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[n] ?? n;
    }
    const code = c.charCodeAt(0);
    out += CP1252[code] || c;
  }
  return out;
}
/* textes posés sur chaque page : [{ page, x, y, t }] */
function textesPdf(buf) {
  const bin = buf.toString('latin1'), pages = [];
  const re = /stream\r?\n/g; let m;
  while ((m = re.exec(bin))) {
    const debut = m.index + m[0].length, fin = bin.indexOf('endstream', debut);
    if (fin < 0) break;
    const dict = bin.slice(Math.max(0, bin.lastIndexOf('obj', m.index) - 20), m.index);
    let raw = Buffer.from(bin.slice(debut, fin).replace(/\r?\n$/, ''), 'latin1');
    if (/FlateDecode/.test(dict)) { try { raw = zlib.inflateSync(raw); } catch { try { raw = zlib.inflateRawSync(raw.subarray(2)); } catch { continue; } } }
    else if (/\/Filter/.test(dict)) continue;
    const txt = raw.toString('latin1');
    if (!/\bBT\b/.test(txt) || !/Tj/.test(txt)) continue;
    const items = [], r2 = /BT\s+([\d.-]+)\s+([\d.-]+)\s+Td\s+\(((?:\\.|[^\\)])*)\)\s*Tj/g; let k;
    while ((k = r2.exec(txt))) items.push({ x: +k[1], y: +k[2], t: chainePdf(k[3]) });
    if (items.length) pages.push(items);
  }
  return pages.flatMap((items, p) => items.map(i => ({ page: p, ...i })));
}
const sansAccent = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nettoie = t => String(t || '').replace(/\s+/g, ' ').trim();
/* « TAYLOR CONGES - TAYLOR CONGES » (titre - description identiques chez Teamleader) → « TAYLOR CONGES » */
function sansRepetition(t) {
  const s = nettoie(t), m = s.match(/^(.+?) - (.+)$/);
  if (m && nettoie(m[1]).toLowerCase() === nettoie(m[2]).toLowerCase()) return nettoie(m[1]);
  return s;
}
function lirePdfTeamleader(buf) {
  const T = textesPdf(buf);
  if (!T.length) throw new Error('Ce PDF ne contient pas de texte lisible. Exportez le calendrier depuis Teamleader (bouton d’export du Calendrier).');
  /* nom du calendrier : sous « Calendrier », en haut à droite de la première page */
  const p0 = T.filter(i => i.page === 0).sort((a, b) => b.y - a.y);
  const iCal = p0.findIndex(i => i.t.trim() === 'Calendrier');
  const calendrier = iCal >= 0 && p0[iCal + 1] && p0[iCal + 1].x > 250 ? nettoie(p0[iCal + 1].t) : '';
  /* colonnes du tableau « Planifié » : positions des en-têtes Date / Heure / Type / Description */
  const ent = n => T.find(i => i.t.trim() === n);
  const cD = ent('Date'), cH = ent('Heure'), cT = ent('Type'), cX = ent('Description');
  if (!cD || !cH || !cX) throw new Error('Ce PDF ne ressemble pas à un export de calendrier Teamleader (colonnes Date, Heure, Description introuvables).');
  const col = x => { const L = [['date', cD.x], ['heure', cH.x], ['type', cT ? cT.x : (cH.x + cX.x) / 2], ['desc', cX.x]]; return L.reduce((b, c) => Math.abs(c[1] - x) < Math.abs(b[1] - x) ? c : b)[0]; };
  /* lignes dans l'ordre de lecture ; on s'arrête à « Pas encore planifié » (tâches sans date) */
  const lignes = new Map();
  for (const i of T) { const k = i.page * 10000 + Math.round((900 - i.y) * 2); if (!lignes.has(k)) lignes.set(k, []); lignes.get(k).push(i); }
  const ordre = [...lignes.keys()].sort((a, b) => a - b);
  const evts = []; let cur = null, dansPlanifie = false, sansDate = 0, finPlanifie = false;
  for (const k of ordre) {
    const L = lignes.get(k).sort((a, b) => a.x - b.x), tout = L.map(i => i.t).join(' ').trim();
    if (/^Planifi[ée]$/i.test(tout)) { dansPlanifie = true; continue; }
    if (/^Pas encore planifi/i.test(tout)) { finPlanifie = true; cur = null; continue; }
    if (/Généré le|Page \d+ \/ \d+/.test(tout) || /^Agenda_/.test(tout)) continue;
    if (L.some(i => i.t.trim() === 'Date') && L.some(i => i.t.trim() === 'Description')) continue;
    if (L.some(i => i.t.trim() === 'Échéance')) continue;
    if (finPlanifie) { /* « Pas encore planifié » : seulement compter (pas de date = rien à poser dans l'agenda) */
      const d = L.find(i => /^\d{2}\/\d{2}\/\d{4}$/.test(i.t.trim())), titre = sansRepetition(L.filter(i => i !== d).map(i => i.t).join(' '));
      if (!titre) continue;
      if (!d) { sansDate++; continue; }
      const [j, mo, a] = d.t.trim().split('/');
      evts.push({ date: `${a}-${mo}-${j}`, heure: '', heureFin: '', type: 'Tâche', titre, description: '', lieu: '', participants: [], echeance: true });
      continue;
    }
    if (!dansPlanifie) continue;
    const parCol = { date: '', heure: '', type: '', desc: '' };
    for (const i of L) parCol[col(i.x)] += (parCol[col(i.x)] ? ' ' : '') + i.t;
    const dm = parCol.date.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dm) {
      const hm = parCol.heure.match(/(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?/);
      cur = { date: `${dm[3]}-${dm[2]}-${dm[1]}`, heure: hm ? `${hm[1].padStart(2, '0')}:${hm[2]}` : '', heureFin: hm && hm[3] ? `${hm[3].padStart(2, '0')}:${hm[4]}` : '', type: nettoie(parCol.type), lignes: [nettoie(parCol.desc)].filter(Boolean) };
      evts.push(cur);
    } else if (cur) {
      if (parCol.type.trim()) cur.type = (cur.type + parCol.type.trim()).replace(/\s+/g, ' ');
      if (parCol.desc.trim()) cur.lignes.push(nettoie(parCol.desc));
    }
  }
  const sortie = evts.map(e => {
    if (e.echeance) return e;
    /* « Interne : … » et « Localisation : … » peuvent tenir sur plusieurs lignes ; le nom du calendrier figure dans la liste Interne */
    let zone = 'desc'; const desc = [], interneL = [], lieuL = [];
    for (const l of e.lignes) {
      if (/^Interne\s*:/i.test(l)) { zone = 'interne'; interneL.push(l.replace(/^Interne\s*:\s*/i, '')); continue; }
      if (/^Externe\s*:/i.test(l)) { zone = 'externe'; continue; }
      if (/^Localisation\s*:/i.test(l)) { zone = 'lieu'; lieuL.push(l.replace(/^Localisation\s*:\s*/i, '')); continue; }
      if (zone === 'desc') desc.push(l); else if (zone === 'interne') interneL.push(l); else if (zone === 'lieu') lieuL.push(l);
    }
    const calCle = sansAccent(calendrier).replace(/\s+/g, ' ');
    const vus = new Set(), participants = [];
    for (const x of interneL.join(' ').split(',').map(t => nettoie(t.replace(/\*/g, '-'))).filter(Boolean)) { const k = sansAccent(x); if ((calCle && k === calCle) || vus.has(k)) continue; vus.add(k); participants.push(x); }
    const reste = desc.filter(l => !(calendrier && l === calendrier)), lieu = lieuL.join(' ');
    return { date: e.date, heure: e.heure, heureFin: e.heureFin, type: /rendez/i.test(e.type) ? 'Rendez-vous' : e.type || '', titre: sansRepetition(reste[0] || e.type || 'Rendez-vous'), description: reste.slice(1).join('\n'), lieu: nettoie(lieu), participants };
  });
  return { format: 'Teamleader (PDF)', calendrier, evenements: sortie, sansDate };
}

/* ---------- ICS ---------- */
function decIcs(v) { return String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1'); }
/* heure murale à Paris d'un instant UTC */
function versParis(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}
/* décalage d'un fuseau à un instant donné (pour un DTSTART;TZID=America/… par exemple) */
function instantDans(tz, y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess)).map(x => [x.type, x.value]));
    const vu = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    return guess - (vu - guess);
  } catch { return null; }
}
function dateIcs(val, params) {
  const m = String(val || '').match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}`, heure: '', journee: true };
  if (m[7]) return versParis(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  const tz = (params.match(/TZID=([^;:]+)/i) || [])[1];
  if (tz && !/Paris|Brussels|Bruxelles|Romance|W\. Europe|Europe\/(Paris|Brussels|Amsterdam|Berlin|Madrid|Rome|Luxembourg|Monaco|Zurich)/i.test(tz)) {
    const ms = instantDans(tz.replace(/^"|"$/g, ''), +m[1], +m[2], +m[3], +m[4], +m[5]);
    if (ms != null) return versParis(ms);
  }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, heure: `${m[4]}:${m[5]}` };
}
function lireIcs(texte) {
  const lignes = String(texte).replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  if (!lignes.some(l => /^BEGIN:VCALENDAR/i.test(l))) throw new Error('Ce fichier n’est pas un agenda .ics.');
  let calendrier = '', cur = null, recurrents = 0;
  const evts = [];
  for (const l of lignes) {
    const i = l.indexOf(':'); if (i < 0) continue;
    const tete = l.slice(0, i), val = l.slice(i + 1), nom = tete.split(';')[0].toUpperCase(), params = tete.slice(nom.length);
    if (nom === 'X-WR-CALNAME' && !cur) calendrier = nettoie(decIcs(val));
    else if (nom === 'BEGIN' && /^VEVENT$/i.test(val.trim())) cur = { participants: [] };
    else if (nom === 'END' && /^VEVENT$/i.test(val.trim()) && cur) { evts.push(cur); cur = null; }
    else if (cur) {
      if (nom === 'UID') cur.uid = val.trim();
      else if (nom === 'SUMMARY') cur.titre = nettoie(decIcs(val));
      else if (nom === 'DESCRIPTION') cur.description = decIcs(val).trim();
      else if (nom === 'LOCATION') cur.lieu = nettoie(decIcs(val));
      else if (nom === 'DTSTART') cur.debut = dateIcs(val, params);
      else if (nom === 'DTEND') cur.fin = dateIcs(val, params);
      else if (nom === 'STATUS') cur.statut = val.trim().toUpperCase();
      else if (nom === 'RRULE') cur.rrule = val.trim();
      else if (nom === 'RECURRENCE-ID') cur.exception = true;
      else if (nom === 'ATTENDEE') { const cn = (params.match(/CN="?([^";:]+)"?/i) || [])[1]; if (cn) cur.participants.push(nettoie(cn)); }
    }
  }
  const sortie = [];
  for (const e of evts) {
    if (!e.debut || e.statut === 'CANCELLED') continue;
    if (e.rrule) recurrents++;
    sortie.push({ uid: e.uid || '', date: e.debut.date, heure: e.debut.heure, heureFin: e.fin && !e.fin.journee && e.fin.date === e.debut.date ? e.fin.heure : '', type: 'Rendez-vous', titre: e.titre || 'Rendez-vous', description: e.description || '', lieu: e.lieu || '', participants: e.participants, recurrent: !!e.rrule });
  }
  return { format: 'Agenda .ics', calendrier, evenements: sortie, sansDate: 0, recurrents };
}

function lireFichier(nom, buf) {
  const debut = buf.subarray(0, 1024).toString('latin1');
  if (debut.startsWith('%PDF')) return lirePdfTeamleader(buf);
  if (/BEGIN:VCALENDAR/i.test(debut) || /\.ics$/i.test(nom || '')) return lireIcs(buf.toString('utf8').replace(/^﻿/, ''));
  throw new Error('Format non reconnu : envoyez l’export PDF du calendrier Teamleader ou un fichier .ics.');
}

/* ---------- import dans la collection rdv ---------- */
const cleEvt = e => sansAccent(`${e.date}|${e.heure || ''}|${e.titre || ''}`).replace(/[^a-z0-9|:-]+/g, ' ').replace(/\s+/g, ' ').trim();
const idRdv = e => 'imp_' + crypto.createHash('sha1').update(cleEvt(e)).digest('hex').slice(0, 14);
const s = (v, n) => String(v ?? '').slice(0, n);
const dureeMin = (h1, h2) => { if (!h1 || !h2) return 0; const [a, b] = h1.split(':').map(Number), [c, d] = h2.split(':').map(Number); const m = c * 60 + d - (a * 60 + b); return m > 0 && m <= 24 * 60 ? m : 0; };
/* toute l'équipe = liste vide ; sinon on additionne les personnes (un rendez-vous partagé reste « toute l'équipe ») */
const fusionCom = (a, b) => (!a || !a.length || !b.length) ? [] : [...new Set([...a, ...b])];

function routes(A, { store, sameSite, json, wrap, audit, multer, peut }) {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
  /* 1) lecture du fichier : rien n'est enregistré, on montre ce qui sera importé */
  A.post('/actions/agenda-import/analyser', sameSite, (req, res, next) => upload.single('fichier')(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (30 Mo maximum).' : 'Envoi impossible.' }) : next()), wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choisissez un fichier.' });
    let r;
    try { r = lireFichier(req.file.originalname, req.file.buffer); } catch (e) { return res.status(400).json({ error: e.message }); }
    const existants = new Set((await store.list('rdv')).map(d => d.id));
    r.evenements = r.evenements.filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.date)).map(e => ({ ...e, id: idRdv(e), dejaLa: existants.has(idRdv(e)) }));
    res.json({ fichier: s(req.file.originalname, 200), ...r });
  }));
  /* 2) import : les rendez-vous choisis vont dans l'agenda (de « pour », ou de toute l'équipe) */
  A.post('/actions/agenda-import', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, pour = s(b.pour, 80).trim(), commerciaux = pour ? [pour] : [];
    const L = (Array.isArray(b.evenements) ? b.evenements : []).slice(0, 5000).filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && (!e.heure || /^\d{2}:\d{2}$/.test(e.heure)));
    if (!L.length) return res.status(400).json({ error: 'Aucun rendez-vous à importer.' });
    const impId = 'ai_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    const now = new Date().toISOString(), par = req.ctx.name || req.ctx.email || '';
    let crees = 0, maj = 0, idem = 0;
    const creesIds = [];
    for (const e0 of L) {
      const e = { date: e0.date, heure: s(e0.heure, 5), heureFin: /^\d{2}:\d{2}$/.test(e0.heureFin || '') ? e0.heureFin : '', titre: s(nettoie(e0.titre), 300) || 'Rendez-vous', description: s(e0.description, 4000), lieu: s(e0.lieu, 300), type: s(e0.type, 40), participants: (Array.isArray(e0.participants) ? e0.participants : []).map(x => s(nettoie(x), 80)).filter(Boolean).slice(0, 30) };
      const id = idRdv(e), avant = await store.get('rdv/' + id);
      const detail = [e.description, e.lieu ? '📍 ' + e.lieu : '', e.participants.length ? 'Avec ' + e.participants.join(', ') : ''].filter(Boolean).join('\n');
      const nouveau = { id, titre: `${e.heure ? e.heure + ' · ' : ''}${e.titre}`, date: e.date, heure: e.heure, heureFin: e.heureFin, duree: dureeMin(e.heure, e.heureFin) || undefined, motif: [e.titre, e.description].filter(Boolean).join('\n'), detail, lieu: e.lieu, participants: e.participants, typeImport: e.type, statut: 'rdv',
        commerciaux: avant ? fusionCom(avant.commerciaux, commerciaux) : commerciaux, source: s(b.source, 60) || 'Import', calendrier: s(b.calendrier, 120), importId: avant?.importId || impId, par: avant?.par || par, createdAt: avant?.createdAt || now };
      if (avant) {
        const pareil = ['titre', 'date', 'heure', 'heureFin', 'motif', 'detail', 'lieu'].every(k => (avant[k] || '') === (nouveau[k] || '')) && JSON.stringify(avant.commerciaux || []) === JSON.stringify(nouveau.commerciaux);
        if (pareil) { idem++; continue; }
        await store.set('_agimports/' + impId + '/prec/' + id, avant);
        await store.set('rdv/' + id, { ...avant, ...nouveau, majLe: now });
        maj++;
      } else { await store.set('rdv/' + id, nouveau); creesIds.push(id); crees++; }
    }
    const doc = { id: impId, at: now, par, fichier: s(b.fichier, 200), calendrier: s(b.calendrier, 120), pour: pour || 'Toute l’équipe', source: s(b.source, 60), crees, maj, idem, creesIds, statut: 'importé' };
    await store.set('_agimports/' + impId, doc);
    audit(req.ctx, 'agenda importé', '_agimports/' + impId, `${doc.fichier || doc.calendrier} → ${doc.pour} : ${crees} ajouté(s), ${maj} mis à jour, ${idem} déjà là`);
    res.json({ ok: true, id: impId, crees, maj, idem });
  }));
  A.get('/actions/agenda-import', wrap(async (req, res) => {
    res.json((await store.list('_agimports')).map(d => d.data).filter(x => x?.at).map(({ creesIds, ...x }) => ({ ...x, nb: (creesIds || []).length })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50));
  }));
  /* annuler un import : on retire les rendez-vous qu'il a créés (s'ils sont encore là) et on remet ceux qu'il a modifiés */
  A.post('/actions/agenda-import/:id/annuler', sameSite, json, wrap(async (req, res) => {
    const id = String(req.params.id || ''), doc = /^ai_[a-z0-9]+$/.test(id) && await store.get('_agimports/' + id);
    if (!doc) return res.status(404).json({ error: 'Import introuvable.' });
    if (doc.statut === 'annulé') return res.json({ ok: true, retires: 0, remis: 0, deja: true });
    let retires = 0, remis = 0;
    for (const rid of doc.creesIds || []) { const r = await store.get('rdv/' + rid); if (r && r.importId === id) { await store.delete('rdv/' + rid); retires++; } }
    for (const { id: rid, data } of await store.list('_agimports/' + id + '/prec')) { await store.set('rdv/' + rid, data); await store.delete('_agimports/' + id + '/prec/' + rid); remis++; }
    await store.set('_agimports/' + id, { ...doc, statut: 'annulé', annuleLe: new Date().toISOString(), annulePar: req.ctx.name || req.ctx.email || '', retires, remis });
    audit(req.ctx, 'import d’agenda annulé', '_agimports/' + id, `${retires} retiré(s), ${remis} remis`);
    res.json({ ok: true, retires, remis });
  }));
}

module.exports = { lirePdfTeamleader, lireIcs, lireFichier, idRdv, routes, textesPdf };
