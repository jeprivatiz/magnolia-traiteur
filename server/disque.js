'use strict';
/*
 * Espace disque du serveur (Jean-Luc, 2026-12-10 : « ENOSPC: no space left on device » en ajoutant les photos d'un reportage).
 * Tout ce que le back-office écrit (base de données JSON, photos/vidéos envoyées, pièces jointes de la boîte mail,
 * documents fournisseurs) est rangé dans le dossier var/ (volume Railway). Ce module :
 *  - mesure le volume (place totale / libre) et ce qui l'occupe, par catégorie, avec les plus gros fichiers ;
 *  - repère ce qui peut partir sans rien perdre : fichiers temporaires restés après une coupure, photos/vidéos
 *    envoyées qui ne sont ni dans la médiathèque ni utilisées nulle part, pièces jointes de tickets supprimés ;
 *  - dit si l'espace devient juste (alerte du tableau de bord, refus clair d'un envoi plutôt qu'une erreur ENOSPC).
 */
const fs = require('fs');
const path = require('path');

const Mo = 1024 * 1024;
/* seuils : sous 15 % ou 150 Mo libres → alerte ; un envoi garde toujours 25 Mo de marge (la base doit pouvoir s'enregistrer) */
const SEUIL_PCT = 15, SEUIL_OCTETS = 150 * Mo, MARGE_ENVOI = 25 * Mo;

function place(dir) {
  try {
    const s = fs.statfsSync(dir);
    const total = s.blocks * s.bsize, libre = s.bavail * s.bsize;
    return { total, libre, utilise: Math.max(0, total - s.bfree * s.bsize) };
  } catch { return null; }
}
function alerte(p) {
  if (!p || !p.total) return null;
  const pct = Math.round(p.libre / p.total * 100);
  return { ...p, pctLibre: pct, juste: p.libre < SEUIL_OCTETS || pct < SEUIL_PCT, plein: p.libre < MARGE_ENVOI };
}

/* tous les fichiers sous un dossier : [{ abs, rel, octets, mtime }] */
function fichiers(racine) {
  const out = [];
  const walk = (dir, rel) => {
    let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const abs = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(abs, r);
      else if (e.isFile()) { try { const st = fs.statSync(abs); out.push({ abs, rel: r, octets: st.size, mtime: st.mtimeMs }); } catch { /* */ } }
    }
  };
  walk(racine, '');
  return out;
}

const IMG = /\.(jpe?g|png|webp|gif|svg|heic|heif|avif)$/i, VID = /\.(mp4|mov|m4v|webm)$/i;
function categorie(f, { uploadDir, boiteDir, tarifsDir, dbDir }) {
  if (/\.tmp$/i.test(f.abs)) return 'tmp';
  if (f.abs.startsWith(uploadDir + path.sep)) return VID.test(f.abs) ? 'videos' : IMG.test(f.abs) ? 'photos' : 'documents';
  if (boiteDir && f.abs.startsWith(boiteDir + path.sep)) return 'boite';
  if (tarifsDir && f.abs.startsWith(tarifsDir + path.sep)) return 'tarifs';
  if (/[\\/]prive[\\/]depenses[\\/]/.test(f.abs)) return 'depenses';
  if (/[\\/]prive[\\/]opportunites[\\/]/.test(f.abs)) return 'pieces';
  if (path.dirname(f.abs) === dbDir && /\.json$/i.test(f.abs)) return 'base';
  return 'autres';
}
const LIBELLES = {
  videos: 'Vidéos envoyées depuis le back-office', photos: 'Photos envoyées depuis le back-office', documents: 'PDF et autres fichiers envoyés',
  base: 'Base de données (clients, devis, factures, historique…)', boite: 'Pièces jointes de la boîte mail', tarifs: 'Documents signés des fournisseurs', depenses: 'Factures des dépenses (opportunités)', pieces: 'Pièces jointes des opportunités',
  tmp: 'Fichiers temporaires (restés après une coupure)', autres: 'Autres fichiers',
};

/* noms de fichiers /media/… cités dans la base (hors journaux et registre de la médiathèque) et dans le code du site */
const SANS_USAGE = /^(_audit|_assets|_outbox|_sessions|_presence)\//;
async function mediasCites(store, codeFiles = []) {
  const cites = new Set();
  const re = /\/media\/([A-Za-z0-9._%~-]+)/g;
  const lire = t => { for (const m of t.matchAll(re)) { try { cites.add(decodeURIComponent(m[1])); } catch { cites.add(m[1]); } } };
  for await (const [k, v] of store.tout()) {
    if (SANS_USAGE.test(k) || k === 'site/medias') continue;
    const t = JSON.stringify(v); if (t && t.includes('/media/')) lire(t);
  }
  for (const f of codeFiles) { try { lire(fs.readFileSync(f, 'utf8')); } catch { /* */ } }
  return cites;
}

