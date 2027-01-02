'use strict';
/*
 * Devis refusé en ligne par le client → opportunité archivée aussitôt (Jean-Luc, 2027-01-02) :
 * « Si c'est le client qui a refusé, il faut que cette opportunité aille directement dans archiver. Pas la peine de le rappeler. »
 *
 *  - seulement le refus cliqué par le client sur la page de son devis ; ni « Sans réponse après 3 relances », ni un classement par l'équipe ;
 *  - si un autre devis de la même opportunité attend encore sa réponse ou est signé (lieu et traiteur séparés, péniche en complément,
 *    nouvelle proposition), l'opportunité reste ouverte ;
 *  - `archive.auto = 'refus'` ; venue de « Nouvelles opportunités », elle en sort aussi (classee) ;
 *  - rien n'est effacé ; si elle quitte « Refusé » (fiche réactivée, nouveau devis envoyé), elle sort toute seule des archives.
 */
const PAR = 'client (en ligne)';
const jourParis = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

/* un autre devis de l'opportunité est signé, ou attend encore la réponse du client (encore valable) */
const autreDevisVivant = (devis, demandeId, saufId, auj = jourParis()) => (devis || []).some(v => v && v.demandeId === demandeId && v.id !== saufId
  && (v.statut === 'accepte' || (v.statut === 'envoye' && !(v.validiteJusquau && v.validiteJusquau < auj))));

/* champs à ajouter à la fiche pour l'archiver ({} si elle l'est déjà) */
function rangement(d, at = new Date().toISOString()) {
  if (!d || d.type === 'contact' || d.archive) return {};
  return { archive: { at, par: 'Automatique', auto: 'refus' }, ...(!d.priseEnCharge && !d.classee ? { classee: true, classeePar: 'automatique (refusé par le client)' } : {}) };
}

/* la fiche n'est plus refusée : elle quitte les archives où ce refus l'avait mise */
function sortir(d) {
  if (d?.archive?.auto !== 'refus' || d.statut === 'refuse') return d;
  const { archive: _a, ...x } = d;
  if (/^automatique/.test(x.classeePar || '')) { delete x.classee; delete x.classeePar; }
  return x;
}

/* refusée par le client lui-même : la dernière étape notée est son clic */
const refuseeParClient = d => !!d && d.type !== 'contact' && !d.supprime && !d.annulee && d.statut === 'refuse' && (d.historique || []).filter(h => h.statut).pop()?.par === PAR;

/* une seule fois : les refus en ligne d'avant cette règle */
async function reprise(store, now = Date.now()) {
  if (await store.get('_migr/archiveRefus1')) return [];
  const devis = (await store.list('devis')).map(x => x.data), at = new Date(now).toISOString(), faits = [];
  for (const { data: d } of await store.list('demandes')) {
    if (!refuseeParClient(d) || d.archive || autreDevisVivant(devis, d.id, '', jourParis(now))) continue;
    await store.set('demandes/' + d.id, { ...d, ...rangement(d, at) });
    faits.push(d.ref || d.id);
  }
  await store.set('_migr/archiveRefus1', { at, refs: faits });
  return faits;
}

module.exports = { PAR, autreDevisVivant, rangement, sortir, refuseeParClient, reprise };
