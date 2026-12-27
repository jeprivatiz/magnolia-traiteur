'use strict';
/*
 * Devis parti sans les frais de livraison (lieu hors Île-de-France, Jean-Luc, 2026-12-27) : e-mail à la cliente pour lui dire
 * qu'on l'appelle le lendemain et qu'elle peut appeler. Déposé UNE fois au démarrage dans « 📨 Envois à valider » :
 * il ne part que quand Jean-Luc clique « Envoyer ». Le dépôt est public : ni nom ni ville ici, tout est lu dans le devis.
 */
const { emailHtml } = require('./mail-relance');
const NUMERO = 'D-2026-0365';
const CLE = '_migr/messageLivraison0365';
const LIMITE = Date.parse('2026-12-28T00:00:00+01:00'); /* « demain, lundi 28 décembre » : plus proposé une fois le 28 commencé */
const jour = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ');

async function proposer({ store, brevo, R = {}, siteUrl = '', now = Date.now() }) {
  if (now >= LIMITE || await store.get(CLE)) return null;
  const d = (await store.list('devis')).map(x => x.data).find(x => x?.numero === NUMERO);
  if (!d) return null;
  const note = x => store.set(CLE, { at: new Date(now).toISOString(), devisId: d.id, ...x });
  const cl = await store.get('clients/' + d.clientId), e = d.evenement || {};
  const saute = d.statut !== 'envoye' ? 'devis signé, refusé ou retiré' : !cl?.email ? 'pas d’e-mail du client' : !cl.prenom || !e.ville || !e.date ? 'devis incomplet' : '';
  if (saute) { await note({ saute }); return { saute }; }
  const texte = `Bonjour ${cl.prenom},

Vous avez reçu ce soir notre devis ${d.numero} pour votre ${String(e.type || 'réception').toLowerCase()} du ${jour(e.date)}.

Les frais de livraison jusqu’à ${e.ville}${e.cp ? ` (${e.cp})` : ''} n’ont pas été comptés dans ce devis : le total indiqué est donc hors livraison. Nous vous prions de nous en excuser.

Nous souhaitons en discuter avec vous de vive voix. Nous chercherons à vous joindre demain, lundi 28 décembre. Vous pouvez aussi nous appeler dans la journée au ${R.telephone || '07 63 66 98 92'}, au moment qui vous convient le mieux.

Merci de votre compréhension, et à demain.

Bien cordialement,`;
  await note({ enCours: true }); /* noté AVANT : un redémarrage ne peut pas le proposer deux fois */
  const r = await brevo.sendEmail({ to: cl.email, name: cl.nom, subject: `Votre devis ${d.numero} : les frais de livraison`, html: emailHtml({ texte, R, siteUrl }), text: texte, demandeId: d.demandeId });
  await note(r?.retenu ? { aValider: r.aValider } : { resultat: r?.error || r?.skipped || 'envoyé' });
  return r;
}
module.exports = { proposer, NUMERO, CLE };
