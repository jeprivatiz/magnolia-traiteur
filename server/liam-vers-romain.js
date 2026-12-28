'use strict';
/*
 * Une seule fois (Jean-Luc, 2026-12-28 : « toutes les opportunités qui sont au nom de Liam Bernard pendant la période de test, on met
 * toutes ces opportunités au nom de Romain Goujon ») : opportunités et devis de Liam Bernard passés à Romain GOUJON.
 *  - toutes les étapes, refusées et signées comprises ; rien n'est envoyé au client ;
 *  - la prise en charge, l'historique et les dates ne changent pas : les relances automatiques gardent leur état ;
 *  - un devis au nom de Liam reste tel quel si son opportunité est suivie par une autre personne (Taylor…) ;
 *  - les e-mails de la boîte partagée suivent d'eux-mêmes leur opportunité (suiviOpportunite, server/boite-mail.js).
 * Résultat dans _migr/liamVersRomain1 (identifiants et ancien commercial de chaque fiche, pour pouvoir revenir en arrière).
 */
const CLE = '_migr/liamVersRomain1';
const nomC = c => typeof c === 'string' ? c : c?.nom || '';

async function passer({ store, nomCle, commercialDuDevis, log = console }) {
  if (await store.get(CLE)) return null;
  const de = nomCle('Liam Bernard'), estLiam = c => nomCle(nomC(c)) === de;
  const R = (await store.list('_users')).map(x => x.data).filter(u => u && !u.disabled && nomCle(u.name) === nomCle('Romain Goujon'));
  if (R.length !== 1) return null; /* pas de compte Romain : rien à faire */
  const nom = String(R[0].name).trim(), com = await commercialDuDevis({ commercial: { nom } });
  const suivi = new Map(), demandes = [], devis = [];
  for (const { id, data: d } of await store.list('demandes')) {
    if (!d) continue;
    if (!estLiam(d.commercial)) { suivi.set(id, nomC(d.commercial)); continue; }
    await store.set('demandes/' + id, { ...d, commercial: nom });
    suivi.set(id, nom); demandes.push({ id, ref: d.ref || '', avant: d.commercial });
  }
  const passees = new Set(demandes.map(x => x.id));
  for (const { id, data: v } of await store.list('devis')) {
    if (!v) continue;
    const autre = suivi.get(v.demandeId);
    const change = estLiam(v.commercial) ? !autre || nomCle(autre) === nomCle(nom) : !nomC(v.commercial) && passees.has(v.demandeId);
    if (!change) continue;
    await store.set('devis/' + id, { ...v, commercial: com });
    devis.push({ id, numero: v.numero || '', avant: v.commercial ?? null });
  }
  await store.set(CLE, { at: new Date().toISOString(), vers: nom, demandes, devis });
  log.log?.(`[demarrage] opportunités de Liam Bernard passées à ${nom} : ${demandes.length}, devis : ${devis.length}`);
  return { demandes, devis };
}
module.exports = { passer, CLE };
