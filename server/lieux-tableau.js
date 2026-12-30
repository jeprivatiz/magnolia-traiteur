'use strict';
/*
 * 📊 Tableau des lieux de réception (Jean-Luc, 2026-12-09) : « plutôt que d'ouvrir chaque fiche, une liste de lieux
 * comme un tableau Excel, prix d'achat, prix de vente… » puis « toutes les cases de la présentation du lieu
 * (superficie, nombre de personnes…) pour pouvoir faire des présentations en copier-coller ».
 * - POST /api/admin/lieux-tableau : { lignes: [{ id, champs }] } → seules les cases envoyées changent (le reste de la fiche, photos comprises, est gardé)
 * - POST /api/admin/lieux-tableau/xlsx : { ids } → classeur Excel des lieux affichés
 */
const { ecrireXlsx } = require('./tableur');

const TXT = { nom: 120, prixTexte: 80, type: 60, departement: 3, ville: 80, cp: 10, adresse: 200, autresNoms: 1000, description: 8000, sourcePhotos: 1000, acces: 500, proprietaire: 120, telProprietaire: 40, emailProprietaire: 160 };
const ENTIERS = ['capacite', 'capaciteAssis', 'capaciteDebout', 'surface'];
const LISTES = ['equipements', 'evenements'];

/* « 1 490,50 » / « 1490 € » → 149050 ; vide → null ; illisible → NaN */
function euros(v) {
  if (v == null || String(v).trim() === '') return null;
  const t = String(v).replace(/[\s  €]/g, '').replace(/HT|TTC/gi, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

/* nettoie les cases reçues : renvoie { champs } ou { erreur } */
function nettoyer(ch, nom) {
  const out = {};
  for (const [k, v] of Object.entries(ch || {})) {
    if (k in TXT) { out[k] = String(v ?? '').replace(/\r/g, '').trim().slice(0, TXT[k]); if (k === 'nom' && !out.nom) return { erreur: `${nom} : le nom ne peut pas être vide.` }; }
    else if (ENTIERS.includes(k)) {
      if (v == null || String(v).trim() === '') { out[k] = null; continue; }
      const n = Number(String(v).replace(/[\s  ]|m²|m2|pers\.?/gi, '').replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) return { erreur: `${nom} : « ${v} » n’est pas un nombre.` };
      out[k] = Math.round(n);
    } else if (LISTES.includes(k)) out[k] = (Array.isArray(v) ? v : String(v ?? '').split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, 80).map(x => x.slice(0, 200));
    else if (k === 'coutCents') { const c = euros(v); if (Number.isNaN(c)) return { erreur: `${nom} : le prix d’achat doit être un nombre, par exemple 1 200.` }; out.coutCents = c; }
    else if (k === 'statut') out.statut = v === 'masque' ? 'masque' : 'visible';
    else if (k === 'maison') out.maison = !!v && v !== '0' && v !== 'false';
  }
  return { champs: out };
}

/* texte de présentation prêt à copier-coller (bouton 📋 du tableau, aussi dans l'export Excel) */
function presentation(l) {
  const cap = [l.capaciteAssis && `${l.capaciteAssis} assis`, l.capaciteDebout && `${l.capaciteDebout} debout`].filter(Boolean).join(' · ');
  return [l.nom, [l.type, [l.adresse, [l.cp, l.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
    [+l.capacite ? `Jusqu’à ${l.capacite} personnes` : '', cap ? `(${cap})` : '', +l.surface ? `· ${l.surface} m²` : ''].filter(Boolean).join(' '),
    l.prixTexte ? `Tarif : ${l.prixTexte}` : '', '', String(l.description || '').trim(),
    (l.equipements || []).length ? '\nSur place : ' + l.equipements.join(', ') : '',
    (l.evenements || []).length ? 'Idéal pour : ' + l.evenements.join(', ') : ''].filter((x, i) => x || i === 4).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const DEPTS = { 75: 'Paris', 77: 'Seine-et-Marne', 78: 'Yvelines', 91: 'Essonne', 92: 'Hauts-de-Seine', 93: 'Seine-Saint-Denis', 94: 'Val-de-Marne', 95: 'Val-d’Oise' };
function lignesXlsx(L, prixLieuCents) {
  const e = c => (c == null ? '' : Math.round(c) / 100);
  return [['Nom', 'Visible', 'Prix d’achat HT', 'Prix affiché (vente)', 'Prix sur le devis HT', 'Capacité max', 'Assis', 'Debout', 'Surface m²', 'Type de lieu', 'Département', 'Ville', 'Code postal', 'Adresse', 'Autres noms', 'Événements', 'Équipements', 'Description', 'Présentation (copier-coller)'],
    ...L.map(l => [l.nom || '', l.statut === 'masque' ? 'Masqué' : 'Visible', e(l.coutCents), l.prixTexte || '', e(prixLieuCents(l)), l.capacite || '', l.capaciteAssis || '', l.capaciteDebout || '', l.surface || '', l.type || '',
      l.departement ? `${l.departement} ${DEPTS[l.departement] || ''}`.trim() : '', l.ville || '', l.cp || '', l.adresse || '', String(l.autresNoms || '').replace(/\n+/g, ', '), (l.evenements || []).join(', '), (l.equipements || []).join(', '), l.description || '', presentation(l)])];
}

function routes(A, { store, cat, wrap, sameSite, json, audit, prixLieuCents }) {
  A.post('/lieux-tableau', sameSite, json, wrap(async (req, res) => {
    const L = Array.isArray(req.body?.lignes) ? req.body.lignes.slice(0, 500) : [];
    /* droits (2026-12-12, Barbara y passe aussi) : « Gérer les produits » (catalogue et lieux), et « Modifier les prix » pour les tarifs */
    const dr = req.ctx?.droits || {};
    if (!dr.produits) return res.status(403).json({ error: 'Vous n’avez pas le droit « Gérer les produits ». Demandez-le à un administrateur (Équipe & activité).' });
    if (!dr.prix && L.some(x => x?.champs && ('coutCents' in x.champs || 'prixTexte' in x.champs))) return res.status(403).json({ error: 'Vous n’avez pas le droit « Modifier les prix ». Demandez-le à un administrateur (Équipe & activité).' });
    const prets = [];
    for (const x of L) {
      const id = String(x?.id || ''); if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) continue;
      const avant = await store.get('lieux/' + id); if (!avant) return res.status(404).json({ error: `Lieu introuvable (${id}). Rechargez la page.` });
      const r = nettoyer(x.champs, avant.nom || id); if (r.erreur) return res.status(400).json({ error: r.erreur });
      prets.push({ id, avant, champs: r.champs });
    }
    const maj = [];
    for (const { id, avant, champs } of prets) {
      if (!Object.keys(champs).length) continue;
      const data = { ...avant, ...champs, updatedAt: new Date().toISOString() };
      for (const k of ['coutCents', ...ENTIERS]) if (data[k] == null) delete data[k];
      await store.set('lieux/' + id, data);
      audit(req.ctx, 'modification', 'lieux/' + id, data.nom + ' (tableau : ' + Object.keys(champs).join(', ') + ')');
      maj.push({ ...data, id, prixDevisCents: prixLieuCents(data) });
    }
    if (maj.length) cat.invalidate();
    res.json({ ok: true, n: maj.length, lieux: maj });
  }));
  A.post('/lieux-tableau/xlsx', sameSite, json, wrap(async (req, res) => {
    const tous = (await store.list('lieux')).map(x => ({ ...x.data, id: x.id }));
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 2000) : [], pos = new Map(ids.map((id, i) => [id, i]));
    const L = ids.length ? tous.filter(l => pos.has(l.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id)) : tous;
    res.set('Cache-Control', 'no-store').set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', 'attachment; filename="lieux-de-reception.xlsx"')
      .send(ecrireXlsx([{ nom: 'Lieux', largeurs: [32, 9, 13, 24, 13, 10, 8, 8, 9, 18, 16, 18, 9, 30, 30, 36, 36, 60, 60], lignes: lignesXlsx(L, prixLieuCents) }]));
  }));
}

module.exports = { routes, nettoyer, presentation, euros, lignesXlsx };
