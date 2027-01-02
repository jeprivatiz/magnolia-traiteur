'use strict';
/*
 * Sauvegarde de chaque nuit, HORS du serveur (Jean-Luc, 2026-12-27) : stockage compatible S3, prévu pour OVH à Paris.
 *  - la base entière → base/<date>.ndjson.gz (une ligne JSON [chemin, données, date] par document), relue et comparée après l'envoi ;
 *  - tous les fichiers déposés (uploads/, prive/) → fichiers/<chemin> : seuls les nouveaux ou modifiés partent.
 * Garde : 30 jours de copies de la base, puis la première de chaque mois pendant un an ; un fichier effacé du site
 * reste 90 jours dans la sauvegarde. Si le conteneur accepte Object Lock, chaque copie de la base est verrouillée 30 jours.
 * Le dépôt GitHub est PUBLIC : aucune donnée n'y passe. Remise en place : scripts/restaurer-sauvegarde.js.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { once } = require('events');
const { createS3 } = require('./s3');
const { fichiers } = require('./disque');

const JOUR = 86400e3, HEURE = 3600e3;
const GARDE_JOURS = 30, GARDE_MOIS = 365, GARDE_FICHIERS = 90;
const VARIABLES = { adresse: 'SAUVEGARDE_ADRESSE', conteneur: 'SAUVEGARDE_CONTENEUR', acces: 'SAUVEGARDE_ACCES', secret: 'SAUVEGARDE_SECRET' };
const ETAT = '_sauvegarde/etat', INVENTAIRE = '_sauvegarde/fichiers';
/* sessions et liens à usage unique : jamais copiés (comme la sauvegarde à la main) */
const EXCLUS = /^(_sessions|_csessions|_stsessions|_resets|_clinks)\//;

const reglagesDe = env => Object.fromEntries(Object.entries(VARIABLES).map(([k, v]) => [k, String(env[v] || '').trim()]));
const paris = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(t).map(x => [x.type, x.value])); return { jour: `${p.year}-${p.month}-${p.day}`, heure: +p.hour }; };

