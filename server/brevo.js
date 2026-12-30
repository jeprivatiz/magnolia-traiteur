'use strict';
/*
 * Envois e-mail et SMS via Brevo (https://developers.brevo.com).
 * Sans clé BREVO_API_KEY, rien n'est envoyé : chaque message est seulement noté dans le journal
 * « _outbox » (mode test), ce qui permet de tout vérifier avant l'ouverture.
 */
const API = 'https://api.brevo.com/v3';

/* numéro au format international sans « + » : 06 12 34 56 78 → 33612345678 */
function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^0[1-9]\d{8}$/.test(d)) d = '33' + d.slice(1);
  return /^\d{6,15}$/.test(d) ? d : '';
}
const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function createBrevo({ env = process.env, store, log = console } = {}) {
  const key = env.BREVO_API_KEY || '';
  const from = { name: env.MAIL_FROM_NAME || 'Magnolia Traiteur', email: env.MAIL_FROM || 'infos@magnoliatraiteur.fr' };
  const smsSender = (env.SMS_SENDER || 'Magnolia').replace(/[^A-Za-z0-9]/g, '').slice(0, 11) || 'Magnolia';
  const live = !!key;

  async function record(kind, payload, result, demandeId, equipe) {
    try {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      /* une grosse pièce jointe (PDF) n'est pas recopiée dans le journal : seulement son nom et sa taille */
      const p = payload?.attachment ? { ...payload, attachment: payload.attachment.map(x => String(x.content || '').length > 50000 ? { name: x.name, content: '[' + Math.round(String(x.content).length * 0.75 / 1024) + ' Ko]' } : x) } : payload;
      await store?.set('_outbox/' + id, { kind, at: new Date().toISOString(), live, payload: p, result, ...(demandeId ? { demandeId: String(demandeId) } : {}), ...(equipe ? { equipe: true } : {}) });
    } catch { /* le journal ne doit jamais bloquer un envoi */ }
  }

  async function call(pathName, body) {
    const r = await fetch(API + pathName, {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let data = null; try { data = JSON.parse(text); } catch { data = text; }
    if (!r.ok) throw Object.assign(new Error('Brevo ' + r.status + ' : ' + (data?.message || text)), { status: r.status, data });
    return data;
  }

  async function sendEmail({ to, name = '', subject, html, text, replyTo, fromName, bcc, cc, attachment, headers, tags, journal = true, demandeId, equipe }) {
    if (!isEmail(to)) return { skipped: 'adresse invalide' };
    const body = { sender: fromName ? { ...from, name: String(fromName).replace(/[\r\n<>"]/g, ' ').trim().slice(0, 70) || from.name } : from, to: [{ email: String(to).trim(), name: name || undefined }], subject, htmlContent: html, textContent: text };
    if (headers && typeof headers === 'object') body.headers = headers;
    if (Array.isArray(tags) && tags.length) body.tags = tags.map(String).slice(0, 5);
    if (replyTo && isEmail(replyTo)) body.replyTo = { email: replyTo };
    if (Array.isArray(attachment) && attachment.length) body.attachment = attachment.slice(0, 10).map(x => ({ name: String(x.name || 'piece-jointe').slice(0, 80), content: String(x.content || '') }));
    if (Array.isArray(cc)) { const l = cc.filter(x => isEmail(x) && String(x).trim().toLowerCase() !== String(to).trim().toLowerCase()).slice(0, 20); if (l.length) body.cc = l.map(x => ({ email: String(x).trim() })); } /* boîte mail partagée : réponse à plusieurs */
    if (bcc && isEmail(bcc) && String(bcc).trim().toLowerCase() !== String(to).trim().toLowerCase()) body.bcc = [{ email: String(bcc).trim() }];
    const rec = journal ? (k, b, r) => record(k, b, r, demandeId, equipe) : async () => {};
    if (!live) { await rec('email', body, 'test'); return { test: true }; }
    try { const res = await call('/smtp/email', body); await rec('email', body, res); return res; }
    catch (e) { log.error?.('[brevo] e-mail', e.message); await rec('email', body, { error: e.message }); return { error: e.message }; }
  }

  async function sendSms({ to, content, type = 'transactional', tag, unicode, journal = true, demandeId, equipe }) {
    const recipient = normPhone(to);
    if (!recipient) return { skipped: 'numéro invalide' };
    const body = { sender: smsSender, recipient, content: String(content).slice(0, 612), type: type === 'marketing' ? 'marketing' : 'transactional', unicodeEnabled: unicode ?? /[^\x00-\x7F€éèêàâùûôîïçÉÈÀ]/.test(content) };
    if (tag) body.tag = String(tag).slice(0, 60);
    const rec = journal ? (k, b, r) => record(k, b, r, demandeId, equipe) : async () => {};
    if (!live) { await rec('sms', body, 'test'); return { test: true }; }
    try {
      let res;
      /* adresse de l'API SMS de Brevo : /transactionalSMS/sms ; repli sur /transactionalSMS/send si elle n'existe pas */
      try { res = await call('/transactionalSMS/sms', body); }
      catch (e) { if (e.status !== 404) throw e; res = await call('/transactionalSMS/send', body); }
      await rec('sms', body, res); return res;
    }
    catch (e) { log.error?.('[brevo] sms', e.message); await rec('sms', body, { error: e.message }); return { error: e.message }; }
  }

  /* crédits restants du compte Brevo (SMS, et e-mails si le forfait a une limite d'envoi) ; relus toutes les 2 minutes au plus */
  let compteCache = null;
  async function compte() {
    if (!live) return { live: false, sms: null, email: null };
    if (compteCache && Date.now() - compteCache.at < 120e3) return compteCache.v;
    try {
      const r = await fetch(API + '/account', { headers: { 'api-key': key, accept: 'application/json' } });
      if (!r.ok) throw new Error('Brevo ' + r.status + ' : ' + (await r.text()).slice(0, 300));
      const d = await r.json(), plan = Array.isArray(d?.plan) ? d.plan : [];
      const sms = plan.find(x => x.type === 'sms'), mail = plan.find(x => x.type !== 'sms' && x.creditsType === 'sendLimit');
      const v = { live: true, sms: sms ? Math.floor(+sms.credits || 0) : 0, email: mail ? Math.floor(+mail.credits || 0) : null, forfait: plan.find(x => x.type !== 'sms')?.type || '', titulaire: { email: d?.email || '', nom: [d?.firstName, d?.lastName].filter(Boolean).join(' '), societe: d?.companyName || '' } };
      compteCache = { at: Date.now(), v };
      return v;
    } catch (e) { log.warn?.('[brevo] compte', e.message); return { live: true, sms: null, email: null, erreur: true, raison: e.message }; }
  }

  /* expéditeurs et domaines déclarés dans le compte (lecture seule) : dit de quel compte il s'agit quand /account ne répond pas */
  async function expediteurs() {
    const lire = async (chemin, cle) => {
      try { const r = await fetch(API + chemin, { headers: { 'api-key': key, accept: 'application/json' } }); const t = await r.text(); return r.ok ? (JSON.parse(t)[cle] || []) : 'Brevo ' + r.status + ' : ' + t.slice(0, 300); }
      catch (e) { return e.message; }
    };
    const [S, D] = live ? await Promise.all([lire('/senders', 'senders'), lire('/senders/domains', 'domains')]) : [[], []];
    return { expediteurs: Array.isArray(S) ? S.map(x => ({ nom: x.name, email: x.email, actif: x.active })) : S, domaines: Array.isArray(D) ? D.map(x => ({ domaine: x.domain_name, authentifie: x.authenticated })) : D };
  }

  /* suivi des e-mails envoyés à une adresse (reçu, ouvert, cliqué, refusé) sur 90 jours, relu toutes les 5 minutes au plus ; null = pas de réponse de Brevo.
     Par adresse et non par étiquette : le filtre « tags » de Brevo ne renvoyait rien (constaté le 2026-12-30) */
  const evtCache = new Map();
  async function evenements(email) {
    const m = String(email || '').trim().toLowerCase();
    if (!live || !isEmail(m)) return null;
    const c = evtCache.get(m); if (c && Date.now() - c.at < 300e3) return c.v;
    try {
      const r = await fetch(API + '/smtp/statistics/events?' + new URLSearchParams({ limit: '500', days: '90', email: m }), { headers: { 'api-key': key, accept: 'application/json' } });
      if (!r.ok) throw new Error('Brevo ' + r.status + ' : ' + (await r.text()).slice(0, 300));
      const v = ((await r.json())?.events || []).map(({ date, event, messageId, reason, subject, tag }) => ({ date, event, messageId, reason, subject, tag }));
      if (evtCache.size > 500) evtCache.clear();
      evtCache.set(m, { at: Date.now(), v });
      return v;
    } catch (e) { log.warn?.('[brevo] suivi des e-mails', e.message); return null; }
  }

  return { sendEmail, sendSms, live, compte, expediteurs, evenements };
}

module.exports = { createBrevo, normPhone, isEmail, esc };
