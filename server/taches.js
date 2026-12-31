'use strict';
/*
 * « ✅ Mes tâches » (Jean-Luc, 2026-12-11 : remplacer Todoist ; « voilà ce que j'ai à faire, tel jour, telle heure,
 * il faudra que tu me le rappelles au fur et à mesure ») et Google Agenda relié à Barbara (même jour).
 * - Tâches PERSONNELLES : chaque compte ne voit que les siennes (taches/<id>, champ uid).
 * - Collage d'un coup (export ou copier-coller de Todoist) : l'IA découpe en tâches avec jour, heure, répétition.
 * - Rappels : à l'heure dite, SMS au portable du compte (case « Me prévenir par SMS ») ; le back-office ouvert
 *   affiche aussi le rappel et Barbara le dit.
 * - Google Agenda : chaque compte colle « l'adresse secrète au format iCal » de son agenda (lecture seule),
 *   gardée dans _gagenda/<uid> (jamais montrée en entier ensuite) ; lue au plus toutes les 5 minutes.
 */
const { rid, esc } = require('./util');
const HISTO = require('./taches-historique');

const str = (v, n = 300) => (v == null ? '' : String(v).trim().slice(0, n));
const jourParis = (ms = Date.now()) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const heureParis = (ms = Date.now()) => new Date(ms).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
/* heure de Paris → instant */
function parisMs(date, heure = '09:00') {
  const [y, m, d] = date.split('-').map(Number), [h, mi] = String(heure || '09:00').split(':').map(Number), g = Date.UTC(y, m - 1, d, h || 0, mi || 0);
  const vu = tz => new Date(new Date(g).toLocaleString('en-US', { timeZone: tz }));
  return g - (vu('Europe/Paris') - vu('UTC'));
}
/* « samedi 12 décembre à 12 h 51 » (heure de Paris) ; court = « sam. 12/12 à 12h51 » pour les SMS */
function quandParis(iso, court = false) {
  const d = new Date(iso || '');
  if (!iso || isNaN(d)) return '';
  const h = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  if (court) return d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', month: '2-digit' }) + ' à ' + h.replace(':', 'h');
  const an = d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' }) !== new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' });
  return d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', ...(an ? { year: 'numeric' } : {}) }) + ' à ' + h.replace(':', ' h ');
}
/* qui a confié la tâche et quand (Jean-Luc 2026-12-12) : « Confiée par Jean-Luc BERNARD le samedi 12 décembre à 12 h 51 » ;
   anciennes tâches sans date d'envoi : le nom seul */
