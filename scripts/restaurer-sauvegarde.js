#!/usr/bin/env node
'use strict';
/*
 * Remettre en place une sauvegarde de nuit (server/sauvegarde.js) dans un dossier VIDE :
 *   node scripts/restaurer-sauvegarde.js --liste
 *   node scripts/restaurer-sauvegarde.js --vers <dossier> [--jour AAAA-MM-JJ]
 *   node scripts/restaurer-sauvegarde.js --dossier <archives .tar ouvertes dans un même dossier> --vers <dossier>
 *     (copie faite avec Outils › Copie complète sur mon ordinateur ; aucune variable nécessaire)
 * Variables : les mêmes que le site (SAUVEGARDE_ADRESSE, _CONTENEUR, _ACCES, _SECRET). Ne modifie rien dans le stockage.
 * Le dossier obtenu (db.json, uploads/, prive/) remplace le dossier var/ du site.
 */
const fs = require('fs');
const path = require('path');
const { createS3 } = require('../server/s3');
const { lireCopie, reglagesDe, VARIABLES } = require('../server/sauvegarde');

async function restaurer({ s3, vers, jour, dire = () => {} }) {
  const bases = (await s3.lister('base/')).map(x => x.cle).sort().filter(c => !jour || c.startsWith('base/' + jour));
  if (!bases.length) throw new Error('Aucune sauvegarde' + (jour ? ' le ' + jour : '') + '.');
  const racine = path.resolve(vers);
  fs.mkdirSync(racine, { recursive: true });
  if (fs.readdirSync(racine).length) throw new Error('Le dossier de destination n’est pas vide.');
  const cle = bases[bases.length - 1];
  dire('Base : ' + cle);
  /* même format que le fichier du site ; écrit ligne par ligne */
  const out = fs.openSync(path.join(racine, 'db.json'), 'w');
  let docs = 0;
  try {
    fs.writeSync(out, '{');
    for await (const [p, data, at] of lireCopie(await s3.lire(cle))) fs.writeSync(out, (docs++ ? ',' : '') + JSON.stringify(p) + ':' + JSON.stringify({ data, updatedAt: at }));
    fs.writeSync(out, '}');
  } finally { fs.closeSync(out); }
  let fichiers = 0;
  for (const { cle: c } of await s3.lister('fichiers/')) {
    const f = path.resolve(racine, c.slice('fichiers/'.length));
    if (!f.startsWith(racine + path.sep)) throw new Error('Chemin refusé : ' + c);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, await s3.lire(c));
    if (++fichiers % 100 === 0) dire(fichiers + ' fichiers…');
  }
  return { cle, docs, fichiers };
}

/* un dossier de l'ordinateur (base/ et fichiers/) lu comme le stockage */
function dossierLocal(dir) {
  const { fichiers } = require('../server/disque');
  return { lister: async prefixe => fichiers(path.join(dir, prefixe)).map(f => ({ cle: prefixe + f.rel, octets: f.octets })), lire: async cle => fs.promises.readFile(path.join(dir, cle)) };
}

if (require.main === module) (async () => {
  const a = process.argv.slice(2), val = n => { const i = a.indexOf(n); return i < 0 ? '' : a[i + 1] || ''; };
  const R = reglagesDe(process.env), local = val('--dossier'), manque = local ? [] : Object.keys(VARIABLES).filter(k => !R[k]).map(k => VARIABLES[k]);
  if (manque.length) throw new Error('Variables manquantes : ' + manque.join(', '));
  const s3 = local ? dossierLocal(local) : createS3({ ...R, region: process.env.SAUVEGARDE_REGION });
  if (a.includes('--liste')) { for (const x of await s3.lister('base/')) console.log(x.cle, Math.round(x.octets / 1024) + ' Ko'); return; }
  if (!val('--vers')) throw new Error('Indiquez --vers <dossier vide> ou --liste.');
  const r = await restaurer({ s3, vers: val('--vers'), jour: val('--jour'), dire: console.log });
  console.log(`Terminé : ${r.docs} fiches et ${r.fichiers} fichiers.`);
})().catch(e => { console.error('Erreur :', e.message); process.exit(1); });

module.exports = { restaurer, dossierLocal };