/* base compressée, une ligne par document ; laisse respirer le serveur entre deux paquets */
async function copieBase(store) {
  const gz = zlib.createGzip(), bouts = [];
  gz.on('data', b => bouts.push(b));
  const fin = once(gz, 'end');
  let docs = 0;
  for await (const [p, data, at] of store.tout()) {
    if (EXCLUS.test(p)) continue;
    if (!gz.write(JSON.stringify([p, data, at || 0]) + '\n')) await once(gz, 'drain');
    if (++docs % 200 === 0) await new Promise(setImmediate);
  }
  gz.end(); await fin;
  return { corps: Buffer.concat(bouts), docs };
}
/* lit une copie : [chemin, données, date] ; une copie abîmée ou coupée lève une erreur */
async function* lireCopie(corps) {
  const lignes = require('readline').createInterface({ input: require('stream').Readable.from([corps]).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const l of lignes) if (l) yield JSON.parse(l);
}

/* copies à effacer : plus de 30 jours, sauf la première de chaque mois pendant un an ; jamais la dernière */
function aEffacer(copies, now) {
  const tri = [...copies].sort((a, b) => a.at.localeCompare(b.at)), mois = new Set();
  return tri.filter((c, i) => {
    const age = now - Date.parse(c.at), m = c.at.slice(0, 7), premiere = !mois.has(m);
    mois.add(m);
    return i < tri.length - 1 && age > GARDE_JOURS * JOUR + HEURE && !(premiere && age < GARDE_MOIS * JOUR);
  });
}

function createSauvegarde({ store, env, dirs, dbFile, log = console, alerter = async () => {}, s3, maintenant = () => Date.now() }) {
  const R = reglagesDe(env);
  const manque = Object.keys(VARIABLES).filter(k => !R[k]).map(k => VARIABLES[k]);
  const configuree = () => !!s3 || !manque.length;
  const client = () => (s3 ||= createS3({ ...R, region: env.SAUVEGARDE_REGION }));
  let enCours = '', promesse = null;

  const nomBase = path.basename(dbFile).replace(/\.json$/, '');
  /* tout le volume, sauf la base (copiée à part) et les fichiers temporaires */
  function aCopier() {
    const prive = path.dirname(dirs.boiteDir), l = fichiers(dirs.racine);
    if (!prive.startsWith(dirs.racine + path.sep)) l.push(...fichiers(prive).map(f => ({ ...f, rel: 'prive/' + f.rel })));
    return l.filter(f => !/\.tmp$/i.test(f.rel) && !(path.dirname(f.abs) === path.dirname(dbFile) && f.rel.startsWith(nomBase + '.') && f.rel.endsWith('.json')));
  }

  async function copierFichiers(S, now) {
    const inv = (await store.get(INVENTAIRE))?.fichiers || {};
    const liste = aCopier(), vus = new Set(liste.map(f => f.rel));
    const nouveaux = liste.filter(f => { const i = inv[f.rel]; return !i || i.o !== f.octets || i.m !== Math.round(f.mtime); });
    let faits = 0;
    const noter = () => store.set(INVENTAIRE, { fichiers: inv });
    for (const f of nouveaux) {
      enCours = `fichier ${faits + 1} sur ${nouveaux.length}`;
      try { await S.envoyerFichier('fichiers/' + f.rel, f.abs, f.octets); }
      catch (e) { if (e.code === 'ENOENT' || !fs.existsSync(f.abs)) continue; throw e; } /* effacé pendant la sauvegarde */
      inv[f.rel] = { o: f.octets, m: Math.round(f.mtime) };
      if (++faits % 25 === 0) await noter(); /* une coupure ne fait pas tout recommencer */
    }
    for (const rel of Object.keys(inv)) {
      if (vus.has(rel)) { delete inv[rel].absent; continue; }
      inv[rel].absent ||= now;
      if (now - inv[rel].absent > GARDE_FICHIERS * JOUR) { await S.effacer('fichiers/' + rel); delete inv[rel]; }
    }
    await noter();
    return { fichiers: liste.length, octetsFichiers: liste.reduce((t, f) => t + f.octets, 0), envoyes: faits };
  }

  async function faire() {
    const now = maintenant(), at = new Date(now).toISOString(), S = client();
    enCours = 'copie de la base';
    const verrou = await S.verrou();
    const { corps, docs } = await copieBase(store);
    const cle = `base/${at.slice(0, 19).replace(/:/g, '-')}.ndjson.gz`;
    const { version } = await S.envoyer(cle, corps, verrou ? { verrouJusqua: new Date(now + GARDE_JOURS * JOUR) } : {});
    enCours = 'vérification de la copie';
    const relu = await S.lire(cle);
    if (!relu.equals(corps)) throw new Error('La copie relue est différente de l’original.');
    let n = 0; for await (const l of lireCopie(relu)) if (Array.isArray(l)) n++;
    if (n !== docs || !docs) throw new Error(`La copie relue contient ${n} fiches au lieu de ${docs}.`);
    /* notée tout de suite : si l'envoi des fichiers échoue, la copie de la base compte quand même dans la liste */
    const copies = [...((await store.get(ETAT))?.copies || []), { cle, at, octets: corps.length, docs, ...(version ? { version } : {}) }];
    await store.set(ETAT, { ...(await store.get(ETAT)), copies, verrou });
    const f = await copierFichiers(S, now);
    enCours = 'rangement des anciennes copies';
    const finies = new Set();
    for (const c of aEffacer(copies, now)) {
      try { await S.effacer(c.cle, c.version); finies.add(c.cle); }
      catch (e) { log.warn?.('[sauvegarde] ancienne copie gardée', c.cle, e.message); } /* encore verrouillée : prochaine nuit */
    }
    const dernierOk = { at, jour: paris(now).jour, octets: corps.length, docs, ...f };
    await store.set(ETAT, { ...(await store.get(ETAT)), copies: copies.filter(c => !finies.has(c.cle)), dernierOk, erreur: null, echecs: 0 });
    log.log?.(`[sauvegarde] ${docs} fiches, ${f.envoyes} fichier(s) envoyé(s) sur ${f.fichiers}`);
    return dernierOk;
  }

  function lancer() {
    if (promesse) return promesse;
    enCours = 'démarrage';
    promesse = faire().catch(async e => {
      const d = (await store.get(ETAT)) || {}, now = maintenant();
      const echecs = (d.echecs || 0) + 1, erreur = { at: new Date(now).toISOString(), message: e.message };
      const prevenir = echecs >= 3 && now - (d.alerteLe || 0) > 20 * HEURE;
      await store.set(ETAT, { ...d, echecs, erreur, ...(prevenir ? { alerteLe: now } : {}) });
      log.error?.('[sauvegarde]', e.message);
      if (prevenir) await alerter('⚠ La sauvegarde de nuit du site a échoué', `La sauvegarde du site Magnolia a échoué ${echecs} fois de suite : ${e.message} Dernière sauvegarde réussie : ${d.dernierOk ? new Date(d.dernierOk.at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }) : 'aucune'}. Détail : back-office › Outils › Sauvegarde de chaque nuit.`).catch(x => log.error?.('[sauvegarde] alerte', x.message));
      throw e;
    }).finally(() => { promesse = null; enCours = ''; });
    return promesse;
  }

  /* toutes les 10 min : une sauvegarde par jour dès 3 h ; tout de suite si aucune n'a encore réussi ; après un échec, nouvel essai une heure plus tard */
  async function tour() {
    if (!configuree() || promesse) return null;
    const d = (await store.get(ETAT)) || {}, now = maintenant(), p = paris(now);
    if (d.dernierOk && (d.dernierOk.jour === p.jour || p.heure < 3)) return null;
    if (d.erreur && now - Date.parse(d.erreur.at) < HEURE) return null;
    return lancer();
  }

  async function etat() {
    const d = (await store.get(ETAT)) || {};
    return { configuree: configuree(), manque, enCours, dernierOk: d.dernierOk || null, erreur: d.erreur || null, verrou: !!d.verrou, copies: [...(d.copies || [])].reverse().map(({ at, octets, docs }) => ({ at, octets, docs })) };
  }
  return { configuree, lancer, tour, etat, aCopier, copieBase, stockage: client };
}

module.exports = { createSauvegarde, copieBase, lireCopie, aEffacer, reglagesDe, VARIABLES };
