'use strict';
/*
 * SIREN des entreprises (demande de Jean-Luc, 2026-12-03) : Back-office › Clients › Entreprises › « 🔎 Retrouver les SIREN sur Internet ».
 * Source : l'annuaire officiel gratuit https://recherche-entreprises.api.gouv.fr (sans clé, ~7 appels par seconde au plus).
 * - recherche par nom (+ code postal s'il est connu) ; remplissage AUTOMATIQUE seulement quand le nom correspond exactement
 *   et sans ambiguïté ; sinon la fiche passe « à vérifier » avec les propositions de l'annuaire, l'équipe choisit.
 * - on remplit SIREN, SIRET du siège, n° de TVA (calculé depuis le SIREN) et, s'ils sont vides, adresse / code postal / ville.
 * - JAMAIS on n'écrase un SIREN ou un SIRET déjà saisi (on ne touche pas non plus aux cases remplies).
 * - les nouvelles entreprises (fiche contact, site, import, + Nouvelle entreprise) sont cherchées toutes seules en arrière-plan.
 * Le résultat est noté dans le champ `sirenAuto` de la fiche : { statut: trouve|choisi|doute|aucun|erreur, at, candidats? }.
 */
const API = 'https://recherche-entreprises.api.gouv.fr/search';
const PAUSE_MS = 400; /* ~2,5 appels par seconde : bien sous la limite de l'annuaire */

