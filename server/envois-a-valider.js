'use strict';
/*
 * Envois à valider (Jean-Luc, 2026-12-17, après les reprises ABC Salles lancées à l'aveugle) :
 * une reprise de données (_migr) qui tourne au démarrage du serveur n'envoie PLUS RIEN aux clients toute seule.
 * Tout e-mail ou SMS qu'elle voudrait envoyer est RETENU dans « 📨 Envois à valider » (back-office), avec le destinataire,
 * l'objet et le contenu exacts ; il ne part que quand Jean-Luc (ou un administrateur) clique « Envoyer ».
 *
 * Comment : pendant le démarrage (entre la création de Brevo et la fin de createApp), sendEmail / sendSms sont gardés.
 * Ne sont pas retenus : les alertes à l'équipe (option equipe: true, ou adresse / portable d'un membre de l'équipe).
 * Les envois normaux (nouvelle demande, devis automatique, bouton d'un commercial) ne passent jamais par ici :
 * le serveur ne reçoit aucune demande tant que le démarrage n'est pas fini.
 *
 * RÈGLE pour les prochaines reprises : ne pas compter sur un envoi immédiat ; le message attend la validation.
 * Le document de la reprise peut dire « proposé à l'envoi » (voir lot / reprise dans chaque élément).
 */
const COLL = '_envoisAValider';

function creerGarde({ brevo, store, log = console }) {
  let actif = false, reprise = '', lot = '';
  let equipe = null; /* adresses et portables de l'équipe, lus une fois par démarrage */
  const chiffres = t => String(t || '').replace(/\D/g, '').slice(-9);
  async function membres() {
    if (equipe) return equipe;
    const e = new Set(), p = new Set();
    try {
      for (const { data: u } of await store.list('_users')) { if (u?.email) e.add(String(u.email).trim().toLowerCase()); if (u?.portable) p.add(chiffres(u.portable)); }
      const R = (await store.get('site/reglages')) || {};
      for (const x of R.alertes?.personnes || []) { if (x?.email) e.add(String(x.email).trim().toLowerCase()); if (x?.portable || x?.tel) p.add(chiffres(x.portable || x.tel)); }
    } catch { /* */ }
    p.delete('');
    return (equipe = { e, p });
  }
  async function pourEquipe(kind, a) {
    if (a?.equipe) return true;
    const m = await membres();
    return kind === 'email' ? m.e.has(String(a?.to || '').trim().toLowerCase()) : m.p.has(chiffres(a?.to));
  }
  async function retenir(kind, a) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const { journal, ...args } = a || {}; // eslint-disable-line no-unused-vars
    await store.set(COLL + '/' + id, { id, lot, reprise, at: new Date().toISOString(), kind, args, statut: 'attente' });
    log.warn?.(`[envois à valider] ${kind} retenu (${reprise || 'démarrage'}) : ${kind === 'email' ? args.subject || '' : String(args.content || '').slice(0, 40)}`);
    return { retenu: true, aValider: id };
  }
  const garde = {
    ...brevo,
    sendEmail: async a => (actif && !(await pourEquipe('email', a)) ? retenir('email', a) : brevo.sendEmail(a)),
    sendSms: async a => (actif && !(await pourEquipe('sms', a)) ? retenir('sms', a) : brevo.sendSms(a)),
  };
  return {
    brevo: garde,
    /* début / fin de la fenêtre « démarrage » */
    demarrer() { actif = true; equipe = null; lot = 'Démarrage du ' + new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }); },
    terminer() { actif = false; reprise = ''; },
    /* nom de la reprise en cours (lu quand le serveur regarde si _migr/<nom> a déjà été fait) */
    noterReprise(nom) { if (actif) reprise = nom; },
    get actif() { return actif; },
    /* envoi réel (après validation) : sans garde */
    envoyerVraiment: (kind, args) => (kind === 'sms' ? brevo.sendSms(args) : brevo.sendEmail(args)),
  };
}

async function lister(store) {
  return (await store.list(COLL)).map(x => x.data).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
const nombre = async store => (await lister(store)).filter(x => x.statut === 'attente').length;

/* résumé pour l'écran : jamais la pièce jointe en entier */
const pourEcran = x => ({
  id: x.id, lot: x.lot, reprise: x.reprise, at: x.at, kind: x.kind, statut: x.statut, par: x.par || '', le: x.le || '', resultat: x.resultat || '',
  a: x.args?.to || '', nom: x.args?.name || '', objet: x.args?.subject || '', html: x.kind === 'email' ? x.args?.html || '' : '', texte: x.kind === 'sms' ? x.args?.content || '' : x.args?.text || '',
  pj: (x.args?.attachment || []).map(p => p.name), cc: x.args?.cc || [], demandeId: x.args?.demandeId || '',
});

async function traiter(store, garde, ids, { envoyer, par }) {
  const fait = [];
  for (const id of [...new Set(ids || [])].slice(0, 500)) {
    const x = await store.get(COLL + '/' + id);
    if (!x || x.statut !== 'attente') continue;
    let resultat = '';
    if (envoyer) {
      const r = await garde.envoyerVraiment(x.kind, x.args);
      resultat = r?.error ? 'erreur : ' + r.error : r?.skipped ? 'pas envoyé : ' + r.skipped : r?.test ? 'mode test (Brevo non branché)' : 'envoyé';
    }
    const statut = !envoyer ? 'refuse' : /^(erreur|pas envoyé)/.test(resultat) ? 'attente' : 'envoye';
    await store.set(COLL + '/' + id, { ...x, statut, par, le: new Date().toISOString(), resultat: resultat || 'pas envoyé (refusé)' });
    fait.push({ id, statut, resultat });
  }
  return fait;
}

module.exports = { creerGarde, lister, nombre, pourEcran, traiter, COLL };
