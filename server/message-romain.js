'use strict';
/*
 * Message d'excuses signé Romain (Jean-Luc, 2026-12-27, texte validé puis « Tu as mon feu vert ») : des clients avaient répondu dans une
 * ancienne boîte que personne ne lisait. Un e-mail séparé par client, UNE seule fois, et seulement le 27/12/2026 (le texte dit « demain »).
 * Aucune opportunité ni fiche n'est modifiée. Résultat par client : _migr/messageRomain1.
 *
 * Le dépôt est PUBLIC : ici, seulement des identifiants internes. Prénom et adresse sont lus sur le site au moment de l'envoi :
 *   { ticket } = destinataire de la copie de l'ancien devis automatique ; { demande } = contact de l'opportunité ;
 *   { chiffre } = client absent du site : coordonnées chiffrées, la clé vient d'un texte interne qui n'existe que dans la base.
 *   sansPrenom : prénom douteux (deux orthographes) → « Bonjour, ».
 */
const crypto = require('crypto');
const { isEmail, esc } = require('./brevo');
const { prenomDe } = require('./util');

const CLE = '_migr/messageRomain1';
const SIGNATAIRE = 'Romain GOUJON';
const OBJET = 'Votre demande auprès de Magnolia Traiteur';
const CIBLES = [
  { ticket: 't_1rq4IJiOkwM' }, { ticket: 't_37xvSspY-VM' }, { ticket: 't_I-R_KlwzBW4' },
  { demande: 'd_1b4s6sw24zc' }, { demande: 'd_P_7p9hLx-zQ' }, { demande: 'd_YsAn745-1JI', sansPrenom: true },
  { chiffre: 'tvS5i3Gv0MLverH4nEEF1zbBuzww6YSzsv5iq1BTQIZpx4LgZ1hVB5yA+X2OD8DmF0Ta3uVF3qtSSJZlzvtCxMxqrVgC7TuBbNsKG4JK4IEWQODCnFGikTkWdmAO4qlF6DZ/qZAMGpIhLbk=' },
];
const JOUR = '2026-12-27';
const SOURCE_CLE = 'tickets/t_6VNraBMsivk';

const lower = x => String(x || '').trim().toLowerCase();
const adresse = x => lower(x && typeof x === 'object' ? x.email : x);

function message({ prenom, portable }) {
  const P = [
    prenom ? `Bonjour ${prenom},` : 'Bonjour,',
    'Nous avons bien reçu votre message et je vous prie de nous excuser pour cette réponse tardive.',
    `Si votre demande est toujours d’actualité, n’hésitez pas à m’appeler dès demain, lundi 28 décembre, au ${portable}. Nous trouverons ensemble la solution qui répond au mieux à vos attentes.`,
    'Vous pouvez aussi répondre directement à cet e-mail.',
    'Bien cordialement,',
  ];
  return { text: P.join('\n\n'), html: `<div style="font-family:Jost,Poppins,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#22312a;max-width:640px">${P.map(p => `<p style="margin:0 0 14px">${esc(p)}</p>`).join('')}</div>` };
}

/* coordonnées chiffrées (AES-256-GCM) : base64 de iv (12) + sceau (16) + données */
const cleDe = t => crypto.scryptSync(`${t?.ia?.resume || ''}|${t?.ia?.at || ''}`, 'message-romain', 32);
function chiffrer(obj, t) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', cleDe(t), iv), d = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
function dechiffrer(b64, t) {
  const b = Buffer.from(b64, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', cleDe(t), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

/* destinataire lu sur le site : { email, nom, prenom } */
async function destinataire(store, c) {
  if (c.chiffre) return dechiffrer(c.chiffre, await store.get(SOURCE_CLE));
  if (c.demande) {
    const d = await store.get('demandes/' + c.demande), k = d?.contact || {};
    return { email: lower(k.email), nom: k.nom || '', prenom: c.sansPrenom ? '' : prenomDe(k.nom || '') };
  }
  const t = await store.get('tickets/' + c.ticket), m = (t?.messages || []).find(x => x.sens === 'entrant') || {};
  const prenom = (/^\s*Bonjour\s+([^,\n]{2,40}?)\s*,/.exec(String(m.texte || '').replace(/&nbsp;|\u00a0/g, ' ')) || [])[1] || '';
  return { email: adresse((m.a || [])[0]), nom: t?.clientNom || prenom, prenom };
}

/* parEmail(email) → fiche client ou null ; portable = numéro de Romain tel qu'il est dans son compte */
async function envoyer({ store, brevo, parEmail, portable, cibles = CIBLES, log = console, now = new Date() }) {
  if (now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) !== JOUR || (await store.get(CLE))) return null;
  if (!portable) { log.warn?.('[message Romain] portable introuvable : rien envoyé'); return null; }
  const refs = {}, vus = new Set();
  await store.set(CLE, { at: new Date().toISOString(), refs }); /* noté AVANT : jamais envoyé deux fois */
  for (const c of cibles) {
    const cle = c.demande || c.ticket || 'chiffre';
    try {
      const x = await destinataire(store, c), f = isEmail(x.email) ? await parEmail(x.email) : null;
      const saute = !isEmail(x.email) ? 'pas d’e-mail' : vus.has(x.email) ? 'déjà dans la liste'
        : f?.aucunEnvoi || f?.nePasContacter ? 'ne plus rien envoyer' : f?.desinscrit?.email ? 'désinscrit des e-mails' : '';
      if (saute) { refs[cle] = { saute }; continue; }
      vus.add(x.email);
      const r = await brevo.sendEmail({ to: x.email, name: x.nom, subject: OBJET, ...message({ prenom: x.prenom, portable }), fromName: SIGNATAIRE + ' · Magnolia Traiteur', signature: SIGNATAIRE, ...(c.demande ? { demandeId: c.demande } : {}), tags: ['message-romain'] });
      refs[cle] = r?.messageId ? { envoye: true, a: x.email, messageId: r.messageId } : { envoye: false, raison: r?.error || r?.skipped || (r?.retenu ? 'retenu' : 'mode test') };
      await store.set(CLE, { at: new Date().toISOString(), refs });
    } catch (e) { refs[cle] = { erreur: e.message }; }
  }
  await store.set(CLE, { at: new Date().toISOString(), refs });
  return refs;
}

module.exports = { envoyer, message, destinataire, chiffrer, dechiffrer, SOURCE_CLE, CIBLES, CLE, OBJET };