function phraseConfiee(t, court = false) {
  if (!t?.deNom) return '';
  const q = quandParis(t.confieeLe || t.createdAt, court);
  return 'Confiée par ' + t.deNom + (q ? ' le ' + q : '');
}
const ajoutJours = (j, n) => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const REPETE = ['', 'jour', 'jours-ouvres', 'semaine', 'mois', 'an'];
function suivante(date, repete) {
  if (repete === 'jour') return ajoutJours(date, 1);
  if (repete === 'jours-ouvres') { let j = ajoutJours(date, 1); while ([0, 6].includes(new Date(j + 'T12:00:00Z').getUTCDay())) j = ajoutJours(j, 1); return j; }
  if (repete === 'semaine') return ajoutJours(date, 7);
  if (repete === 'mois') { const d = new Date(date + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); }
  if (repete === 'an') { const d = new Date(date + 'T12:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() + 1); return d.toISOString().slice(0, 10); }
  return '';
}

function propre(b = {}, avant = {}) {
  const t = { ...avant };
  if ('titre' in b) t.titre = str(b.titre, 300);
  if ('note' in b) t.note = str(b.note, 2000);
  if ('date' in b) t.date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '';
  if ('heure' in b) t.heure = /^\d{1,2}:\d{2}$/.test(b.heure || '') ? String(b.heure).padStart(5, '0') : '';
  if ('repete' in b) t.repete = REPETE.includes(b.repete) ? b.repete : '';
  if ('priorite' in b) t.priorite = [1, 2, 3, 4].includes(+b.priorite) ? +b.priorite : 4;
  if ('projet' in b) t.projet = str(b.projet, 80);
  if ('sms' in b) t.sms = b.sms !== false;
  if ('todo' in b) t.todo = b.todo === true || b.todo === 'true' || b.todo === 1; /* « 📝 Ma to-do list » (Jean-Luc 2026-12-14) */
  if (!t.date) t.heure = '';
  return t;
}

/* ---------- Google Agenda (iCal) : lecture simple, avec les répétitions courantes ---------- */
/* « 📝 Ma to-do list » : cochée à la main, par Barbara (« mets-la dans ma to-do list ») ou venue de Todoist */
const estTodo = t => (typeof t.todo === 'boolean' ? t.todo : !!(t.todoistId || t.par === 'Todoist'));

function deplier(txt) { return String(txt || '').replace(/\r?\n[ \t]/g, ''); }
const icsTexte = v => String(v || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
/* DTSTART;TZID=Europe/Paris:20261211T090000 | DTSTART:20261211T080000Z | DTSTART;VALUE=DATE:20261211 → { ms, jour, heure, journee } */
function icsInstant(param, val, tzDefaut = 'Europe/Paris') {
  const v = String(val || '').trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return { ms: parisMs(date, '00:00'), jour: date, heure: '', journee: true };
  let ms;
  if (m[7]) ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  else {
    const tz = (/TZID=([^;:]+)/.exec(param || '') || [])[1] || tzDefaut;
    const g = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    try { const vu = z => new Date(new Date(g).toLocaleString('en-US', { timeZone: z })); ms = g - (vu(tz) - vu('UTC')); } catch { ms = parisMs(date, `${m[4]}:${m[5]}`); }
  }
  return { ms, jour: jourParis(ms), heure: heureParis(ms), journee: false };
}
const JOURS_RR = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
/* événements entre deux jours (AAAA-MM-JJ, inclus) */
function lireIcs(txt, du, au) {
  const lignes = deplier(txt).split(/\r?\n/);
  const evts = [], annules = new Map();
  let cur = null;
  for (const l of lignes) {
    if (l === 'BEGIN:VEVENT') { cur = { ex: [] }; continue; }
    if (l === 'END:VEVENT') { if (cur) evts.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = l.indexOf(':'); if (i < 0) continue;
    const tete = l.slice(0, i), val = l.slice(i + 1), nom = tete.split(';')[0].toUpperCase();
    if (nom === 'DTSTART') cur.debut = icsInstant(tete, val);
    else if (nom === 'DTEND') cur.fin = icsInstant(tete, val);
    else if (nom === 'SUMMARY') cur.titre = icsTexte(val);
    else if (nom === 'LOCATION') cur.lieu = icsTexte(val);
    else if (nom === 'DESCRIPTION') cur.detail = icsTexte(val).slice(0, 300);
    else if (nom === 'RRULE') cur.rrule = Object.fromEntries(val.split(';').map(x => x.split('=')));
    else if (nom === 'EXDATE') val.split(',').forEach(x => { const t = icsInstant(tete, x); if (t) cur.ex.push(t.jour); });
    else if (nom === 'UID') cur.uid = val;
    else if (nom === 'RECURRENCE-ID') cur.recId = icsInstant(tete, val);
    else if (nom === 'STATUS') cur.statut = val.toUpperCase();
  }
  /* occurrences modifiées à part (RECURRENCE-ID) : remplacent celle du jour d'origine */
  for (const e of evts) if (e.recId && e.uid) annules.set(e.uid + '|' + e.recId.jour, true);
  const sortie = [];
  const pousse = (e, jour, debutMs) => {
    if (jour < du || jour > au || e.statut === 'CANCELLED') return;
    const duree = e.fin && e.debut ? e.fin.ms - e.debut.ms : 0;
    sortie.push({ jour, heure: e.debut.journee ? '' : heureParis(debutMs), fin: e.debut.journee || !duree ? '' : heureParis(debutMs + duree), titre: e.titre || '(sans titre)', lieu: e.lieu || '', detail: e.detail || '', journee: !!e.debut.journee });
  };
  for (const e of evts) {
    if (!e.debut) continue;
    if (!e.rrule || e.recId) { pousse(e, e.debut.jour, e.debut.ms); continue; }
    const r = e.rrule, freq = r.FREQ, inter = Math.max(1, +r.INTERVAL || 1), jusqua = r.UNTIL ? icsInstant('', r.UNTIL)?.jour : null, max = +r.COUNT || 0;
    const jours = r.BYDAY ? r.BYDAY.split(',').map(x => JOURS_RR[x.slice(-2)]).filter(x => x != null) : null;
    let n = 0, j = e.debut.jour;
    const h = e.debut.journee ? null : heureParis(e.debut.ms);
    for (let pas = 0; pas < 3000; pas++) {
      if (j > au || (jusqua && j > jusqua) || (max && n >= max)) break;
      const dow = new Date(j + 'T12:00:00Z').getUTCDay();
      let ok;
      if (freq === 'DAILY') ok = Math.round((Date.parse(j) - Date.parse(e.debut.jour)) / 864e5) % inter === 0;
      else if (freq === 'WEEKLY') { const sem = Math.floor((Date.parse(j) - Date.parse(e.debut.jour) + ((new Date(e.debut.jour + 'T12:00:00Z').getUTCDay() + 6) % 7) * 864e5) / (7 * 864e5)); ok = (jours ? jours.includes(dow) : dow === new Date(e.debut.jour + 'T12:00:00Z').getUTCDay()) && sem % inter === 0; }
      else if (freq === 'MONTHLY') { const a = new Date(e.debut.jour + 'T12:00:00Z'), b = new Date(j + 'T12:00:00Z'); ok = b.getUTCDate() === a.getUTCDate() && ((b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()) % inter === 0; }
      else if (freq === 'YEARLY') ok = j.slice(5) === e.debut.jour.slice(5) && (+j.slice(0, 4) - +e.debut.jour.slice(0, 4)) % inter === 0;
      else { pousse(e, e.debut.jour, e.debut.ms); break; }
      if (ok) {
        n++;
        if (!e.ex.includes(j) && !annules.has(e.uid + '|' + j)) pousse(e, j, h ? parisMs(j, h) : parisMs(j, '00:00'));
      }
      j = ajoutJours(j, 1);
    }
  }
  return sortie.sort((a, b) => (a.jour + (a.heure || '00:00')).localeCompare(b.jour + (b.heure || '00:00')));
}


/* ---------- Todoist (Jean-Luc, 2026-12-14 : « mettre toutes mes tâches Todoist à Barbara ») ----------
   La personne colle SON jeton d'API Todoist (Paramètres › Intégrations › Développeur) ; on LIT ses tâches
   (api/v1/sync, rien n'est jamais écrit ni effacé dans Todoist) et on les range dans SES tâches, sans doublon
   (todoistId, ou même titre + même jour). Option : nouvelles tâches Todoist reprises toutes les 15 minutes. */
const TD_SYNC = 'https://api.todoist.com/api/v1/sync';
function repeteTodoist(s) {
  const t = String(s || '').toLowerCase();
  if (!t) return '';
  if (/ouvr|weekday|workday|lundi au vendredi|lun.{0,3}ven/.test(t)) return 'jours-ouvres';
  if (/(tous les|chaque|every|ev) ?(jours?|day)\b|quotidien|daily/.test(t)) return 'jour';
  if (/(semaine|week)|(tous les|chaque|every) (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|mon|tue|wed|thu|fri|sat|sun)/.test(t)) return 'semaine';
  if (/mois|month|mensuel/.test(t)) return 'mois';
  if (/\b(an|ans|année|annee|year|annuel)/.test(t)) return 'an';
  return '';
}
/* « 2026-12-14 » | « 2026-12-14T10:00:00 » (heure locale) | « 2026-12-14T09:00:00Z » → { date, heure } (heure de Paris) */
function dueTodoist(d) {
  const v = String(d?.date || '');
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v);
  if (!m) return { date: '', heure: '' };
  if (!m[2]) return { date: m[1], heure: '' };
  if (/Z$/.test(v)) { const ms = Date.parse(v); return { date: jourParis(ms), heure: heureParis(ms) }; }
  return { date: m[1], heure: `${m[2]}:${m[3]}` };
}
const cleTitre = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/* une tâche Todoist (item de l'API) → champs de « Mes tâches » */
function depuisTodoist(it, projets = {}, parents = {}) {
  const due = dueTodoist(it.due), dl = !due.date && it.deadline?.date ? { date: String(it.deadline.date).slice(0, 10), heure: '' } : null;
  const rep = it.due?.is_recurring ? repeteTodoist(it.due.string) : '';
  const notes = [];
  if (it.description) notes.push(String(it.description).trim());
  if (it.parent_id && parents[it.parent_id]) notes.push('Sous-tâche de : ' + parents[it.parent_id]);
  if (dl) notes.push('Échéance Todoist');
  if (it.due?.is_recurring && !rep && it.due.string) notes.push('Répétition dans Todoist : « ' + it.due.string + ' »');
  if (Array.isArray(it.labels) && it.labels.length) notes.push('Étiquettes : ' + it.labels.join(', '));
  const projet = projets[it.project_id] || '';
  return propre({
    titre: String(it.content || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, ''),
    date: (dl || due).date, heure: (dl || due).heure, repete: rep && (dl || due).date ? rep : '',
    priorite: [1, 2, 3, 4].includes(+it.priority) ? 5 - +it.priority : 4, /* Todoist : 4 = p1 (urgente) */
    projet: /^(inbox|boîte de réception)$/i.test(projet) ? '' : projet,
    note: notes.join('\n'),
  });
}

function promptImport(texte, aujourdhui) {
  return `Voici la liste de tâches d'un chef d'entreprise (traiteur), copiée depuis son application Todoist ou écrite en vrac. Aujourd'hui : ${aujourdhui} (heure de Paris).
Découpe-la en tâches. Pour chacune : "titre" (court, clair, sans la date), "date" AAAA-MM-JJ si un jour est donné ou compréhensible (« demain », « lundi », « 15 déc. » → la prochaine occurrence ; « aujourd'hui » → ${aujourdhui}), sinon "", "heure" HH:MM si une heure est donnée, sinon "", "repete" : "jour" (tous les jours), "jours-ouvres" (du lundi au vendredi), "semaine", "mois", "an" ou "", "priorite" 1 (urgente, p1) à 4 (normale), "projet" (rubrique ou projet Todoist s'il y en a, sinon ""), "note" (précisions utiles, sinon "").
Ignore les lignes qui ne sont pas des tâches (titres de l'application, dates seules, compteurs). N'invente rien.
Réponds UNIQUEMENT avec un tableau JSON : [{"titre":"","date":"","heure":"","repete":"","priorite":4,"projet":"","note":""}] (300 tâches maximum).

Liste :
"""${String(texte).slice(0, 60000)}"""`;
}

function createTaches({ store, ia, iaJson, brevo, log = console, site = '', fetchTodoist = null, estProprio = () => false }) {
  const mes = async uid => (await store.list('taches')).map(d => d.data).filter(t => t && t.uid === uid && !t.efface);
  const cacheG = new Map(); /* uid → { at, txt } */

  async function google(uid, du, au) {
    const g = await store.get('_gagenda/' + uid);
    if (!g?.url) return { relie: false, evenements: [] };
    let c = cacheG.get(uid);
    if (!c || Date.now() - c.at > 5 * 6e4 || c.url !== g.url) {
      try {
        const r = await fetch(g.url.replace(/^webcal:/i, 'https:'), { headers: { 'user-agent': 'MagnoliaBackOffice/1.0' }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error('Google répond ' + r.status);
        const txt = await r.text();
        if (!/BEGIN:VCALENDAR/.test(txt)) throw new Error('ce n’est pas une adresse iCal');
        c = { at: Date.now(), txt, url: g.url };
        cacheG.set(uid, c);
      } catch (e) {
        log.warn?.('[google agenda]', e.message);
        if (!c) return { relie: true, erreur: 'Google Agenda ne répond pas (' + e.message + ').', evenements: [] };
      }
    }
    return { relie: true, evenements: lireIcs(c.txt, du, au).slice(0, 300) };
  }

  /* comptes actifs de l'équipe (prénom NOM), pour confier une tâche */
  async function equipe(tous = false) {
    return (await store.list('_users')).filter(d => d.data && (tous || !d.data.disabled))
      .map(({ id, data: u }) => ({ id, nom: String(u.name || u.email || '').trim(), prenom: String(u.prenom || String(u.name || '').trim().split(/\s+/)[0] || '').trim(), portable: !!u.portable, ...(tous && u.disabled ? { coupe: true } : {}) }))
      .filter(u => u.nom).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }
  /* confier une tâche à quelqu'un : elle arrive dans SES tâches, SMS tout de suite + rappel à l'heure dite */
  async function confier(ctx, b, avec = []) {
    const u = await store.get('_users/' + String(b.pour));
    if (!u || u.disabled) { const e = new Error('Personne introuvable dans l’équipe.'); e.status = 404; e.texte = e.message; throw e; }
    const t = propre({ priorite: 4, ...b, sms: b.sms === true }); /* SMS seulement si on l'a demandé (Jean-Luc 2026-12-11) ; l'e-mail part toujours */
    if (!t.titre) { const e = new Error('Écrivez d’abord la tâche.'); e.status = 400; e.texte = e.message; throw e; }
    const de = String(ctx.name || ctx.email || 'Votre responsable').trim(), prenomDe = de.split(/\s+/)[0];
    Object.assign(t, { id: 't_' + rid(8), uid: String(b.pour), deUid: ctx.uid, deNom: de, fait: false, createdAt: new Date().toISOString(), confieeLe: new Date().toISOString(), par: b.par === 'barbara' ? 'Barbara' : '', ...(avec.length ? { avec } : {}) });
    let smsEnvoye = false;
    if (u.portable && b.sms === true) {
      const quand = t.date ? ' (pour le ' + new Date(t.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + (t.heure ? ' à ' + t.heure.replace(':', 'h') : '') + ')' : '';
      try { await brevo.sendSms({ to: u.portable, content: `Magnolia : tâche confiée par ${de} le ${quandParis(t.confieeLe, true)}${quand} : ${t.titre.slice(0, 120)}. Elle est dans « Mes tâches » du back-office.`, lien: false }); smsEnvoye = true; }
      catch (e) { log.error?.('[tâches] SMS confiée', e.message); }
    }
    /* e-mail aussi (Jean-Luc 2026-12-11 : « par SMS, par mail ») */
    let mailEnvoye = false;
    if (u.email && b.email !== false) {
      const quandM = t.date ? new Date(t.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + (t.heure ? ' à ' + t.heure.replace(':', ' h ') : '') : '';
      const lien = (site || '') + '/admin#/taches';
      const prenomU = String(u.prenom || String(u.name || '').split(/\s+/)[0] || '').trim();
      const html = `<p>Bonjour ${esc(prenomU)},</p><p>${esc(de)} vous confie une tâche :</p><p style="font-size:17px;font-weight:bold;color:#1f3d2b">${esc(t.titre)}</p><p style="color:#8a6d1f;font-size:13px">📥 ${esc(phraseConfiee(t))}</p>${quandM ? `<p>Pour le <b>${esc(quandM)}</b>. ${t.sms ? ' Vous recevrez un rappel par SMS à ce moment-là.' : ''}</p>` : ''}${t.note ? `<p style="color:#555">${esc(t.note)}</p>` : ''}${avec.length ? `<p style="color:#555;font-size:13px">👥 Envoyée aussi à ${esc(avec.join(', '))}.</p>` : ''}<p><a href="${esc(lien)}" style="display:inline-block;background:#1f3d2b;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Ouvrir Mes tâches</a></p><p style="color:#7a6a4f;font-size:12px">Une fois faite, cochez-la dans Mes tâches : ${esc(prenomDe)} le verra.</p>`;
      try { const r = await brevo.sendEmail({ to: u.email, name: u.name || '', equipe: true, subject: `Tâche de ${prenomDe} : ${t.titre.slice(0, 90)}`, html, text: `${de} vous confie une tâche : ${t.titre}${quandM ? ' (pour le ' + quandM + ')' : ''}\n${phraseConfiee(t)}${t.note ? '\n' + t.note : ''}${avec.length ? '\nEnvoyée aussi à ' + avec.join(', ') + '.' : ''}\n${lien}`, replyTo: ctx.email || undefined }); mailEnvoye = !r?.error; }
      catch (e) { log.error?.('[tâches] e-mail confiée', e.message); }
    }
    t.smsEnvoye = smsEnvoye; t.mailEnvoye = mailEnvoye;
    await store.set('taches/' + t.id, t);
    return { ok: true, n: 1, taches: [t], pour: { id: String(b.pour), nom: u.name || u.email, portable: !!u.portable }, smsEnvoye, mailEnvoye };
  }
  /* la même tâche à plusieurs personnes d'un coup (Jean-Luc 2026-12-31) : chacun a la sienne et la coche de son côté,
     et voit à qui d'autre elle a été envoyée. Tout est vérifié avant le premier envoi. */
  async function confierPlusieurs(ctx, b) {
    const refus = (status, texte) => Object.assign(new Error(texte), { status, texte });
    const ids = [...new Set(b.pour.map(x => str(x, 80)).filter(Boolean))];
    if (!ids.length) throw refus(400, 'Choisissez d’abord à qui envoyer la tâche.');
    if (!str(b.titre, 300)) throw refus(400, 'Écrivez d’abord la tâche.');
    const noms = Object.fromEntries((await equipe()).map(u => [u.id, u.nom]));
    noms[ctx.uid] ||= String(ctx.name || ctx.email || '').trim();
    if (ids.some(id => !(id in noms))) throw refus(404, 'Personne introuvable dans l’équipe.');
    const taches = [], envois = [];
    for (const id of ids) {
      if (id === ctx.uid) {
        const t = propre({ priorite: 4, ...b, sms: b.smsMoi !== false });
        Object.assign(t, { id: 't_' + rid(8), uid: ctx.uid, fait: false, createdAt: new Date().toISOString(), par: b.par === 'barbara' ? 'Barbara' : '' });
        await store.set('taches/' + t.id, t);
        taches.push(t);
        continue;
      }
      const { todo, ...reste } = b; /* « Ma to-do list » ne concerne que soi */
      const r = await confier(ctx, { ...reste, pour: id }, ids.filter(x => x !== id).map(x => noms[x]));
      taches.push(...r.taches);
      envois.push({ id, nom: noms[id], smsEnvoye: r.smsEnvoye, mailEnvoye: r.mailEnvoye });
    }
    return { ok: true, n: taches.length, taches, envois, moi: ids.includes(ctx.uid) };
  }

  /* répondre à une tâche confiée (Jean-Luc 2026-12-27) : celui qui l'a reçue écrit à celui qui l'a envoyée, et inversement ;
     la réponse part par e-mail et reste sous la tâche des deux côtés */
  async function repondre(ctx, id, b) {
    const refus = (status, texte) => Object.assign(new Error(texte), { status, texte });
    const t = await store.get('taches/' + str(id, 40));
    if (!t || t.efface || !t.deUid || (t.uid !== ctx.uid && t.deUid !== ctx.uid)) throw refus(404, 'Tâche introuvable.');
    const texte = str(b.texte, 3000);
    if (!texte) throw refus(400, 'Écrivez d’abord votre réponse.');
    const versUid = t.uid === ctx.uid ? t.deUid : t.uid;
    const u = await store.get('_users/' + versUid);
    const de = String(ctx.name || ctx.email || 'Un collègue').trim(), prenomDe = de.split(/\s+/)[0];
    const prenomU = String(u?.prenom || String(u?.name || '').split(/\s+/)[0] || '').trim();
    let mailEnvoye = false;
    if (u?.email && !u.disabled) {
      const lien = (site || '') + '/admin#/taches';
      const html = `<p>Bonjour ${esc(prenomU)},</p><p>${esc(de)} vous répond au sujet de la tâche :</p><p style="font-size:17px;font-weight:bold;color:#1f3d2b">${esc(t.titre)}</p><p style="border-left:4px solid #c9a56b;padding:8px 14px;background:#fbf7ee">${esc(texte).replace(/\r?\n/g, '<br>')}</p><p><a href="${esc(lien)}" style="display:inline-block;background:#1f3d2b;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Ouvrir Mes tâches</a></p><p style="color:#7a6a4f;font-size:12px">Pour répondre à ${esc(prenomDe)} : écrivez sous la tâche dans Mes tâches, ou répondez simplement à cet e-mail.</p>`;
      try { const r = await brevo.sendEmail({ to: u.email, name: u.name || '', equipe: true, subject: `Réponse de ${prenomDe} : ${t.titre.slice(0, 90)}`, html, text: `${de} vous répond au sujet de la tâche : ${t.titre}\n\n${texte}\n\n${lien}`, replyTo: ctx.email || undefined }); mailEnvoye = !r?.error; }
      catch (e) { log.error?.('[tâches] e-mail réponse', e.message); }
    }
    const rep = { id: 'r_' + rid(8), uid: ctx.uid, nom: de, texte, at: new Date().toISOString(), mailEnvoye };
    /* relue après l'envoi : la tâche a pu être cochée ou modifiée pendant ce temps */
    const n = await store.get('taches/' + t.id) || t;
    await store.set('taches/' + t.id, { ...n, reponses: [...(n.reponses || []), rep].slice(-100) });
    return { ok: true, reponse: rep, mailEnvoye, vers: prenomU || 'votre collègue' };
  }
  const reponsesVues = (t, uid) => (t.reponses || []).map(r => ({ id: r.id, nom: r.nom, texte: r.texte, quand: quandParis(r.at), mailEnvoye: !!r.mailEnvoye, moi: r.uid === uid }));

  /* ---------- Todoist : lecture + import sans doublon ---------- */
  async function lireTodoist(token) {
    const f = fetchTodoist || fetch;
    let r;
    try { r = await f(TD_SYNC, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/x-www-form-urlencoded' }, body: 'sync_token=*&resource_types=' + encodeURIComponent('["items","projects","user"]'), signal: AbortSignal.timeout(30000) }); }
    catch (e) { const x = new Error('Todoist ne répond pas (' + e.message + ').'); x.status = 502; x.texte = x.message; throw x; }
    if (r.status === 401 || r.status === 403) { const x = new Error('Todoist refuse ce jeton : recopiez-le dans Todoist › Paramètres › Intégrations › Développeur.'); x.status = 400; x.texte = x.message; throw x; }
    if (!r.ok) { const x = new Error('Todoist répond ' + r.status + '.'); x.status = 502; x.texte = x.message; throw x; }
    return r.json();
  }
  async function importerTodoist(uid, token) {
    const d = await lireTodoist(token);
    const moi = d.user?.id != null ? String(d.user.id) : '';
    const projets = Object.fromEntries((d.projects || []).filter(p => !p.is_deleted).map(p => [p.id, p.name]));
    const items = (d.items || []).filter(it => it && !it.checked && !it.is_deleted && !(it.responsible_uid && moi && String(it.responsible_uid) !== moi));
    const parents = Object.fromEntries((d.items || []).map(it => [it.id, it.content]));
    const toutes = (await store.list('taches')).map(x => x.data).filter(t => t && t.uid === uid);
    const ids = new Set(toutes.map(t => t.todoistId).filter(Boolean));
    const vus = new Set(toutes.filter(t => !t.efface).map(t => cleTitre(t.titre) + '|' + (t.date || '')));
    const regl = await store.get('_tachesReglages/' + uid);
    const crees = []; let deja = 0;
    for (const it of items) {
      const t = depuisTodoist(it, projets, parents);
      if (!t.titre) continue;
      const cle = cleTitre(t.titre) + '|' + (t.date || '');
      if (ids.has(String(it.id)) || vus.has(cle)) { deja++; continue; }
      Object.assign(t, { id: 't_' + rid(8), uid, todoistId: String(it.id), todo: true, sms: regl?.sms !== false, fait: false, createdAt: new Date().toISOString(), par: 'Todoist' });
      await store.set('taches/' + t.id, t);
      ids.add(t.todoistId); vus.add(cle); crees.push(t);
    }
    return { ok: true, n: crees.length, deja, total: items.length, taches: crees };
  }
  /* nouvelles tâches Todoist toutes les 15 minutes, pour qui l'a demandé */
  let tdDernier = 0;
  async function tourTodoist(now = Date.now(), force = false) {
    if (!force && now - tdDernier < 15 * 6e4) return 0;
    tdDernier = now;
    let n = 0;
    for (const { id, data: c } of await store.list('_todoist')) {
      if (!c?.token || !c.auto) continue;
      const uid = String(id).split('/').pop();
      try { const r = await importerTodoist(uid, c.token); n += r.n; await store.set('_todoist/' + uid, { ...c, dernier: new Date().toISOString(), erreur: '' }); }
      catch (e) { log.warn?.('[todoist]', e.message); await store.set('_todoist/' + uid, { ...c, erreur: e.texte || e.message }); }
    }
    return n;
  }

  function routes(A, { sameSite, json, wrap }) {
    /* pastille du menu « Mes tâches » : nombre de tâches pas encore faites (Jean-Luc 2026-12-14) */
    A.get('/taches/compte', wrap(async (req, res) => {
      const l = await mes(req.ctx.uid);
      res.set('Cache-Control', 'no-store').json({ aFaire: l.filter(t => !t.fait).length });
    }));
    A.get('/taches', wrap(async (req, res) => {
      const l = await mes(req.ctx.uid);
      const g = await store.get('_gagenda/' + req.ctx.uid);
      const u = await store.get('_users/' + req.ctx.uid);
      res.set('Cache-Control', 'no-store').json({ taches: l.map(({ passages, ...t }) => ({ ...t, todo: estTodo(t), reponses: reponsesVues(t, req.ctx.uid), ...(t.deNom ? { confiee: phraseConfiee(t) } : {}) })).sort((a, b) => (a.fait - b.fait) || String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.heure || '99').localeCompare(String(b.heure || '99')) || (a.priorite || 4) - (b.priorite || 4)), aujourdhui: jourParis(), moi: req.ctx.uid, google: g?.url ? { relie: true, fin: g.url.slice(-14) } : { relie: false }, portable: !!u?.portable, smsDefaut: (await store.get('_tachesReglages/' + req.ctx.uid))?.sms !== false });
    }));
    /* l'équipe à qui confier une tâche (Jean-Luc 2026-12-11 : « envoyer des tâches à Hermine, Stéphanie, Romain… ») */
    A.get('/taches/equipe', wrap(async (req, res) => {
      res.set('Cache-Control', 'no-store').json({ equipe: (await equipe()).filter(u => u.id !== req.ctx.uid) });
    }));
    HISTO.routes(A, { store, wrap, equipe, estProprio });
    /* tâches que j'ai confiées : où en est chacun */
    A.get('/taches/confiees', wrap(async (req, res) => {
      const noms = Object.fromEntries((await equipe(true)).map(u => [u.id, u.nom]));
      const l = (await store.list('taches')).map(d => d.data).filter(t => t && t.deUid === req.ctx.uid && !t.efface)
        .map(t => ({ id: t.id, titre: t.titre, note: t.note || '', date: t.date || '', heure: t.heure || '', fait: !!t.fait, faitLe: t.faitLe || null, pour: t.uid, pourNom: noms[t.uid] || '?', createdAt: t.createdAt, smsEnvoye: !!t.smsEnvoye, mailEnvoye: !!t.mailEnvoye, reponses: reponsesVues(t, req.ctx.uid) }))
        .sort((a, b) => (a.fait - b.fait) || String(b.createdAt).localeCompare(String(a.createdAt)));
      res.set('Cache-Control', 'no-store').json({ taches: l.slice(0, 300) });
    }));
    A.post('/taches', sameSite, json, wrap(async (req, res) => {
      const b = req.body || {};
      if (Array.isArray(b.pour)) { try { return res.json(await confierPlusieurs(req.ctx, b)); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.texte }); throw e; } }
      if (b.pour && b.pour !== req.ctx.uid) { try { return res.json(await confier(req.ctx, b)); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.texte }); throw e; } }
      const liste = Array.isArray(b.taches) ? b.taches.slice(0, 400) : [b];
      const regl = await store.get('_tachesReglages/' + req.ctx.uid);
      const crees = [];
      for (const x of liste) {
        const t = propre({ priorite: 4, sms: regl?.sms !== false, ...x });
        if (!t.titre) continue;
        if (x.rdvId) t.rdvId = str(x.rdvId, 80); /* rappel d'un rendez-vous demandé à Barbara (🔔 dans l'agenda) */
        Object.assign(t, { id: 't_' + rid(8), uid: req.ctx.uid, fait: false, createdAt: new Date().toISOString(), par: req.body?.par === 'barbara' ? 'Barbara' : '' });
        await store.set('taches/' + t.id, t);
        crees.push(t);
      }
      if (!crees.length) return res.status(400).json({ error: 'Écrivez d’abord la tâche.' });
      res.json({ ok: true, n: crees.length, taches: crees });
    }));
    A.put('/taches/:id', sameSite, json, wrap(async (req, res) => {
      const t = await store.get('taches/' + req.params.id);
      if (!t || t.uid !== req.ctx.uid) return res.status(404).json({ error: 'Tâche introuvable.' });
      const n = propre(req.body || {}, t);
      if (n.date !== t.date || n.heure !== t.heure) delete n.rappele;
      await store.set('taches/' + t.id, { ...n, updatedAt: new Date().toISOString() });
      res.json({ ok: true, tache: n });
    }));
    A.post('/taches/:id/repondre', sameSite, json, wrap(async (req, res) => {
      try { res.json(await repondre(req.ctx, req.params.id, req.body || {})); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.texte }); throw e; }
    }));
    /* cocher « fait » : une tâche qui se répète passe à sa prochaine date */
    A.post('/taches/:id/fait', sameSite, json, wrap(async (req, res) => {
      const t = await store.get('taches/' + req.params.id);
      if (!t || t.uid !== req.ctx.uid) return res.status(404).json({ error: 'Tâche introuvable.' });
      const fait = req.body?.fait !== false;
      let n;
      if (fait && t.repete && t.date) { let d = suivante(t.date, t.repete); while (d && d < jourParis()) d = suivante(d, t.repete); n = { ...t, date: d, rappele: undefined, derniereFois: new Date().toISOString(), passages: HISTO.ajoutPassage(t, new Date().toISOString()) }; }
      else n = { ...t, fait, faitLe: fait ? new Date().toISOString() : null };
      await store.set('taches/' + t.id, n);
      res.json({ ok: true, tache: n });
    }));
    /* supprimer (annuler) une ou plusieurs tâches : elles disparaissent, elles ne vont PAS dans « Faites »
       (demande de Stéphanie, 2026-12-15). Chacun ne supprime que les siennes ou celles qu'il a confiées. */
    async function effacer(ctx, ids) {
      const quand = new Date().toISOString();
      let n = 0; const refusees = [];
      for (const id of [...new Set(ids.map(x => str(x, 40)).filter(Boolean))].slice(0, 500)) {
        const t = await store.get('taches/' + id);
        if (!t || t.efface || (t.uid !== ctx.uid && t.deUid !== ctx.uid)) { refusees.push(id); continue; }
        await store.set('taches/' + t.id, { ...t, efface: quand, effacePar: ctx.uid });
        n++;
      }
      return { ok: true, n, refusees };
    }
    A.post('/taches/effacer', sameSite, json, wrap(async (req, res) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      if (!ids.length) return res.status(400).json({ error: 'Cochez d’abord les tâches à supprimer.' });
      const r = await effacer(req.ctx, ids);
      if (!r.n) return res.status(404).json({ error: 'Aucune de ces tâches n’est à vous.' });
      res.json(r);
    }));
    A.post('/taches/:id/effacer', sameSite, json, wrap(async (req, res) => {
      const r = await effacer(req.ctx, [req.params.id]);
      if (!r.n) return res.status(404).json({ error: 'Tâche introuvable.' });
      res.json({ ok: true });
    }));
    A.post('/taches/reglages', sameSite, json, wrap(async (req, res) => {
      await store.set('_tachesReglages/' + req.ctx.uid, { sms: req.body?.sms !== false });
      res.json({ ok: true });
    }));
    /* collage de Todoist : l'IA découpe, rien n'est enregistré (la personne coche puis ajoute) */
    A.post('/taches/import', sameSite, json, wrap(async (req, res) => {
      const texte = String(req.body?.texte || '').slice(0, 60000).trim();
      const images = (Array.isArray(req.body?.images) ? req.body.images : []).filter(x => typeof x === 'string' && x.length < 6e6).slice(0, 4);
      if (texte.length < 3 && !images.length) return res.status(400).json({ error: 'Collez d’abord vos tâches.' });
      try {
        const r = iaJson(await ia.demander(promptImport(texte || '(voir les captures d’écran jointes : lis toutes les tâches visibles)', jourParis()), { effort: images.length ? 'medium' : 'low', maxTokens: 16000, images, usage: 'Mes tâches (import Todoist)' }));
        res.json({ taches: (Array.isArray(r) ? r : r?.taches || []).map(x => propre({ priorite: 4, ...x })).filter(t => t.titre).slice(0, 300) });
      } catch (e) { res.status(502).json({ error: e.texte || 'L’IA n’a pas pu lire la liste.' }); }
    }));
    /* Todoist : relier (jeton), importer, garder à jour */
    A.get('/taches/todoist', wrap(async (req, res) => {
      const c = await store.get('_todoist/' + req.ctx.uid);
      res.set('Cache-Control', 'no-store').json(c?.token ? { relie: true, fin: c.token.slice(-4), auto: !!c.auto, dernier: c.dernier || '', erreur: c.erreur || '' } : { relie: false });
    }));
    A.post('/taches/todoist', sameSite, json, wrap(async (req, res) => {
      const b = req.body || {}, cle = '_todoist/' + req.ctx.uid, avant = await store.get(cle);
      if (b.delier) { await store.set(cle, { token: '', auto: false, at: new Date().toISOString() }); return res.json({ ok: true, relie: false }); }
      const token = str(b.token, 200).replace(/\s+/g, '') || avant?.token || '';
      if (!/^[A-Za-z0-9]{20,100}$/.test(token)) return res.status(400).json({ error: 'Collez votre jeton d’API Todoist (Todoist › Paramètres › Intégrations › Développeur › Copier le jeton).' });
      try {
        const r = await importerTodoist(req.ctx.uid, token);
        await store.set(cle, { token, auto: 'auto' in b ? !!b.auto : !!avant?.auto, dernier: new Date().toISOString(), erreur: '' });
        res.json({ ...r, taches: undefined });
      } catch (e) { if (e.status) return res.status(e.status).json({ error: e.texte }); throw e; }
    }));
    /* rappels pour l'écran ouvert : tâches arrivées à leur heure */
    A.get('/taches/maintenant', wrap(async (req, res) => {
      const now = Date.now();
      const toutes = await mes(req.ctx.uid);
      const recues = toutes.filter(t => t.deUid && !t.fait && !t.annoncee);
      for (const t of recues) await store.set('taches/' + t.id, { ...t, annoncee: new Date().toISOString() });
      res.set('Cache-Control', 'no-store').json({ recues: recues.map(t => ({ id: t.id, titre: t.titre, date: t.date || '', heure: t.heure || '', de: t.deNom || '', confiee: phraseConfiee(t), confieeLe: t.confieeLe || t.createdAt || '', note: t.note || '' })), dues: toutes.filter(t => !t.fait && t.date && t.heure && parisMs(t.date, t.heure) <= now && now - parisMs(t.date, t.heure) < 6 * 36e5).map(t => ({ id: t.id, titre: t.titre, date: t.date, heure: t.heure })) });
    }));
    /* Google Agenda */
    A.post('/taches/google', sameSite, json, wrap(async (req, res) => {
      const url = str(req.body?.url, 1000);
      if (!url) { await store.set('_gagenda/' + req.ctx.uid, { url: '', at: new Date().toISOString() }); cacheG.delete(req.ctx.uid); return res.json({ ok: true, relie: false }); }
      if (!/^(https|webcal):\/\/(calendar\.google\.com|www\.google\.com)\/calendar\/ical\/[^\s]+\.ics$/i.test(url)) return res.status(400).json({ error: 'Collez l’« adresse secrète au format iCal » (elle commence par https://calendar.google.com/calendar/ical/ et finit par .ics).' });
      await store.set('_gagenda/' + req.ctx.uid, { url, at: new Date().toISOString() });
      cacheG.delete(req.ctx.uid);
      const auj = jourParis(), g = await google(req.ctx.uid, auj, ajoutJours(auj, 7));
      res.json({ ok: true, relie: true, erreur: g.erreur || '', evenements: g.evenements.length });
    }));
    A.get('/taches/google', wrap(async (req, res) => {
      const du = /^\d{4}-\d{2}-\d{2}$/.test(req.query.du || '') ? req.query.du : jourParis();
      const au = /^\d{4}-\d{2}-\d{2}$/.test(req.query.au || '') ? req.query.au : ajoutJours(du, 7);
      res.set('Cache-Control', 'no-store').json(await google(req.ctx.uid, du, au > ajoutJours(du, 62) ? ajoutJours(du, 62) : au));
    }));
  }

  /* SMS à l'heure de la tâche, au portable du compte (case « Me prévenir par SMS ») */
  async function tour(now = Date.now()) {
    let n = 0;
    for (const { data: t } of await store.list('taches')) {
      if (!t || t.fait || t.efface || !t.date || !t.heure || t.rappele === t.date + ' ' + t.heure) continue;
      const ms = parisMs(t.date, t.heure);
      if (ms > now || now - ms > 2 * 36e5) continue;
      await store.set('taches/' + t.id, { ...t, rappele: t.date + ' ' + t.heure });
      if (t.sms === false) continue;
      const u = await store.get('_users/' + t.uid);
      if (!u?.portable || u.disabled) continue;
      try { await brevo.sendSms({ to: u.portable, content: `Rappel Magnolia (${t.heure.replace(':', 'h')}) : ${t.titre.slice(0, 120)}`, lien: false }); n++; }
      catch (e) { log.error?.('[tâches] SMS', e.message); }
    }
    return n;
  }

  return { routes, tour, tourTodoist, importerTodoist, mes, google, equipe, confier, lireIcs, parisMs, jourParis };
}

module.exports = { estTodo, createTaches, lireIcs, promptImport, suivante, parisMs, phraseConfiee, quandParis, depuisTodoist, repeteTodoist, dueTodoist };
