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

/* la raison « pas d'e-mail du client » n'a plus lieu d'être une fois l'adresse connue (sinon la ligne rouge de la boîte la montre encore) */
const RAISON_MAIL = /pas d.e-?mail du client(?: dans le message)?/i;
const sansRaisonMail = L => (L || []).filter(x => !RAISON_MAIL.test(x));
function raisonsPropres(t) {
  const out = {};
  if (t.raison && RAISON_MAIL.test(t.raison)) {
    const r = t.raison.replace(/pas d.e-?mail du client(?: dans le message)?\s*;?\s*/i, '').replace(/[;:\s]+$/, '').trim();
    out.raison = /:\s*$/.test(r) || /pas envoyé$|à faire$/.test(r) ? r.replace(/\s*:\s*$/, '') : r;
  }
  if (t.ia?.devis?.raisons?.some(x => RAISON_MAIL.test(x))) out.ia = { ...t.ia, devis: { ...t.ia.devis, raisons: sansRaisonMail(t.ia.devis.raisons) } };
  return out;
}
/* tickets dont l'adresse est déjà connue mais qui affichent encore « pas d'e-mail du client » (reprise du 17/12 qui ne les nettoyait pas) */
async function nettoyer({ store, now = new Date().toISOString() }) {
  const nettoyes = [];
  for (const { id, data: t } of await store.list('tickets')) {
    if (!t || t.supprime || !isEmail(t.clientEmail)) continue;
    const p = raisonsPropres(t);
    if (!Object.keys(p).length) continue;
    await store.set('tickets/' + id, { ...t, ...p, updatedAt: now });
    const dmId = t.ia?.devis?.demandeId || t.demandeId, dm = dmId ? await store.get('demandes/' + dmId) : null;
    if (dm?.devisAuto?.raisons?.some(x => RAISON_MAIL.test(x))) await store.set('demandes/' + dm.id, { ...dm, devisAuto: { ...dm.devisAuto, raisons: sansRaisonMail(dm.devisAuto.raisons) } });
    nettoyes.push(t.numero || id);
  }
  return nettoyes;
}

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
    if (!trouve) {
      /* rien trouvé : on dit sur le ticket ce qui a été lu, pour qu'on puisse vérifier (Jean-Luc veut du vérifié, pas des suppositions) */
      const m = entrants[0], lt = String(m.texte || '').length, lh = String(m.html || '').length;
      const at = [...new Set([...BM.mailsDe(m.texte), ...BM.mailsDe(BM.htmlVersTexte(m.html))])];
      const diag = `texte ${lt} caractères${lt >= 59990 ? ' (coupé à 60 000 à la réception)' : ''}, HTML ${lh} caractères${lh >= 399990 ? ' (coupé)' : ''}, adresses vues : ${at.join(', ') || 'aucune'}`;
      res.introuvables.push({ numero: t.numero || id, diag });
      if (!t.emailDiag) await store.set('tickets/' + id, { ...t, emailDiag: diag, updatedAt: now, messages: [...(t.messages || []), { id: 'ed' + Date.now().toString(36).slice(-5), at: now, sens: 'systeme',
        texte: `🔎 Adresse e-mail du client cherchée dans l’e-mail reçu (ligne « Email : », liens, « Répondre à », tout le texte) : introuvable. Lu : ${diag}.` }] });
      continue;
    }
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
    if (dem?.devisAuto?.raisons) { const d2 = await store.get('demandes/' + dem.id); await store.set('demandes/' + dem.id, { ...d2, devisAuto: { ...d2.devisAuto, raisons: sansRaisonMail(d2.devisAuto.raisons) } }); }
    await store.set('tickets/' + id, { ...t, ...raisonsPropres(t), clientEmail: email, clientEmailSource: source, updatedAt: now,
      messages: [...(t.messages || []), { id: 'em' + Date.now().toString(36).slice(-5), at: now, sens: 'systeme',
        texte: `📧 Adresse e-mail du client retrouvée dans l’e-mail reçu : ${email} (${source})${tel ? `, téléphone ${tel}` : ''}. Elle avait échappé à la première lecture ; elle est maintenant sur ${[dem ? 'la demande' : '', cl ? 'la fiche client' : '', nDevis ? (nDevis > 1 ? nDevis + ' devis' : 'le devis') : ''].filter(Boolean).join(', ') || 'ce ticket'}. Rien n’a été envoyé au client.` }] });
    res.trouves.push({ numero: t.numero || id, email, source, demande: dem?.ref || '', devis: nDevis, msg: m0?.id });
  }
  return res;
}

module.exports = { reprendre, nettoyer, raisonsPropres, RAISON_MAIL };
