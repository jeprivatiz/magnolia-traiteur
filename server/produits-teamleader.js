'use strict';
/* 📁 Dossier « Produits Teamleader » (Jean-Luc, 2026-12-28) : les produits de l'ancien logiciel qui ne sont PAS au catalogue.
   Les commerciaux y piochent quand ils font un devis ; rien n'apparaît sur le site, dans la boutique, la brochure ou chez Google.
   - Une fiche = un document `produitsTl/<id>` (jamais dans la collection `produits`).
   - Import d'un fichier Excel : titres lus par leur nom (Nom, Description, Prix, Prix d'achat total, TVA, et si présents Section, Unité, Minimum).
     Toute autre colonne (notes internes…) est ignorée et jamais enregistrée.
   - Teamleader est en HT, le back-office en TTC : prix de vente et d'achat sont convertis.
   - Doublons : un nom déjà visible au catalogue ou dans les lieux n'est pas repris ; un nom déjà dans le dossier est mis à jour, jamais doublé. */
const { lireTableau } = require('./tableur');
const { norm, slugify, titreTexte, nomsDe } = require('./util');
const SECTIONS = require('../public/js/devis-sections');

const crypto = require('crypto');
/* classement fait à la main sur l'export de décembre 2026 : empreinte du nom → [famille, unité, minimum] ou n° de raison « mis de côté ».
   Le dépôt est public : aucun nom ni prix dans ce fichier. */
const CLASSEMENT = require('../data/teamleader-classement.json');

const COLL = 'produitsTl';
const CLES = new Set(SECTIONS.SECTIONS.map(([k]) => k));
const TVAS = [5.5, 10, 20];
/* rubrique du catalogue proposée quand on crée la fiche */
const RUBRIQUE = { buffet: 'cocktails-buffets', plateaux: 'coffrets-plateaux', animations: 'douceurs', alcool: 'boissons', softs: 'boissons', personnel: 'personnel', options: 'mobilier-a-la-location' };

const cle = t => norm(titreTexte(String(t || ''))).replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
const ttc = (ht, tva) => Math.round(ht * (1 + tva / 100));
/* ce qu'on sait d'un nom : { section, unite, min } (à garder), { cote: raison } (déjà au catalogue, arrêté…) ou null (inconnu) */
function classer(nom, C = CLASSEMENT) {
  const v = C.produits[crypto.createHash('sha1').update(cle(nom)).digest('hex').slice(0, 12)];
  return v == null ? null : Array.isArray(v) ? { section: v[0], unite: v[1], min: v[2] } : { cote: C.raisons[v] };
}
/* Reprise unique (2026-12-28) : l'export d'origine a été déposé à la place du fichier trié. Les doublons et produits arrêtés sont mis de côté
   (rien n'est effacé, bouton « Remettre »), les autres prennent leur famille. Un produit corrigé à la main garde ses valeurs. */
async function reprise(store, C = CLASSEMENT) {
  if (await store.get('_migr/teamleaderClasse1')) return null;
  let cotes = 0, classes = 0;
  for (const { id, data: p } of await store.list(COLL)) {
    const c = classer(p.nom, C); if (!c) continue;
    if (c.cote) { if (p.modifieLe || p.fiche || p.cote) continue; await store.set(COLL + '/' + id, { ...p, cote: c.cote }); cotes++; }
    else if (!p.modifieLe) { await store.set(COLL + '/' + id, { ...p, ...c }); classes++; }
    else if (p.section === 'observation') { await store.set(COLL + '/' + id, { ...p, section: c.section }); classes++; }
  }
  const r = { at: new Date().toISOString(), cotes, classes };
  await store.set('_migr/teamleaderClasse1', r); return r;
}
/* « Stand mini pièces chaudes » : Teamleader avait deux produits du même nom, l'import n'en garde qu'un (le complément d'un cocktail).
   La version « à commander seul » est créée à côté, d'après la première : prix, conditions et achat changent, la caution n'y figure pas. */
