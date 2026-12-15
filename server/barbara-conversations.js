'use strict';
/*
 * Toutes les conversations avec Barbara, gardées sur le serveur (Jean-Luc, 2026-12-15 :
 * « je voudrais que Barbara garde toutes les conversations qu'on a eues avec elle »).
 * - Une conversation = _barbaraConv/<uid>/<id> : jour, titre, messages. Privée : seule la personne la voit.
 * - Rien n'est effacé, sans limite de nombre, et on la retrouve sur tous ses appareils (avant : 40 sur l'appareil).
 * - Barbara ne relit PAS tout à chaque question (coût de l'IA) : elle a la liste des sujets des 7 derniers jours
 *   et va chercher le détail d'un ancien sujet avec son outil anciennes_conversations.
 */
const COL = '_barbaraConv';
const MAX_MSGS = 400, MAX_TEXTE = 8000, MAX_PROPS = 20000;

const str = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').slice(0, n).trim();
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const motsDe = s => sansAccent(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length >= 3 && !VIDES.has(w));
const VIDES = new Set('les des une est que qui pour dans avec sur pas par son ses mes mon vous nous elle ils aux tout tous fait faire cette ces quoi comme mais plus bien oui non dit ete avez avoir etre sont alors donc aussi encore deja leur votre vos notre nos moi toi lui elles ceux celle celui quand quel quelle quels quelles est-ce barbara parle parler parlé parles parlait conversation conversations hier semaine dernier derniere sujet vue vus revenir reprends reprendre'.split(' '));
const okId = id => /^[A-Za-z0-9_-]{4,60}$/.test(String(id || ''));
const okJour = j => /^\d{4}-\d{2}-\d{2}$/.test(String(j || ''));
const jourParis = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

function nettoyerMessages(msgs) {
  return (Array.isArray(msgs) ? msgs : []).slice(-MAX_MSGS).map(m => {
    if (!m || typeof m !== 'object') return null;
    const o = { role: m.role === 'assistant' ? 'assistant' : 'user', texte: str(m.texte, MAX_TEXTE) };
    if (!o.texte) return null;
    if (m.cache) o.cache = true;
    if (m.erreur) o.erreur = true;
    if (m.at) o.at = str(m.at, 30);
    if (Array.isArray(m.docs) && m.docs.length) o.docs = m.docs.slice(0, 10).map(d => ({ id: str(d && d.id, 80), nom: str(d && d.nom, 160) }));
    if (Array.isArray(m.props) && m.props.length) {
      /* cartes (e-mail, devis…) : gardées telles quelles si raisonnables, sinon juste leur type et leur état */
      const j = JSON.stringify(m.props);
      o.props = j.length <= MAX_PROPS ? JSON.parse(j) : m.props.map(p => ({ type: str(p && p.type, 40), etat: str(p && p.etat, 20), resultat: str(p && p.resultat, 300) }));
    }
    if (m.ouvrir && m.ouvrir.lien) o.ouvrir = { lien: str(m.ouvrir.lien, 200), libelle: str(m.ouvrir.libelle, 120) };
    return o;
  }).filter(Boolean);
}
const visibles = msgs => msgs.filter(m => !m.cache && !m.erreur);
function titreDe(msgs) {
  const v = visibles(msgs), q = v.find(m => m.role === 'user') || v[0];
  return q ? q.texte.replace(/\s+/g, ' ').slice(0, 90) : '';
}

