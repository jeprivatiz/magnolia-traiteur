'use strict';
/*
 * Bilan de la semaine par e-mail (demande du 2027-01-01) : chaque lundi dès 8 h, la personne suivie reçoit sa semaine complète (week-end compris) :
 * camembert de son travail, heures, conseils pour rester dans ses heures, et invitation à parler d'un souci d'organisation ou d'une surcharge.
 * Ton bienveillant, jamais de reproche. Aucun nom ici (dépôt public) : les personnes et leur métier (bureau ou production) se choisissent dans les réglages.
 * Le camembert est une image fabriquée ici (/camembert/<parts>.png) : l'adresse ne porte que des proportions, aucune donnée personnelle.
 * Collection : tempsBilansMail/<uid> { envois: { <lundi>: { at, ok, essais } } }.
 */
const zlib = require('zlib');
const BILAN = require('./temps-bilan');
const { cleT } = require('./temps-types');
const { esc, isEmail } = require('./brevo');
const { jourPlus: plusJ, lundi, hTxt, jm, paris, DEPUIS } = BILAN;

/* ---------- camembert ---------- */
const COULEURS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'], GRIS = '#7c7c7c';
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const CHIFFRES = { 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010' };
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const bloc = (type, d) => { const b = Buffer.concat([Buffer.from(type), d]), t = Buffer.alloc(4), f = Buffer.alloc(4); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); t.writeUInt32BE(d.length); f.writeUInt32BE((c ^ 0xffffffff) >>> 0); return Buffer.concat([t, b, f]); };
/* « 350-250-120-80x » : proportions dans l'ordre, x = dernière part grise (« Autres ») */
function lireParts(v) {
  const m = /^(\d{1,4}(?:-\d{1,4}){0,6})(x?)$/.exec(String(v || '')); if (!m) return null;
  const P = m[1].split('-').map(Number), t = P.reduce((a, b) => a + b, 0);
  return t > 0 && P.every(n => n > 0) && P.length <= COULEURS.length + (m[2] ? 1 : 0) ? { parts: P.map(n => n / t), autres: !!m[2] } : null;
}
function png({ parts, autres }, N = 440) {
  const c = N / 2, R = c - 4, ecart = 3, L = [], px = Buffer.alloc(N * (N * 3 + 1)); let a = 0;
  parts.forEach((p, i) => { const gris = autres && i === parts.length - 1, m = (a + p / 2) * 2 * Math.PI; L.push({ de: a, a: a + p, c: rgb(gris ? GRIS : COULEURS[i]), x: c + Math.sin(m) * R * 0.68, y: c - Math.cos(m) * R * 0.68, n: p >= 0.06 ? CHIFFRES[i + 1] : '', enc: i === 3 && !gris ? [20, 20, 20] : [255, 255, 255] }); a += p; });
  const bords = parts.length > 1 ? L.map(s => [Math.sin(s.de * 2 * Math.PI), -Math.cos(s.de * 2 * Math.PI)]) : [], T = 8;
  const couleur = (x, y) => {
    const dx = x - c, dy = y - c; if (dx * dx + dy * dy > R * R) return [255, 255, 255];
    for (const [ux, uy] of bords) if (dx * ux + dy * uy > 0 && Math.abs(dx * uy - dy * ux) < ecart / 2) return [255, 255, 255];
    const t = ((Math.atan2(dx, -dy) / (2 * Math.PI)) + 1) % 1, s = L.find(q => t < q.a) || L[L.length - 1];
    if (s.n) { const k = Math.floor((x - s.x) / T + 1.5), l = Math.floor((y - s.y) / T + 2.5); if (k >= 0 && k < 3 && l >= 0 && l < 5 && s.n[l * 3 + k] === '1') return s.enc; }
    return s.c;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * (N * 3 + 1) + 1 + x * 3, S = [0, 0, 0];
    for (const [i, j] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const q = couleur(x + i, y + j); S[0] += q[0]; S[1] += q[1]; S[2] += q[2]; }
    for (let k = 0; k < 3; k++) px[o + k] = Math.round(S[k] / 4);
  }
  const h = Buffer.alloc(13); h.writeUInt32BE(N, 0); h.writeUInt32BE(N, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', h), bloc('IDAT', zlib.deflateSync(px)), bloc('IEND', Buffer.alloc(0))]);
}
const faites = new Map();
function image(v) {
  if (faites.has(v)) return faites.get(v);
  const p = lireParts(v); if (!p) return null;
  const b = png(p); if (faites.size > 100) faites.delete(faites.keys().next().value); faites.set(v, b); return b;
}

/* ---------- contenu ---------- */
/* une fiche à plusieurs types partage son temps entre eux, comme dans les statistiques ; 6 parts au plus, le reste dans « Autres » */
function partsDe(fiches) {
  const m = new Map();
  for (const x of fiches) { const L = x.taches?.length ? x.taches : [x.precision || 'Sans type de travail']; for (const t of L) m.set(t, (m.get(t) || 0) + (x.minutes || 0) / L.length); }
  const T = [...m].map(([nom, minutes]) => ({ nom, minutes })).filter(t => t.minutes > 0).sort((a, b) => b.minutes - a.minutes), autres = T.length > COULEURS.length;
  const P = autres ? [...T.slice(0, COULEURS.length), { nom: 'Autres travaux', minutes: T.slice(COULEURS.length).reduce((s, t) => s + t.minutes, 0), autres: true }] : T, tot = P.reduce((s, t) => s + t.minutes, 0);
  return P.map((t, i) => ({ ...t, couleur: t.autres ? GRIS : COULEURS[i], pct: Math.round(t.minutes / tot * 100), pm: Math.max(1, Math.round(t.minutes / tot * 1000)) }));
}
/* production : le conseil suit le genre de travail qui a pris le plus de temps, tous types réunis (Metro + Auchan = courses) */
const TERRAIN = [
  [/course|achat/, 'Les courses', 'Une seule liste pour tous les événements de la semaine évite de retourner au magasin.'],
  [/livraison|recuperation|recup|chargement|retour du materiel/, 'Les livraisons et récupérations', 'Regrouper les trajets par secteur et vérifier la liste du matériel avant de partir évite un deuxième voyage.'],
  [/installation|mise en place|cuisine|dressage|service|bar et|animation|plonge|prestation/, 'Le travail sur les événements', 'Relire le déroulé et vérifier le matériel la veille fait gagner du temps sur place.'],
  [/preparation|stock|entrepot|depot|inventaire|bouteille|entretien/, 'La préparation et l’entrepôt', 'Préparer et étiqueter les caisses événement par événement évite de chercher au dernier moment.'],
];
function conseilTerrain(parts) {
  const tot = parts.reduce((s, p) => s + p.minutes, 0), m = new Map();
  for (const p of parts) { const t = TERRAIN.find(x => x[0].test(cleT(p.nom))); if (t) m.set(t, (m.get(t) || 0) + p.minutes); }
  const [t, min] = [...m].sort((a, b) => b[1] - a[1])[0] || [];
  return t && min >= tot * 0.25 ? `${t[1]} : ${hTxt(Math.round(min))} dans la semaine. ${t[2]}` : '';
}
/* 3 conseils au plus, tirés de SA semaine */
function conseils({ minutes, fiches, parts, moisMin, auj, R, metier }) {
  const prod = metier === 'production', terrain = prod ? conseilTerrain(parts) : '';
  const max = Math.round(R.semMax * 60), L = [], jours = new Map();
  for (const x of fiches) jours.set(x.date, (jours.get(x.date) || 0) + x.minutes);
  if (minutes > max) L.push(`Cette semaine, essayez de vous arrêter à ${hTxt(max)}, soit environ ${hTxt(Math.round(max / 5))} par jour sur cinq jours. Ce qui n’est pas urgent peut attendre la semaine suivante.`);
  const [d, h] = [...jours].sort((a, b) => b[1] - a[1])[0] || [];
  if (h > 540) L.push(`Votre journée de ${jm(d, { weekday: 'long' })} a été longue (${hTxt(h)}). ${prod ? 'Quand une grosse journée est prévue, avancez la veille ce qui peut l’être.' : 'Quand c’est possible, répartissez ces tâches sur deux jours.'}`);
  const g = parts.find(p => !p.autres);
  if (terrain) L.push(terrain);
  else if (g && g.pct >= 30 && parts.length > 1) L.push(`« ${g.nom} » vous a pris ${hTxt(Math.round(g.minutes))}. ${/mail|appel|client/.test(cleT(g.nom)) ? 'Deux ou trois moments fixes dans la journée évitent les interruptions.' : 'Regrouper ce travail sur un ou deux créneaux fixes fait souvent gagner du temps.'}`);
  const mois = Math.round(R.moisMax * 60), reste = mois - moisMin;
  if (moisMin > 0) {
    const fin = new Date(Date.UTC(+auj.slice(0, 4), +auj.slice(5, 7), 0)).getUTCDate(), sem = Math.max(1, (fin - +auj.slice(8) + 1) / 7), nom = jm(auj, { month: 'long' });
    L.push(reste > 0 ? `Pour ${nom}, vous avez noté ${hTxt(moisMin)} sur ${hTxt(mois)}. Il reste ${hTxt(reste)} jusqu’à la fin du mois, soit environ ${hTxt(Math.min(max, Math.floor(reste / sem / 30) * 30))} par semaine.` : `Les heures prévues pour ${nom} sont atteintes : parlons ensemble de la suite du mois.`);
  }
  if (L.length < 2) L.push(prod ? 'Le lundi, regardez les événements de la semaine et notez ce qui peut être préparé à l’avance.' : 'Le lundi, notez vos trois priorités de la semaine : le reste se place autour.');
  return L.length > 3 ? [...L.slice(0, 2), L[L.length - 1]] : L;
}
function composer({ nom, fiches, moisMin = 0, lun, auj, R, SITE = '', exemple = false, metier = 'bureau' }) {
  const minutes = fiches.reduce((s, x) => s + (x.minutes || 0), 0); if (!minutes) return null;
  const max = Math.round(R.semMax * 60), trop = minutes > max, parts = partsDe(fiches), dim = plusJ(lun, 6), quand = `du ${jm(lun)} au ${jm(dim)}`;
  const C = conseils({ minutes, fiches, parts, moisMin, auj, R, metier }), prenom = String(nom || '').trim().split(' ')[0];
  const img = `${SITE}/camembert/${parts.map(p => p.pm).join('-')}${parts.some(p => p.autres) ? 'x' : ''}.png`;
  const mot = trop ? `Vous avez noté <b>${hTxt(minutes)}</b>, pour ${hTxt(max)} prévues. Merci pour tout le travail accompli.` : `Vous avez noté <b>${hTxt(minutes)}</b> et respecté vos ${hTxt(max)}. C’est très bien, merci pour tout le travail accompli.`;
  const html = `<div style="background:#f6f1e6;padding:20px 10px;font-family:Arial,sans-serif;color:#1d2a22;font-size:16px;line-height:1.5"><div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5dcc4">
<div style="background:#1f3b2d;color:#fffdf8;padding:20px 24px"><div style="font-size:13px;color:#dcc48e">MAGNOLIA TRAITEUR</div><div style="font-size:22px;font-weight:bold">Votre semaine ${quand}</div></div>
<div style="padding:22px 24px">${exemple ? '<p style="margin:0 0 16px;padding:10px 12px;background:#fbeccb;border-radius:8px"><b>Exemple</b> avec des heures inventées : rien n’est encore noté pour cette personne.</p>' : ''}<p style="margin:0 0 12px">Bonjour${prenom ? ' ' + esc(prenom) : ''},</p><p style="margin:0 0 18px">${mot}</p>
<h2 style="margin:0 0 10px;font-size:18px;color:#1f3b2d">Ce que vous avez accompli</h2>
<p style="margin:0 0 14px;text-align:center"><img src="${esc(img)}" width="220" height="220" alt="Camembert de vos heures par type de travail, détaillé juste en dessous" style="width:220px;height:220px;border:0"></p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${parts.map((p, i) => `<tr><td style="padding:7px 8px 7px 0;border-top:1px solid #eee5d0;width:28px"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:6px;background:${p.couleur};color:${i === 3 && !p.autres ? '#141414' : '#ffffff'};text-align:center;font-size:14px;font-weight:bold">${i + 1}</span></td><td style="padding:7px 8px;border-top:1px solid #eee5d0">${esc(p.nom)}</td><td style="padding:7px 0;border-top:1px solid #eee5d0;text-align:right;white-space:nowrap"><b>${hTxt(Math.round(p.minutes))}</b> <span style="color:#5d6a62">${p.pct || '< 1'} %</span></td></tr>`).join('')}</table>
<h2 style="margin:24px 0 8px;font-size:18px;color:#1f3b2d">${trop ? 'Pour rester dans vos heures' : 'Pour continuer comme ça'}</h2><ul style="margin:0;padding-left:20px">${C.map(t => `<li style="margin:6px 0">${esc(t)}</li>`).join('')}</ul>
<div style="margin:22px 0 0;padding:14px 16px;border-radius:12px;background:#eaf2ec"><b>Un souci d’organisation, ou trop de travail ?</b><br>Parlez-en, tout simplement : nous chercherons des solutions ensemble. Vous pouvez aussi répondre à cet e-mail.</div>
<p style="margin:22px 0 0">Bonne semaine !<br>Magnolia Traiteur</p></div></div></div>`;
  const text = `Bonjour${prenom ? ' ' + prenom : ''},\n\nVotre semaine ${quand}. ${mot.replace(/<[^>]+>/g, '')}\n\nCe que vous avez accompli :\n${parts.map(p => `- ${p.nom} : ${hTxt(Math.round(p.minutes))} (${p.pct || '< 1'} %)`).join('\n')}\n\nConseils :\n${C.map(t => '- ' + t).join('\n')}\n\nUn souci d’organisation, ou trop de travail ? Parlez-en, tout simplement : nous chercherons des solutions ensemble. Vous pouvez aussi répondre à cet e-mail.\n\nBonne semaine !\nMagnolia Traiteur`;
  return { sujet: `Votre semaine ${quand} : ${hTxt(minutes)}`, html, text };
}

function creer({ store, brevo, H, reglages, SITE, destinataire }) {
  const pour = (T, uid, lun, auj) => ({ fiches: T.filter(x => x.uid === uid && x.date >= lun && x.date <= plusJ(lun, 6)), moisMin: T.filter(x => x.uid === uid && x.date.startsWith(auj.slice(0, 7))).reduce((s, x) => s + (x.minutes || 0), 0) });
  /* aperçu : la semaine dernière, sinon celle en cours, sinon un exemple */
  async function apercu(uid, nom, now = new Date()) {
    const { auj } = paris(now), R = await reglages(), T = await H.tout(), metier = BILAN.bilanDe(R, uid) || 'bureau';
    for (const lun of [plusJ(lundi(auj), -7), lundi(auj)]) { const m = composer({ nom, ...pour(T, uid, lun, auj), lun, auj, R, SITE, metier }); if (m) return m; }
    const lun = plusJ(lundi(auj), -7), f = (j, h, ...taches) => ({ date: plusJ(lun, j), minutes: h * 60, taches });
    const P = [f(0, 4, 'Courses à Metro'), f(0, 3, 'Rangement du stock'), f(1, 7, 'Préparation des commandes'), f(2, 4, 'Chargement du camion'), f(2, 3, 'Livraison'), f(3, 7, 'Installation et mise en place'), f(4, 3, 'Préparation des commandes'), f(4, 3, 'Courses à Auchan')];
    return composer({ nom, metier, fiches: metier === 'production' ? P : [f(0, 7, 'Création et envoi de devis'), f(1, 4, 'Mails et opportunités'), f(1, 3, 'Planning'), f(2, 7, 'Administratif et comptabilité'), f(3, 4, 'Création et envoi de devis'), f(3, 3, 'Bons de commande'), f(4, 6, 'Mails et opportunités')], moisMin: 34 * 60, lun, auj, R, SITE, exemple: true });
  }
  let enCours = false;
  /* lundi (ou mardi si le site était arrêté), de 8 h à 19 h ; noté AVANT l'envoi : jamais deux fois. Rien noté dans la semaine = pas d'e-mail */
  async function tour(now = new Date()) {
    const { auj, heure } = paris(now), lun = plusJ(lundi(auj), -7);
    if (enCours || heure < '08:00' || heure > '19:00' || auj > plusJ(lundi(auj), 1) || lun < DEPUIS) return 0;
    enCours = true; let n = 0;
    try {
      const R = await reglages();
      const P = (await H.toutesPers()).filter(d => !d.data.disabled && !H.estExt(d.id) && BILAN.bilanDe(R, d.id) && isEmail(d.data.email)); if (!P.length) return 0;
      const T = await H.tout();
      for (const d of P) {
        const cle = 'tempsBilansMail/' + d.id, F = (await store.get(cle)) || {}, e = F.envois?.[lun]; if (e && (e.ok || e.essais >= 3)) continue;
        const m = composer({ nom: d.data.prenom || d.data.name, ...pour(T, d.id, lun, auj), lun, auj, R, SITE, metier: BILAN.bilanDe(R, d.id) }); if (!m) continue;
        const note = ok => store.set(cle, { ...F, envois: { ...F.envois, [lun]: { at: now.toISOString(), ok, essais: (e?.essais || 0) + 1 } } });
        await note(true);
        const r = await brevo.sendEmail({ equipe: true, to: d.data.email, name: d.data.name || '', replyTo: destinataire, subject: m.sujet, html: m.html, text: m.text, tags: ['suivi-temps'] }).catch(er => ({ error: er.message }));
        if (r?.error || r?.skipped) await note(false); else n++;
      }
    } finally { enCours = false; }
    return n;
  }
  return { apercu, tour };
}

module.exports = { creer, composer, conseils, partsDe, lireParts, image };