const sansAcc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const chiffres = v => String(v || '').replace(/\D/g, '');
const majTitre = t => String(t || '').toLowerCase().replace(/(^|[\s'’\-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

/* n° de TVA intracommunautaire français, calculé depuis le SIREN : FR + clé + SIREN */
function tvaDepuisSiren(siren) {
  const s = chiffres(siren); if (s.length !== 9) return '';
  return 'FR' + String((12 + 3 * (Number(s) % 97)) % 97).padStart(2, '0') + s;
}

function creerSiren({ store, log = console, cleEntreprise, fetchImpl = globalThis.fetch, pause = PAUSE_MS }) {
  const etat = { enCours: false, total: 0, faits: 0, trouves: 0, doutes: 0, aucun: 0, erreurs: 0, debut: '', fin: '', derniereErreur: '' };
  const file = []; let tourne = false;
  const dort = ms => new Promise(r => setTimeout(r, ms));

  /* ce qu'on garde d'un résultat de l'annuaire */
  function candidat(r, cp) {
    const s = r.siege || {};
    const etabCp = cp && [s, ...(r.matching_etablissements || [])].find(x => x && x.code_postal === cp && x.etat_administratif !== 'F');
    return {
      siren: chiffres(r.siren), siret: chiffres(s.siret), nom: String(r.nom_complet || r.nom_raison_sociale || ''),
      raison: String(r.nom_raison_sociale || ''), sigle: String(r.sigle || ''), enseignes: [...(s.liste_enseignes || [])].slice(0, 5),
      adresse: String(s.adresse || ''), cp: String(s.code_postal || ''), ville: String(s.libelle_commune || ''),
      activite: String(r.activite_principale || s.activite_principale || ''), ferme: r.etat_administratif === 'C',
      creation: String(r.date_creation || ''), etablissements: Number(r.nombre_etablissements_ouverts ?? r.nombre_etablissements ?? 0) || 0,
      dansCp: !!etabCp, siretCp: etabCp ? chiffres(etabCp.siret) : '',
    };
  }
  /* les noms sous lesquels l'annuaire connaît l'entreprise (raison sociale, nom complet sans parenthèses, sigle, enseignes) */
  const nomsDe = c => [c.nom, c.nom.replace(/\([^)]*\)/g, ' '), c.raison, c.sigle, ...c.enseignes].map(n => cleEntreprise(n)).filter(Boolean);

  async function interroger(q, cp) {
    const u = new URL(API);
    u.searchParams.set('q', q); u.searchParams.set('per_page', '10'); u.searchParams.set('page', '1');
    if (/^\d{5}$/.test(cp)) u.searchParams.set('code_postal', cp);
    for (let essai = 0; ; essai++) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15e3);
      try {
        const r = await fetchImpl(u.toString(), { headers: { accept: 'application/json', 'user-agent': 'magnolia-traiteur-back-office' }, signal: ctl.signal });
        if (r.status === 429 && essai < 3) { await dort(2000 * (essai + 1)); continue; }
        if (r.status === 404 || r.status === 400) return [];
        if (!r.ok) throw new Error('annuaire indisponible (code ' + r.status + ')');
        const j = await r.json();
        return Array.isArray(j.results) ? j.results : [];
      } catch (e) {
        if (essai < 2 && e.name !== 'SyntaxError') { await dort(1500 * (essai + 1)); continue; }
        throw new Error(e.name === 'AbortError' ? 'annuaire trop lent à répondre' : e.message);
      } finally { clearTimeout(t); }
    }
  }

  /* cherche une entreprise ; renvoie { statut, choix?, candidats } sans rien enregistrer */
  async function chercher(e) {
    const nom = String(e.nom || '').trim(), cle = cleEntreprise(nom), cp = chiffres(e.cp).slice(0, 5);
    if (!cle || cle.length < 2) return { statut: 'aucun', candidats: [] };
    let res = cp.length === 5 ? await interroger(nom, cp) : [];
    let avecCp = res.length > 0;
    if (!res.length) { if (cp.length === 5) await dort(pause); res = await interroger(nom, ''); avecCp = false; }
    const cands = res.map(r => candidat(r, cp)).filter(c => /^\d{9}$/.test(c.siren));
    const exacts = cands.filter(c => nomsDe(c).includes(cle));
    const ouverts = exacts.filter(c => !c.ferme);
    let choix = null;
    if (cp.length === 5) {
      /* code postal connu : un seul établissement ouvert au bon nom dans ce code postal */
      const ici = ouverts.filter(c => c.dansCp);
      if (ici.length === 1) choix = ici[0];
      else if (!ici.length && ouverts.length === 1 && !avecCp && cands.filter(c => !c.ferme).length === 1) choix = ouverts[0];
    } else if (ouverts.length === 1 && exacts.length === 1) choix = ouverts[0];
    const candidats = cands.slice(0, 6);
    if (choix) return { statut: 'trouve', choix, candidats };
    return { statut: candidats.length ? 'doute' : 'aucun', candidats };
  }

  /* remplit la fiche avec un candidat, sans jamais écraser ce qui est déjà saisi */
  function remplir(e, c) {
    const o = { ...e };
    if (!chiffres(o.siren)) o.siren = c.siren;
    if (!chiffres(o.siret)) o.siret = c.siretCp || c.siret || '';
    if (!String(o.tva || '').trim() && chiffres(o.siren) === c.siren) o.tva = tvaDepuisSiren(c.siren);
    if (!String(o.adresse || '').trim() && !String(o.cp || '').trim() && !String(o.ville || '').trim()) {
      const rue = c.adresse.replace(new RegExp('\\s*' + c.cp + '\\s+.*$'), '').trim();
      o.adresse = rue; o.cp = c.cp; o.ville = majTitre(c.ville);
    }
    return o;
  }
  const aDejaSiren = e => /^\d{9}$/.test(chiffres(e.siren)) || /^\d{14}$/.test(chiffres(e.siret));

  /* traite une fiche : relit juste avant d'écrire, pour ne rien perdre d'une modification faite entre-temps */
  async function traiter(id) {
    const e0 = await store.get('entreprises/' + id);
    if (!e0 || aDejaSiren(e0)) return null;
    let r;
    try { r = await chercher(e0); }
    catch (err) { r = { statut: 'erreur', candidats: [], erreur: err.message }; etat.derniereErreur = err.message; }
    const e = await store.get('entreprises/' + id);
    if (!e) return null;
    const at = new Date().toISOString();
    if (r.statut === 'trouve' && !aDejaSiren(e)) {
      const { candidats, ...trace } = { ...r, choix: { siren: r.choix.siren, nom: r.choix.nom, ville: r.choix.ville } };
      await store.set('entreprises/' + id, { ...remplir(e, r.choix), sirenAuto: { ...trace, at } });
    } else if (!aDejaSiren(e)) {
      await store.set('entreprises/' + id, { ...e, sirenAuto: { statut: r.statut, at, candidats: r.candidats, ...(r.erreur ? { erreur: r.erreur } : {}) } });
    }
    return r.statut;
  }

  async function boucle() {
    if (tourne) return; tourne = true;
    try {
      while (file.length) {
        const id = file.shift();
        let st = null;
        try { st = await traiter(id); } catch (err) { st = 'erreur'; etat.derniereErreur = err.message; log.warn?.('SIREN :', err.message); }
        if (st) { etat.faits++; if (st === 'trouve') etat.trouves++; else if (st === 'doute') etat.doutes++; else if (st === 'aucun') etat.aucun++; else etat.erreurs++; }
        else etat.total = Math.max(etat.faits, etat.total - 1);
        /* l'annuaire ne répond plus du tout : on s'arrête plutôt que de marquer 800 fiches en erreur */
        if (etat.erreurs >= 8 && etat.erreurs === etat.faits) { etat.derniereErreur = etat.derniereErreur || 'annuaire injoignable'; file.length = 0; break; }
        if (file.length) await dort(pause);
      }
    } finally {
      tourne = false;
      if (etat.enCours) { etat.enCours = false; etat.fin = new Date().toISOString(); log.info?.(`SIREN : ${etat.trouves} trouvé(s), ${etat.doutes} à vérifier, ${etat.aucun} introuvable(s), ${etat.erreurs} erreur(s).`); }
    }
  }

  /* toutes les fiches sans SIREN (on peut redemander celles déjà « à vérifier » / introuvables avec tout=true) */
  async function lancer({ tout = false } = {}) {
    if (etat.enCours) return etat;
    const ids = (await store.list('entreprises')).filter(({ data: e }) => e && !aDejaSiren(e) && (tout || !e.sirenAuto || e.sirenAuto.statut === 'erreur')).map(x => x.id);
    Object.assign(etat, { enCours: ids.length > 0, total: ids.length, faits: 0, trouves: 0, doutes: 0, aucun: 0, erreurs: 0, debut: new Date().toISOString(), fin: ids.length ? '' : new Date().toISOString(), derniereErreur: '' });
    file.push(...ids.filter(id => !file.includes(id)));
    boucle();
    return etat;
  }
  /* une nouvelle entreprise : cherchée en arrière-plan, sans bloquer l'enregistrement */
  function plusTard(id) { if (id && !file.includes(id)) { file.push(id); if (etat.enCours) etat.total++; setTimeout(boucle, 50).unref?.(); } }

  async function bilan() {
    const l = (await store.list('entreprises')).filter(x => x.data);
    const avec = l.filter(x => aDejaSiren(x.data)).length;
    const aVerifier = l.filter(x => !aDejaSiren(x.data) && x.data.sirenAuto?.statut === 'doute')
      .map(({ id, data: e }) => ({ id, nom: e.nom, cp: e.cp || '', ville: e.ville || '', candidats: e.sirenAuto.candidats || [] }))
      .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
    const introuvables = l.filter(x => !aDejaSiren(x.data) && x.data.sirenAuto?.statut === 'aucun').length;
    const jamais = l.filter(x => !aDejaSiren(x.data) && (!x.data.sirenAuto || x.data.sirenAuto.statut === 'erreur')).length;
    return { etat: { ...etat }, total: l.length, avec, aVerifier, introuvables, jamais };
  }

  function routes(A, { sameSite, json, wrap, audit }) {
    A.get('/entreprises-siren', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await bilan())));
    A.post('/entreprises-siren/lancer', sameSite, json, wrap(async (req, res) => {
      const e = await lancer({ tout: !!req.body?.tout });
      audit(req.ctx, 'recherche des SIREN', 'entreprises', `${e.total} fiche(s)`);
      res.json({ ok: true, etat: { ...e } });
    }));
    /* fiche entreprise : chercher maintenant (montre les propositions, n'enregistre que si c'est sûr) */
    A.post('/entreprises/:id/siren/chercher', sameSite, json, wrap(async (req, res) => {
      const e = await store.get('entreprises/' + req.params.id);
      if (!e) return res.status(404).json({ error: 'Entreprise introuvable.' });
      if (aDejaSiren(e)) return res.json({ ok: true, deja: true });
      let r;
      try { r = await chercher(e); } catch (err) { return res.status(502).json({ error: 'L’annuaire des entreprises ne répond pas : ' + err.message + '. Réessayez dans un moment.' }); }
      const e2 = await store.get('entreprises/' + req.params.id) || e, at = new Date().toISOString();
      if (r.statut === 'trouve') {
        await store.set('entreprises/' + req.params.id, { ...remplir(e2, r.choix), sirenAuto: { statut: 'trouve', at, choix: { siren: r.choix.siren, nom: r.choix.nom, ville: r.choix.ville } } });
        audit(req.ctx, 'SIREN trouvé', 'entreprises/' + req.params.id, r.choix.siren);
      } else await store.set('entreprises/' + req.params.id, { ...e2, sirenAuto: { statut: r.statut, at, candidats: r.candidats } });
      res.json({ ok: true, statut: r.statut, choix: r.choix || null, candidats: r.candidats });
    }));
    /* l'équipe choisit une proposition (ou dit « aucune ne correspond ») */
    A.post('/entreprises/:id/siren', sameSite, json, wrap(async (req, res) => {
      const e = await store.get('entreprises/' + req.params.id);
      if (!e) return res.status(404).json({ error: 'Entreprise introuvable.' });
      const at = new Date().toISOString();
      if (req.body?.aucun) {
        await store.set('entreprises/' + req.params.id, { ...e, sirenAuto: { statut: 'aucun', at, par: req.ctx.name || '' } });
        return res.json({ ok: true });
      }
      const siren = chiffres(req.body?.siren);
      const c = (e.sirenAuto?.candidats || []).find(x => x.siren === siren);
      if (aDejaSiren(e)) return res.status(409).json({ error: 'Cette entreprise a déjà un SIREN ou un SIRET : il n’est pas remplacé.' });
      if (!c) return res.status(400).json({ error: 'Cette proposition n’existe plus : relancez la recherche sur la fiche.' });
      await store.set('entreprises/' + req.params.id, { ...remplir(e, c), sirenAuto: { statut: 'choisi', at, par: req.ctx.name || '', choix: { siren: c.siren, nom: c.nom, ville: c.ville } } });
      audit(req.ctx, 'SIREN choisi', 'entreprises/' + req.params.id, c.siren);
      res.json({ ok: true });
    }));
  }

  return { chercher, traiter, lancer, plusTard, bilan, routes, etat, remplir };
}

module.exports = { creerSiren, tvaDepuisSiren };
