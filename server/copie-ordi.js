'use strict';
/*
 * Copie complète du site sur l'ordinateur (Jean-Luc, 2026-12-31) : base + tous les fichiers déposés, en archives .tar
 * (un double-clic les ouvre sur Mac). Même rangement que la sauvegarde de nuit : base/<date>.ndjson.gz et fichiers/<chemin>.
 * Rien n'est écrit sur le disque du serveur. La taille est annoncée d'avance : un téléchargement coupé est signalé par
 * le navigateur au lieu de laisser une archive incomplète. Coupée en parties pour rester sous la durée maximale d'une requête.
 * Remise en place : node scripts/restaurer-sauvegarde.js --dossier <dossier ouvert> --vers <dossier vide>.
 */
const crypto = require('crypto');
const fs = require('fs');
const { finished } = require('stream/promises');

const PARTIE = 700 * 1024 * 1024, ETAT = '_sauvegarde/ordinateur';
const bourrage = n => (512 - n % 512) % 512;

function bloc(nom, taille, type, mtime) {
  const b = Buffer.alloc(512), oct = (v, l) => v.toString(8).padStart(l - 1, '0') + '\0';
  b.write(nom, 0, 100); b.write(oct(0o600, 8), 100); b.write(oct(0, 8), 108); b.write(oct(0, 8), 116);
  b.write(oct(taille, 12), 124); b.write(oct(Math.floor(mtime / 1000), 12), 136); b.write('        ', 148); b.write(type, 156);
  b.write('ustar\x0000', 257, 'latin1');
  b.write(b.reduce((t, x) => t + x, 0).toString(8).padStart(6, '0') + '\0 ', 148);
  return b;
}
/* en-tête d'un fichier ; nom long ou accentué : en-tête PAX devant */
function entete(nom, taille, mtime) {
  if (/^[\x20-\x7e]{1,100}$/.test(nom)) return bloc(nom, taille, '0', mtime);
  const reste = ` path=${nom}\n`, l = Buffer.byteLength(reste);
  let n = l + String(l).length; if (String(n).length > String(l).length) n = l + String(n).length;
  const pax = Buffer.from(n + reste);
  return Buffer.concat([bloc('PaxHeader', pax.length, 'x', mtime), pax, Buffer.alloc(bourrage(pax.length)), bloc(nom.replace(/[^\x20-\x7e]/g, '_').slice(-100), taille, '0', mtime)]);
}
const poids = (nom, taille) => entete(nom, taille, 0).length + taille + bourrage(taille);

function createCopieOrdi({ store, sauvegarde, maintenant = () => Date.now(), partieMax = PARTIE }) {
  const plans = new Map();

  function preparer() {
    const at = new Date(maintenant()).toISOString(), id = crypto.randomBytes(8).toString('hex');
    const parties = [{ fichiers: [], octets: 0 }];
    for (const f of sauvegarde.aCopier().sort((a, b) => a.rel < b.rel ? -1 : 1)) {
      const nom = 'fichiers/' + f.rel, o = poids(nom, f.octets);
      let p = parties[parties.length - 1];
      if (p.fichiers.length && p.octets + o > partieMax) parties.push(p = { fichiers: [], octets: 0 });
      p.fichiers.push({ ...f, nom }); p.octets += o;
    }
    plans.set(id, { id, at, parties });
    while (plans.size > 5) plans.delete(plans.keys().next().value);
    return { id, at, parties: parties.map(p => ({ octets: p.octets, fichiers: p.fichiers.length })) };
  }

  async function envoyer(id, n, res) {
    const plan = plans.get(id), p = plan?.parties[n - 1];
    if (!p) return false;
    const copie = n === 1 ? await sauvegarde.copieBase(store) : null;
    const nomBase = `base/${plan.at.slice(0, 19).replace(/:/g, '-')}.ndjson.gz`;
    const total = p.octets + (copie ? poids(nomBase, copie.corps.length) : 0) + 1024;
    res.set({ 'Content-Type': 'application/x-tar', 'Content-Length': String(total), 'Cache-Control': 'no-store, no-transform',
      'Content-Disposition': `attachment; filename="sauvegarde-magnolia-${plan.at.slice(0, 10)}-partie-${n}-sur-${plan.parties.length}.tar"` });
    const ecrire = b => new Promise((ok, ko) => {
      if (res.destroyed) return ko(new Error('téléchargement interrompu'));
      if (!b.length || res.write(b)) return ok();
      const fin = e => { res.off('drain', suite); res.off('close', fin); ko(new Error('téléchargement interrompu')); };
      const suite = () => { res.off('close', fin); ok(); };
      res.once('drain', suite); res.once('close', fin);
    });
    try {
      if (copie) for (const b of [entete(nomBase, copie.corps.length, maintenant()), copie.corps, Buffer.alloc(bourrage(copie.corps.length))]) await ecrire(b);
      for (const f of p.fichiers) {
        await ecrire(entete(f.nom, f.octets, f.mtime));
        let lu = 0;
        if (f.octets) for await (const b of fs.createReadStream(f.abs, { end: f.octets - 1, highWaterMark: 1 << 18 })) { lu += b.length; await ecrire(b); }
        if (lu !== f.octets) throw new Error('fichier modifié pendant la copie : ' + f.rel);
        await ecrire(Buffer.alloc(bourrage(f.octets)));
      }
      res.end(Buffer.alloc(1024));
      await finished(res);
    } catch (e) { res.destroy(); throw e; }
    const d = (await store.get(ETAT)) || {}, faites = d.id === id ? d.faites : [];
    await store.set(ETAT, { id, at: plan.at, total: plan.parties.length, fichiers: plan.parties.reduce((t, x) => t + x.fichiers.length, 0), docs: copie ? copie.docs : d.id === id ? d.docs || 0 : 0, faites: [...new Set([...faites, n])].sort((a, b) => a - b) });
    return true;
  }
  return { preparer, envoyer, etat: () => store.get(ETAT) };
}

module.exports = { createCopieOrdi, ETAT };
