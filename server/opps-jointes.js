'use strict';
/*
 * Même client + même date d'événement = UNE seule opportunité (Jean-Luc, 2026-12-24 : « si un même client demande plusieurs devis
 * pour la même date, mettre les devis dans la même opportunité pour ne pas créer des doublons qui seraient relancés plusieurs fois »).
 *
 *  - Même client = même e-mail ; si l'un des deux n'a pas d'e-mail, même téléphone. Date différente ou absente = opportunité à part.
 *  - Un passage chaque minute (tour) joint les NOUVELLES demandes, quelle que soit leur source, une fois leur devis automatique
 *    terminé : la création des demandes et des devis n'est pas touchée. Rien n'est envoyé au client.
 *  - La demande jointe quitte `demandes` pour `demandesJointes/<id>` (copie entière, donc « Séparer » remet tout comme avant) ;
 *    ses devis passent sur l'opportunité gardée (`demandeOrigine` = la demande d'où ils viennent, pour les statistiques par source).
 *  - L'opportunité gardée porte `jointes` : [{ id, ref, createdAt, source, canal, provenance, visite, message, lieux, devis… }].
 *  - Jamais de regroupement tout seul avec une opportunité signée, terminée, refusée, archivée ou « Déjà traitée », ni entre deux
 *    commerciaux différents : la nouvelle demande reste à part et la carte signale l'autre dossier (memeDate).
 */
const COL = 'demandesJointes';
const RANG = { demande: 0, devis_envoye: 1, relance: 2, discussion: 3 };
const ATTENTE = 3 * 6e4, ATTENTE_IA = 60 * 6e4; /* laisse finir la création du devis (1 h au plus si l'IA est restée bloquée) */

const mailDe = d => String(d?.contact?.email || '').trim().toLowerCase();
const telDe = d => { const t = String(d?.contact?.tel || '').replace(/\D/g, '').replace(/^(?:00)?33(?=\d{9}$)/, '0'); return t.length >= 9 ? t.slice(-9) : ''; };
const dateDe = d => { const x = String(d?.evenement?.date || ''); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
const comDe = d => { const n = String(d?.commercial || '').trim(); return /^((ia|site|client)\b|non attribu)/i.test(n) ? '' : n; };
const memeNom = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;

function memeClient(a, b) {
  const ma = mailDe(a), mb = mailDe(b);
  if (ma && mb) return ma === mb;
  const ta = telDe(a);
  return !!ta && ta === telDe(b);
}
const memeDossier = (a, b) => a.id !== b.id && !!dateDe(a) && dateDe(a) === dateDe(b) && memeClient(a, b);
/* une vraie demande de devis d'événement (les commandes de plateaux repas et les messages Contact restent à part) */
const concernee = d => !!d && !!d.id && d.type !== 'contact' && !d.supprime && !d.commandePlateaux && !!dateDe(d);
const ouverte = d => concernee(d) && d.statut in RANG && !d.archive && !d.teamleader;

/* celle qu'on garde : suivie par un commercial d'abord, puis pas rangée dans « Déjà traitées », puis la plus ancienne */
function choisir(L) {
  return [...L].sort((a, b) => (!comDe(a)) - (!comDe(b)) || (!!a.classee) - (!!b.classee) || String(a.createdAt).localeCompare(String(b.createdAt)))[0];
}

/* clients qui ont déjà plusieurs opportunités ouvertes pour la même date : [{ principal, autres, commerciaux }] */
function doublons(demandes) {
  const L = demandes.filter(ouverte), pris = new Set(), out = [];
  for (const d of L) {
    if (pris.has(d.id)) continue;
    const g = L.filter(x => x === d || memeDossier(d, x));
    g.forEach(x => pris.add(x.id));
    if (g.length < 2 || g.every(x => x.classee)) continue; /* toutes déjà rangées par l'équipe : rien à faire */
    const p = choisir(g), coms = [...new Set(g.map(comDe).filter(Boolean))];
    out.push({ principal: p, autres: g.filter(x => x !== p).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))), commerciaux: coms.filter((n, i) => coms.findIndex(m => memeNom(m, n)) === i) });
  }
  return out;
}