/* état complet : place, catégories, gros fichiers, ce qui peut partir sans rien perdre */
async function etat({ store, dirs, codeFiles }) {
  const { racine, uploadDir, boiteDir } = dirs;
  const liste = fichiers(racine);
  if (!uploadDir.startsWith(racine + path.sep)) liste.push(...fichiers(uploadDir).map(f => ({ ...f, rel: 'uploads/' + f.rel })));
  const [cites, assets, tickets] = await Promise.all([
    mediasCites(store, codeFiles),
    store.list('_assets').then(l => new Set(l.map(d => d.data?.nom).filter(Boolean))),
    store.list('tickets').then(l => new Set(l.map(d => d.id))),
  ]);
  const maintenant = Date.now();
  const cats = {};
  const jetables = [];
  for (const f of liste) {
    const c = f.cat = categorie(f, dirs);
    (cats[c] ||= { cle: c, libelle: LIBELLES[c], octets: 0, n: 0 }); cats[c].octets += f.octets; cats[c].n++;
    if (c === 'videos' || c === 'photos' || c === 'documents') {
      const nom = path.basename(f.abs);
      f.media = '/media/' + nom; f.utilise = cites.has(nom); f.mediatheque = assets.has(nom);
      /* ni dans la médiathèque, ni utilisé nulle part, envoyé il y a plus d'une heure → reste d'un envoi raté ou d'une suppression */
      if (!f.utilise && !f.mediatheque && maintenant - f.mtime > 3600e3) jetables.push({ ...f, raison: 'Fichier envoyé qui n’est ni dans la médiathèque ni utilisé' });
    } else if (c === 'tmp' && maintenant - f.mtime > 10 * 60e3) jetables.push({ ...f, raison: 'Fichier temporaire resté après une coupure' });
    else if (c === 'boite' && boiteDir) {
      const ticket = path.relative(boiteDir, f.abs).split(path.sep)[0];
      if (ticket && !tickets.has(ticket)) jetables.push({ ...f, raison: 'Pièce jointe d’un e-mail supprimé' });
    }
  }
  const p = alerte(place(uploadDir));
  const vue = f => ({ rel: f.rel, octets: f.octets, cat: f.cat, ...(f.media ? { url: f.media, utilise: f.utilise, mediatheque: f.mediatheque } : {}), date: new Date(f.mtime).toISOString() });
  return {
    place: p,
    total: liste.reduce((t, f) => t + f.octets, 0),
    categories: Object.values(cats).sort((a, b) => b.octets - a.octets),
    gros: [...liste].sort((a, b) => b.octets - a.octets).slice(0, 40).map(vue),
    base: liste.filter(f => f.cat === 'base').sort((a, b) => b.octets - a.octets).map(vue),
    inutilises: liste.filter(f => f.media && !f.utilise && f.mediatheque).sort((a, b) => b.octets - a.octets).slice(0, 200).map(vue),
    jetables: { n: jetables.length, octets: jetables.reduce((t, f) => t + f.octets, 0), liste: jetables.slice(0, 50).map(f => ({ ...vue(f), raison: f.raison })) },
    _jetables: jetables,
  };
}

/* efface ce qui peut partir sans rien perdre (liste recalculée juste avant) */
async function nettoyer(o) {
  const e = await etat(o);
  let n = 0, octets = 0;
  for (const f of e._jetables) { try { fs.unlinkSync(f.abs); n++; octets += f.octets; } catch { /* déjà parti */ } }
  /* dossiers de pièces jointes devenus vides */
  if (o.dirs.boiteDir) { try { for (const d of fs.readdirSync(o.dirs.boiteDir)) { const p = path.join(o.dirs.boiteDir, d); try { if (fs.statSync(p).isDirectory() && !fs.readdirSync(p).length) fs.rmdirSync(p); } catch { /* */ } } } catch { /* */ } }
  return { n, octets };
}

/* au démarrage : fichiers temporaires de la base restés après une coupure (le vrai fichier fait foi) */
function nettoyerTmpDemarrage(dbDir) {
  let n = 0;
  try { for (const f of fs.readdirSync(dbDir)) if (/\.json\.tmp$/.test(f)) { try { fs.unlinkSync(path.join(dbDir, f)); n++; } catch { /* */ } } } catch { /* */ }
  return n;
}

const enMo = o => (o / Mo).toLocaleString('fr-FR', { maximumFractionDigits: o < 10 * Mo ? 1 : 0 }) + ' Mo';
const taille = o => o >= 1024 * Mo ? (o / 1024 / Mo).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' Go' : enMo(o);
const MSG_PLEIN = 'Le disque du serveur est plein : l’envoi n’a pas pu être enregistré. Ouvrez Outils › Espace disque pour libérer de la place, puis réessayez.';
const estPlein = e => e && (e.code === 'ENOSPC' || e.code === 'EDQUOT' || /ENOSPC|no space left/i.test(e.message || ''));

module.exports = { place, alerte, fichiers, etat, nettoyer, nettoyerTmpDemarrage, mediasCites, taille, MSG_PLEIN, estPlein, MARGE_ENVOI, SEUIL_PCT, SEUIL_OCTETS };
