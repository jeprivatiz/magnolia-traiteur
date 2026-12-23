'use strict';
/*
 * Dépenses rattachées à une opportunité (Jean-Luc, 2026-12-23, demande de Stéphanie : « rajouter les PDF des dépenses faites pour
 * cette opportunité : factures des lieux, des traiteurs, du staff, des gâteaux… et un suivi de ce qu'on a réglé, acompte, solde ») :
 *  - une dépense = une facture fournisseur (collection `depenses`) : type, fournisseur, montant TTC et HT, échéance, documents joints ;
 *  - ce que Magnolia a payé est noté dépense par dépense (`reglements`) : acomptes puis solde ; rien n'est payé ici ;
 *  - bilan de l'opportunité : vente HT des devis signés − dépenses HT saisies = marge réelle, à côté de la marge prévue au devis ;
 *  - écran CRM › Dépenses : toutes les factures fournisseurs, ce qui reste à régler, ce qui est en retard.
 * INTERNE : jamais montré au client. Les documents sont dans le dossier privé (var/prive/depenses), jamais dans /media.
 */
const fs = require('fs'), path = require('path');
const { totaux } = require('./devis');
const { norm } = require('./util');

const TYPES = [['lieu', 'Lieu'], ['traiteur', 'Traiteur'], ['staff', 'Staff / personnel'], ['gateau', 'Gâteaux & desserts'], ['boissons', 'Boissons'], ['materiel', 'Matériel & location'], ['animation', 'Musique & animations'], ['transport', 'Livraison & transport'], ['autre', 'Autre']];
const TYPE = Object.fromEntries(TYPES);
const TAUX = [20, 10, 5.5, 0];
const MOYENS = ['Virement', 'Carte bancaire', 'Prélèvement', 'Chèque', 'Espèces', 'Autre'];
const ETATS = { retard: 'En retard', a_regler: 'À régler', acompte: 'Acompte versé', regle: 'Réglé' };
const MAX_FICHIERS = 10, MAX_OCTETS = 20 * 1024 * 1024;

