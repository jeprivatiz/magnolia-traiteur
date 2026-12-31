'use strict';
/*
 * Pièces jointes d'une opportunité (Jean-Luc, 2026-12-31 : « pouvoir ajouter des pièces jointes dans les opportunités ») :
 * plan de la salle, menu souhaité, photos, bon de commande du client, tableau des invités…
 *  - une pièce = une fiche `piecesOpp/<id>` (demandeId, nom, type, taille, qui, quand) + le document dans var/prive/opportunites ;
 *  - opportunités regroupées (server/opps-jointes.js) : l'opportunité gardée montre aussi les pièces de celles qu'elle a reçues,
 *    et chacune retrouve les siennes si on les sépare ;
 *  - supprimer = corbeille (Équipe & activité › Supprimés) ; le document n'est détruit qu'à l'effacement définitif.
 * INTERNE : jamais montré ni envoyé au client. Les factures des fournisseurs vont dans « Dépenses » (server/depenses.js).
 */
const fs = require('fs'), path = require('path');
const { formatDe, nomOrigine } = require('./depenses');

const COL = 'piecesOpp', MAX_OCTETS = 25 * 1024 * 1024, MAX_PIECES = 100;
/* documents de travail acceptés d'après leur extension ; tout le reste (programmes, pages web…) est refusé */
const EXT = new Set('pdf jpg jpeg png webp gif heic heif doc docx odt rtf pages xls xlsx ods csv numbers ppt pptx odp key txt eml msg ics vcf mp3 m4a wav mp4 mov m4v zip'.split(' '));
const idOk = v => /^[A-Za-z0-9_-]{1,120}$/.test(String(v || ''));
const extDe = nom => (/\.([a-z0-9]{1,8})$/i.exec(nom) || [])[1]?.toLowerCase() || '';

/* PDF et photos : reconnus d'après le contenu, affichés dans le navigateur ; les autres sont toujours téléchargés */
function typer(nom, buf) {
  const t = formatDe(buf), e = extDe(nom);
  if (t) return { ext: t[0], type: t[1], nom: e ? nom : `${nom}.${t[0]}` };
  if (!EXT.has(e)) return null;
  if (e === 'pdf' || /^(jpe?g|png|webp|hei[cf])$/.test(e)) return null; /* le nom annonce un PDF ou une photo, pas le contenu */
  return { ext: e, type: 'application/octet-stream', nom };
}