function createConversations({ store }) {
  const chemin = (uid, id) => COL + '/' + uid + '/' + id;

  async function enregistrer(uid, b) {
    if (!uid) throw Object.assign(new Error('uid'), { code: 'bad' });
    const id = str(b && b.id, 60);
    if (!okId(id)) throw Object.assign(new Error('id'), { code: 'bad', texte: 'Conversation sans identifiant.' });
    const msgs = nettoyerMessages(b.msgs);
    const avant = await store.get(chemin(uid, id));
    if (!visibles(msgs).length) return { ok: true, vide: true };
    const now = new Date().toISOString();
    const conv = {
      id, uid,
      jour: okJour(b.jour) ? b.jour : (avant && avant.jour) || jourParis(Date.now()),
      titre: str(b.titre, 120) || titreDe(msgs),
      debut: (avant && avant.debut) || str(b.at, 30) || now,
      maj: now,
      n: visibles(msgs).length,
      msgs,
    };
    await store.set(chemin(uid, id), conv);
    return { ok: true, id, n: conv.n };
  }

  async function toutes(uid) {
    return (await store.list(COL + '/' + uid)).map(d => d.data).filter(c => c && c.msgs)
      .sort((a, b) => String(b.jour).localeCompare(String(a.jour)) || String(b.maj || b.debut).localeCompare(String(a.maj || a.debut)));
  }
  const resume = c => ({ id: c.id, jour: c.jour, titre: c.titre, n: c.n, maj: c.maj, debut: c.debut });

  /* liste pour l'écran 🕘 (titres seulement) ; q = mots cherchés dans tout le texte */
  async function liste(uid, q) {
    const M = motsDe(q || '');
    let l = await toutes(uid);
    if (M.length) l = l.filter(c => { const t = sansAccent(c.titre + ' ' + c.msgs.map(m => m.texte).join(' ')); return M.every(w => t.includes(w)); });
    return l.map(resume);
  }
  async function lire(uid, id) { return okId(id) ? store.get(chemin(uid, id)) : null; }

  /* sujets récents pour le prompt de Barbara : peu de mots, pour garder des appels IA bon marché */
  async function recentes(uid, { jours = 7, sauf = '', max = 20 } = {}) {
    const depuis = jourParis(Date.now() - jours * 864e5);
    return (await toutes(uid)).filter(c => c.id !== sauf && c.jour >= depuis).slice(0, max).map(c => ({ jour: c.jour, titre: c.titre }));
  }

  /* outil de Barbara : retrouver un ancien sujet. Extraits seulement (question + réponse autour des mots), pas tout. */
  async function chercher(uid, { texte = '', du = '', au = '', sauf = '', n = 6 } = {}) {
    const M = motsDe(texte);
    let l = (await toutes(uid)).filter(c => c.id !== sauf && (!okJour(du) || c.jour >= du) && (!okJour(au) || c.jour <= au));
    const total = l.length;
    const score = c => { const t = sansAccent(c.titre + ' ' + c.msgs.map(m => m.texte).join(' ')); return M.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0); };
    if (M.length) {
      l = l.map(c => ({ c, s: score(c) })).filter(x => x.s >= Math.max(1, Math.ceil(M.length / 2))).sort((a, b) => b.s - a.s || String(b.c.maj).localeCompare(String(a.c.maj))).map(x => x.c);
    }
    l = l.slice(0, Math.min(10, Math.max(1, Math.round(+n || 6))));
    let reste = 9000;
    const conversations = l.map(c => {
      const v = visibles(c.msgs);
      let idx = [];
      if (M.length) v.forEach((m, i) => { const t = sansAccent(m.texte); if (M.some(w => t.includes(w))) idx.push(i); });
      if (!idx.length) idx = [0, v.length - 1];
      const garde = new Set();
      for (const i of idx) { const q = v[i].role === 'assistant' ? i - 1 : i; garde.add(q); garde.add(q + 1); }
      const extraits = [...garde].filter(i => i >= 0 && i < v.length).sort((a, b) => a - b).slice(0, 8).map(i => ({ qui: v[i].role === 'user' ? 'la personne' : 'Barbara', texte: v[i].texte.slice(0, 700) }));
      const o = { le: c.jour, sujet: c.titre, messages: c.n, extraits };
      const t = JSON.stringify(o).length;
      if (t > reste) { o.extraits = extraits.slice(0, 2).map(e => ({ ...e, texte: e.texte.slice(0, 250) })); }
      reste -= JSON.stringify(o).length;
      return reste > -2000 ? o : null;
    }).filter(Boolean);
    return { conversationsGardees: total, trouvees: conversations.length, conversations };
  }

  return { enregistrer, liste, lire, recentes, chercher, nettoyerMessages };
}

module.exports = { createConversations, COL, nettoyerMessages };
