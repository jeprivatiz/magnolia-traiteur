'use strict';
/*
 * Santé de Barbara (Jean-Luc, 2026-12-13 : « toute l'équipe va s'en servir, il faut que ça marche une bonne fois pour toutes ») :
 * chaque service dont Barbara dépend (IA Anthropic, voix ElevenLabs, vidéo Simli) signale ici ses pannes et ses crédits presque épuisés.
 * - l'équipe ne voit rien : Barbara passe toute seule sur un repli (autre modèle, voix Google, visage animé gratuit) ;
 * - le propriétaire voit l'état dans Mon espace › « 🩺 Santé de Barbara » et reçoit UN e-mail par souci (au plus toutes les 12 h).
 * Stocké dans _barbaraSante : { [cle]: { niveau: 'alerte'|'attention', texte, at, depuis } }.
 */
const DOUZE_H = 12 * 3600e3;

function createSante({ store, env = process.env, log = console, brevo } = {}) {
  let file = Promise.resolve(), connus = null; /* clés en souci, gardées en mémoire : effacer() ne relit rien quand tout va bien */
  const lire = async () => (await store.get('_barbaraSante')) || {};
  const courriel = () => String(env.IA_COMPTEUR_EMAIL || env.ADMIN_EMAIL || '').trim();

  /* un souci : noté (sans écraser sa date de début) ; e-mail au propriétaire si nouveau ou plus de 12 h après le dernier */
  function signaler(cle, { niveau = 'alerte', texte = '', conseil = '' } = {}) {
    file = file.then(async () => {
      const S = await lire(), avant = S[cle], now = new Date().toISOString();
      const mail = !avant || !avant.mailA || Date.now() - Date.parse(avant.mailA) > DOUZE_H || avant.niveau !== niveau;
      S[cle] = { niveau, texte: String(texte).slice(0, 400), conseil: String(conseil).slice(0, 400), at: now, depuis: avant?.depuis || now, mailA: mail ? now : avant.mailA };
      await store.set('_barbaraSante', S); (connus ||= new Set()).add(cle);
      if (mail && brevo && courriel()) {
        const sujet = (niveau === 'alerte' ? '⚠️ Barbara : ' : 'Barbara : ') + texte.slice(0, 120);
        const corps = `${texte}${conseil ? '\n\nÀ faire : ' + conseil : ''}\n\nBarbara continue de répondre avec sa solution de secours : l'équipe n'est pas bloquée.\nDétail : Back-office › Mon espace › Santé de Barbara.`;
        await brevo.sendEmail({ to: courriel(), subject: sujet, text: corps, html: corps.split('\n').map(l => l ? `<p>${l.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p>` : '').join(''), equipe: true }).catch(e => log.error?.('[barbara santé] e-mail', e.message));
      }
      log.warn?.('[barbara santé]', cle, niveau, texte);
    }).catch(e => log.error?.('[barbara santé]', e.message));
    return file;
  }
  /* le service remarche : on retire le souci */
  function effacer(cle) {
    if (connus && !connus.has(cle)) return file;
    file = file.then(async () => { const S = await lire(); connus = new Set(Object.keys(S)); if (S[cle]) { delete S[cle]; connus.delete(cle); await store.set('_barbaraSante', S); } }).catch(() => {});
    return file;
  }
  return { signaler, effacer, lire };
}

module.exports = { createSante };