function routes(A, { store, sameSite, wrap, audit, visibles, multer, rid, disque, priveDir }) {
  const dir = path.join(priveDir, 'opportunites');
  fs.mkdirSync(dir, { recursive: true });
  const vue = ({ fichier, ...p }) => p;
  const introuvable = (res, m = 'Opportunité introuvable.') => res.status(404).json({ error: m });
  /* l'opportunité et celles qui y ont été regroupées */
  const famille = d => new Set([d.id, ...(d.jointes || []).map(j => j.id)]);
  async function opportunite(req) {
    const id = req.params.demande, d = idOk(id) && await store.get('demandes/' + id);
    if (!d || d.type === 'contact') return null;
    const v = await visibles(req);
    return !v || v.demandes.has(id) ? { ...d, id } : null;
  }
  const pieces = async () => (await store.list(COL)).map(x => x.data).filter(Boolean);
  const piece = async (req, o) => { const p = o && idOk(req.params.id) && await store.get(COL + '/' + req.params.id); return p && famille(o).has(p.demandeId) ? p : null; };

  /* nombre de pièces par opportunité, pour le bouton des cartes */
  A.get('/actions/pieces/resume', wrap(async (req, res) => {
    const v = await visibles(req), n = {}, out = {};
    for (const p of await pieces()) n[p.demandeId] = (n[p.demandeId] || 0) + 1;
    if (Object.keys(n).length) for (const { id, data: d } of await store.list('demandes')) {
      if (!d || (v && !v.demandes.has(d.id || id))) continue;
      const t = [...famille({ ...d, id: d.id || id })].reduce((s, x) => s + (n[x] || 0), 0);
      if (t) out[d.id || id] = t;
    }
    res.set('Cache-Control', 'no-store').json(out);
  }));
  A.get('/actions/pieces/:demande', wrap(async (req, res) => {
    const o = await opportunite(req); if (!o) return introuvable(res);
    const f = famille(o), L = (await pieces()).filter(p => f.has(p.demandeId)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    res.set('Cache-Control', 'no-store').json({ pieces: L.map(vue) });
  }));

  /* un document par envoi : l'écran les envoie l'un après l'autre, un refus n'arrête pas les autres */
  const envoi = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_OCTETS, files: 1 } });
  const recevoir = (req, res, next) => envoi.single('fichier')(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Document trop lourd (25 Mo maximum).' : 'Envoi impossible.' }) : next());
  A.post('/actions/pieces/:demande', sameSite, recevoir, wrap(async (req, res) => {
    const o = await opportunite(req); if (!o) return introuvable(res);
    if (!req.file?.size) return res.status(400).json({ error: 'Document vide ou absent.' });
    const t = typer(nomOrigine(req.file.originalname), req.file.buffer);
    if (!t) return res.status(400).json({ error: 'Type de document non accepté (PDF, photo, Word, Excel, PowerPoint, texte, e-mail, vidéo, son ou ZIP).' });
    if ((await pieces()).filter(p => p.demandeId === o.id).length >= MAX_PIECES) return res.status(400).json({ error: `${MAX_PIECES} pièces jointes maximum par opportunité.` });
    try { disque(req.file.size); } catch (e) { if (e.saisie) return res.status(e.status || 400).json({ error: e.message }); throw e; }
    const id = 'pj_' + rid(9), fichier = `${id}.${t.ext}`, abs = path.join(dir, fichier);
    const p = { id, demandeId: o.id, ref: o.ref || '', client: o.contact?.nom || '', nom: t.nom, type: t.type, octets: req.file.size, fichier, par: req.ctx.name || req.ctx.email || '', at: new Date().toISOString() };
    try { await fs.promises.writeFile(abs, req.file.buffer); await store.set(COL + '/' + id, p); }
    catch (e) { fs.rmSync(abs, { force: true }); throw e; }
    audit(req.ctx, 'pièce jointe ajoutée', 'demandes/' + o.id, [p.nom, p.client].filter(Boolean).join(' · '));
    res.json({ ok: true, piece: vue(p) });
  }));

  A.get('/actions/pieces/:demande/:id', wrap(async (req, res) => {
    const p = await piece(req, await opportunite(req)), abs = p && path.join(dir, p.fichier);
    if (!p || !fs.existsSync(abs)) return res.status(404).send('Document introuvable.');
    const voir = /^(application\/pdf|image\/(jpeg|png|webp))$/.test(p.type) && req.query.dl !== '1';
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'Content-Type': p.type, 'Content-Length': fs.statSync(abs).size,
      'Content-Disposition': `${voir ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(p.nom)}` });
    fs.createReadStream(abs).on('error', () => res.destroy()).pipe(res);
  }));
  A.delete('/actions/pieces/:demande/:id', sameSite, wrap(async (req, res) => {
    const p = await piece(req, await opportunite(req)); if (!p) return introuvable(res, 'Document introuvable.');
    await store.set(`_corbeille/${COL}-${p.id}-${Date.now()}`, { path: COL + '/' + p.id, data: p, par: req.ctx.name || '', at: new Date().toISOString() });
    await store.delete(COL + '/' + p.id);
    audit(req.ctx, 'pièce jointe supprimée (corbeille)', 'demandes/' + p.demandeId, [p.nom, p.client].filter(Boolean).join(' · '));
    res.json({ ok: true });
  }));

  /* effacement définitif depuis la corbeille : le document disparaît du serveur aussi */
  const detruire = p => { if (/^pj_[\w-]+\.[a-z0-9]+$/.test(p?.fichier || '')) fs.rmSync(path.join(dir, p.fichier), { force: true }); };
  return { detruire };
}

module.exports = { routes, typer, COL };