async function standSeul(store) {
  if (await store.get('_migr/teamleaderStandSeul')) return null;
  const k = COLL + '/stand-mini-pieces-chaudes-a-volonte', p = await store.get(k); if (!p) return null;
  const at = new Date().toISOString(), seul = k + '-a-commander-seul';
  const fin = p.descriptif.split('\n'), i = fin.findIndex(l => /^- /.test(l) && /poulet pan/i.test(l)), j = fin.findIndex(l => /^ATTENTION/.test(l));
  const debut = ['LE STAND « SHOW » À VOLONTÉ', 'À commander seul, sans obligation de prendre une de nos formules traiteur Magnolia', 'LE PRINCIPE :', '3 pièces chaudes à sélectionner, à volonté, à chauffer pendant 1h pour vos invités quand vous le voudrez.', 'CONDITIONS :', '- Pour un minimum de 20 personnes', '- Durée du « show » : 1h', '- 1 four', 'LES PRODUITS :', 'Voici notre choix de produits parmi lesquels vous pourrez choisir 3 d\'entre eux, à consommer pendant 1h à volonté le jour J :'];
  if (i < 0) return null;
  const { modifieLe, modifiePar, fiche, cote, majLe, ...d } = p;
  if (!(await store.get(seul))) await store.set(seul, { ...d, nom: 'Stand « mini pièces chaudes » à volonté (à commander seul)', prixCents: 1859, coutCents: p.coutCents ? p.coutCents - 110 : null,
    descriptif: [...debut, ...fin.slice(i, j < 0 ? undefined : j)].join('\n').replace('- Mini Tacos', '- Mini pizzas'), createdAt: at });
  await store.set(k, { ...p, nom: 'Stand « mini pièces chaudes » à volonté (en complément d’un cocktail ou buffet)' });
  await store.set('_migr/teamleaderStandSeul', { at }); return { at };
}
const nomNet = t => String(t || '').replace(/^\*+\s*CADEAU\s*\*+\s*/i, 'Cadeau : ').replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim().slice(0, 200);

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç', rsquo: '’', lsquo: '‘', euro: '€', deg: '°', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»', oelig: 'œ' };
const entites = t => t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITES[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const TEL = /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/;
const EMAIL = /[\w.+-]+@[\w-]+\.\w+/;
/* « 6,50 € HT » → « 7,15 € TTC » : le devis du client est en TTC */
const prixTtc = (t, tva) => t.replace(/(\d+(?:[ \u202f]\d{3})*(?:[.,]\d{1,2})?)\s*(?:€|euros?)\s*\/?\s*(?:H\.?T\.?)(?![a-zà-ÿ])/gi, (m, n) => {
  const c = ttc(Math.round(parseFloat(n.replace(/[ \u202f]/g, '').replace(',', '.')) * 100), tva);
  return (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : String(c / 100)) + ' € TTC';
});
/* description Teamleader (HTML) → lignes de texte montrables au client : sans liens « cliquez ici », ni téléphone, ni e-mail */
function texteDescription(html, { nom = '', tva = 20 } = {}) {
  const brut = entites(String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n- ').replace(/<br\s*\/?>|<\/(p|li|ul|ol|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\u00ad/g, '').replace(/[\u00a0\u200b]/g, ' ');
  const out = []; let puce = false; /* « <li><p>…</p></li> » : la puce arrive seule sur sa ligne */
  for (let l of brut.split('\n')) {
    l = l.replace(/[^.!?\n]*\bcliqu[a-zé]*\s*ici\b[^.!?\n]*[.!?]*/gi, ' ').replace(/\s*\(?https?:\/\/\S+/g, '')
      .replace(/Magnolia\s+for\s?event/gi, 'Magnolia Traiteur').replace(/\s+/g, ' ').trim().replace(/^[-•]\s*/, '- ');
    if (/^[-•]$/.test(l)) { puce = true; continue; }
    if (l && puce) { puce = false; if (!l.startsWith('- ')) l = '- ' + l; }
    if (!l || /^[-•*]*$/.test(l) || TEL.test(l) || EMAIL.test(l)) continue;
    if (!out.length && cle(l) === cle(nom)) continue; /* le nom est déjà sur la ligne du devis */
    out.push(prixTtc(l, tva));
  }
  return out.join('\n').slice(0, 8000);
}

function nombre(v) {
  const t = String(v ?? '').replace(/[\s\u202f\u00a0€%]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
}
/* fichier → { produits, ecartes } ; rien n'est enregistré ici */
function lire(buf, nomFichier) {
  const T = lireTableau(buf, nomFichier), lignes = Array.isArray(T) ? T : T.lignes;
  const tetes = (lignes[0] || []).map(cle);
  const col = (...noms) => tetes.findIndex(t => noms.includes(t));
  const C = { nom: col('nom', 'produit', 'designation'), desc: col('description'), prix: col('prix', 'prix ht', 'prix de vente ht'), achat: col('prix d achat total', 'prix d achat', 'prix d achat ht', 'achat ht'), tva: col('tva'), section: col('section', 'famille'), unite: col('unite'), min: col('minimum') };
  if (C.nom < 0 || C.prix < 0 || C.tva < 0) throw new Error('Il manque une colonne : le fichier doit avoir au moins « Nom », « Prix » et « TVA » sur la première ligne.');
  const parNom = Object.fromEntries(SECTIONS.SECTIONS.map(([k, t]) => [cle(t), k]));
  const produits = [], ecartes = [], vus = new Set();
  lignes.slice(1).forEach((l, i) => {
    const v = c => c < 0 ? '' : String(l[c] ?? '').trim(), nom = nomNet(v(C.nom));
    if (!nom) return;
    const ligne = i + 2, prix = nombre(v(C.prix)), t0 = nombre(v(C.tva)), tva = t0 != null && t0 > 0 && t0 < 1 ? Math.round(t0 * 1000) / 10 : t0;
    if (prix == null || prix < 0) return ecartes.push({ ligne, nom, raison: 'prix illisible' });
    if (!TVAS.includes(tva)) return ecartes.push({ ligne, nom, raison: 'TVA illisible' });
    if (vus.has(cle(nom))) return ecartes.push({ ligne, nom, raison: 'en double dans le fichier' });
    vus.add(cle(nom));
    const achat = nombre(v(C.achat)), sec = cle(v(C.section));
    produits.push({ nom, descriptif: texteDescription(v(C.desc), { nom, tva }), prixCents: ttc(Math.round(prix * 100), tva), coutCents: achat > 0 ? ttc(Math.round(achat * 100), tva) : null, tva,
      section: CLES.has(sec) ? sec : parNom[sec] || SECTIONS.sectionDe({ designation: nom }), unite: v(C.unite).slice(0, 40) || 'unité', min: Math.max(1, Math.round(nombre(v(C.min)) || 1)) });
  });
  return { produits, ecartes, sansFamille: C.section < 0 };
}

function routes(A, { store, cat, journal, sameSite, json, wrap, audit, peut, upload }) {
  const s = (v, n) => String(v ?? '').slice(0, n).trim();
  const catalogueNoms = async () => {
    const c = await cat.get();
    return new Set([...(c.produits || []).filter(p => p.statut !== 'masque').flatMap(p => nomsDe(p).map(cle)), ...(c.lieux || []).filter(l => l.statut !== 'masque').map(l => cle(l.nom))]);
  };
  const tous = async () => (await store.list(COLL)).map(d => ({ ...d.data, id: d.id }));
  /* un produit passé au catalogue (fiche visible) quitte tout seul le dossier */
  A.get('/produits-tl', wrap(async (req, res) => {
    const noms = await catalogueNoms(), c = await cat.get();
    if (req.query.cote) return res.set('Cache-Control', 'no-store').json((await tous()).filter(p => p.cote).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(({ id, nom, cote, prixCents, unite }) => ({ id, nom, cote, prixCents, unite })));
    const L = (await tous()).filter(p => !p.cote && !noms.has(cle(p.nom)) && !(p.fiche && c.bySlug.get(p.fiche) && c.bySlug.get(p.fiche).statut !== 'masque'));
    res.set('Cache-Control', 'no-store').json(L.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(({ descriptif, ...p }) => ({ ...p, aDesc: !!descriptif })));
  }));
  A.get('/produits-tl/:id', wrap(async (req, res) => {
    const p = await store.get(COLL + '/' + s(req.params.id, 120));
    if (!p) return res.status(404).json({ error: 'Ce produit n’est plus dans le dossier Teamleader.' });
    res.set('Cache-Control', 'no-store').json({ ...p, id: req.params.id });
  }));
  A.post('/actions/produits-tl/importer', sameSite, peut('produits', 'prix'), upload.single('fichier'), wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    let r; try { r = lire(req.file.buffer, req.file.originalname); } catch (e) { return res.status(400).json({ error: e.message }); }
    const noms = await catalogueNoms(), parNom = new Map((await tous()).map(p => [cle(p.nom), p])), at = new Date().toISOString();
    const pris = new Set([...parNom.values()].map(p => p.id));
    let ajoutes = 0, maj = 0;
    for (const p of r.produits) {
      /* export brut de Teamleader (sans colonne Famille) : on applique le classement déjà fait */
      if (r.sansFamille) { const c = classer(p.nom); if (c?.cote && !parNom.has(cle(p.nom))) { r.ecartes.push({ nom: p.nom, raison: c.cote.toLowerCase() }); continue; } if (c && !c.cote) Object.assign(p, c); }
      const k = cle(p.nom), deja = parNom.get(k);
      if (noms.has(k)) { r.ecartes.push({ nom: p.nom, raison: 'déjà au catalogue' }); continue; }
      if (deja) { /* corrigé à la main dans le dossier : jamais écrasé par un nouvel import */
        if (!deja.modifieLe) { const { id, ...d } = deja; await store.set(COLL + '/' + id, { ...d, ...p, majLe: at }); maj++; }
        continue;
      }
      const base = slugify(p.nom).slice(0, 90) || 'produit'; let id = base;
      for (let n = 2; pris.has(id); n++) id = base + '-' + n;
      pris.add(id); await store.set(COLL + '/' + id, { ...p, createdAt: at }); ajoutes++;
    }
    audit(req.ctx, 'dossier Teamleader importé', COLL, `${ajoutes} ajouté(s), ${maj} mis à jour, ${r.ecartes.length} écarté(s)`);
    res.json({ ok: true, ajoutes, maj, ecartes: r.ecartes });
  }));
  A.post('/actions/produits-tl/:id/remettre', sameSite, json, peut('produits'), wrap(async (req, res) => {
    const k = COLL + '/' + s(req.params.id, 120), p = await store.get(k);
    if (!p) return res.status(404).json({ error: 'Ce produit n’est plus dans le dossier Teamleader.' });
    const { cote, ...d } = p; await store.set(k, { ...d, modifieLe: new Date().toISOString(), modifiePar: req.ctx.name || '' });
    audit(req.ctx, 'produit remis dans le dossier Teamleader', k, p.nom); res.json({ ok: true });
  }));
  A.put('/produits-tl/:id', sameSite, json, peut('produits', 'prix'), wrap(async (req, res) => {
    const k = COLL + '/' + s(req.params.id, 120), p = await store.get(k), b = req.body || {};
    if (!p) return res.status(404).json({ error: 'Ce produit n’est plus dans le dossier Teamleader.' });
    const cents = v => v == null || v === '' ? null : Math.max(0, Math.round(+v) || 0);
    const n = { ...p, nom: nomNet(b.nom) || p.nom, descriptif: s(b.descriptif, 8000), prixCents: cents(b.prixCents) ?? 0, coutCents: cents(b.coutCents), tva: TVAS.includes(+b.tva) ? +b.tva : p.tva,
      section: CLES.has(b.section) ? b.section : p.section, unite: s(b.unite, 40) || 'unité', min: Math.max(1, Math.round(+b.min) || 1), modifieLe: new Date().toISOString(), modifiePar: req.ctx.name || '' };
    await store.set(k, n); audit(req.ctx, 'produit Teamleader modifié', k, n.nom);
    res.json({ ok: true });
  }));
  A.delete('/produits-tl/:id', sameSite, peut('produits'), wrap(async (req, res) => {
    const k = COLL + '/' + s(req.params.id, 120), p = await store.get(k);
    if (p) { await store.delete(k); audit(req.ctx, 'produit retiré du dossier Teamleader', k, p.nom); }
    res.json({ ok: true });
  }));
  /* « Mettre au catalogue » : fiche créée MASQUÉE (nom, texte, prix) ; on ajoute les photos puis on la rend visible */
  A.post('/actions/produits-tl/:id/fiche', sameSite, json, peut('produits', 'prix'), wrap(async (req, res) => {
    const k = COLL + '/' + s(req.params.id, 120), p = await store.get(k);
    if (!p) return res.status(404).json({ error: 'Ce produit n’est plus dans le dossier Teamleader.' });
    if (p.section === 'lieu') return res.status(400).json({ error: 'Un lieu se crée dans le menu « Lieux ».' });
    if (p.fiche && await store.get('produits/' + p.fiche)) return res.json({ ok: true, slug: p.fiche });
    const base = slugify(p.nom).slice(0, 90) || 'produit'; let slug = base;
    const supprime = async x => !!(await store.get('_produitsSupprimes/' + x));
    for (let n = 2; await store.get('produits/' + slug) || await supprime(slug); n++) slug = base + '-' + n;
    const at = new Date().toISOString();
    const fiche = { id: slug, slug, titre: p.nom, rubrique: RUBRIQUE[p.section] || 'cocktails-buffets', statut: 'masque', photos: [], description: '', sousPhoto: p.descriptif ? p.descriptif.split('\n') : [],
      prixCents: p.prixCents, coutCents: p.coutCents, tva: p.tva, unite: p.unite, min: p.min, createdAt: at, updatedAt: at };
    await store.set('produits/' + slug, fiche); journal?.noter(req.ctx, slug, null, fiche, { type: 'creation', origine: 'dossier Teamleader' });
    await store.set(k, { ...p, fiche: slug }); cat.invalidate();
    audit(req.ctx, 'création', 'produits/' + slug, p.nom + ' (depuis le dossier Teamleader)');
    res.json({ ok: true, slug });
  }));
}

module.exports = { routes, reprise, standSeul, classer, lire, texteDescription, cle, COLL };
