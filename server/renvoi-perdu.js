'use strict';
/*
 * E-mail de devis perdu pendant une panne de Brevo (erreurs 520 à 524 : le message n'a jamais été pris) : renvoyé à l'identique au client,
 * une seule fois, d'après le journal des envois. Uniquement les messages de la liste ci-dessous, chacun demandé par Jean-Luc.
 */
/* D-2026-0298, « oui, renvoie le devis » (Jean-Luc, 2026-12-24) ; e-mail seul, pas de SMS */
const A_RENVOYER = [{ outbox: 'my0zrcfttt1f7', devisId: 'v_5E2VsIxaU9I' }];

async function renvoyer({ store, brevo, liste = A_RENVOYER }) {
  const faits = [];
  for (const { outbox, devisId } of liste) {
    const cle = '_migr/renvoiPerdu_' + outbox;
    if (await store.get(cle)) continue;
    const note = x => store.set(cle, { at: new Date().toISOString(), devisId, ...x });
    const o = await store.get('_outbox/' + outbox), d = await store.get('devis/' + devisId), p = o?.payload, a = p?.to?.[0]?.email;
    const parti = (await store.list('_outbox')).some(({ id, data: x }) => id !== outbox && x?.kind === 'email' && x.payload?.to?.[0]?.email === a && x.payload?.subject === p?.subject && !x.result?.error);
    const pourquoi = !o || o.kind !== 'email' || !a ? 'message introuvable' : !/^Brevo 52[0-4]\b/.test(o.result?.error || '') ? 'pas une panne de Brevo' : parti ? 'déjà renvoyé'
      : !d || d.statut !== 'envoye' ? 'devis signé, refusé ou retiré' : (await store.list('factures')).some(x => x.data?.devisId === devisId) ? 'facture existante' : '';
    if (pourquoi) { await note({ saute: pourquoi }); faits.push({ devisId, saute: pourquoi }); continue; }
    await note({ enCours: true }); /* noté AVANT l'envoi : un redémarrage ne peut pas envoyer deux fois */
    const r = await brevo.sendEmail({ signature: false, to: a, name: p.to[0].name, replyTo: p.replyTo?.email, subject: p.subject, html: p.htmlContent, text: p.textContent, demandeId: o.demandeId });
    const erreur = r?.error || r?.skipped || (r?.retenu ? 'retenu dans Envois à valider' : '');
    await note(erreur ? { erreur } : { envoye: true });
    if (!erreur) {
      const at = new Date().toISOString(), d2 = await store.get('devis/' + devisId);
      await store.set('devis/' + devisId, { ...d2, envois: [...(d2.envois || []), { at, canaux: ['email'], par: 'IA', ia: true, renvoi: 'panne Brevo', ...(d2.envois?.at(-1)?.version ? { version: d2.envois.at(-1).version } : {}) }] });
    }
    faits.push({ devisId, ...(erreur ? { erreur } : { envoye: true }) });
  }
  return faits;
}
module.exports = { renvoyer, A_RENVOYER };