/* autres dossiers du même client à la même date, qui ne se regroupent pas tout seuls (signé, refusé, archivé, autre commercial) */
function memeDate(d, demandes) {
  if (!concernee(d) || d.archive || d.classee) return [];
  return demandes.filter(x => concernee(x) && memeDossier(d, x)).map(x => ({ id: x.id, ref: x.ref || '', statut: x.statut, archive: !!(x.archive || x.classee), commercial: comDe(x) }));
}

function creer({ store, log = console, lieuxDe = async () => [], prevenir = async () => {} }) {
  const tous = async c => (await store.list(c)).map(x => ({ ...x.data, id: x.data?.id || x.id }));

  /* joint la demande `autreId` à l'opportunité `principalId` */
  async function joindre(principalId, autreId, { par = 'IA', auto = false, now = Date.now() } = {}) {
    const p = await store.get('demandes/' + principalId), n = await store.get('demandes/' + autreId);
    if (!p || !n || principalId === autreId) return { error: 'Opportunité introuvable : rechargez la page.' };
    if (!ouverte(p) || !ouverte(n)) return { error: 'Une des deux opportunités est déjà signée, refusée, terminée ou archivée.' };
    if (!memeDossier(p, n)) return { error: 'Ce ne sont pas le même client et la même date.' };
    if ((n.jointes || []).length) return { error: `${n.ref || 'Cette opportunité'} contient déjà des demandes regroupées : séparez-les d’abord.` };
    const devis = (await tous('devis')).filter(v => v.demandeId === n.id);
    if (devis.some(v => v.statut === 'accepte')) return { error: 'Un devis de cette opportunité est déjà signé.' };
    const at = new Date(now).toISOString(), lies = {};
    /* la copie entière d'abord : rien ne peut se perdre si le serveur s'arrête au milieu */
    for (const c of ['tickets', 'depenses', 'rdv']) lies[c] = (await tous(c)).filter(x => x.demandeId === n.id).map(x => x.id);
    const avant = { statut: p.statut, commercial: p.commercial || '', priseEnCharge: p.priseEnCharge || null };
    const statut = RANG[n.statut] > RANG[p.statut] ? n.statut : p.statut;
    const prise = !p.priseEnCharge && n.priseEnCharge ? n.priseEnCharge : p.priseEnCharge;
    const commercial = p.commercial || (n.priseEnCharge ? n.commercial : '') || '';
    await store.set(COL + '/' + n.id, { ...n, jointe: { a: p.id, ref: p.ref || '', at, par, auto, devis: devis.map(v => v.id), lies, avant, apres: { statut, commercial } } });
    for (const v of devis) { const w = await store.get('devis/' + v.id); if (w) await store.set('devis/' + v.id, { ...w, demandeId: p.id, demandeOrigine: n.id }); }
    for (const [c, ids] of Object.entries(lies)) for (const id of ids) { const x = await store.get(c + '/' + id); if (x) await store.set(c + '/' + id, { ...x, demandeId: p.id, ...(c === 'tickets' && x.oppId ? { oppId: p.id } : {}) }); }
    const trace = { id: n.id, ref: n.ref || '', createdAt: n.createdAt, jointeLe: at, par, auto, source: n.source || '', canal: n.canal || '', provenance: n.provenance || '', ...(n.visite ? { visite: n.visite } : {}), clientId: n.clientId || '',
      evenement: { type: n.evenement?.type || '', invites: n.evenement?.invites || 0, ville: n.evenement?.ville || '' }, message: String(n.message || '').slice(0, 1500), notes: String(n.notes || '').slice(0, 1500), lieux: await lieuxDe(n, devis).catch(() => []), devis: devis.map(v => v.numero).filter(Boolean) };
    const p2 = await store.get('demandes/' + p.id);
    await store.set('demandes/' + p.id, { ...p2, statut, commercial, ...(prise ? { priseEnCharge: prise } : {}), ...(n.chorus && !p2.chorus ? { chorus: n.chorus } : {}), jointes: [...(p2.jointes || []), trace] });
    await store.delete('demandes/' + n.id);
    return { ok: true, principal: p2, jointe: n, trace };
  }

  /* « Séparer » : la demande redevient une opportunité à part, avec ses devis */
  async function separer(id) {
    const n = await store.get(COL + '/' + id);
    if (!n?.jointe) return { error: 'Cette demande n’est plus regroupée : rechargez la page.' };
    if (await store.get('demandes/' + id)) return { error: 'Cette opportunité existe déjà à part.' };
    const { jointe: j, ...seule } = n;
    const p = await principalDe(id);
    const devis = (await tous('devis')).filter(v => v.demandeOrigine === id && v.demandeId === p?.id);
    if (devis.some(v => v.statut === 'accepte')) return { error: 'Un devis de cette demande est signé : elle ne peut plus être séparée.' };
    await store.set('demandes/' + id, { ...seule, separee: { at: new Date().toISOString(), de: p?.id || j.a } });
    for (const v of devis) { const { demandeOrigine: _o, ...w } = await store.get('devis/' + v.id); await store.set('devis/' + v.id, { ...w, demandeId: id }); }
    for (const [c, ids] of Object.entries(j.lies || {})) for (const x of ids) { const y = await store.get(c + '/' + x); if (y && y.demandeId === p?.id) await store.set(c + '/' + x, { ...y, demandeId: id, ...(c === 'tickets' && y.oppId ? { oppId: id } : {}) }); }
    if (p) {
      const suite = { ...p, jointes: (p.jointes || []).filter(x => x.id !== id) };
      /* étape et commercial venus de cette demande : retirés seulement si personne ne les a changés depuis */
      if (p.id === j.a && !suite.jointes.length) {
        if (p.statut === j.apres?.statut) suite.statut = j.avant.statut;
        if ((p.commercial || '') === (j.apres?.commercial || '') && !j.avant.commercial) { suite.commercial = ''; if (!j.avant.priseEnCharge) delete suite.priseEnCharge; }
      }
      if (!suite.jointes.length) delete suite.jointes;
      await store.set('demandes/' + p.id, suite);
    }
    await store.delete(COL + '/' + id);
    return { ok: true, principal: p, jointe: seule };
  }

  /* l'opportunité qui a reçu cette demande (liens des anciens e-mails, onglet resté ouvert) */
  async function principalDe(id) {
    for (let i = 0; i < 10; i++) {
      const j = (await store.get(COL + '/' + id))?.jointe;
      if (!j) return null;
      id = j.a;
      const p = await store.get('demandes/' + id);
      if (p) return p;
    }
    return null;
  }

  /* chaque minute : les demandes arrivées depuis la mise en route rejoignent l'opportunité ouverte du même client à la même date */
  let enCours = false;
  async function tour(now = Date.now()) {
    if (enCours) return [];
    enCours = true;
    try {
      let conf = await store.get('_migr/oppsJointes');
      if (!conf) { conf = { at: new Date(now).toISOString() }; await store.set('_migr/oppsJointes', conf); }
      const L = await tous('demandes'), faits = [];
      const age = d => now - Date.parse(d.createdAt || '');
      const nouvelles = L.filter(d => ouverte(d) && !d.classee && !d.separee && String(d.createdAt) > conf.at && age(d) > ATTENTE && !(d.devisAuto?.enCours && age(d) < ATTENTE_IA))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      const partis = new Set();
      for (const n of nouvelles) {
        if (partis.has(n.id)) continue;
        const cand = L.filter(x => !partis.has(x.id) && ouverte(x) && !x.classee && x.separee?.de !== n.id && memeDossier(n, x) && String(x.createdAt) <= String(n.createdAt) && !(x.devisAuto?.enCours && age(x) < ATTENTE_IA));
        const c = comDe(n), ok = cand.filter(x => !c || !comDe(x) || memeNom(c, comDe(x)));
        if (!ok.length) continue;
        const r = await joindre(choisir(ok).id, n.id, { auto: true, now }).catch(e => ({ error: e.message }));
        if (r.error) { log.warn?.(`[même client, même date] ${n.ref || n.id} : ${r.error}`); continue; }
        partis.add(n.id); faits.push(r);
        await prevenir(r).catch(e => log.error?.('[même client, même date] alerte', e.message));
      }
      if (faits.length) log.log?.(`[même client, même date] ${faits.map(r => (r.jointe.ref || r.jointe.id) + ' → ' + (r.principal.ref || r.principal.id)).join(', ')}`);
      return faits;
    } finally { enCours = false; }
  }
  /* doublons d'avant la règle, regroupés une seule fois : ceux que Jean-Luc a acceptés (carte du 2026-12-24, « Regrouper les 15 sans conflit »).
     Un groupe qui a changé depuis (deux commerciaux, dossier signé, refusé…) est laissé tel quel. */
  async function reprise(refs, cle = '_migr/doublonsAcceptes') {
    if (await store.get(cle)) return null;
    await store.set(cle, { at: new Date().toISOString(), statut: 'en cours' });
    const faits = [], laisses = [], vus = new Set();
    for (const g of doublons(await tous('demandes'))) {
      const L = [g.principal, ...g.autres].map(d => d.ref);
      if (!L.some(r => refs.includes(r))) continue;
      L.forEach(r => vus.add(r));
      if (g.commerciaux.length > 1 || !L.every(r => refs.includes(r))) { laisses.push(L.join(' + ')); continue; }
      for (const n of g.autres) { const r = await joindre(g.principal.id, n.id, { par: 'Jean-Luc (accord du 24/12)' }).catch(e => ({ error: e.message })); (r.error ? laisses : faits).push(r.error ? `${n.ref} : ${r.error}` : `${n.ref} → ${g.principal.ref}`); }
    }
    laisses.push(...refs.filter(r => !vus.has(r)).map(r => r + ' : plus en double'));
    await store.set(cle, { at: new Date().toISOString(), statut: 'terminé', faits, laisses });
    return { faits, laisses };
  }
  /* clients suivis par deux commerciaux : Jean-Luc choisit qui les garde (2026-12-27 : « À Romain, les deux »). L'opportunité `garde` reçoit
     les autres et ses devis en attente passent au nom de son commercial ; l'ancien nom reste noté dans `cle`. Une seule fois. */
  async function reprisePartagee(groupes, nom, cle = '_migr/doublonsPartages') {
    if (await store.get(cle)) return null;
    await store.set(cle, { at: new Date().toISOString(), statut: 'en cours' });
    const L = await tous('demandes'), faits = [], laisses = [], avant = [], de = ref => L.find(d => d.ref === ref);
    for (const { garde, autres } of groupes) {
      const p = de(garde);
      if (!p || !memeNom(comDe(p), nom)) { laisses.push(garde + ' : n’est plus à ' + nom); continue; }
      for (const ref of autres) {
        const n = de(ref), r = n ? await joindre(p.id, n.id, { par: 'Jean-Luc (accord du 27/12)' }).catch(e => ({ error: e.message })) : { error: 'introuvable' };
        (r.error ? laisses : faits).push(r.error ? `${ref} : ${r.error}` : `${ref} → ${garde}`);
      }
      for (const v of (await tous('devis')).filter(v => v.demandeId === p.id && ['envoye', 'brouillon'].includes(v.statut))) {
        const c = typeof v.commercial === 'string' ? v.commercial : v.commercial?.nom || '';
        if (c && memeNom(c, nom)) continue;
        avant.push({ devis: v.numero, commercial: c });
        await store.set('devis/' + v.id, { ...await store.get('devis/' + v.id), commercial: p.commercial });
      }
    }
    await store.set(cle, { at: new Date().toISOString(), statut: 'terminé', faits, laisses, avant });
    return { faits, laisses, avant };
  }
  return { joindre, separer, principalDe, tour, reprise, reprisePartagee };
}

/* demandes REÇUES (statistiques par source) : chaque demande jointe compte encore, à sa date et avec sa propre source */
const recues = demandes => demandes.flatMap(d => d ? [d, ...(d.jointes || []).map(j => ({ ...j, type: 'devis', jointeA: d.id }))] : []);

/* 15 clients, 31 opportunités (numéros seulement : le dépôt est public) */
const ACCEPTES = [144, 145, 174, 177, 178, 91, 92, 89, 90, 204, 206, 175, 176, 193, 194, 160, 159, 126, 127, 117, 118, 114, 115, 110, 111, 108, 109, 73, 74, 69, 70].map(n => 'R-2026-' + String(n).padStart(4, '0'));
const ref = n => 'R-2026-' + String(n).padStart(4, '0');
const PARTAGES = [{ garde: ref(166), autres: [162, 163, 164, 165].map(ref) }, { garde: ref(83), autres: [84, 85].map(ref) }];

module.exports = { ACCEPTES, PARTAGES, COL, creer, doublons, memeDate, memeDossier, memeClient, ouverte, choisir, recues, comDe };
