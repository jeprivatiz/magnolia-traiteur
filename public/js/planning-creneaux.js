/* Planning des prestations en créneaux Matin / Midi / Soir + détection des chevauchements (Jean-Luc, 2026-12-14).
   « Une présentation sur laquelle on verra le matin, le midi, le soir, et s'il y a des prestations qui se chevauchent,
   un système qui nous permette de le voir » : pour la personne qui prépare la semaine.
   Fichier partagé : back-office (window.MGCreneaux) et tests (require). */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGCreneaux = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* bornes des créneaux, en minutes depuis minuit : Matin avant 11 h 30, Midi de 11 h 30 à 16 h, Soir à partir de 16 h */
  const CRENEAUX = [
    { k: 'matin', lab: 'Matin', ico: '🌅', de: 0, a: 11 * 60 + 30, aide: 'avant 11 h 30' },
    { k: 'midi', lab: 'Midi', ico: '☀️', de: 11 * 60 + 30, a: 16 * 60, aide: '11 h 30 – 16 h' },
    { k: 'soir', lab: 'Soir', ico: '🌙', de: 16 * 60, a: 24 * 60, aide: 'à partir de 16 h' },
  ];
  /* durée supposée quand l'heure de fin manque : une prestation dure ~4 h, le reste (livraison, retrait, tâche) ~1 h */
  const DUREE_DEFAUT = { prestation: 240, livraison: 60, retrait: 60, partenaire: 60, materiel: 60, tache: 60 };
  /* genres qui comptent pour les chevauchements : ce qui sort du labo (les tâches internes PREPA, COM… n'en font pas) */
  const GENRES_SORTIE = ['prestation', 'livraison', 'retrait', 'partenaire', 'materiel'];
  /* symbole en début de ligne, comme dans le planning Teamleader (Jean-Luc, 2026-12-14) :
     « * » = livraison traiteur simple, sans récupération ni personnel ; « ** » = livraison traiteur AVEC récupération (avec ou sans personnel) ;
     « # » = livraison de matériel seul (verres, tables…), sans traiteur. Renvoie '*', '**', '#' ou ''. */
  function signeDe(titre) {
    const t = String(titre || '').split('\n')[0].replace(/^🔔\s*/, '').replace(/^\d{1,2}:\d{2} · /, '').trim();
    if (/^#/.test(t)) return '#';
    if (/^\*\s*\*/.test(t)) return '**';
    if (/^\*/.test(t)) return '*';
    return '';
  }
  /* type d'une ligne du planning, lu dans le titre (règles de Jean-Luc, 2026-12-11 → 14), commun au back-office et à Barbara :
     CC / C&C / click & collect / RECUP = retrait ; symbole Teamleader (# matériel, * livraison simple, ** livraison + récupération = prestation) ;
     LIV sans équipe = livraison ; RECEPT° = prestation ; « Tâche » Teamleader = tâche ; le reste = prestation */
  const titreDe = x => String((x && (x.motif || x.titre)) || '').split('\n')[0].replace(/^🔔 /, '').replace(/^\d{1,2}:\d{2} · /, '');
  /* type choisi à la main sur l'événement (« 🎨 Type et couleur », Jean-Luc 2026-12-14) : passe avant le titre */
  const CHOIX = ['prestation', 'livraison', 'retrait', 'partenaire', 'cc', 'materiel', 'tache'];
  function estCC(x) { if (x && CHOIX.includes(x.genreChoisi)) return x.genreChoisi === 'cc'; const t = titreDe(x), avant = t.split('//')[0]; return /(^|[^A-Z])(CC|C&C)([^A-Z]|$)/i.test(avant) || /click\s*(&|and|et)?\s*collect/i.test(t); }
  function genreDe(x) {
    if (x && CHOIX.includes(x.genreChoisi)) return x.genreChoisi === 'cc' ? 'retrait' : x.genreChoisi;
    const t = titreDe(x), avant = t.split('//')[0];
    const equipe = /SERV|REGI|RGI\b|BAR\b|CHEF|CUISTO|DJ|ANIM/i.test(avant);
    if (/(^|[^A-Z])(CC|C&C)([^A-Z]|$)/i.test(avant) || /click\s*&?\s*collect/i.test(t) || /\bR[EÉ]CU[PO]S?\b/i.test(avant)) return 'retrait';
    const sg = signeDe(t);
    if (sg === '#') return 'materiel';
    if (sg === '*') return 'livraison';
    if (sg === '**') return 'prestation';
    if (/\bLIV\b/i.test(avant) && !equipe) return 'livraison';
    if (/\bRECEPT/i.test(avant)) return 'prestation';
    if (/t[âa]che/i.test((x && x.typeImport) || '')) return 'tache';
    return 'prestation';
  }
  const SIGNES = { '*': '🚚 Livraison simple · sans récupération', '**': '🔁 Livraison + récupération', '#': '📦 Matériel seul · sans traiteur' };

  const minutes = h => { const m = /^(\d{1,2})[:h](\d{2})/.exec(String(h || '').trim()); return m ? Math.min(24 * 60, +m[1] * 60 + +m[2]) : null; };
  /* début / fin d'une ligne du planning, en minutes ; fin estimée si absente, minuit si elle passe la nuit */
  function plage(x, genre) {
    const d = minutes(x.heure); if (d === null) return null;
    let f = minutes(x.heureFin), estimee = false;
    if (f === null || f === d) { f = Math.min(24 * 60, d + (DUREE_DEFAUT[genre] || 60)); estimee = true; }
    else if (f < d) f = 24 * 60; /* finit après minuit : on la garde jusqu'au bout du soir */
    return { d, f, estimee };
  }
  /* créneaux couverts par une ligne (une prestation de 11 h à 15 h est au Matin ET au Midi) ; [] = heure non précisée */
  function creneauxDe(x, genre) {
    const p = plage(x, genre); if (!p) return [];
    const r = CRENEAUX.filter(c => p.d < c.a && p.f > c.de).map(c => c.k);
    return r.length ? r : [CRENEAUX.find(c => p.d >= c.de && p.d < c.a)?.k || 'soir'];
  }
  const cle = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  /* chevauchements d'une liste de lignes : même jour, horaires qui se croisent ; « grave » si une même personne est sur les deux.
     genreDe(x) donne prestation / livraison / retrait / tache. Renvoie [{ a, b, date, de, a_, personnes, grave, estimee }] */
  function chevauchements(items, genreDe) {
    const parJour = new Map();
    for (const x of items) {
      const g = genreDe(x); if (!GENRES_SORTIE.includes(g)) continue;
      const p = plage(x, g); if (!p) continue;
      if (!parJour.has(x.date)) parJour.set(x.date, []);
      parJour.get(x.date).push({ x, p });
    }
    const out = [];
    for (const [date, L] of parJour) {
      L.sort((u, v) => u.p.d - v.p.d);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const A = L[i], B = L[j]; if (B.p.d >= A.p.f) continue;
        const pa = new Map((A.x.participants || []).map(n => [cle(n), n])), personnes = (B.x.participants || []).filter(n => pa.has(cle(n)));
        out.push({ a: A.x, b: B.x, date, de: Math.max(A.p.d, B.p.d), fin: Math.min(A.p.f, B.p.f), personnes, grave: personnes.length > 0, estimee: A.p.estimee || B.p.estimee });
      }
    }
    return out.sort((u, v) => String(u.date).localeCompare(v.date) || u.de - v.de);
  }
  const hhmm = m => `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`;
  /* lundi de la semaine d'une date « AAAA-MM-JJ » */
  function lundiDe(j) {
    const d = new Date(String(j).slice(0, 10) + 'T12:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  /* vue « heure par heure » façon Teamleader (Jean-Luc et Stéphanie, 2026-12-14) : les prestations en même temps sont posées CÔTE À CÔTE.
     blocs = [{ d, f, … }] d'une même journée ; chaque bloc reçoit col (sa colonne) et nCol (colonnes de son groupe qui se chevauche) */
  function colonnes(blocs) {
    const L = [...blocs].sort((a, b) => a.d - b.d || b.f - a.f);
    let groupe = [], finGroupe = -1;
    const fermer = () => { const n = groupe.reduce((m, b) => Math.max(m, b.col + 1), 0); groupe.forEach(b => { b.nCol = n; }); groupe = []; };
    for (const b of L) {
      if (groupe.length && b.d >= finGroupe) fermer();
      const fins = []; groupe.forEach(g => { fins[g.col] = Math.max(fins[g.col] ?? -1, g.f); });
      let c = 0; while (fins[c] !== undefined && fins[c] > b.d) c++;
      b.col = c; groupe.push(b); finGroupe = Math.max(groupe.length > 1 ? finGroupe : -1, b.f);
    }
    fermer();
    return L;
  }
  /* morceaux d'une ligne sur les jours : une prestation qui passe minuit continue le lendemain de 0 h à son heure de fin (Jean-Luc : récups à 1 h, 2 h, 3 h) */
  function morceauxJour(x, genre) {
    const d = minutes(x.heure); if (d === null) return [];
    let f = minutes(x.heureFin), estimee = false;
    if (f === null || f === d) { f = d + (DUREE_DEFAUT[genre] || 60); estimee = true; }
    else if (f < d) f += 24 * 60;
    const out = [{ date: x.date, d, f: Math.min(f, 24 * 60), estimee, suite: false }];
    if (f > 24 * 60) { const j = new Date(x.date + 'T12:00'); j.setDate(j.getDate() + 1); out.push({ date: `${j.getFullYear()}-${String(j.getMonth() + 1).padStart(2, '0')}-${String(j.getDate()).padStart(2, '0')}`, d: 0, f: Math.min(f - 24 * 60, 24 * 60), estimee, suite: true }); }
    return out;
  }
  /* couleurs du planning (Jean-Luc et Stéphanie, 2026-12-14), modifiables dans le planning (« 🎨 Couleurs ») */
  const COULEURS = [
    ['livraison', '🚚 Livraison', '#1e7d45'],
    ['retrait', '♻ Récupération', '#c0281c'],
    ['partenaire', '🛒 Récup. chez un partenaire', '#0f8b8d'],
    ['prestation', '🍽 Prestation', '#2b5d95'],
    ['cc', '🛍 Click & Collect', '#7b3fb5'],
    ['materiel', '📦 Matériel seul', '#8a5a2b'],
    ['tache', '✓ Tâche interne', '#5d6470'],
  ];
  return { CRENEAUX, DUREE_DEFAUT, GENRES_SORTIE, COULEURS, signeDe, SIGNES, genreDe, estCC, titreDe, CHOIX, minutes, plage, creneauxDe, chevauchements, hhmm, lundiDe, colonnes, morceauxJour };
});
