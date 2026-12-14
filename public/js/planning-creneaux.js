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
  const DUREE_DEFAUT = { prestation: 240, livraison: 60, retrait: 60, tache: 60 };
  /* genres qui comptent pour les chevauchements : ce qui sort du labo (les tâches internes PREPA, COM… n'en font pas) */
  const GENRES_SORTIE = ['prestation', 'livraison', 'retrait'];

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
  return { CRENEAUX, DUREE_DEFAUT, GENRES_SORTIE, minutes, plage, creneauxDe, chevauchements, hhmm, lundiDe };
});
