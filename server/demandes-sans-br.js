'use strict';
/* Demandes ABC Salles pleines de « <br /> » (Jean-Luc, 2026-12-24 : « supprimer automatiquement tous les BR, garder simplement le texte »).
   Les nouveaux e-mails sont nettoyés à la réception (texteNet, server/boite-mail.js). Ici : reprise de ceux déjà reçus, dans la
   Boîte mail partagée (tickets) et dans le « Message du client » des demandes. Rien n'est envoyé. */
const BM = require('./boite-mail');

const SALE = /<br\s*\/?\s*>|&lt;br\s*\/?\s*&gt;|&display=swap\)/i;
const INTRO = /Demande reçue par e-mail(?: \([^)\n]*\))? : /;

/* message d'une demande : la note de l'IA et l'introduction sont gardées telles quelles ; le texte de l'e-mail, coupé à 6 000 caractères
   de « <br /> » (la fin du message du client manquait), est repris en entier depuis l'e-mail reçu quand on le retrouve sans doute possible */
function messagePropre(message, ticket) {
  const i = message.search(INTRO);
  if (i < 0) return BM.texteNet(message);
  const intro = message.match(INTRO)[0], avant = message.slice(0, i + intro.length), reste = message.slice(i + intro.length).trim();
  const source = (ticket?.messages || []).find(m => m.sens === 'entrant' && typeof m.texte === 'string' && reste.length > 200 && m.texte.trim().startsWith(reste));
  return avant + BM.texteNet(source ? source.texte : reste).slice(0, 6000);
}

async function reprendre({ store }) {
  const res = { tickets: 0, demandes: 0 };
  /* les demandes d'abord : elles se comparent au texte d'origine des e-mails */
  for (const { id, data: d } of await store.list('demandes')) {
    if (typeof d?.message !== 'string' || !SALE.test(d.message)) continue;
    const message = messagePropre(d.message, d.ticketId ? await store.get('tickets/' + d.ticketId) : null);
    await store.set('demandes/' + id, { ...d, message }); res.demandes++;
  }
  for (const { id, data: t } of await store.list('tickets')) {
    if (!(t?.messages || []).some(m => m.sens === 'entrant' && SALE.test(m.texte || ''))) continue;
    await store.set('tickets/' + id, { ...t, messages: t.messages.map(m => (m.sens === 'entrant' && SALE.test(m.texte || '') ? { ...m, texte: BM.texteNet(m.texte) } : m)) }); res.tickets++;
  }
  return res;
}

module.exports = { reprendre, messagePropre };
