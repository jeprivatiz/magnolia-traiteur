'use strict';
/* Demandes 1001 Salles / ABC Salles arrivées SANS e-mail du client (Jean-Luc, 2026-12-17 : « je suis sûr que l'adresse mail doit être
   quelque part »). Elle y était : ABC Salles l'écrit sous « Coordonnées du demandeur › Email : ». Mais la version texte de leurs e-mails
   commence par leurs règles CSS et met des dizaines de lignes vides entre chaque ligne : l'IA, qui ne lisait que le début, ne la voyait pas,
   et pour un portail le code ne cherchait l'adresse nulle part ailleurs (server/boite-mail.js : texteMail, emailClient).
   Ici : reprise des e-mails déjà reçus — l'adresse (et le téléphone) retrouvés dans l'e-mail sont recopiés sur le ticket, la demande,
   la fiche client et les devis encore sans adresse. Rien n'est envoyé au client. */
const BM = require('./boite-mail');

const low = v => String(v || '').trim().toLowerCase();
const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());

async function reprendre({ store, nous = new Set(), now = new Date().toISOString() }) {
  const res = { vus: 0, trouves: [], introuvables: [] };
  for (const { id, data: t } of await store.list('tickets')) {
    if (!t || t.supprime || isEmail(t.clientEmail)) continue;
    if (!t.portail && t.categorie !== 'devis') continue;
    const entrants = (t.messages || []).filter(m => m.sens === 'entrant');
    if (!entrants.length) continue;
    res.vus++;
    let trouve = null, tel = '', m0 = null;
    for (const m of entrants) {
      if (nous.has(low(m.de?.email))) continue;
      trouve = BM.emailClient({ m, an: t.ia?.analyse || {}, portail: t.portail || '', nous });
      if (trouve) { m0 = m; tel = BM.telDuTexte(BM.texteMail(m)); break; }
    }
    if (!trouve) { res.introuvables.push(t.numero || id); continue; }
    const email = trouve.email, source = trouve.source + (trouve.relais ? ' (adresse relais du portail)' : '');
    /* demande, fiche client, devis : seulement là où l'adresse manque */
    const dem = t.demandeId ? await store.get('demandes/' + t.demandeId) : null;
    if (dem && !isEmail(dem.contact?.email)) await store.set('demandes/' + dem.id, { ...dem, contact: { ...(dem.contact || {}), email, ...(!dem.contact?.tel && tel ? { tel } : {}) } });
    const clientId = t.clientId || dem?.clientId || null;
    const cl = clientId ? await store.get('clients/' + clientId) : null;
    if (cl && !isEmail(cl.email)) await store.set('clients/' + clientId, { ...cl, email, ...(!cl.tel && tel ? { tel } : {}), updatedAt: now });
    let nDevis = 0;
    if (dem) for (const { id: vid, data: v } of await store.list('devis')) {
      if (v?.demandeId !== dem.id || isEmail(v.client?.email)) continue;
      await store.set('devis/' + vid, { ...v, client: { ...(v.client || {}), email, ...(!v.client?.tel && tel ? { tel } : {}) } }); nDevis++;
    }
    await store.set('tickets/' + id, { ...t, clientEmail: email, clientEmailSource: source, updatedAt: now,
      messages: [...(t.messages || []), { id: 'em' + Date.now().toString(36).slice(-5), at: now, sens: 'systeme',
        texte: `📧 Adresse e-mail du client retrouvée dans l’e-mail reçu : ${email} (${source})${tel ? `, téléphone ${tel}` : ''}. Elle avait échappé à la première lecture ; elle est maintenant sur ${[dem ? 'la demande' : '', cl ? 'la fiche client' : '', nDevis ? (nDevis > 1 ? nDevis + ' devis' : 'le devis') : ''].filter(Boolean).join(', ') || 'ce ticket'}. Rien n’a été envoyé au client.` }] });
    res.trouves.push({ numero: t.numero || id, email, source, demande: dem?.ref || '', devis: nDevis, msg: m0?.id });
  }
  return res;
}

module.exports = { reprendre };