const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const jour = v => (/^\d{4}-\d\d-\d\d$/.test(String(v || '')) && !isNaN(Date.parse(v)) ? String(v) : '');
const jourParis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const euros = c => (Math.round(c || 0) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const refuse = m => Object.assign(new Error(m), { saisie: true });

/* où en est le paiement d'une dépense ; le règlement qui termine s'appelle « Solde » */
function etat(d, today = jourParis()) {
  const l = [...(d.reglements || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.at).localeCompare(String(b.at)));
  let cumul = 0;
  const reglements = l.map((r, i) => {
    cumul += r.montantCents;
    const fin = cumul >= d.ttcCents;
    return { ...r, libelle: fin ? (l.length === 1 ? 'Règlement complet' : 'Solde') : l.length === 1 ? 'Acompte' : `Acompte ${i + 1}` };
  });
  const resteCents = Math.max(0, d.ttcCents - cumul);
  return { reglements, regleCents: cumul, resteCents, etat: !resteCents ? 'regle' : d.echeance && d.echeance < today ? 'retard' : cumul ? 'acompte' : 'a_regler' };
}

/* vente d'une opportunité : devis signés additionnés (lieu seul + traiteur seul = 2 devis) ; sinon le dernier devis, « prévu » */
function vente(demande, devis) {
  const signes = devis.filter(v => v.statut === 'accepte');
  /* annulée : ses devis sont « refusés » ; il ne reste que l'argent gardé */
  const base = signes.length ? signes : demande?.annulee ? devis.filter(v => v.annulation?.ancien === 'accepte')
    : [...devis].sort((a, b) => (b.statut === 'envoye') - (a.statut === 'envoye') || String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 1);
  const v = { venteTtcCents: 0, venteHtCents: 0, achatPrevuHtCents: 0, sansAchat: 0, signe: signes.length > 0, numeros: base.map(x => x.numero).filter(Boolean) };
  for (const x of base) { const t = totaux(x); v.venteTtcCents += t.ttcCents; v.venteHtCents += t.htCents; v.achatPrevuHtCents += t.marge.achatHtCents; v.sansAchat += t.marge.manquants.length; }
  if (demande?.annulee) {
    const garde = demande.annulee.gardeCents || 0;
    v.venteHtCents = v.venteTtcCents ? Math.round(garde * v.venteHtCents / v.venteTtcCents) : garde;
    v.venteTtcCents = garde; v.annulee = true;
  }
  return v;
}
function bilan(demande, devis, depenses) {
  const v = vente(demande, devis), b = { n: depenses.length, ttcCents: 0, htCents: 0, regleCents: 0, resteCents: 0, parType: [] }, par = {};
  for (const d of depenses) {
    const e = etat(d), t = (par[d.type] ||= { type: d.type, nom: TYPE[d.type] || TYPE.autre, n: 0, ttcCents: 0, regleCents: 0, resteCents: 0 });
    b.ttcCents += d.ttcCents; b.htCents += d.htCents; b.regleCents += e.regleCents; b.resteCents += e.resteCents;
    t.n++; t.ttcCents += d.ttcCents; t.regleCents += e.regleCents; t.resteCents += e.resteCents;
  }
  b.parType = TYPES.map(([k]) => par[k]).filter(Boolean);
  const margeHtCents = v.venteHtCents - b.htCents;
  return { ...v, ...b, margeHtCents, margePct: v.venteHtCents ? Math.round(1000 * margeHtCents / v.venteHtCents) / 10 : null };
}

/* champs saisis → dépense propre ; HT = TTC ÷ TVA, ou HT recopié de la facture quand il y a plusieurs taux */
function propre(b, avant = {}) {
  const type = TYPE[b.type] ? b.type : avant.type, fournisseur = s(b.fournisseur ?? avant.fournisseur, 120), ttcCents = Math.round(Number(b.ttcCents ?? avant.ttcCents));
  if (!type) throw refuse('Choisissez le type de dépense.');
  if (!fournisseur) throw refuse('Indiquez le fournisseur.');
  if (!(ttcCents > 0) || ttcCents > 1e9) throw refuse('Indiquez le montant TTC de la facture.');
  let tva = b.tva ?? avant.tva ?? 20, htCents;
  if (tva === 'mixte') {
    htCents = Math.round(Number(b.htCents ?? avant.htCents));
    if (!(htCents > 0) || htCents > ttcCents) throw refuse('Recopiez le montant HT de la facture (il ne peut pas dépasser le TTC).');
  } else {
    tva = Number(tva); if (!TAUX.includes(tva)) throw refuse('Taux de TVA inconnu.');
    htCents = Math.round(ttcCents / (1 + tva / 100));
  }
  return { type, fournisseur, ttcCents, tva, htCents, objet: s(b.objet ?? avant.objet, 200), numero: s(b.numero ?? avant.numero, 60), date: jour(b.date ?? avant.date), echeance: jour(b.echeance ?? avant.echeance), note: s(b.note ?? avant.note, 500) };
}
function reglement(b, d, par, rid) {
  const montantCents = Math.round(Number(b.montantCents)), { resteCents } = etat(d);
  if (!(montantCents > 0)) throw refuse('Indiquez le montant payé au fournisseur.');
  if (montantCents > resteCents) throw refuse(resteCents ? `Il ne reste que ${euros(resteCents)} à régler sur cette facture.` : 'Cette facture est déjà entièrement réglée.');
  return { id: 'r_' + rid(6), montantCents, date: jour(b.date) || jourParis(), moyen: MOYENS.includes(b.moyen) ? b.moyen : 'Virement', note: s(b.note, 200), par, at: new Date().toISOString() };
}

/* format reconnu d'après le contenu, jamais d'après le nom : seuls PDF et photos sont gardés */
function formatDe(buf) {
  if (buf.subarray(0, 1024).includes('%PDF-')) return ['pdf', 'application/pdf'];
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ['jpg', 'image/jpeg'];
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return ['png', 'image/png'];
  const a = buf.toString('latin1', 0, 12);
  if (a.startsWith('RIFF') && a.endsWith('WEBP')) return ['webp', 'image/webp'];
  if (/^ftyp(heic|heix|hevc|mif1|msf1)$/.test(a.slice(4))) return ['heic', 'image/heic'];
  return null;
}
/* multer lit les noms en latin1 : « reçu été.pdf » est remis en UTF-8 */
const nomOrigine = n => { const u = Buffer.from(String(n || ''), 'latin1').toString('utf8'); return s((u.includes('\ufffd') ? String(n) : u).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 140) || 'document'; };

function routes(A, { store, sameSite, json, wrap, audit, peut, visibles, priveDir, multer, rid, disque }) {
  const dir = path.join(priveDir, 'depenses');
  fs.mkdirSync(dir, { recursive: true });
  const tous = async coll => (await store.list(coll)).map(x => x.data && { ...x.data, id: x.data.id || x.id }).filter(Boolean);
  const idOk = v => /^[A-Za-z0-9_-]{1,120}$/.test(v);
  const voit = async (req, id) => { const v = await visibles(req); return !v || v.demandes.has(id); };
  const vue = d => ({ ...d, ...etat(d), typeNom: TYPE[d.type] || TYPE.autre, fichiers: (d.fichiers || []).map(({ fichier, ...f }) => f) });
  const qui = req => req.ctx.name || req.ctx.email || '';
  const parDate = (a, b) => String(b.date || b.createdAt).localeCompare(String(a.date || a.createdAt)) || String(b.createdAt).localeCompare(String(a.createdAt));

  const envoi = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_OCTETS, files: MAX_FICHIERS } });
  const recevoir = (req, res, next) => envoi.array('fichiers', MAX_FICHIERS)(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (20 Mo maximum).' : /LIMIT/.test(err.code || '') ? `${MAX_FICHIERS} fichiers maximum à la fois.` : 'Envoi impossible.' }) : next());
  /* les champs voyagent en JSON dans `donnees`, à côté des fichiers */
  const donnees = req => { let b; try { b = JSON.parse(req.body?.donnees || '{}'); } catch { /* */ } if (!b || typeof b !== 'object' || Array.isArray(b)) throw refuse('Saisie illisible.'); return b; };
  const controler = files => (files || []).map(f => { const t = formatDe(f.buffer); if (!t) throw refuse(`« ${nomOrigine(f.originalname)} » n’est ni un PDF ni une photo.`); return { f, t }; });
  function ranger(lus, par) {
    if (!lus.length) return [];
    disque(lus.reduce((t, x) => t + x.f.size, 0));
    const ecrits = [];
    try {
      return lus.map(({ f, t }) => {
        const id = 'f_' + rid(9), fichier = `${id}.${t[0]}`; ecrits.push(fichier);
        fs.writeFileSync(path.join(dir, fichier), f.buffer);
        return { id, nom: f.nom || nomOrigine(f.originalname), fichier, type: t[1], octets: f.size, par, at: new Date().toISOString() };
      });
    } catch (e) { for (const x of ecrits) { try { fs.unlinkSync(path.join(dir, x)); } catch { /* */ } } throw e; }
  }
  /* erreurs de saisie → message clair ; le reste suit le traitement habituel */
  const route = fn => wrap(async (req, res, next) => { try { await fn(req, res, next); } catch (e) { if (e.saisie) return res.status(e.status || 400).json({ error: e.message }); throw e; } });
  async function opportunite(req, id) {
    const d = idOk(id) && await store.get('demandes/' + id);
    if (!d || d.type === 'contact' || !(await voit(req, id))) throw Object.assign(refuse('Opportunité introuvable.'), { status: 404 });
    return { ...d, id };
  }
  async function lire(req) {
    const d = idOk(req.params.id) && await store.get('depenses/' + req.params.id);
    if (!d || !(await voit(req, d.demandeId))) throw Object.assign(refuse('Dépense introuvable.'), { status: 404 });
    return d;
  }
  const libelle = d => `${TYPE[d.type]} · ${d.fournisseur} · ${euros(d.ttcCents)}`;
  const ecrire = async (d, req, quoi, detail) => { await store.set('depenses/' + d.id, { ...d, updatedAt: new Date().toISOString() }); audit(req.ctx, quoi, 'depenses/' + d.id, detail || libelle(d)); return vue(d); };

  A.get('/actions/depenses/opportunite/:demande', route(async (req, res) => {
    const o = await opportunite(req, req.params.demande);
    const [dep, dv, lieux] = await Promise.all([tous('depenses'), tous('devis'), tous('lieux')]);
    const L = dep.filter(d => d.demandeId === o.id).sort(parDate), noms = new Map();
    for (const n of [...dep.map(d => d.fournisseur), ...lieux.map(l => l.nom || l.titre)]) { const k = norm(n || ''); if (k && !noms.has(k)) noms.set(k, n); }
    res.set('Cache-Control', 'no-store').json({ depenses: L.map(vue), bilan: bilan(o, dv.filter(v => v.demandeId === o.id), L), types: TYPES, moyens: MOYENS, fournisseurs: [...noms.values()].sort((a, b) => a.localeCompare(b, 'fr')) });
  }));
  /* petit résumé pour les cartes d'Opportunités en cours */
  A.get('/actions/depenses/resume', route(async (req, res) => {
    const vis = await visibles(req), out = {};
    for (const d of await tous('depenses')) {
      if (vis && !vis.demandes.has(d.demandeId)) continue;
      const e = etat(d), x = (out[d.demandeId] ||= { n: 0, ttcCents: 0, resteCents: 0, retard: 0 });
      x.n++; x.ttcCents += d.ttcCents; x.resteCents += e.resteCents; if (e.etat === 'retard') x.retard++;
    }
    res.set('Cache-Control', 'no-store').json(out);
  }));
  /* écran CRM › Dépenses : toutes les factures fournisseurs et le bilan de chaque opportunité qui en a */
  A.get('/actions/depenses', peut('factures'), route(async (req, res) => {
    const vis = await visibles(req), [dep, dem, dv] = await Promise.all([tous('depenses'), tous('demandes'), tous('devis')]);
    const L = dep.filter(d => !vis || vis.demandes.has(d.demandeId)).sort(parDate), byId = new Map(dem.map(d => [d.id, d])), par = new Map(), dvPar = new Map();
    for (const d of L) par.set(d.demandeId, [...(par.get(d.demandeId) || []), d]);
    for (const v of dv) if (par.has(v.demandeId)) dvPar.set(v.demandeId, [...(dvPar.get(v.demandeId) || []), v]);
    const opps = [...par].map(([id, l]) => { const o = byId.get(id); return { id, ref: o?.ref || '', client: o?.contact?.nom || 'Opportunité effacée', societe: o?.contact?.societe || '', evenement: o?.evenement?.type || '', date: o?.evenement?.date || '', existe: !!o, ...bilan(o, dvPar.get(id) || [], l) }; });
    res.set('Cache-Control', 'no-store').json({ depenses: L.map(vue), opportunites: opps, types: TYPES, etats: ETATS, moyens: MOYENS });
  }));

  A.post('/actions/depenses/opportunite/:demande', sameSite, recevoir, route(async (req, res) => {
    const o = await opportunite(req, req.params.demande), b = donnees(req), par = qui(req), at = new Date().toISOString();
    const d = { id: 'dep_' + rid(9), demandeId: o.id, ref: o.ref || '', ...propre(b), reglements: [], fichiers: [], par, createdAt: at };
    if (b.reglement) {
      if (!req.ctx.droits?.factures) return res.status(403).json({ error: 'Noter un paiement demande le droit « Factures et règlements ».' });
      d.reglements = [reglement(b.reglement, d, par, rid)];
    }
    d.fichiers = ranger(controler(req.files), par);
    res.json({ ok: true, depense: await ecrire(d, req, 'dépense ajoutée') });
  }));
  A.post('/actions/depenses/:id/modifier', sameSite, recevoir, route(async (req, res) => {
    const d = await lire(req), n = { ...d, ...propre(donnees(req), d) }, { regleCents } = etat(d);
    if (n.ttcCents < regleCents) throw refuse(`${euros(regleCents)} sont déjà notés comme payés : le montant de la facture ne peut pas être plus petit.`);
    n.fichiers = [...(d.fichiers || []), ...ranger(controler(req.files), qui(req))];
    res.json({ ok: true, depense: await ecrire(n, req, 'dépense modifiée') });
  }));
  A.post('/actions/depenses/:id/reglement', sameSite, json, peut('factures'), route(async (req, res) => {
    const d = await lire(req), r = reglement(req.body || {}, d, qui(req), rid);
    res.json({ ok: true, depense: await ecrire({ ...d, reglements: [...(d.reglements || []), r] }, req, 'dépense : règlement noté', `${libelle(d)} · payé ${euros(r.montantCents)} (${r.moyen})`) });
  }));
  A.post('/actions/depenses/:id/reglement-retirer', sameSite, json, peut('factures'), route(async (req, res) => {
    const d = await lire(req), r = (d.reglements || []).find(x => x.id === req.body?.reglement);
    if (!r) throw refuse('Règlement introuvable.');
    res.json({ ok: true, depense: await ecrire({ ...d, reglements: d.reglements.filter(x => x !== r) }, req, 'dépense : règlement retiré', `${libelle(d)} · ${euros(r.montantCents)} du ${r.date}`) });
  }));
  A.get('/actions/depenses/:id/fichier/:fichier', route(async (req, res) => {
    const d = await lire(req), f = (d.fichiers || []).find(x => x.id === req.params.fichier), abs = f && path.join(dir, f.fichier);
    if (!f || !fs.existsSync(abs)) return res.status(404).send('Document introuvable.');
    const voir = f.type !== 'image/heic' && req.query.dl !== '1';
    res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').set('X-Robots-Tag', 'noindex').type(f.type);
    res.set('Content-Disposition', `${voir ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
    fs.createReadStream(abs).pipe(res);
  }));
  /* retiré de la dépense ; le fichier reste sur le serveur sous un autre nom, en cas d'erreur */
  A.post('/actions/depenses/:id/fichier-retirer', sameSite, json, peut('factures'), route(async (req, res) => {
    const d = await lire(req), f = (d.fichiers || []).find(x => x.id === req.body?.fichier);
    if (!f) throw refuse('Document introuvable.');
    const v = await ecrire({ ...d, fichiers: d.fichiers.filter(x => x !== f) }, req, 'dépense : document retiré', `${libelle(d)} · ${f.nom}`);
    try { fs.renameSync(path.join(dir, f.fichier), path.join(dir, 'retire-' + f.fichier)); } catch { /* déjà absent */ }
    res.json({ ok: true, depense: v });
  }));
  /* corbeille (Équipe & activité › Supprimés) : la dépense et ses documents peuvent revenir */
  async function corbeille(d, req) {
    await store.set('_corbeille/depenses-' + d.id + '-' + Date.now(), { path: 'depenses/' + d.id, data: d, par: qui(req), at: new Date().toISOString() });
    await store.delete('depenses/' + d.id);
    audit(req.ctx, 'suppression (corbeille)', 'depenses/' + d.id, libelle(d));
  }
  A.delete('/actions/depenses/:id', sameSite, peut('factures'), route(async (req, res) => { await corbeille(await lire(req), req); res.json({ ok: true }); }));
  /* facture reçue par e-mail (server/factures-recues.js) ; `auto` = ajoutée toute seule, et pourquoi */
  async function ajouter({ demandeId, ref = '', champs, fichier, par, auto }) {
    const d = { id: 'dep_' + rid(9), demandeId, ref, ...propre(champs), reglements: [], fichiers: [], par, createdAt: new Date().toISOString(), ...(auto ? { auto } : {}) };
    if (fichier) d.fichiers = ranger([{ f: { nom: s(fichier.nom, 140) || 'facture', buffer: fichier.buf, size: fichier.buf.length }, t: formatDe(fichier.buf) }], par);
    await store.set('depenses/' + d.id, { ...d, updatedAt: d.createdAt });
    return vue(d);
  }
  return { ajouter, corbeille };
}

module.exports = { routes, etat, vente, bilan, propre, formatDe, nomOrigine, TYPES, ETATS, MOYENS };
