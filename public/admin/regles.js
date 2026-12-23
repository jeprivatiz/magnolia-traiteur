/* Recherche par règles des opportunités, façon Teamleader « Ajouter segment » (Jean-Luc, 2026-12-14).
   Une règle = 3 cases : le champ (événement, date, invités, commercial, phase, montant…), la condition (contient,
   est égal à, est plus grand que, est le mois actuel, il y a moins de X jours…) et la valeur (texte, date, nombre ou
   liste des valeurs existantes). « Toutes les règles » ou « au moins une règle ». Les segments se gardent (privés ou partagés).
   Le moteur travaille sur des fiches « à plat » (une par opportunité) : depuisOpp (nouveau CRM) et depuisAffaire (ancien CRM Teamleader).
   Utilisé par public/admin/admin.js (écran Recherche multicritère, Opportunités en cours, Nouvelles opportunités) et testé côté serveur. */
(function (racine) {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* toute recherche ignore les accents et les majuscules (règle Jean-Luc, 2026-12-06) */
  const norm = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
  const jourDe = v => { if (!v) return ''; const s = String(v); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; const t = Date.parse(s); if (isNaN(t)) return ''; const d = new Date(t); return iso(d); };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ajoute = (j, n) => { const d = new Date(j + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };

  /* ---------- les champs ---------- */
  /* type : texte (contient…), liste (valeurs choisies dans une liste), nombre, euros (nombre en €), date, oui (oui / non) */
  const CHAMPS = [
    ['Événement', [
      ['evt', 'Type d’événement', 'liste'], ['dateEvt', 'Date de l’événement', 'date'], ['invites', 'Nombre d’invités (PAX)', 'nombre'],
      ['age', 'Âge fêté (anniversaire)', 'nombre'], ['horaire', 'Horaires / créneau', 'texte'], ['lieu', 'Lieu de réception', 'texte'],
      ['adresse', 'Adresse de livraison', 'texte'], ['cp', 'Code postal', 'texte'], ['ville', 'Ville', 'texte'], ['dep', 'Département', 'liste'],
      ['km', 'Distance de livraison (km A/R)', 'nombre'], ['titre', 'Titre de l’opportunité', 'texte'], ['message', 'Message du client', 'texte'],
    ]],
    ['Prestations', [
      ['produits', 'Produits / prestations du devis', 'texte'], ['specialite', 'Spécialité (traiteur)', 'liste'], ['personnel', 'Avec personnel de service', 'oui'],
      ['nbLignes', 'Nombre de prestations', 'nombre'],
    ]],
    ['Client', [
      ['client', 'Client (nom)', 'texte'], ['societe', 'Société', 'texte'], ['typeClient', 'Particulier ou entreprise', 'liste'],
      ['email', 'Adresse e-mail', 'texte'], ['tel', 'Téléphone', 'texte'], ['source', 'Source (origine du contact)', 'liste'],
    ]],
    ['Suivi commercial', [
      ['com', 'Responsable (commercial)', 'liste'], ['phase', 'Phase', 'liste'], ['etatDevis', 'État du devis', 'liste'],
      ['motif', 'Motif du refus', 'liste'], ['ref', 'N° de demande ou de devis', 'texte'], ['nbDevis', 'Nombre de devis', 'nombre'],
      ['nbRel', 'Nombre de relances', 'nombre'], ['ia', 'Devis envoyé par l’IA', 'oui'], ['rappel', 'Demande à être rappelé', 'oui'],
      ['archive', 'Archivée', 'oui'], ['notes', 'Notes internes', 'texte'], ['crm', 'Provenance (nouveau ou ancien CRM)', 'liste'],
    ]],
    ['Montants et paiements', [
      ['ttc', 'Montant TTC', 'euros'], ['ht', 'Montant HT', 'euros'], ['marge', 'Marge (€ HT)', 'euros'], ['margePct', 'Marge (%)', 'nombre'],
      ['remise', 'Remise', 'euros'], ['verse', 'Acompte(s) versé(s)', 'euros'], ['reste', 'Reste à payer', 'euros'], ['acompte', 'Acompte reçu', 'oui'],
      ['facture', 'Facturé', 'oui'], ['factureMt', 'Facturé (montant TTC)', 'euros'],
    ]],
    ['Dates', [
      ['dateAjout', 'Date ajoutée (demande reçue)', 'date'], ['dateEnvoi', 'Date d’envoi du devis', 'date'], ['dateAccord', 'Date acceptée (signée)', 'date'],
      ['dateRefus', 'Date refusé', 'date'], ['dateRelance', 'Date de la dernière relance', 'date'], ['dateFacture', 'Date de la facture', 'date'],
      ['derniere', 'Dernière activité', 'date'],
    ]],
  ].map(([groupe, l]) => ({ groupe, champs: l.map(([id, lib, type]) => ({ id, lib, type, groupe })) }));
  const LISTE_CHAMPS = CHAMPS.flatMap(g => g.champs);
  const CHAMP = Object.fromEntries(LISTE_CHAMPS.map(c => [c.id, c]));
  /* champs texte qui proposent aussi la liste des valeurs déjà saisies (comme Teamleader pour « Lieu ») */
  const SUGG = new Set(['horaire', 'lieu', 'ville', 'cp', 'produits', 'societe']);

  /* ---------- les conditions, selon le type du champ ---------- */
  const OPS = {
    texte: [['Texte', [['contient', 'Contient'], ['ncontient', 'Ne contient pas'], ['egal', 'Est égal à'], ['negal', 'N’est pas égal à'], ['commence', 'Commence par'], ['rempli', 'Est rempli'], ['vide', 'N’est pas rempli']]]],
    liste: [['Valeur', [['egal', 'Est égal à'], ['negal', 'N’est pas égal à'], ['contient', 'Contient'], ['ncontient', 'Ne contient pas'], ['rempli', 'Est rempli'], ['vide', 'N’est pas rempli']]]],
    nombre: [['Nombre', [['gt', 'Est plus grand que'], ['ge', 'Est plus grand que ou égal à'], ['lt', 'Est plus petit que'], ['le', 'Est plus petit que ou égal à'], ['eq', 'Est égal à'], ['ne', 'N’est pas égal à'], ['entre', 'Est entre'], ['rempli', 'Est rempli'], ['vide', 'N’est pas rempli']]]],
    oui: [['', [['oui', 'Oui'], ['non', 'Non']]]],
    date: [
      ['Date fixée', [['dgt', 'Est après le'], ['dge', 'Est le ou après le'], ['dlt', 'Est avant le'], ['dle', 'Est le ou avant le'], ['deq', 'Est le'], ['dentre', 'Est entre'], ['rempli', 'Est rempli'], ['vide', 'N’est pas rempli']]],
      ['Maintenant', [['auj', 'Est aujourd’hui'], ['sem', 'Est la semaine actuelle'], ['mois', 'Est le mois actuel'], ['trim', 'Est le trimestre actuel'], ['an', 'Est l’année actuelle']]],
      ['Passé', [['avantAuj', 'Est avant aujourd’hui'], ['hier', 'Est hier'], ['avantHier', 'Est le jour avant-hier'], ['semP', 'Est la semaine précédente'], ['moisP', 'Est le mois précédent'], ['trimP', 'Est le trimestre précédent'], ['anP', 'Est l’année précédente'], ['moinsJ', 'Il y a moins de X jours'], ['moinsS', 'Il y a moins de X semaines'], ['moinsM', 'Il y a moins de X mois'], ['plusJ', 'Il y a plus de X jours']]],
      ['Futur', [['apresAuj', 'Est après aujourd’hui'], ['demain', 'Est demain'], ['semS', 'Est la semaine prochaine'], ['moisS', 'Est le mois prochain'], ['trimS', 'Est le trimestre prochain'], ['anS', 'Est l’année prochaine'], ['dansJ', 'Dans moins de X jours'], ['dansS', 'Dans moins de X semaines']]],
    ],
  };
  OPS.euros = OPS.nombre;
  const opsDe = type => OPS[type] || OPS.texte;
  const opDefaut = type => opsDe(type)[0][1][0][0];
  const SANS_VALEUR = new Set(['rempli', 'vide', 'oui', 'non', 'auj', 'sem', 'mois', 'trim', 'an', 'avantAuj', 'hier', 'avantHier', 'semP', 'moisP', 'trimP', 'anP', 'apresAuj', 'demain', 'semS', 'moisS', 'trimS', 'anS']);
  const AVEC_X = new Set(['moinsJ', 'moinsS', 'moinsM', 'plusJ', 'dansJ', 'dansS']);
  const DEUX = new Set(['entre', 'dentre']);

  /* bornes [début, fin] (jours inclus) des périodes « Maintenant / Passé / Futur » */
  function periode(op, auj) {
    const d = new Date(auj + 'T12:00:00'), y = d.getFullYear(), m = d.getMonth(), lundi = ajoute(auj, -((d.getDay() + 6) % 7));
    const moisDe = k => { const a = new Date(y, m + k, 1), b = new Date(y, m + k + 1, 0); return [iso(a), iso(b)]; };
    const trimDe = k => { const t = m - m % 3 + 3 * k, a = new Date(y, t, 1), b = new Date(y, t + 3, 0); return [iso(a), iso(b)]; };
    const anDe = k => [`${y + k}-01-01`, `${y + k}-12-31`];
    switch (op) {
      case 'auj': return [auj, auj]; case 'hier': return [ajoute(auj, -1), ajoute(auj, -1)]; case 'avantHier': return [ajoute(auj, -2), ajoute(auj, -2)]; case 'demain': return [ajoute(auj, 1), ajoute(auj, 1)];
      case 'sem': return [lundi, ajoute(lundi, 6)]; case 'semP': return [ajoute(lundi, -7), ajoute(lundi, -1)]; case 'semS': return [ajoute(lundi, 7), ajoute(lundi, 13)];
      case 'mois': return moisDe(0); case 'moisP': return moisDe(-1); case 'moisS': return moisDe(1);
      case 'trim': return trimDe(0); case 'trimP': return trimDe(-1); case 'trimS': return trimDe(1);
      case 'an': return anDe(0); case 'anP': return anDe(-1); case 'anS': return anDe(1);
      case 'avantAuj': return ['0000-01-01', ajoute(auj, -1)]; case 'apresAuj': return [ajoute(auj, 1), '9999-12-31'];
      default: return null;
    }
  }
  const nombre = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isNaN(n) ? null : n; };
  const vide = v => v == null || v === '' || (Array.isArray(v) && !v.length);

  /* une règle sur une fiche à plat. r = { c: champ, op, v, v2 } */
  function testerRegle(f, r, auj) {
    const ch = CHAMP[r.c]; if (!ch) return true;
    const val = f[r.c], op = r.op || opDefaut(ch.type);
    if (op === 'rempli') return ch.type === 'oui' ? !!val : !vide(val);
    if (op === 'vide') return ch.type === 'oui' ? !val : vide(val);
    if (ch.type === 'oui') return op === 'non' ? !val : !!val;
    if (ch.type === 'nombre' || ch.type === 'euros') {
      const n = nombre(val), x = nombre(r.v), x2 = nombre(r.v2); if (n == null) return op === 'ne';
      if (x == null && op !== 'entre') return true; /* valeur pas encore tapée : la règle ne filtre rien */
      const k = ch.type === 'euros' ? 100 : 1; /* les montants sont gardés en centimes, tapés en euros */
      const a = x == null ? null : x * k, b = x2 == null ? null : x2 * k;
      const tol = k > 1 ? 50 : 1e-9; /* au demi-euro près pour les montants */
      switch (op) { case 'gt': return n > a; case 'ge': return n >= a; case 'lt': return n < a; case 'le': return n <= a; case 'eq': return Math.abs(n - a) < tol; case 'ne': return !(Math.abs(n - a) < tol); case 'entre': return (a == null || n >= Math.min(a, b ?? a)) && (b == null || n <= Math.max(a ?? b, b)); default: return true; }
    }
    if (ch.type === 'date') {
      const j = jourDe(val);
      const p = periode(op, auj); if (p) return !!j && j >= p[0] && j <= p[1];
      if (AVEC_X.has(op)) {
        const n = Math.max(0, Math.round(nombre(r.v) ?? NaN)); if (isNaN(n)) return true; if (!j) return false;
        if (op === 'moinsJ') return j >= ajoute(auj, -n) && j <= auj;
        if (op === 'moinsS') return j >= ajoute(auj, -7 * n) && j <= auj;
        if (op === 'moinsM') { const d = new Date(auj + 'T12:00:00'); d.setMonth(d.getMonth() - n); return j >= iso(d) && j <= auj; }
        if (op === 'plusJ') return j < ajoute(auj, -n);
        if (op === 'dansJ') return j >= auj && j <= ajoute(auj, n);
        if (op === 'dansS') return j >= auj && j <= ajoute(auj, 7 * n);
      }
      const x = jourDe(r.v), x2 = jourDe(r.v2); if (!x && op !== 'dentre') return true; if (!j) return false;
      switch (op) { case 'dgt': return j > x; case 'dge': return j >= x; case 'dlt': return j < x; case 'dle': return j <= x; case 'deq': return j === x; case 'dentre': return (!x || j >= (x2 && x2 < x ? x2 : x)) && (!x2 || j <= (x2 < x ? x : x2)); default: return true; }
    }
    /* texte et liste (une liste peut avoir plusieurs valeurs : spécialités, produits) */
    const vals = (Array.isArray(val) ? val : [val]).map(norm).filter(Boolean), x = norm(r.v);
    if (!x) return true;
    switch (op) {
      case 'contient': return vals.some(v => v.includes(x)); case 'ncontient': return !vals.some(v => v.includes(x));
      case 'egal': return vals.some(v => v === x); case 'negal': return !vals.some(v => v === x);
      case 'commence': return vals.some(v => v.startsWith(x)); default: return true;
    }
  }
  /* règle complète (valeur tapée) : sert à compter les règles actives */
  const regleComplete = r => { const ch = CHAMP[r?.c]; if (!ch) return false; const op = r.op || opDefaut(ch.type); return SANS_VALEUR.has(op) || ch.type === 'oui' || String(r.v ?? '').trim() !== '' || (DEUX.has(op) && String(r.v2 ?? '').trim() !== ''); };
  function tester(f, etat, auj = iso(new Date())) {
    const R = (etat?.regles || []).filter(regleComplete); if (!R.length) return true;
    return etat.combi === 'ou' ? R.some(r => testerRegle(f, r, auj)) : R.every(r => testerRegle(f, r, auj));
  }
  const filtrer = (fiches, etat, auj) => fiches.filter(f => tester(f, etat, auj));

  /* ---------- fiches à plat ---------- */
  const STATUTS = { demande: 'Demande', devis_envoye: 'Devis envoyé', relance: 'Relance', discussion: 'En discussion', accord: 'Accord (attente d’acompte)', reserve: 'Réservé', refuse: 'Refusé', annule: 'Annulé', termine: 'Terminé' };
  const DSTAT = { brouillon: 'Brouillon', envoye: 'Envoyé', accepte: 'Signé', refuse: 'Refusé' };
  const depDe = cp => { const c = String(cp || '').replace(/\s/g, ''); return /^\d{5}$/.test(c) ? (/^9[78]/.test(c) ? c.slice(0, 3) : c.slice(0, 2)) : /^2[AB]\d{3}$/i.test(c) ? c.slice(0, 2).toUpperCase() : ''; };
  const sansGras = t => String(t || '').replace(/\*\*/g, '').trim();
  /* o = opportunité de admin.js (fonction opportunite) ; x = { tot, factures, specDe (produit -> spécialité), canalDe } */
  function depuisOpp(o, x) {
    const d = o.d || {}, m = o.main || null, e = { ...(m?.evenement || {}), ...Object.fromEntries(Object.entries(d.evenement || {}).filter(([, v]) => v !== '' && v != null)) }, c = d.contact || {};
    const t = m && x.tot ? x.tot(m) : null;
    const L = (m?.lignes || []).filter(l => l.type !== 'titre');
    const prods = L.length ? L.map(l => sansGras(l.designation)) : (d.lignes || []).map(l => sansGras(l.titre));
    const specs = new Set();
    for (const l of [...L, ...(d.lignes || [])]) { const n = x.specDe?.(l.produit || l.slug); if (n) specs.add(n); }
    const lieux = [e.lieu, ...L.filter(l => /^lieu-/.test(String(l.produit || ''))).map(l => sansGras(l.designation))].filter(Boolean);
    const fac = (x.factures || []).filter(f => f.type !== 'avoir' && ((m && f.devisId === m.id) || (d.id && f.demandeId === d.id)));
    const verse = fac.reduce((s, f) => s + (f.etat?.regleCents ?? (f.reglements || []).reduce((a, r) => a + (r.montantCents || 0), 0)), 0);
    const facTtc = fac.reduce((s, f) => s + (f.etat?.dueCents ?? f.etat?.ttcCents ?? f.totalCents ?? 0), 0);
    const at = st => ((d.historique || []).filter(h => h.statut === st).pop() || {}).at;
    const signe = m?.statut === 'accepte' ? (m.signature?.at || m.accordManuel?.at || m.accepteLe || m.signeLe || at('accord') || at('reserve')) : (at('accord') || at('reserve'));
    const ttc = t ? t.ttc : d.totalEstimeCents ?? null;
    return {
      _k: 'opp', _id: d.id, _clientId: d.clientId || m?.clientId || '', _lien: m ? '#/devis/' + m.id : '#/demandes/' + d.id, _o: o,
      evt: e.type || '', dateEvt: jourDe(e.date), invites: nombre(e.invites), age: nombre(d.age || e.age), horaire: e.horaire || '', lieu: lieux, adresse: e.adresse || '',
      cp: e.cp || '', ville: e.ville || '', dep: depDe(e.cp), km: nombre(d.livraison?.km ?? m?.livraison?.km), titre: m?.titre || d.sujet || '', message: d.message || '',
      produits: prods, specialite: [...specs], personnel: L.some(l => l.personnel) || (d.lignes || []).some(l => l.personnel), nbLignes: prods.length,
      client: c.nom || m?.client?.nom || '', societe: c.societe || m?.client?.societe || '', typeClient: (c.societe || m?.client?.societe || d.entreprise) ? 'Entreprise' : 'Particulier',
      email: c.email || '', tel: c.tel || '', source: (x.canalDe ? x.canalDe(d) : d.canal) || '',
      com: o.com || '', phase: STATUTS[d.annulee ? 'annule' : d.statut] || d.statut || '', etatDevis: m ? DSTAT[m.statut] || m.statut : 'Pas de devis', motif: d.motifRefus || '',
      ref: [d.ref, ...(o.dv || []).map(v => v.numero)].filter(Boolean), nbDevis: (o.dv || []).length, nbRel: o.nRel || 0,
      ia: !!(d.devisAuto?.envoye || (m?.envois || []).some(z => z.ia)), rappel: (o.dv || []).some(v => (v.rappels || []).some(r => !r.traiteLe)), archive: !!d.archive, notes: d.notes || '', crm: 'Nouveau CRM',
      ttc, ht: t ? t.ht : ttc != null ? Math.round(ttc / 1.1) : null, marge: t?.mg?.connu ? t.mg.marge : null, margePct: t?.mg?.connu ? t.mg.pct : null, remise: t ? t.remise : null,
      verse, reste: ttc != null && m?.statut === 'accepte' ? Math.max(0, ttc - verse) : null, acompte: verse > 0, facture: fac.length > 0, factureMt: fac.length ? facTtc : null,
      dateAjout: jourDe(d.createdAt), dateEnvoi: jourDe(o.envoyeLe), dateAccord: jourDe(signe), dateRefus: d.statut === 'refuse' ? jourDe(at('refuse') || o.last) : '',
      dateRelance: jourDe((o.relances || []).slice(-1)[0]?.at), dateFacture: jourDe(fac.map(f => f.date || f.createdAt).filter(Boolean).sort().pop()), derniere: jourDe(o.last),
    };
  }
  /* affaire de l'ancien CRM (Teamleader, importée par server/historique.js) */
  function depuisAffaire(a) {
    const ht = a.montantHtCents || null;
    return {
      _k: 'tl', _id: a.id || a.cle, _clientId: a.clientId || '', _lien: a.clientId ? '#/clients/' + a.clientId : '',
      evt: a.evenement || '', dateEvt: jourDe(a.dateEvt), invites: nombre(a.invites), age: nombre(a.age), horaire: '', lieu: a.lieu ? [a.lieu] : [], adresse: '',
      cp: a.cp || '', ville: a.ville || '', dep: depDe(a.cp), km: null, titre: a.titre || '', message: '',
      produits: [], specialite: [], personnel: false, nbLignes: null,
      client: a.client || '', societe: a.societe || '', typeClient: a.societe ? 'Entreprise' : 'Particulier', email: a.email || '', tel: a.tel || '', source: a.source || '',
      com: a.commercial || '', phase: a.statut === 'gagnee' ? 'Gagnée (ancien CRM)' : a.statut === 'perdue' ? 'Perdue (ancien CRM)' : 'Ouverte (ancien CRM)', etatDevis: '', motif: a.motif || '',
      ref: [], nbDevis: null, nbRel: null, ia: false, rappel: false, archive: false, notes: '', crm: 'Ancien CRM (Teamleader)',
      ttc: ht != null ? Math.round(ht * 1.1) : null, ht, marge: a.margeHtCents ?? null, margePct: a.margeHtCents != null && ht ? Math.round(1000 * a.margeHtCents / ht) / 10 : null, remise: null,
      verse: null, reste: null, acompte: false, facture: !!a.factureHtCents, factureMt: a.factureHtCents ? Math.round(a.factureHtCents * 1.1) : null,
      dateAjout: jourDe(a.ajouteLe), dateEnvoi: '', dateAccord: jourDe(a.accepteLe), dateRefus: jourDe(a.refuseLe), dateRelance: '', dateFacture: '', derniere: jourDe(a.accepteLe || a.refuseLe || a.ajouteLe),
    };
  }
  /* valeurs proposées dans la 3e case (listes et suggestions), avec leur nombre, les plus fréquentes d'abord */
  function valeurs(fiches, id, extra = []) {
    const n = new Map(); const plus = v => { const s = String(v ?? '').trim(); if (s) n.set(s, (n.get(s) || 0) + 1); };
    for (const f of fiches) { const v = f[id]; (Array.isArray(v) ? v : [v]).forEach(plus); }
    for (const v of extra) if (v && !n.has(v)) n.set(v, 0);
    const l = [...n];
    return (id === 'dep' || id === 'cp' ? l.sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true })) : l.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))).slice(0, 400);
  }

  /* ---------- le panneau (3 cases par règle, +, poubelle) ---------- */
  const nouvelleRegle = (c = 'evt') => ({ c, op: opDefaut(CHAMP[c].type), v: '', v2: '' });
  const etatVide = () => ({ combi: 'et', regles: [nouvelleRegle()] });
  function caseValeur(r, i, ch, vals) {
    const op = r.op || opDefaut(ch.type);
    if (SANS_VALEUR.has(op) || ch.type === 'oui') return '<span class="rg-sansv muted sm">—</span>';
    if (AVEC_X.has(op)) return `<label class="rg-x"><input type="number" min="0" step="1" inputmode="numeric" data-rgv="${i}" value="${esc(r.v)}" placeholder="X" aria-label="Nombre"><span>${/S$/.test(op) ? 'semaines' : op === 'moinsM' ? 'mois' : 'jours'}</span></label>`;
    if (ch.type === 'date') return `<input type="date" data-rgv="${i}" value="${esc(r.v)}" aria-label="Date">${DEUX.has(op) ? `<span class="rg-et">et</span><input type="date" data-rgv2="${i}" value="${esc(r.v2)}" aria-label="Deuxième date">` : ''}`;
    if (ch.type === 'nombre' || ch.type === 'euros') { const u = ch.type === 'euros' ? '<span class="rg-u">€</span>' : ch.id === 'margePct' ? '<span class="rg-u">%</span>' : ''; return `<input type="number" step="any" inputmode="decimal" data-rgv="${i}" value="${esc(r.v)}" aria-label="Valeur">${u}${DEUX.has(op) ? `<span class="rg-et">et</span><input type="number" step="any" inputmode="decimal" data-rgv2="${i}" value="${esc(r.v2)}" aria-label="Deuxième valeur">${u}` : ''}`; }
    const l = vals?.[ch.id] || [];
    if (ch.type === 'liste' && ['egal', 'negal'].includes(op)) {
      const avec = r.v && !l.some(([v]) => v === r.v) ? [[r.v, null], ...l] : l;
      return `<select data-rgv="${i}" aria-label="Valeur"><option value="">— Choisir —</option>${avec.map(([v, n]) => `<option value="${esc(v)}"${v === r.v ? ' selected' : ''}>${esc(v)}${n ? ` (${n})` : ''}</option>`).join('')}</select>`;
    }
    const dl = (ch.type === 'liste' || SUGG.has(ch.id)) && l.length ? `rg-dl-${ch.id}` : '';
    return `<input type="search" data-rgv="${i}" value="${esc(r.v)}" placeholder="Tapez ou choisissez…" aria-label="Valeur"${dl ? ` list="${dl}"` : ''} autocomplete="off">`;
  }
  /* html du panneau. etat = { combi, regles } ; vals = { champ: [[valeur, nombre]] } */
  function panneauHtml(etat, vals = {}) {
    const R = etat.regles.length ? etat.regles : [nouvelleRegle()];
    const dls = new Set();
    const lignes = R.map((r, i) => {
      const ch = CHAMP[r.c] || CHAMP.evt, op = r.op || opDefaut(ch.type);
      if ((ch.type === 'liste' || SUGG.has(ch.id)) && (vals[ch.id] || []).length) dls.add(ch.id);
      return `<div class="rg-l${regleComplete(r) ? ' ok' : ''}" data-rgl="${i}"><span class="rg-n">Règle ${i + 1}</span>
        <select class="rg-c" data-rgc="${i}" aria-label="Champ de la règle ${i + 1}">${CHAMPS.map(g => `<optgroup label="${esc(g.groupe)}">${g.champs.map(c => `<option value="${c.id}"${c.id === ch.id ? ' selected' : ''}>${esc(c.lib)}</option>`).join('')}</optgroup>`).join('')}</select>
        <select class="rg-o" data-rgo="${i}" aria-label="Condition de la règle ${i + 1}">${opsDe(ch.type).map(([g, l]) => (g ? `<optgroup label="${esc(g)}">` : '') + l.map(([k, lab]) => `<option value="${k}"${k === op ? ' selected' : ''}>${esc(lab)}</option>`).join('') + (g ? '</optgroup>' : '')).join('')}</select>
        <span class="rg-v">${caseValeur(r, i, ch, vals)}</span>
        <button type="button" class="rg-del" data-rgdel="${i}" title="Retirer cette règle" aria-label="Retirer la règle ${i + 1}">🗑</button></div>`;
    }).join('');
    return `<div class="rg-tete"><label class="rg-combi"><span>Règle</span><select data-rgcombi aria-label="Toutes les règles ou au moins une"><option value="et"${etat.combi !== 'ou' ? ' selected' : ''}>Toutes les règles doivent être appliquées</option><option value="ou"${etat.combi === 'ou' ? ' selected' : ''}>Au moins une règle doit être appliquée</option></select></label>
      <button type="button" class="rg-plus" data-rgplus title="Ajouter une règle" aria-label="Ajouter une règle">+</button><span class="muted sm">Ajouter une règle</span></div>
      <div class="rg-lignes">${lignes}</div>${[...dls].map(id => `<datalist id="rg-dl-${id}">${(vals[id] || []).map(([v]) => `<option value="${esc(v)}">`).join('')}</datalist>`).join('')}`;
  }
  /* branche le panneau : root contient panneauHtml ; maj(etat) redessine ; change() prévient la page (valeurs tapées : après 350 ms) */
  function brancher(root, etat, { vals = () => ({}), change = () => {} } = {}) {
    let t = 0;
    const redessiner = () => { root.innerHTML = panneauHtml(etat, vals()); };
    const prevenir = (vite) => { clearTimeout(t); if (vite) change(etat); else t = setTimeout(() => change(etat), 350); };
    root.addEventListener('change', e => {
      const el = e.target, i = +(el.dataset.rgc ?? el.dataset.rgo ?? el.dataset.rgv ?? el.dataset.rgv2 ?? -1);
      if (el.matches('[data-rgcombi]')) { etat.combi = el.value; return prevenir(true); }
      if (el.matches('[data-rgc]')) { const r = etat.regles[i], ancien = CHAMP[r.c]?.type; r.c = el.value; if (CHAMP[r.c].type !== ancien) { r.op = opDefaut(CHAMP[r.c].type); r.v = ''; r.v2 = ''; } else r.v = ''; redessiner(); return prevenir(true); }
      if (el.matches('[data-rgo]')) { const r = etat.regles[i], av = r.op; r.op = el.value; if (AVEC_X.has(av) !== AVEC_X.has(r.op) || (CHAMP[r.c].type === 'liste')) r.v = AVEC_X.has(av) !== AVEC_X.has(r.op) ? '' : r.v; redessiner(); return prevenir(true); }
      if (el.matches('[data-rgv]')) { etat.regles[i].v = el.value; majOk(i); return prevenir(true); }
      if (el.matches('[data-rgv2]')) { etat.regles[i].v2 = el.value; majOk(i); return prevenir(true); }
    });
    root.addEventListener('input', e => {
      const el = e.target;
      if (el.matches('[data-rgv]')) { etat.regles[+el.dataset.rgv].v = el.value; majOk(+el.dataset.rgv); prevenir(false); }
      else if (el.matches('[data-rgv2]')) { etat.regles[+el.dataset.rgv2].v2 = el.value; majOk(+el.dataset.rgv2); prevenir(false); }
    });
    const majOk = i => root.querySelector(`[data-rgl="${i}"]`)?.classList.toggle('ok', regleComplete(etat.regles[i]));
    root.addEventListener('click', e => {
      if (e.target.closest('[data-rgplus]')) { const der = etat.regles[etat.regles.length - 1]; etat.regles.push(nouvelleRegle(der?.c && CHAMP[der.c] ? der.c : 'evt')); redessiner(); root.querySelector(`[data-rgc="${etat.regles.length - 1}"]`)?.focus(); return prevenir(true); }
      const del = e.target.closest('[data-rgdel]'); if (del) { etat.regles.splice(+del.dataset.rgdel, 1); if (!etat.regles.length) etat.regles.push(nouvelleRegle()); redessiner(); return prevenir(true); }
    });
    redessiner();
    return { redessiner, etat };
  }
  /* résumé lisible : « Type d’événement est égal à Mariage · Date de l’événement est le mois actuel » */
  function resume(etat) {
    const R = (etat?.regles || []).filter(regleComplete);
    return R.map(r => { const ch = CHAMP[r.c], op = r.op || opDefaut(ch.type), lab = opsDe(ch.type).flatMap(g => g[1]).find(([k]) => k === op)?.[1] || op;
      const fd = v => (ch.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v) + (ch.type === 'euros' ? ' €' : '');
      const v = SANS_VALEUR.has(op) || ch.type === 'oui' ? '' : AVEC_X.has(op) ? ' : ' + r.v : ' ' + fd(r.v) + (DEUX.has(op) ? ' et ' + fd(r.v2) : '');
      return `${ch.lib} ${ch.type === 'oui' ? ': ' + lab.toLowerCase() : lab.toLowerCase()}${v}`; });
  }
  const nbRegles = etat => (etat?.regles || []).filter(regleComplete).length;
  /* nettoie un état venu d'ailleurs (segment enregistré, mémoire du navigateur) */
  function propre(e) {
    const regles = (Array.isArray(e?.regles) ? e.regles : []).filter(r => CHAMP[r?.c]).slice(0, 40).map(r => ({ c: r.c, op: opsDe(CHAMP[r.c].type).some(g => g[1].some(([k]) => k === r.op)) ? r.op : opDefaut(CHAMP[r.c].type), v: String(r.v ?? '').slice(0, 200), v2: String(r.v2 ?? '').slice(0, 200) }));
    return { combi: e?.combi === 'ou' ? 'ou' : 'et', regles: regles.length ? regles : [nouvelleRegle()] };
  }

  const RG = { CHAMPS, CHAMP, OPS, opsDe, tester, filtrer, testerRegle, regleComplete, depuisOpp, depuisAffaire, valeurs, panneauHtml, brancher, resume, nbRegles, propre, etatVide, nouvelleRegle, periode, STATUTS, DSTAT };
  if (typeof module === 'object' && module.exports) module.exports = RG; else racine.RG = RG;
})(typeof window !== 'undefined' ? window : globalThis);
