'use strict';
/* « 📭 Clients qui n'ont pas reçu leur devis » (Jean-Luc, 2026-12-16 : « la plupart des opportunités reçues aujourd'hui
   à ABC Salles et 1001 Salles n'ont pas reçu de devis »).
   Pour chaque e-mail de la boîte partagée qui est une demande de devis, on dit simplement ce qui s'est passé :
   - devis parti en MODE ESSAI (vers notre adresse, jamais vers le client) ;
   - devis préparé mais pas envoyé (réponse automatique coupée, ou une vraie raison : lieu sans tarif, date manquante…) ;
   - aucun devis (l'IA n'a pas reconnu la demande, ou rien à chiffrer).
   Quand la seule raison est un interrupteur (réponse automatique coupée, mode essai), le devis prêt peut partir au client en un clic.
   Un devis qui a déjà été vraiment envoyé au client (envoi hors essai) ne figure plus dans la liste. */

/* raisons qui ne tiennent qu'aux interrupteurs de la boîte : le devis lui-même est bon */
const INTERRUPTEUR = /réponse automatique coupée|mode essai/i;
const SANS_DEMANDE = ['notification', 'spam', 'prospection', 'interne'];

const recuParClient = d => (d?.envois || []).some(e => !e.essai);
const signe = d => !!d && (['accepte', 'signe'].includes(d.statut) || !!d.signature);

/* t : ticket ; devis : devis liés à sa demande (lieu, traiteur, premiers prix) ; client : fiche du client */
function etatTicket(t, { devis = [], client = null, demande = null } = {}) {
  if (!t || t.supprime || t.teamleader) return null;
  /* rangé à la main par l'équipe (clôturé, archivé, indésirable) : plus rien à faire ici (Jean-Luc 2026-12-22).
     Le rangement automatique (`archiveAuto`, e-mail relié à une opportunité) ne compte pas : le client attend toujours son devis. */
  if (t.classeMain || t.archive && !t.archiveAuto) return null;
  const r = t.ia?.devis;
  const base = { ticketId: t.id, numero: t.numero, at: t.createdAt, sujet: t.sujet || '', nonLu: !!t.nonLu, portail: t.portail || t.ia?.analyse?.portail || '',
    client: client?.nom || t.clientNom || r?.clientNom || '', email: client?.email || '', tel: client?.tel || '', demandeId: r?.demandeId || t.demandeId || '' };
  /* l'équipe a déjà répondu dans le fil, ou a clôturé l'e-mail : c'est traité */
  if ((t.messages || []).some(m => m.sens === 'sortant') || t.statut === 'cloture' && !(r?.envoye && r?.essai)) return null;
  if (!r) {
    /* e-mail de portail que l'IA n'a pas pris pour une demande de devis */
    if (!base.portail || SANS_DEMANDE.includes(t.categorie) || t.demandeId || t.enCours) return null;
    const pq = t.ia?.erreur ? `l’IA n’a pas pu lire l’e-mail (${t.ia.erreur})` : t.ia?.sansIa ? 'l’IA n’était pas activée' : `l’IA l’a classé comme « ${t.categorie || 'autre'} », pas comme une demande de devis`;
    return { ...base, cas: 'aucun', texte: `Aucun devis : ${pq}.`, raisons: [], envoyable: false, refaire: true, devis: [] };
  }
  if (r.renvoye) return null;
  if (demande && (demande.classee || demande.archivee || demande.statut === 'refuse')) return null;
  if (devis.some(signe) || devis.some(recuParClient)) return null;
  if (r.envoye && !r.essai) return null;
  const dv = devis.map(d => ({ id: d.id, numero: d.numero, titre: d.titre || '' }));
  const pb = !!r.petitBudget;
  if (r.envoye && r.essai) {
    const ok = !!(dv.length || pb) && !!client?.email;
    return { ...base, cas: 'essai', texte: `${pb ? 'E-mail « petit budget »' : dv.length > 1 ? `Les ${dv.length} devis sont partis` : 'Le devis est parti'} en mode essai à ${r.essai}, pas au client.`,
      raisons: [], envoyable: ok, petitBudget: pb, devis: dv, ...(client?.email ? {} : { manque: 'pas d’e-mail du client' }) };
  }
  /* adresse du client retrouvée depuis (Jean-Luc 2026-12-17) : la raison « pas d'e-mail » ne bloque plus */
  const SANS_MAIL = /pas d.e-?mail du client/i;
  const raisons = (r.raisons || []).filter(Boolean).filter(x => !(client?.email && SANS_MAIL.test(x)));
  const vraies = raisons.filter(x => !INTERRUPTEUR.test(x));
  if (!dv.length && !pb) return { ...base, cas: 'aucun', texte: 'Aucun devis préparé.', raisons, envoyable: false, refaire: false, devis: [] };
  const ok = !vraies.length && !!client?.email;
  return { ...base, cas: 'bloque', texte: vraies.length ? `${dv.length > 1 ? `${dv.length} devis préparés` : pb ? 'E-mail « petit budget » préparé' : 'Devis préparé'}, pas envoyé : il faut d’abord le compléter.` : `${dv.length > 1 ? `${dv.length} devis prêts` : pb ? 'E-mail « petit budget » prêt' : 'Devis prêt'}, pas envoyé (${raisons.join(' ; ') || 'envoi automatique arrêté'}).`,
    raisons, envoyable: ok, petitBudget: pb, devis: dv, ...(client?.email ? {} : { manque: 'pas d’e-mail du client' }) };
}

/* une demande que le client n'a pas reçue À CAUSE d'une adresse e-mail manquante (compteur demandé par Jean-Luc, objectif 0) */
const sansAdresse = e => !!e && (!e.email || /pas d.e-?mail du client/i.test((e.raisons || []).join(' ')));

module.exports = { etatTicket, sansAdresse, recuParClient, INTERRUPTEUR };
