'use strict';
/*
 * Déroulés clients des lieux (Jean-Luc, 2026-12-12) : « quand on loue un lieu, on envoie à nos clients un déroulé :
 * heure d'arrivée, ce qu'il faut faire, ne pas faire, le bruit, le nettoyage, les poubelles… et un chèque de caution ».
 * Une cinquantaine de modèles existaient dans Teamleader (modèles « ** .DEROULE PENICHE DE BERCY », « DEROULÉ STANDARD
 * AUTRE QUE PENICHE »…).
 * - Modèles : deroules/<id> { titre, lieux: [slug], standard, texte, cautionCents, heureArrivee, heureFin } ; rattachés
 *   aux fiches lieu par leur nom ou leurs « Autres noms » ; un modèle « standard » sert quand le lieu n'a pas le sien.
 * - L'IA remet un modèle au même format (rubriques fixes, RUBRIQUES), sans rien inventer.
 * - Envoi depuis le devis : deroulesEnvois/<id>, texte figé et rempli ({{client}}, {{date}}…), e-mail + SMS avec lien
 *   /deroule/<token> ; le client lit, coche « J'ai lu et j'accepte » et signe ; rappel automatique s'il ne l'a pas fait.
 * Le dépôt est public : aucun déroulé réel ici (ils sont importés dans le back-office).
 */
const { rid, esc, euros, norm, nomPropre } = require('./util');
const { coordMagnolia } = require('./compte-client');
const PRESTA = require('./prestation-deroule'); /* « Ce que comprend la prestation » : traiteur, matériel, boissons… (2026-12-30) */

const RUBRIQUES = ['Votre arrivée et les horaires', 'Accès au lieu', 'Ce qui est fourni', 'Ce que vous pouvez faire', 'Ce qui est interdit', 'Bruit et voisinage', 'Nettoyage et poubelles', 'Fin de soirée et départ', 'Caution', 'Contacts le jour J'];
const CHAMPS = [
  ['client', 'Prénom et nom du client'], ['prenom', 'Prénom du client'], ['portable', 'Portable du client'], ['telephone', 'Autre téléphone du client'], ['date', 'Date de l’événement'], ['nature_evenement', 'Nature de l’événement'], ['heure_arrivee', 'Heure d’arrivée'], ['heure_fin', 'Heure de fin / de départ'],
  ['lieu', 'Nom du lieu'], ['adresse', 'Adresse (rue)'], ['code_postal', 'Code postal'], ['ville', 'Ville'], ['adresse_complete', 'Adresse complète (rue, code postal, ville)'], ['adresse_maps', 'Adresse + bouton Google Maps'], ['parkings', 'Bouton parkings à proximité'], ['invites', 'Nombre d’invités'], ['caution', 'Montant de la caution'],
  ['regisseur', 'Régisseur de la prestation'], ['telephone_regisseur', 'Téléphone du régisseur'], ['commercial', 'Votre commercial'], ['telephone_commercial', 'Téléphone du commercial'],
  ['proprietaire', 'Propriétaire du lieu'], ['telephone_proprietaire', 'Téléphone du propriétaire'],
];
const STATUTS = { envoye: 'Envoyé, pas encore accepté', vu: 'Ouvert par le client', accepte: 'Accepté et signé', annule: 'Annulé' };
const RAPPEL_JOURS = 5; /* rappel au client s'il n'a pas accepté 5 jours avant l'événement */

const str = (v, n = 300) => (v == null ? '' : String(v).replace(/\r/g, '').trim().slice(0, n));
const ligne = (v, n = 200) => str(v, n).replace(/\s+/g, ' ');
const estDate = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const estHeure = h => /^\d{1,2}[:h]\d{2}$/.test(String(h || '').trim());
const heureJolie = h => { const m = /^(\d{1,2})[:h ]*(\d{2})?$/.exec(String(h || '').trim().replace(/\s/g, '')); return m ? `${+m[1]} h ${m[2] || '00'}`.replace(/ h 00$/, ' h') : str(h, 20); };
const dateLongue = x => estDate(x) ? new Date(x + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
const cents = v => { if (v === '' || v == null) return 0; const n = Math.round(Number(String(v).replace(/\s/g, '').replace(',', '.').replace('€', '')) * 100); return Number.isFinite(n) && n >= 0 && n < 10000000 ? n : 0; };
const isEmail = s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(s || '').trim());

/* ---------- les noms : « ** .DEROULE PENICHE DE BERCY » → « Péniche de Bercy » ---------- */
const MOTS_VIDES = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'd', 'l', 'a', 'au', 'aux', 'et', 'en', 'sur', 'un', 'une', 'petite', 'petit', 'grande', 'grand', 'belle', 'beau', 'nouvelle', 'nouveau']);
function nomDuTitre(titre) {
  return String(titre || '').replace(/^[\s*.·•-]+/, '').replace(/^d[ée]roul[ée]e?s?(?![a-zà-ü])[\s.:-]*/i, '').replace(/^(du|de la|de l'|de l’|des|de)\s+/i, '').replace(/\s+/g, ' ').trim();
}
const cleNom = s => norm(s).replace(/[’'`]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const motsCles = s => cleNom(s).split(' ').filter(w => w && !MOTS_VIDES.has(w) && w !== 'deroule' && w !== 'peniche' && w !== 'loft' && w !== 'bateau');
const estStandard = titre => /standard|g[ée]n[ée]ral|type\b|par d[ée]faut/i.test(titre || '');
const nomsLieu = l => [l.nom, ...String(l.autresNoms || '').split(/[\n,;]+/)].map(x => String(x || '').trim()).filter(Boolean);

/* lieu(x) du site qui correspond(ent) à un titre de déroulé : nom entier contenu (le plus long gagne), sinon
   tous les mots significatifs d'un nom présents dans le titre. Rien de sûr → [] (laissé de côté, à rattacher à la main). */
function lieuxPourTitre(titre, lieux = []) {
  if (estStandard(titre)) return [];
  const t = ' ' + cleNom(nomDuTitre(titre)) + ' ', mt = new Set(motsCles(nomDuTitre(titre)));
  let best = null;
  for (const l of lieux) for (const n of nomsLieu(l)) {
    const c = cleNom(n);
    if (c.length < 4) continue;
    let score = 0;
    if (t.includes(' ' + c + ' ') || (' ' + c + ' ').includes(t)) score = 100 + c.length;
    else { const m = motsCles(n); if (m.length && m.every(w => mt.has(w)) && m.join('').length >= 4) score = 10 + m.join('').length; }
    if (score && (!best || score > best.score)) best = { l, score };
  }
  return best ? [best.l.slug] : [];
}

/* pas de titre (collage d'un seul modèle Teamleader) : le lieu est cherché dans le texte. Nom entier présent
   (« péniche Minuit ») ou tous les mots significatifs d'un nom d'au moins 2 mots (« Léa » + « Hugo ») ; le plus long gagne. */
function lieuxDansTexte(texte, lieux = []) {
  const t = ' ' + cleNom(texte) + ' ', mt = new Set(t.split(' ').filter(Boolean));
  let best = null;
  for (const l of lieux) for (const n of nomsLieu(l)) {
    const c = cleNom(n), m = motsCles(n);
    let score = 0;
    if (c.length >= 8 && c.includes(' ') && t.includes(' ' + c + ' ')) score = 100 + c.length;
    else if (m.length >= 2 && m.join('').length >= 6 && m.every(w => mt.has(w))) score = 10 + m.join('').length;
    if (score && (!best || score > best.score)) best = { l, score };
  }
  return best ? best.l : null;
}

/* balises des modèles Teamleader → nos variables (remplies à l'envoi) */
const BALISES_TL = [[/#CLIENT_FORENAME\b/g, '{{prenom}}'], [/#CLIENT_FIRSTNAME\b/g, '{{prenom}}'], [/#CLIENT_NAME\b/g, '{{client}}'], [/#CLIENT_GSM\b/g, '{{portable}}'], [/#CLIENT_MOBILE\b/g, '{{portable}}'], [/#CLIENT_PHONE\b/g, '{{telephone}}'], [/#CLIENT_TEL(EPHONE)?\b/g, '{{telephone}}'], [/#(USER|SENDER)_NAME\b/g, '{{commercial}}'], [/#(USER|SENDER)_(GSM|PHONE|MOBILE)\b/g, '{{telephone_commercial}}']];
const ALIAS = { date_prestation: 'date', date_evenement: 'date', nature: 'nature_evenement', nombre_personnes: 'invites', nombre_invites: 'invites', regisseurs: 'regisseur', tel_regisseur: 'telephone_regisseur', telephone_regisseurs: 'telephone_regisseur', portable_regisseur: 'telephone_regisseur', nom_du_lieu: 'lieu', nom_lieu: 'lieu', adresse_lieu: 'adresse_complete', adresse_du_lieu: 'adresse_complete', rue: 'adresse', cp: 'code_postal', codepostal: 'code_postal', google_maps: 'adresse_maps', maps: 'adresse_maps', parking: 'parkings', heure_arrivee: 'heure_arrivee', heure_fin: 'heure_fin', nom_client: 'client', prenom_client: 'prenom', proprietaire_lieu: 'proprietaire', proprietaire_du_lieu: 'proprietaire', proprio: 'proprietaire', tel_proprietaire: 'telephone_proprietaire', commerciale: 'commercial', nom_commercial: 'commercial', tel_commercial: 'telephone_commercial' };
/* ((NATURE_EVENEMENT)) tapé entre doubles parenthèses = {{nature_evenement}} (Jean-Luc, 2026-12-12) */
const balisesTeamleader = t => BALISES_TL.reduce((x, [re, v]) => x.replace(re, v), String(t || '')).replace(/\(\(\s*([A-Za-z_]+)\s*\)\)/g, (m, k) => `{{${ALIAS[k.toLowerCase()] || k.toLowerCase()}}}`);

/* ---------- un modèle ---------- */
function nettoyerModele(b = {}, avant = {}) {
  const m = { ...avant };
  if (!m.id) m.id = 'der_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x');
  if ('titre' in b) m.titre = ligne(b.titre, 160);
  if ('texte' in b) m.texte = balisesTeamleader(str(b.texte, 30000));
  if ('lieux' in b) m.lieux = [...new Set([].concat(b.lieux || []).map(x => ligne(x, 120)).filter(Boolean))].slice(0, 20);
  if ('standard' in b) m.standard = !!b.standard;
  if (m.standard) m.lieux = []; /* le modèle standard sert pour tous les lieux sans modèle : jamais de lieu coché (Jean-Luc, 2026-12-13) */
  if ('caution' in b) m.cautionCents = cents(b.caution);
  if ('cautionCents' in b) m.cautionCents = Math.max(0, Math.round(+b.cautionCents || 0));
  if ('heureArrivee' in b) m.heureArrivee = ligne(b.heureArrivee, 20);
  if ('heureFin' in b) m.heureFin = ligne(b.heureFin, 20);
  if ('note' in b) m.note = str(b.note, 1000);
  m.titre = m.titre || 'Déroulé sans titre';
  m.lieux = m.lieux || [];
  m.texte = m.texte || '';
  return m;
}

/* le modèle à proposer pour un devis : celui du lieu, sinon le standard */
function modelePour(modeles = [], slugs = []) {
  for (const s of slugs) { const m = modeles.find(x => (x.lieux || []).includes(s)); if (m) return m; }
  return modeles.find(x => x.standard) || null;
}

/* ---------- remplissage ---------- */
const adresseDe = x => [x?.adresse, [x?.cp, x?.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
function valeurs({ devis = {}, client = {}, lieu = null, envoi = {} } = {}) {
  const ev = devis.evenement || {};
  return {
    client: nomPropre(envoi.nomClient || client.nom || '') || '',
    prenom: String(nomPropre(envoi.nomClient || client.nom || '') || '').split(/\s+/)[0] || '',
    portable: envoi.tel || client.tel || '',
    telephone: envoi.telAutre || client.telAutre || '',
    date: dateLongue(envoi.date || ev.date),
    nature_evenement: String(envoi.nature || ev.type || '').toLowerCase(),
    heure_arrivee: envoi.heureArrivee ? heureJolie(envoi.heureArrivee) : '',
    heure_fin: envoi.heureFin ? heureJolie(envoi.heureFin) : '',
    lieu: envoi.lieu || lieu?.nom || ev.lieu || '',
    /* adresse en 3 morceaux (Jean-Luc, 2026-12-13) ; les anciens envois n'ont que l'adresse complète */
    adresse: 'rue' in envoi ? envoi.rue : envoi.adresse || lieu?.adresse || '',
    code_postal: 'rue' in envoi ? envoi.cp || '' : envoi.adresse ? '' : lieu?.cp || '',
    ville: 'rue' in envoi ? envoi.ville || '' : envoi.adresse ? '' : lieu?.ville || '',
    adresse_complete: envoi.adresse || (lieu ? adresseDe(lieu) : ''),
    invites: envoi.invites || ev.invites ? String(envoi.invites || ev.invites) : '',
    caution: envoi.cautionCents ? euros(envoi.cautionCents) : '',
    regisseur: envoi.regisseur || '',
    telephone_regisseur: envoi.telRegisseur || '',
    /* repères qui deviennent des boutons sur la page du client (texteHtml) */
    adresse_maps: (() => { const a = envoi.adresse || (lieu ? adresseDe(lieu) : ''), q = [envoi.lieu || lieu?.nom || ev.lieu, a].filter(Boolean).join(', '); return q ? `⟦maps:${q}${a ? '|' + a : ''}⟧` : ''; })(),
    parkings: (() => { const a = envoi.adresse || envoi.lieu || ev.lieu || ''; return a ? `⟦parking:${a}⟧` : ''; })(),
    commercial: envoi.commercial || devis.commercial?.nom || '',
    telephone_commercial: envoi.telCommercial || devis.commercial?.tel || '',
    proprietaire: envoi.proprietaire || lieu?.proprietaire || '',
    telephone_proprietaire: envoi.telProprietaire || lieu?.telProprietaire || '',
  };
}
/* {{client}} → valeur ; une variable vide reste visible entre crochets pour qu'on la voie à la relecture */
const FACULTATIFS = new Set(['telephone']); /* vide = rien (un seul numéro chez beaucoup de clients) */
function remplir(texte, v = {}) {
  return balisesTeamleader(texte).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (t, k) => { k = k.toLowerCase(); return k in v ? (v[k] || (FACULTATIFS.has(k) ? '' : `[${(CHAMPS.find(c => c[0] === k) || [, k])[1]} à compléter]`)) : t; });
}
const resteACompleter = t => [...String(t || '').matchAll(/\[([^\]]+) à compléter\]/g)].map(m => m[1]);

/* ---------- mise en page du texte : « ## Titre » ou LIGNE EN MAJUSCULES = rubrique, « - » = puce, **gras** ---------- */
/* puces d'office (Jean-Luc, 2026-12-13, corrigé le même jour) : les phrases d'introduction restent du texte ;
   ce sont les LISTES qui suivent une ligne finissant par « : » (« Ses tâches seront : », « Il est interdit de : »)
   ou par un verbe d'annonce (« Il surveillera ») qui passent en puces, UNE LIGNE = UNE PUCE, jusqu'à la rubrique suivante.
   Une ligne « Titre : a ; b ; c » est aussi découpée aux « ; ». Rien n'est retiré. */
const ANNONCE = /(:\s*(\*\*)?|\b(surveillera|veillera|seront|sont les suivantes|suivantes|suivants|devra|devrez|devront|s['’]occupera(?: de)?|assurera|comprend|comprendra|notamment|interdit(?:s|es?)? de|interdits?|interdictions?))\s*$/i;
/* une phrase de conclusion (« Nous vous rappelons… », « Merci… ») termine la liste */
const FIN_LISTE = /^(nous vous|nous ne|merci|attention|en cas|pour rappel|n\.?\s?b\.?\b|important|cordialement|bonne soirée|à très bientôt)/i;
function lignesEnBlocs(texte) {
  const L = String(texte || '').split('\n').map(x => x.trim());
  const estTitre = l => /^#{1,3}\s+(.+)$/.exec(l) || (l.length <= 70 && /[A-ZÀ-Ü]/.test(l) && l === l.toUpperCase() && !/^[-•*]\s/.test(l) && /[A-ZÀ-Ü]{3}/.test(l) && !ANNONCE.test(l.replace(/\s*:\s*$/, '')) ? [l, l] : null);
  const blocs = []; let liste = false, nb = 0;
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (!l) { if (liste && nb) liste = false; blocs.push({ t: 'vide' }); continue; } /* la liste s'arrête à la première ligne vide après ses puces */
    const ti = estTitre(l);
    if (ti) { liste = false; blocs.push({ t: 'titre', v: ti[1].replace(/\*\*/g, '') }); continue; }
    const pu = /^[-•*]\s+(.+)$/.exec(l);
    if (pu && ANNONCE.test(pu[1]) && /:\s*(\*\*)?$/.test(pu[1])) { liste = true; nb = 0; blocs.push({ t: 'texte', v: pu[1] }); continue; }
    if (pu) { blocs.push({ t: 'puce', v: pu[1] }); continue; }
    const suite = L.slice(i + 1).find(Boolean);
    if (ANNONCE.test(l) && suite && !estTitre(suite)) { liste = true; nb = 0; blocs.push({ t: 'texte', v: l }); continue; }
    if (liste && FIN_LISTE.test(l)) liste = false;
    if (liste && l.length <= 220 && !/⟦/.test(l)) { nb++; blocs.push({ t: 'puce', v: l.charAt(0).toUpperCase() + l.slice(1) }); continue; }
    liste = false;
    const m = /^(\*\*)?([^:]{2,60}?)\s*:\s*(\*\*)?\s*(.+)$/.exec(l);
    const morceaux = m && !/https?$/i.test(m[2]) && !/⟦/.test(l) ? m[4].split(/\s*;\s*/).map(x => x.trim()).filter(x => x.length > 1) : [];
    if (morceaux.length >= 3) { blocs.push({ t: 'texte', v: `**${m[2].replace(/\*\*/g, '').trim()} :**` }); morceaux.forEach(x => blocs.push({ t: 'puce', v: x.charAt(0).toUpperCase() + x.slice(1) })); continue; }
    blocs.push({ t: 'texte', v: l });
  }
  return blocs;
}
function texteHtml(texte) {
  const gras = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = []; let ul = null, p = [];
  const fermeP = () => { if (p.length) { out.push(`<p>${p.join('<br>')}</p>`); p = []; } };
  const fermeUl = () => { if (ul) { out.push(`<ul>${ul.join('')}</ul>`); ul = null; } };
  for (const b of lignesEnBlocs(texte)) {
    if (b.t === 'vide') { fermeP(); fermeUl(); continue; }
    if (b.t === 'titre') { fermeP(); fermeUl(); out.push(`<h3>${gras(b.v)}</h3>`); continue; }
    if (b.t === 'puce') { fermeP(); (ul = ul || []).push(`<li>${gras(b.v)}</li>`); continue; }
    fermeUl(); p.push(gras(b.v));
  }
  fermeP(); fermeUl();
  const gm = q => 'https://www.google.com/maps/search/?api=1&amp;query=' + encodeURIComponent(q.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'));
  return out.join('\n')
    .replace(/⟦maps:([^⟧|]+)(?:\|([^⟧]+))?⟧/g, (m, q, a) => `<b>${q}</b> <a class="abt sm" href="${gm(a || q)}" target="_blank" rel="noopener">🗺️ Google Maps</a>`)
    .replace(/⟦parking:([^⟧]+)⟧/g, (m, q) => `<a class="abt sm ghost" href="${gm('parking près de ' + q)}" target="_blank" rel="noopener">🅿️ Parkings à proximité</a>`);
}

/* ---------- IA : remettre au même format, sans rien inventer ---------- */
function promptFormat(m) {
  return `Tu es l'assistante de Magnolia Traiteur, qui loue des lieux de réception (péniches, lofts…) à ses clients.
Voici un « déroulé client » : la note envoyée au client avant son événement pour qu'il sache comment se passe la location du lieu.
Remets-le au propre, au format commun à tous nos déroulés, en français simple et poli (vouvoiement).

Règles :
- Ne JAMAIS inventer une information : n'utilise que ce qui est dans le texte. Si une rubrique n'a rien, ne l'écris pas.
- Garde tous les détails pratiques (horaires, codes, étages, consignes, interdits, montants, téléphones, noms des gardiens).
- Rubriques, dans cet ordre, chacune sur sa ligne commençant par « ## » : ${RUBRIQUES.join(' · ')}.
- Sous chaque rubrique : des puces commençant par « - », courtes. Mets en **gras** l'essentiel (heures, interdits, montants).
- JAMAIS de paragraphe en bloc : chaque tâche, consigne ou interdiction = UNE puce (les interdictions : une puce par interdit, ex. « - **Interdit** : confettis »). C'est obligatoire pour les tâches du régisseur et pour la mission du vigile / agent de sécurité : une ligne « **Le régisseur :** » (ou « **Le vigile :** ») puis une puce par tâche (Jean-Luc, 2026-12-13).
- Là où le texte parle du client, de la date, des heures ou de la caution PROPRES À UN ÉVÉNEMENT, mets les variables :
  {{prenom}}, {{client}}, {{nature_evenement}}, {{regisseur}}, {{telephone_regisseur}}, {{portable}}, {{telephone}}, {{date}}, {{heure_arrivee}}, {{heure_fin}}, {{invites}}, {{caution}}, {{lieu}}, {{adresse}}, {{code_postal}}, {{ville}}, {{adresse_complete}}, {{commercial}}, {{telephone_commercial}}, {{proprietaire}}, {{telephone_proprietaire}}.
  Une heure ou un montant qui vaut pour TOUS les clients du lieu (ex. « la musique s'arrête à 1 h ») reste écrit en clair.
- Les balises Teamleader (#CLIENT_NAME…) sont déjà remplacées ; les trous laissés à remplir (« ... », « …. », « XX h ») deviennent la variable qui convient.
- Garde « Bonjour {{prenom}}, » en première ligne s'il y était, mais pas de signature à la fin.
- Pas de signature ni de formule de politesse à la fin.

Réponds UNIQUEMENT en JSON : {"texte": "...", "caution": nombre en euros ou null, "heureArrivee": "HH:MM" ou null, "heureFin": "HH:MM" ou null}
(caution / heures : seulement si le texte donne une valeur habituelle pour ce lieu).

Nom du déroulé : ${m.titre}
Texte :
"""
${String(m.texte || '').slice(0, 20000)}
"""`;
}
/* « Indiquez ce que vous voulez ajouter au déroulé » (Jean-Luc, 2026-12-13) : l'IA place les éléments donnés au bon endroit */
function promptAjout(texte, ajout) {
  return `Tu es l'assistante de Magnolia Traiteur. Voici un « déroulé client » (note envoyée au client avant son événement dans un lieu de réception),
puis des éléments que l'équipe veut y AJOUTER (sur le lieu ou sur la prestation).

Intègre ces éléments dans le déroulé, chacun dans la rubrique qui convient (« ## Titre »), sous forme de puces « - » courtes ;
crée une rubrique seulement si aucune ne convient. Reformule en français simple et poli (vouvoiement), mets en **gras** l'essentiel.
Si un élément CONTREDIT le texte (une heure, un montant, une règle), remplace l'ancienne information par la nouvelle.
Ne change RIEN d'autre : garde tout le reste mot pour mot, avec les variables {{…}} telles quelles. N'invente rien.

Réponds UNIQUEMENT en JSON : {"texte": "le déroulé complet modifié", "resume": "une phrase : ce qui a été ajouté ou changé"}

Déroulé :
"""
${String(texte || '').slice(0, 25000)}
"""

Éléments à ajouter :
"""
${String(ajout || '').slice(0, 4000)}
"""`;
}
function lireFormat(j = {}) {
  const texte = str(j.texte, 30000);
  if (!texte) return null;
  const r = { texte };
  if (j.caution != null && +j.caution > 0) r.cautionCents = Math.round(+j.caution * 100);
  if (estHeure(j.heureArrivee)) r.heureArrivee = String(j.heureArrivee).replace('h', ':');
  if (estHeure(j.heureFin)) r.heureFin = String(j.heureFin).replace('h', ':');
  return r;
}

/* ---------- import en vrac : JSON [{titre, texte}] ou texte « ===== Titre » ---------- */
function lireImport(brut) {
  const s = String(brut || '').trim();
  if (!s) return [];
  if (/^[[{]/.test(s)) {
    try {
      const j = JSON.parse(s), L = Array.isArray(j) ? j : j.deroules || [j];
      return L.map(x => ({ titre: ligne(x.titre || x.nom || x.name || x.title, 160), texte: str(x.texte || x.text || x.contenu || x.content, 30000) })).filter(x => x.titre && x.texte);
    } catch { /* texte */ }
  }
  const out = []; let cur = null;
  /* plusieurs modèles Teamleader collés sans ligne « ===== » : chacun commence par « Bonjour #CLIENT… » */
  if (!/^={3,}/m.test(s) && (s.match(/^\s*Bonjour\s+#CLIENT/gmi) || []).length > 1) return s.split(/^(?=\s*Bonjour\s+#CLIENT)/mi).map(x => ({ titre: 'Déroulé importé', texte: str(x, 30000) })).filter(x => x.texte);
  for (const l of s.split('\n')) {
    const t = /^={3,}\s*(.+?)\s*=*$/.exec(l.trim());
    if (t) { if (cur) out.push(cur); cur = { titre: ligne(t[1], 160), texte: '' }; continue; }
    if (!cur) cur = { titre: 'Déroulé importé', texte: '' };
    cur.texte += l + '\n';
  }
  if (cur) out.push(cur);
  return out.map(x => ({ ...x, texte: str(x.texte, 30000) })).filter(x => x.texte);
}

/* ---------- e-mail, SMS, page en ligne ---------- */
function emailHtml({ e = {}, R = {}, lien = '', rappel = false, siteUrl = '' }) {
  const M = coordMagnolia(R, siteUrl);
  const prenom = String(e.nomClient || '').trim().split(/\s+/)[0];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffdf8;border-radius:6px">
<tr><td style="padding:24px 30px 14px;border-bottom:3px solid #b08a4f"><img src="${esc(M.logo)}" alt="" width="50" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#1d3b2f;vertical-align:middle">${esc(M.nomM)}</span></td></tr>
<tr><td style="padding:20px 30px 6px;font-size:15px;line-height:1.6">
<p style="margin:0 0 12px">Bonjour${prenom ? ' ' + esc(prenom) : ''},</p>
${rappel ? `<p style="margin:0 0 12px">Votre événement approche${e.date ? ` (<b>${esc(dateLongue(e.date))}</b>)` : ''} et nous n’avons pas encore votre accord sur le déroulé de la soirée${e.lieu ? ` à <b>${esc(e.lieu)}</b>` : ''}.</p><p style="margin:0 0 12px">Merci de le lire et de l’accepter en ligne : cela ne prend que deux minutes.</p>`
    : `<p style="margin:0 0 12px">Voici le déroulé de votre événement${e.lieu ? ` à <b>${esc(e.lieu)}</b>` : ''}${e.date ? ` le <b>${esc(dateLongue(e.date))}</b>` : ''} : ${PRESTA.vide(e.prestation) ? '' : 'tout ce que comprend votre prestation, '}l’heure d’arrivée, les règles du lieu, le bruit, le nettoyage${e.cautionCents ? ' et la caution' : ''}.</p><p style="margin:0 0 12px">Merci de le lire attentivement et de nous confirmer en ligne que vous l’acceptez.</p>`}
<!--signature--></td></tr>
<tr><td style="padding:18px 30px 26px" align="center"><a href="${esc(lien || '#')}" style="background:#1d3b2f;color:#fff;padding:15px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">📋 Lire et accepter le déroulé</a></td></tr>
</table></td></tr></table></body></html>`;
}
const smsTexte = (e, lien, rappel = false) => rappel
  ? `Magnolia Traiteur : votre evenement approche, merci de lire et accepter le deroule${e.lieu ? ' (' + e.lieu + ')' : ''} : ${lien}`
  : `Magnolia Traiteur : voici le deroule de votre evenement${e.lieu ? ' (' + e.lieu + ')' : ''}${e.date ? ' du ' + e.date.split('-').reverse().join('/') : ''}, a lire et accepter : ${lien}`;

/* ---------- 👥 équipe de la prestation (Jean-Luc, 2026-12-14) ----------
   Tous les participants du bon de commande (régisseur, personnel : serveurs, DJ, cuisiniers…, livraison) reçoivent le déroulé
   du client, chacun séparément, avec un lien interne. Le client ne voit que le régisseur. */
const cleP = n => norm(n).replace(/[^a-z0-9]+/g, ' ').trim();
function equipeDuBon(bon = {}) {
  const out = [], vus = new Map();
  for (const [k, role] of [['regisseurs', 'Régisseur'], ['personnel', 'Personnel'], ['livreurs', 'Livraison']]) {
    for (const x of bon?.[k] || []) {
      const nom = ligne(x?.nom, 120); if (!nom) continue;
      const c = cleP(nom);
      if (vus.has(c)) { const o = vus.get(c); if (!o.role.includes(role)) o.role += ' + ' + role; if (!o.tel && x.tel) o.tel = ligne(x.tel, 40); if (!o.email && x.email) o.email = ligne(x.email, 160).toLowerCase(); continue; }
      const o = { nom, role: ligne(x.fonction || x.metier, 60) || role, tel: ligne(x.tel, 40), email: ligne(x.email, 160).toLowerCase(), envoyer: true };
      vus.set(c, o); out.push(o);
    }
  }
  return out;
}
function nettoyerEquipe(L) {
  return (Array.isArray(L) ? L : []).slice(0, 40).map(x => ({ nom: nomPropre(ligne(x?.nom, 120)) || ligne(x?.nom, 120), role: ligne(x?.role, 60), tel: ligne(x?.tel, 40), email: ligne(x?.email, 160).toLowerCase(), envoyer: x?.envoyer !== false })).filter(x => x.nom);
}
const smsEquipe = (e, p, lien) => `Magnolia Traiteur : ${p.nom.split(' ')[0]}, voici le deroule de la prestation${e.date ? ' du ' + jjmm(e.date) : ''}${e.lieu ? ' (' + e.lieu + ')' : ''}${e.nomClient ? ' pour ' + e.nomClient : ''} : ${lien}`;
function emailEquipeHtml({ e = {}, p = {}, R = {}, siteUrl = '', lien = '' }) {
  const M = coordMagnolia(R, siteUrl);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffdf8;border-radius:6px">
<tr><td style="padding:24px 30px 14px;border-bottom:3px solid #b08a4f"><img src="${esc(M.logo)}" alt="" width="50" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#1d3b2f;vertical-align:middle">${esc(M.nomM)}</span></td></tr>
<tr><td style="padding:20px 30px 6px;font-size:15px;line-height:1.6">
<p style="margin:0 0 12px">Bonjour ${esc(p.nom.split(' ')[0])},</p>
<p style="margin:0 0 12px">Vous êtes prévu(e)${p.role ? ` comme <b>${esc(p.role.toLowerCase())}</b>` : ''} sur la prestation${e.nomClient ? ` de <b>${esc(e.nomClient)}</b>` : ''}${e.date ? ` le <b>${esc(dateLongue(e.date))}</b>` : ''}${e.lieu ? ` à <b>${esc(e.lieu)}</b>` : ''}.</p>
<p style="margin:0 0 12px">Voici le déroulé envoyé au client (${PRESTA.vide(e.prestation) ? '' : 'ce que comprend la prestation, '}heure d’arrivée, règles du lieu, ce qui est interdit, fin de soirée…) : merci de le lire avant la prestation. Le lien montre aussi l’équipe prévue.</p>
<p style="margin:0 0 12px;color:#8a6a2f;font-size:13px">Document interne : ne le transférez pas au client.</p>
<!--signature--></td></tr>
<tr><td style="padding:10px 30px 26px" align="center"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:13px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:15px">📋 Lire le déroulé de la prestation</a></td></tr>
</table></td></tr></table></body></html>`;
}

/* ---------- 🚨 changement de régisseur / de personnel (Jean-Luc, 2026-12-14) ----------
   Imprévu de dernière minute : message pré-rédigé au client (SMS et/ou e-mail), on tape seulement le nom et le portable du remplaçant.
   SMS court (1 SMS dans la plupart des cas) avec le lien du site ; e-mail plus rassurant. Envoyé seulement après le clic de l'équipe. */
const ROLES_CHANGEMENT = { regisseur: 'Régisseur', personnel: 'Personnel (responsable de l’événement)' };
const prenomDe = n => String(n || '').trim().split(/\s+/)[0] || '';
const jjmm = d => estDate(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
function smsChangement(e = {}, { role = 'regisseur', nom = '', tel = '' } = {}) {
  const p = prenomDe(e.nomClient), qui = role === 'personnel' ? 'la personne en charge de votre événement change' : 'votre régisseur change';
  return `Bonjour${p ? ' ' + p : ''}, suite à un imprévu, ${qui}. ${e.date ? 'Pour le ' + jjmm(e.date) + ', c' : 'C'}ontactez désormais ${nom || '[nom]'} au ${tel || '[portable]'}. magnoliatraiteur.fr`;
}
function emailChangement(e = {}, { role = 'regisseur', nom = '', tel = '' } = {}) {
  const p = prenomDe(e.nomClient), qui = role === 'personnel' ? 'la personne en charge de votre événement a changé' : 'votre régisseur a changé';
  return `Bonjour${p ? ' ' + p : ''},\n\nSuite à un imprévu, ${qui}${e.date ? ' pour votre événement du ' + dateLongue(e.date) : ''}${e.lieu ? ' à ' + e.lieu : ''}.\n\nVotre contact est désormais ${nom || '[nom]'}, joignable au ${tel || '[portable]'}. ${nom ? nom.split(' ')[0] : 'Cette personne'} a toutes les informations de votre déroulé et s’occupera de votre événement comme prévu.\n\nNous restons bien sûr à votre disposition pour toute question.\n\nL’équipe Magnolia Traiteur`;
}
function emailChangementHtml({ texte = '', R = {}, siteUrl = '', lien = '' }) {
  const M = coordMagnolia(R, siteUrl);
  const corps = String(texte).split(/\n{2,}/).map(par => `<p style="margin:0 0 12px">${esc(par).replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffdf8;border-radius:6px">
<tr><td style="padding:24px 30px 14px;border-bottom:3px solid #b08a4f"><img src="${esc(M.logo)}" alt="" width="50" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#1d3b2f;vertical-align:middle">${esc(M.nomM)}</span></td></tr>
<tr><td style="padding:20px 30px 6px;font-size:15px;line-height:1.6">${corps}<!--signature--></td></tr>
${lien ? `<tr><td style="padding:10px 30px 26px" align="center"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:13px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:15px">📋 Revoir mon déroulé</a></td></tr>` : ''}
</table></td></tr></table></body></html>`;
}
/* le nom et le téléphone de l'ancien régisseur remplacés dans le texte du déroulé (la page du client montre le nouveau) */
function remplacerDansTexte(texte, avant = [], apres = []) {
  let t = String(texte || '');
  avant.forEach((a, i) => { const v = String(a || '').trim(); if (v.length >= 3 && apres[i]) t = t.split(v).join(apres[i]); });
  return t;
}

/* ---------- accès au lieu (Jean-Luc, 2026-12-13) : Google Maps, parkings à proximité, QR code et lien à partager aux invités ---------- */
const ouChercher = e => [e.lieu, e.adresse].filter(Boolean).join(', ');
const mapsLien = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
/* l'adresse seule (pas le nom du lieu, souvent inconnu de Google) → Google pose son épingle exactement dessus */
const point = e => e.adresse || e.lieu || '';
const carteSrc = q => 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=16&hl=fr&output=embed';
const parkingsLien = e => mapsLien('parking près de ' + (e.adresse || e.lieu || ''));
const accesLien = (e, siteUrl = '') => String(siteUrl || '').replace(/\/$/, '') + '/acces/' + e.token;
function accesHtml(e = {}, siteUrl = '', { invites = false } = {}) {
  const q = ouChercher(e);
  if (!q) return '';
  const lien = accesLien(e, siteUrl);
  let qr = '';
  try { qr = require('./brochure').qrSvg(lien); } catch { /* */ }
  return `<section class="c acc"><h2>📍 ${invites ? 'Comment venir' : 'Accès au lieu'}</h2>
  <p class="acc-a"><b>${esc(e.lieu || '')}</b>${e.adresse ? `<br>${esc(e.adresse)}` : ''}</p>
  <div class="acc-m"><iframe src="${esc(carteSrc(point(e)))}" title="Plan : ${esc(e.lieu || e.adresse || '')}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
  <div class="acc-b"><a class="abt" href="${esc(mapsLien(point(e)))}" target="_blank" rel="noopener">🗺️ Ouvrir dans Google Maps</a><a class="abt ghost" href="${esc(parkingsLien(e))}" target="_blank" rel="noopener">🅿️ Parkings à proximité</a></div>
  ${invites ? '' : e.token === 'apercu' ? `<p class="mu">📲 <b>Pour les invités</b> : une fois le déroulé envoyé, le client aura ici un QR code et un lien à leur transférer (adresse, Google Maps et parkings). Dans cet aperçu, ce lien n’existe pas encore.</p>` : `<div class="acc-q">${qr ? `<div class="acc-qr">${qr}</div>` : ''}<div><p><b>Pour vos invités</b> : envoyez-leur ce lien, ou faites-leur scanner ce QR code. Ils y trouveront l’adresse, Google Maps et les parkings, sans rien d’autre de votre déroulé.</p>
  <p class="acc-l"><input readonly value="${esc(lien)}" onclick="this.select()" aria-label="Lien à envoyer aux invités"></p>
  <div class="acc-b"><button type="button" class="abt ghost" data-partage="${esc(lien)}">📤 Partager le lien</button><button type="button" class="abt ghost" data-copie="${esc(lien)}">📋 Copier le lien</button></div></div></div>`}
  </section>`;
}
const ACCES_CSS = `.acc-a{margin:0 0 12px;font-size:16.5px}.acc-m{margin:0 0 12px;border-radius:12px;overflow:hidden;border:1px solid #eadbb5}.acc-m iframe{display:block;width:100%;height:260px;border:0}.acc-b{display:flex;flex-wrap:wrap;gap:10px;margin:6px 0}
.abt.sm{padding:5px 11px;font-size:14px;margin:2px 0}.abt{display:inline-block;background:#1d3b2f;color:#fff;border:1.5px solid #1d3b2f;border-radius:10px;padding:11px 16px;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.abt.ghost{background:#fff;color:#1d3b2f}
.acc-q{display:flex;gap:18px;align-items:center;margin-top:14px;padding-top:14px;border-top:1px solid #eadbb5}.acc-qr{flex:0 0 150px}.acc-qr svg{width:150px;height:150px;display:block}
.acc-l input{width:100%;font-size:14px;padding:9px 10px}
@media (max-width:640px){.acc-q{flex-direction:column;align-items:flex-start}}
@media print{.acc-b,.acc-l{display:none}}`;
const ACCES_JS = `<script>document.addEventListener('click',function(ev){var b=ev.target.closest('[data-partage],[data-copie]');if(!b)return;var l=b.dataset.partage||b.dataset.copie;
if(b.dataset.partage&&navigator.share){navigator.share({title:'Comment venir',url:l}).catch(function(){});return;}
(navigator.clipboard?navigator.clipboard.writeText(l):Promise.reject()).then(function(){b.textContent='✓ Lien copié';}).catch(function(){prompt('Copiez ce lien :',l);});});</script>`;

/* la page des invités : seulement le lieu, la date, l'adresse, Google Maps et les parkings (rien du déroulé, ni caution ni nom) */
function pageAcces({ e = {}, R = {}, siteUrl = '' }) {
  const M = coordMagnolia(R, siteUrl);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Comment venir${e.lieu ? ' · ' + esc(e.lieu) : ''}</title>
<meta property="og:title" content="Comment venir${e.lieu ? ' · ' + esc(e.lieu) : ''}"><meta property="og:description" content="${esc([dateLongue(e.date), e.adresse].filter(Boolean).join(' · '))}">
<style>*{box-sizing:border-box}body{margin:0;background:#f4eee2;font-family:Jost,Poppins,-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#22312a;font-size:16px;line-height:1.55}
main{max-width:640px;margin:0 auto;padding:18px 14px 50px}.hd{background:#1d3b2f;color:#fff;border-radius:16px;padding:22px 24px}.hd h1{font-family:Georgia,serif;font-weight:400;font-size:26px;margin:0}.hd p{margin:6px 0 0;color:#e8d6a8}
.c{background:#fff;border:1px solid #e6dcc6;border-radius:14px;padding:18px 20px;margin-top:14px}.eq{margin:0;padding-left:18px}.eq li{margin:4px 0}.c h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:#8a6a2f;margin:0 0 12px}.mu{color:#6d736c;font-size:14px;text-align:center;margin-top:22px}
${ACCES_CSS}</style></head><body><main>
<header class="hd"><h1>${esc(e.lieu || 'Comment venir')}</h1><p>${esc([dateLongue(e.date), e.nature ? e.nature.charAt(0).toUpperCase() + e.nature.slice(1) : ''].filter(Boolean).join(' · '))}</p></header>
${accesHtml(e, siteUrl, { invites: true }) || '<section class="c"><p>L’adresse n’est pas encore indiquée.</p></section>'}
<p class="mu">Réception organisée par ${esc(M.nomM)}</p></main></body></html>`;
}

function pageHtml({ e = {}, R = {}, token = '', siteUrl = '', equipe = false, interne = false }) {
  const M = coordMagnolia(R, siteUrl), r = e.reponse || null, lecture = !interne && !!r, annule = e.statut === 'annule';
  const infos = [['📅 Date', dateLongue(e.date)], ['📍 Lieu', [e.lieu, e.adresse].filter(Boolean).join(' · ')], ['🕐 Arrivée', e.heureArrivee ? heureJolie(e.heureArrivee) : ''], ['🕛 Fin', e.heureFin ? heureJolie(e.heureFin) : ''], ['👥 Invités', e.invites ? e.invites + ' personnes' : ''], ['🔐 Caution', e.cautionCents ? euros(e.cautionCents) : '']].filter(x => x[1]);
  /* version interne (Jean-Luc, 2026-12-14) : l'équipe de la prestation voit le déroulé du client + la liste de l'équipe, jamais le client */
  const eqListe = (e.equipe || []).filter(p => p.nom);
  const signe = interne
    ? `<section class="c"><h2>👥 Équipe de la prestation</h2><p class="mu">Version interne Magnolia : le client ne voit pas cette partie.${r ? ` Déroulé accepté par le client (${esc(r.nom)}).` : ' Le client n’a pas encore accepté le déroulé.'}</p>${eqListe.length ? `<ul class="eq">${eqListe.map(p => `<li><b>${esc(p.nom)}</b>${p.role ? ` · ${esc(p.role)}` : ''}${p.tel ? ` · <a href="tel:${esc(String(p.tel).replace(/[^\d+]/g, ''))}">${esc(p.tel)}</a>` : ''}</li>`).join('')}</ul>` : ''}</section>`
    : lecture
    ? `<section class="c ok-c"><h2>✅ Déroulé accepté</h2><p>Lu et accepté par <b>${esc(r.nom)}</b> le ${esc(new Date(e.accepteLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }))}${equipe && e.accepteIp ? ` <small class="mu">(adresse IP ${esc(e.accepteIp)})</small>` : ''}.</p>${r.signature ? `<img class="sig" src="${esc(r.signature)}" alt="Signature">` : ''}${r.commentaire ? `<p class="mu">Remarque du client : « ${esc(r.commentaire)} »</p>` : ''}</section>`
    : annule ? '' : `<form id="fm" class="c" novalidate><h2>✍️ Votre accord</h2>
      <label class="ck"><input type="checkbox" name="accepte" required> J’ai lu ce déroulé et je m’engage à le respecter, et à le faire respecter par mes invités${e.cautionCents ? `, y compris la caution de ${esc(euros(e.cautionCents))}` : ''}.</label>
      <div class="f2"><div class="f"><label for="f-pre">Votre prénom <i>*</i></label><input id="f-pre" name="prenom" required value="${esc(String(e.nomClient || '').trim().split(/\s+/)[0] || '')}" autocomplete="given-name"></div>
      <div class="f"><label for="f-nom">Votre nom <i>*</i></label><input id="f-nom" name="nomFamille" required value="${esc(String(e.nomClient || '').trim().split(/\s+/).slice(1).join(' '))}" autocomplete="family-name"></div></div>
      <div class="f"><label for="f-com">Une question ou une remarque ? <small class="mu">(facultatif : votre contact chez nous la reçoit aussitôt)</small></label><textarea id="f-com" name="commentaire" rows="3"></textarea></div>
      <p id="err" class="err" role="alert" hidden></p>
      <button type="submit" class="bt" id="go">✅ J’accepte le déroulé</button></form>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Déroulé de votre événement · ${esc(M.nomM)}</title>
<style>
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f4eee2;font-family:Jost,Poppins,-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#22312a;font-size:16px;line-height:1.55}
main{max-width:820px;margin:0 auto;padding:18px 14px 60px}
.hd{background:#1d3b2f;color:#fff;border-radius:16px;padding:22px 24px;display:flex;gap:16px;align-items:center}
.hd img{width:54px;height:54px;border-radius:50%;background:#fff;padding:4px}.hd h1{font-family:Georgia,serif;font-weight:400;font-size:26px;margin:0;line-height:1.2}.hd p{margin:4px 0 0;color:#e8d6a8;font-size:14px}
.c{background:#fff;border:1px solid #e6dcc6;border-radius:14px;padding:18px 20px;margin-top:14px}
.c h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:#8a6a2f;margin:0 0 12px}
.inf{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.inf div{background:#fffaf0;border:1px solid #eadbb5;border-radius:10px;padding:9px 12px}.inf span{display:block;font-size:12.5px;color:#8a6a2f;font-weight:600}.inf b{font-weight:600}
.tx h3{font-family:Georgia,serif;font-weight:400;color:#1d3b2f;font-size:20px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1px solid #eadbb5}.tx h3:first-child{margin-top:0}
.tx ul{margin:0 0 10px;padding-left:22px}.tx li{margin:0 0 5px}.tx li::marker{color:#b08a4f}.tx p{margin:0 0 10px}
.f{display:flex;flex-direction:column;gap:5px;margin-top:12px}.f label{font-size:14px;font-weight:600}.f i{color:#b3402f;font-style:normal}
input,textarea{font:inherit;font-size:16px;padding:11px 12px;border:1.5px solid #cdbf9f;border-radius:10px;background:#fffdf8;color:#22312a;width:100%}
.ck{display:flex;gap:10px;align-items:flex-start;line-height:1.45;font-size:15.5px;font-weight:600}.ck input{width:22px;height:22px;flex:0 0 22px;margin-top:1px;accent-color:#1d3b2f}
.f2{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}@media(max-width:520px){.f2{grid-template-columns:1fr}}.pad{position:relative;border:1.5px dashed #b08a4f;border-radius:12px;background:#fff;touch-action:none}.pad canvas{display:block;width:100%;height:170px;border-radius:12px;cursor:crosshair}
.lnk{position:absolute;right:8px;top:8px;background:#fff;border:1px solid #d8c9a6;border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.bt{display:block;width:100%;margin-top:16px;background:#1d3b2f;color:#fff;border:0;border-radius:14px;padding:17px;font:inherit;font-size:18px;font-weight:700;cursor:pointer}.bt:disabled{opacity:.6}
.err{background:#fdecea;border:1px solid #e8b4ae;color:#8a1f17;border-radius:10px;padding:12px 14px;margin:14px 0 0;font-weight:600}
.mu{color:#6d736c;font-size:14px}.ok-c{border-color:#9cc9a8;background:#f3faf4}.sig{max-width:300px;width:100%;border-bottom:1px solid #cdbf9f;display:block;margin-top:6px}
.pr{display:flex;justify-content:flex-end;margin-top:12px}.pr button{font:inherit;border:1.5px solid #1d3b2f;background:#fff;color:#1d3b2f;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:600}
@media (max-width:640px){.hd h1{font-size:22px}.c{padding:16px 14px}}
${ACCES_CSS}
${PRESTA.CSS}
@media print{body{background:#fff}.pr,#fm{display:none}.c{break-inside:avoid;border-color:#ccc}.hd{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f}}
</style></head><body><main>
<header class="hd"><img src="${esc(M.logo)}" alt=""><div><h1>Déroulé de votre événement</h1><p>${esc([e.lieu, e.nomClient].filter(Boolean).join(' · ') || M.nomM)}</p></div></header>
<div class="pr"><button type="button" onclick="window.print()">🖨 Imprimer / PDF</button></div>
${annule ? '<section class="c"><h2>Déroulé annulé</h2><p>Ce déroulé a été remplacé ou annulé : appelez-nous si vous avez un doute.</p></section>' : ''}
${infos.length ? `<section class="c"><h2>📋 Votre événement</h2><div class="inf">${infos.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div></section>` : ''}
${PRESTA.html(e.prestation, { interne })}
${accesHtml({ ...e, token: e.token || token }, siteUrl)}
<section class="c tx">${texteHtml(e.texte)}</section>
${signe}
<p class="mu" style="text-align:center;margin-top:22px">${esc(M.nomM)}${M.tel ? ' · ' + esc(M.tel) : ''}${M.mail ? ' · ' + esc(M.mail) : ''}${e.commercial ? `<br>Votre contact : ${esc(e.commercial)}${e.telCommercial ? ' · ' + esc(e.telCommercial) : ''}` : ''}</p>
</main>
${ACCES_JS}
${lecture || annule || token === 'apercu' ? '' : `<script>
(function(){
var fm=document.getElementById('fm'),err=document.getElementById('err'),go=document.getElementById('go');
function montre(m){err.textContent=m;err.hidden=false;err.scrollIntoView({behavior:'smooth',block:'center'});}
fm.addEventListener('submit',async function(e){e.preventDefault();err.hidden=true;
  if(!fm.accepte.checked)return montre('Cochez la case « J’ai lu ce déroulé… ».');
  if(!fm.prenom.value.trim())return montre('Indiquez votre prénom.');
  if(!fm.nomFamille.value.trim())return montre('Indiquez votre nom.');
  go.disabled=true;go.textContent='Envoi…';
  try{var r=await fetch('/api/deroule/${esc(token)}',{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({accepte:true,prenom:fm.prenom.value,nomFamille:fm.nomFamille.value,commentaire:fm.commentaire.value})});var j=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');location.reload();}
  catch(x){go.disabled=false;go.textContent='✅ J’accepte le déroulé';montre(x.message||'Pas de réseau : réessayez.');}
});
})();
</script>`}
</body></html>`;
}

function lireAccord(b = {}) {
  if (!b.accepte) return { erreur: 'Cochez la case « J’ai lu ce déroulé… ».' };
  /* prénom + nom, plus de signature au doigt (Jean-Luc, 2026-12-13) ; « nom » seul accepté (anciennes pages ouvertes) */
  const prenom = ligne(b.prenom, 60), famille = ligne(b.nomFamille, 80), nom = [prenom, famille].filter(Boolean).join(' ') || ligne(b.nom, 120);
  if (('prenom' in b || 'nomFamille' in b) && !prenom) return { erreur: 'Indiquez votre prénom.' };
  if (('prenom' in b || 'nomFamille' in b) && !famille) return { erreur: 'Indiquez votre nom.' };
  if (!nom) return { erreur: 'Indiquez votre prénom et votre nom.' };
  return { reponse: { nom: nomPropre(nom) || nom, commentaire: str(b.commentaire, 1000) } };
}

/* rappel dû ? envoyé, pas accepté, pas encore rappelé, événement dans 0 à RAPPEL_JOURS jours, envoyé il y a plus de 24 h */
function rappelDu(e, aujourdhui, maintenant = Date.now()) {
  if (!e || e.reponse || e.statut === 'annule' || e.rappelLe || !estDate(e.date)) return false;
  const j = Math.round((new Date(e.date + 'T12:00:00Z') - new Date(aujourdhui + 'T12:00:00Z')) / 864e5);
  const dernier = (e.envois || []).map(x => Date.parse(x.at)).filter(Boolean).sort().pop() || 0;
  return j >= 0 && j <= RAPPEL_JOURS && maintenant - dernier > 864e5;
}

/* ---------- routes ---------- */
function routes(app, A, { visibles = async () => null, sameSite, json, wrap, audit, store, cat, brevo, SITE, ia, iaJson, signer, isTeam, publicWrites, alerterEquipe, chercherPersonnes = async () => [], prestationDe = async () => null, log = console }) {
  const listeM = async () => (await store.list('deroules')).map(x => x.data).filter(Boolean).sort((a, b) => (b.standard - a.standard) || String(a.titre).localeCompare(String(b.titre), 'fr'));
  const listeE = async () => (await store.list('deroulesEnvois')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const parToken = async t => /^[\w-]{16,40}$/.test(t || '') ? (await listeE()).find(e => e.token === t) || null : null;
  const pub = e => { const { reponse, ...x } = e; return { ...x, reponse: reponse ? { ...reponse, signature: undefined } : null, lien: SITE + '/deroule/' + e.token }; };
  const lieuxSite = async () => ((await cat.get()).lieux || []).map(l => ({ slug: l.slug, nom: l.nom, autresNoms: l.autresNoms || '', adresse: l.adresse || '', cp: l.cp || '', ville: l.ville || '', statut: l.statut || '' }));
  const noterClient = async (clientId, texte, par) => {
    if (!clientId) return;
    const c = await store.get('clients/' + clientId).catch(() => null);
    if (c) await store.set('clients/' + clientId, { ...c, journal: [...(c.journal || []), { id: rid(6), at: new Date().toISOString(), type: 'note', texte, par: par || '' }] });
  };

  /* réparation : un modèle standard ne garde aucun lieu (Jean-Luc, 2026-12-13 : « laisse juste Déroulé standard ») */
  let standardsRepares = false;
  async function reparerStandards() {
    if (standardsRepares) return; standardsRepares = true;
    for (const m of await listeM()) if (m.standard && (m.lieux || []).length) await store.set('deroules/' + m.id, { ...m, lieux: [] });
  }
  A.get('/deroules', wrap(async (req, res) => {
    await reparerStandards();
    const vis = await visibles(req), aVoir = e => !vis || !e.devisId || vis.devis.has(e.devisId); /* déroulés des clients d'un autre commercial cachés (Jean-Luc, 2026-12-30) */
    res.set('Cache-Control', 'no-store').json({ modeles: await listeM(), envois: (await listeE()).filter(aVoir).slice(0, 300).map(pub), lieux: await lieuxSite(), rubriques: RUBRIQUES, champs: CHAMPS, statuts: STATUTS, ia: !!ia?.actif, brevo: !!brevo.live, rappelJours: RAPPEL_JOURS });
  }));
  A.post('/deroules', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, avant = b.id ? await store.get('deroules/' + b.id) : null;
    if (b.id && !avant) return res.status(404).json({ error: 'Déroulé introuvable.' });
    const m = nettoyerModele(b, avant || { creeLe: new Date().toISOString(), par: req.ctx.name || '' });
    m.majLe = new Date().toISOString(); m.majPar = req.ctx.name || '';
    await store.set('deroules/' + m.id, m);
    audit(req.ctx, avant ? 'déroulé modifié' : 'déroulé créé', 'deroules/' + m.id, m.titre);
    res.json({ ok: true, modele: m });
  }));
  A.delete('/deroules/:id', sameSite, wrap(async (req, res) => {
    const m = await store.get('deroules/' + req.params.id);
    if (!m) return res.status(404).json({ error: 'Déroulé introuvable.' });
    await store.delete('deroules/' + m.id);
    audit(req.ctx, 'déroulé effacé', 'deroules/' + m.id, m.titre);
    res.json({ ok: true });
  }));
  /* import en vrac (Teamleader, copier-coller, fichier JSON) : un modèle par titre, rattaché au lieu si le nom est reconnu ;
     même titre déjà là → mis à jour seulement s'il n'a pas été retouché depuis (sinon gardé tel quel) */
  A.post('/deroules/import', sameSite, express_json_large(json), wrap(async (req, res) => {
    const L = Array.isArray(req.body?.deroules) ? req.body.deroules.map(x => ({ titre: ligne(x.titre, 160), texte: str(x.texte, 30000) })).filter(x => x.titre && x.texte) : lireImport(req.body?.texte);
    if (!L.length) return res.status(400).json({ error: 'Aucun déroulé trouvé : collez le texte (une ligne « ===== Titre » avant chaque déroulé) ou un fichier JSON.' });
    const lieux = await lieuxSite(), tous = await listeM(), lot = 'imp_' + rid(6);
    const r = { crees: 0, majs: 0, gardes: 0, dejaLa: [], rattaches: 0, nonRattaches: [] };
    for (const x of L.slice(0, 300)) {
      x.texte = balisesTeamleader(x.texte);
      const sansTitre = /^d[ée]roul[ée] import[ée]$/i.test(x.titre);
      /* même déroulé déjà là : par son titre Teamleader ; collé sans titre, seulement si c'est exactement le même texte
         (avant, tout collage sans titre retombait sur le premier « Déroulé importé » et n'était pas importé, 2026-12-13) */
      const deja = sansTitre ? tous.find(m => m.texteOrigine && m.texteOrigine.trim() === x.texte.trim()) : tous.find(m => !/^d[ée]roul[ée] import[ée]$/i.test(m.titreOrigine || '') && cleNom(m.titreOrigine || m.titre) === cleNom(x.titre));
      if (deja && deja.majPar && deja.majPar !== 'import') { r.gardes++; r.dejaLa.push(deja.titre); continue; }
      /* le modèle STANDARD ne se rattache à aucun lieu, même s'il en cite un dans son texte (Jean-Luc, 2026-12-13 : « Loft Seven » sur le standard) */
      const std = deja ? !!deja.standard : estStandard(x.titre);
      const dansTexte = !std && (sansTitre || !lieuxPourTitre(x.titre, lieux).length) ? lieuxDansTexte(x.texte.slice(0, 4000), lieux) : null;
      if (sansTitre && dansTexte) x.titre = dansTexte.nom;
      const slugs = deja?.lieux?.length ? deja.lieux : lieuxPourTitre(x.titre, lieux).length ? lieuxPourTitre(x.titre, lieux) : dansTexte ? [dansTexte.slug] : [];
      const nom = sansTitre && !dansTexte ? 'Déroulé à nommer' : nomDuTitre(x.titre);
      const m = nettoyerModele({ titre: deja?.titre || (dansTexte && sansTitre ? dansTexte.nom : nom && nom === nom.toUpperCase() ? nom.charAt(0).toUpperCase() + nom.slice(1).toLowerCase() : nom || x.titre), texte: x.texte, lieux: slugs, standard: deja ? deja.standard : estStandard(x.titre) }, deja || { creeLe: new Date().toISOString(), par: req.ctx.name || '' });
      Object.assign(m, { titreOrigine: x.titre, source: req.body?.source === 'teamleader' ? 'Teamleader' : 'Import', lot, majLe: new Date().toISOString(), majPar: 'import', texteOrigine: x.texte });
      await store.set('deroules/' + m.id, m);
      deja ? r.majs++ : r.crees++;
      if (m.lieux.length) r.rattaches++; else if (!m.standard) r.nonRattaches.push(m.titre);
    }
    audit(req.ctx, 'déroulés importés', 'deroules', `${r.crees} créés, ${r.majs} mis à jour, ${r.gardes} gardés`);
    res.json({ ok: true, ...r, lot });
  }));
  A.post('/deroules/import/:lot/annuler', sameSite, wrap(async (req, res) => {
    const L = (await listeM()).filter(m => m.lot === req.params.lot && m.majPar === 'import');
    for (const m of L) await store.delete('deroules/' + m.id);
    audit(req.ctx, 'import de déroulés annulé', 'deroules', `${L.length} effacés`);
    res.json({ ok: true, effaces: L.length });
  }));
  /* l'IA remet un modèle au format commun : proposition seulement (on relit avant d'enregistrer) */
  A.post('/deroules/:id/ia', sameSite, json, wrap(async (req, res) => {
    const m = await store.get('deroules/' + req.params.id);
    if (!m) return res.status(404).json({ error: 'Déroulé introuvable.' });
    if (!ia?.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée (clé ANTHROPIC_API_KEY dans Railway).' });
    const texte = balisesTeamleader(str(req.body?.texte, 30000) || m.texteOrigine || m.texte);
    try {
      const j = lireFormat(iaJson(await ia.demander(promptFormat({ ...m, texte }), { effort: 'low', maxTokens: 8000, usage: 'Déroulés (mise en forme)' })));
      if (!j) return res.status(502).json({ error: 'L’IA n’a pas renvoyé de texte : réessayez.' });
      if (req.body?.enregistrer) {
        const m2 = { ...m, ...j, formatIa: true, majLe: new Date().toISOString(), majPar: req.ctx.name || '' };
        if (m.cautionCents && j.cautionCents) m2.cautionCents = m.cautionCents; /* une caution déjà tapée reste */
        await store.set('deroules/' + m.id, m2);
        return res.json({ ok: true, modele: m2 });
      }
      res.json({ ok: true, proposition: j });
    } catch (e) { res.status(502).json({ error: e.texte || 'L’IA n’a pas répondu : réessayez.' }); }
  }));

  A.post('/deroules/ia-ajout', sameSite, json, wrap(async (req, res) => {
    const texte = str(req.body?.texte, 30000), ajout = str(req.body?.ajout, 4000);
    if (!ajout) return res.status(400).json({ error: 'Écrivez d’abord ce que vous voulez ajouter au déroulé.' });
    if (!ia?.actif) return res.status(503).json({ error: 'L’IA n’est pas branchée (clé ANTHROPIC_API_KEY dans Railway).' });
    try {
      const j = iaJson(await ia.demander(promptAjout(balisesTeamleader(texte), ajout), { effort: 'low', maxTokens: 8000, usage: 'Déroulés (ajout)' }));
      const t = str(j?.texte, 30000);
      if (!t) return res.status(502).json({ error: 'L’IA n’a pas renvoyé de texte : réessayez.' });
      res.json({ ok: true, texte: t, resume: ligne(j.resume, 400) });
    } catch (e) { res.status(502).json({ error: e.texte || 'L’IA n’a pas répondu : réessayez.' }); }
  }));

  /* ---------- envoyer un déroulé depuis un devis ---------- */
  /* n° tapé (« D-2026-0123 », « 0123 », n° de facture du bon de préparation) → id du devis (Jean-Luc, 2026-12-13) */
  const cleNum = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function devisParNumero(numero) {
    const q = cleNum(numero); if (!q) return null;
    const D = (await store.list('devis')).map(x => x.data).filter(d => d?.id && d.numero);
    const exact = D.find(d => cleNum(d.numero) === q); if (exact) return exact.id;
    const bons = (await store.list('prepas')).map(x => x.data).filter(Boolean);
    const parFacture = bons.find(b => b.factureNumero && cleNum(b.factureNumero) === q); if (parFacture) return parFacture.devisId || parFacture.id;
    /* seulement les derniers chiffres (« 123 », « 0123 », « 12345 ») : le dernier groupe de chiffres du n° ; si plusieurs années, le plus récent (Jean-Luc, 2026-12-13) */
    if (/^\d+$/.test(q)) { const fin = D.filter(d => +(String(d.numero).match(/(\d+)\D*$/) || [])[1] === +q).sort((a, b) => String(b.numero).localeCompare(String(a.numero), 'fr', { numeric: true }) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); if (fin.length) return fin[0].id; }
    return null;
  }
  async function contexte(devisId) {
    const d = devisId ? await store.get('devis/' + devisId) : null;
    const c = await cat.get();
    const client = d?.clientId ? await store.get('clients/' + d.clientId).catch(() => null) : null;
    const views = require('./views');
    const lieux = d ? views.lieuxDuDevis(c, d) : [];
    return { d, client, lieu: lieux[0] || null, lieux };
  }
  A.get('/deroules/preparer', wrap(async (req, res) => {
    let devisId = String(req.query.devis || '');
    if (!devisId && req.query.numero) { devisId = await devisParNumero(req.query.numero); if (!devisId) return res.status(404).json({ error: `Aucun devis ni bon de préparation n° « ${String(req.query.numero).slice(0, 40)} ».` }); }
    const { d, client, lieu, lieux } = await contexte(devisId), vis = await visibles(req);
    if (devisId && (!d || (vis && !vis.devis.has(d.id)))) return res.status(404).json({ error: 'Devis introuvable.' });
    const modeles = await listeM();
    const m = req.query.modele ? modeles.find(x => x.id === req.query.modele) : modelePour(modeles, lieux.map(l => l.slug));
    const ev = d?.evenement || {};
    const envoi = {
      devisId: d?.id || '', devisNumero: d?.numero || '', clientId: d?.clientId || '', modeleId: m?.id || '', modeleTitre: m?.titre || '',
      nomClient: nomPropre(client?.nom || '') || '', email: client?.email || '', tel: client?.tel || '', telAutre: client?.telAutre || '',
      date: ev.date || '', nature: ev.type || '', heureArrivee: m?.heureArrivee || '', heureFin: m?.heureFin || '', invites: ev.invites || '',
      lieu: lieu?.nom || ev.lieu || '', rue: (lieu || ev).adresse || '', cp: (lieu || ev).cp || '', ville: (lieu || ev).ville || '', adresse: adresseDe(lieu || ev),
      cautionCents: m?.cautionCents || 0, commercial: d?.commercial?.nom || req.ctx.name || '', telCommercial: d?.commercial?.tel || '',
      proprietaire: lieu?.proprietaire || '', telProprietaire: lieu?.telProprietaire || '',
    };
    /* régisseur(s) : ceux du bon de commande (Prépa de commande › Équipe), jamais sur la fiche client (Jean-Luc, 2026-12-13) */
    const bon = d ? await store.get('prepas/' + d.id).catch(() => null) : null;
    const regs = (bon?.regisseurs || []).filter(x => x?.nom);
    /* nom et téléphone séparés : balises ((REGISSEUR)) et ((TELEPHONE_REGISSEUR)) (Jean-Luc, 2026-12-13) */
    envoi.regisseur = regs.map(x => x.nom).join(', ');
    envoi.telRegisseur = regs.filter(x => x.tel).map(x => regs.length > 1 ? `${x.nom.split(' ')[0]} : ${x.tel}` : x.tel).join(', ');
    /* « Partir du bon de préparation » (par défaut s'il existe) : ses informations remplacent celles du devis quand elles sont remplies */
    const source = bon && req.query.source !== 'devis' ? 'bon' : 'devis';
    if (source === 'bon') {
      const be = bon.evenement || {}, bc = bon.client || {}, adr = adresseDe(be);
      if (be.type) envoi.nature = be.type; if (be.date) envoi.date = be.date; if (be.invites) envoi.invites = be.invites;
      if (be.lieu) envoi.lieu = be.lieu; if (adr) Object.assign(envoi, { adresse: adr, rue: be.adresse || '', cp: be.cp || '', ville: be.ville || '' });
      if (bc.nom && !envoi.nomClient) envoi.nomClient = bc.nom; if (bc.tel && !envoi.tel) envoi.tel = bc.tel; if (bc.email && !envoi.email) envoi.email = bc.email;
      if (bon.caution?.oui && bon.caution.montantCents) envoi.cautionCents = bon.caution.montantCents;
    }
    envoi.source = source;
    /* 👥 équipe de la prestation : participants du bon de commande ; portable ou e-mail manquant cherché dans le fichier (équipe, prestataires, contacts) */
    envoi.equipe = equipeDuBon(bon);
    for (const p of envoi.equipe) {
      if (p.tel && p.email) continue;
      const t = (await chercherPersonnes(p.nom).catch(() => [])).find(x => cleP(x.nom) === cleP(p.nom));
      if (t) { if (!p.tel && t.tel) { p.tel = t.tel; p.trouve = true; } if (!p.email && t.email) { p.email = String(t.email).toLowerCase(); p.trouve = true; } }
    }
    /* 🎁 ce que comprend la prestation, repris du bon de commande (sinon du devis) */
    const pre = d ? await prestationDe(d.id, source) : null;
    if (pre) envoi.prestation = pre.prestation;
    const deja = d ? (await listeE()).filter(e => e.devisId === d.id).map(pub) : [];
    res.set('Cache-Control', 'no-store').json({ envoi, source, bonTrouve: !!bon, alertesPrestation: pre?.alertes || [], modele: m || null, lieuTrouve: !!lieu, lieuxDevis: lieux.map(l => l.nom), deja, modeles: modeles.map(x => ({ id: x.id, titre: x.titre, standard: !!x.standard, lieux: x.lieux })) });
  }));
  /* « ↺ Reprendre du bon de commande » : relu à l'instant, rien n'est enregistré */
  A.get('/deroules/prestation', wrap(async (req, res) => {
    const d = req.query.devis ? await store.get('devis/' + String(req.query.devis)) : null, vis = await visibles(req);
    if (!d || (vis && !vis.devis.has(String(req.query.devis)))) return res.status(404).json({ error: 'Devis introuvable.' });
    res.set('Cache-Control', 'no-store').json(await prestationDe(String(req.query.devis), req.query.source === 'devis' ? 'devis' : 'bon') || { prestation: null, alertes: [] });
  }));
  /* texte rempli à partir d'un modèle et des cases (aperçu, sans rien enregistrer) */
  A.post('/deroules/remplir', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, m = b.modeleId ? await store.get('deroules/' + b.modeleId) : null;
    const e = nettoyerEnvoi(b);
    const texte = remplir(m?.texte || '', valeurs({ envoi: e }));
    res.json({ ok: true, texte, manque: resteACompleter(texte) });
  }));
  function nettoyerEnvoi(b = {}) {
    return {
      devisId: ligne(b.devisId, 60), devisNumero: ligne(b.devisNumero, 40), clientId: ligne(b.clientId, 60), modeleId: ligne(b.modeleId, 60), modeleTitre: ligne(b.modeleTitre, 160),
      nomClient: nomPropre(ligne(b.nomClient, 120)) || ligne(b.nomClient, 120), email: ligne(b.email, 160).toLowerCase(), tel: ligne(b.tel, 40), telAutre: ligne(b.telAutre, 40),
      date: estDate(b.date) ? b.date : '', nature: ligne(b.nature, 80), heureArrivee: ligne(b.heureArrivee, 20), heureFin: ligne(b.heureFin, 20), invites: ligne(b.invites, 10),
      lieu: ligne(b.lieu, 160), ...('rue' in b || 'cp' in b || 'ville' in b ? { rue: ligne(b.rue, 200), cp: ligne(b.cp, 10), ville: ligne(b.ville, 80), adresse: adresseDe({ adresse: ligne(b.rue, 200), cp: ligne(b.cp, 10), ville: ligne(b.ville, 80) }) } : { adresse: ligne(b.adresse, 300) }), cautionCents: 'caution' in b ? cents(b.caution) : Math.max(0, Math.round(+b.cautionCents || 0)),
      regisseur: ligne(b.regisseur, 200), telRegisseur: ligne(b.telRegisseur, 120), commercial: ligne(b.commercial, 120), telCommercial: ligne(b.telCommercial, 40), proprietaire: ligne(b.proprietaire, 120), telProprietaire: ligne(b.telProprietaire, 40), texte: str(b.texte, 40000), equipe: nettoyerEquipe(b.equipe), ...(b.prestation ? { prestation: PRESTA.nettoyer(b.prestation) } : {}),
    };
  }
  async function envoyer(e, ctx, { rappel = false } = {}) {
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {}, lien = SITE + '/deroule/' + e.token;
    const envoi = { at: new Date().toISOString(), par: rappel ? 'rappel automatique' : ctx?.name || '', rappel, test: !brevo.live };
    if (isEmail(e.email) && e.canalEmail !== false) {
      const html = emailHtml({ e, R, lien, rappel, siteUrl: SITE });
      const r = await brevo.sendEmail({ signature: rappel ? false : ctx, to: e.email, name: e.nomClient, replyTo: e.parEmail || E.email || R.email, subject: `${rappel ? 'Rappel : ' : ''}Déroulé de votre événement${e.lieu ? ' · ' + e.lieu : ''}`, html: signer && !rappel ? await signer(html, { signature: ctx }) : html, text: `Bonjour,\n\nVoici le déroulé de votre événement${e.lieu ? ' à ' + e.lieu : ''}, à lire et accepter en ligne : ${lien}\n\nMagnolia Traiteur` }).catch(x => ({ error: x.message }));
      envoi.email = e.email; envoi.emailOk = !r?.error && !r?.skipped; if (!envoi.emailOk) envoi.erreur = r?.error || r?.skipped || '';
    }
    if (e.tel && e.canalSms !== false) {
      const r = await brevo.sendSms({ to: e.tel, content: smsTexte(e, lien, rappel), lien: false }).catch(x => ({ error: x.message }));
      envoi.tel = e.tel; envoi.smsOk = !r?.error && !r?.skipped; if (!envoi.smsOk) envoi.erreur = [envoi.erreur, r?.error || r?.skipped].filter(Boolean).join(' · ');
    }
    return envoi;
  }
  /* 💾 brouillons de l'écran « Envoyer un déroulé » (Jean-Luc, 2026-12-13 : tout revenait à zéro en changeant d'écran) */
  const listeB = async () => (await store.list('deroulesBrouillons')).map(x => x.data).filter(Boolean).sort((a, b) => String(b.majLe).localeCompare(String(a.majLe)));
  A.get('/deroules/brouillons', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json({ brouillons: await (async () => { const vis = await visibles(req); return (await listeB()).filter(e => !vis || !e.devisId || vis.devis.has(e.devisId)).slice(0, 60); })() })));
  A.get('/deroules/brouillons/:id', wrap(async (req, res) => { const x = await store.get('deroulesBrouillons/' + req.params.id); if (!x) return res.status(404).json({ error: 'Brouillon introuvable (déjà envoyé ou supprimé ?).' }); res.set('Cache-Control', 'no-store').json(x); }));
  A.post('/deroules/brouillons', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, avant = b.brouillonId ? await store.get('deroulesBrouillons/' + ligne(b.brouillonId, 60)) : null;
    const x = { ...nettoyerEnvoi(b), canalEmail: b.canalEmail !== false, canalSms: b.canalSms !== false, id: avant?.id || 'dbr_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x'), creeLe: avant?.creeLe || new Date().toISOString(), majLe: new Date().toISOString(), par: req.ctx.name || '', parId: req.ctx.uid || '' };
    await store.set('deroulesBrouillons/' + x.id, x);
    res.json({ ok: true, id: x.id, majLe: x.majLe });
  }));
  A.delete('/deroules/brouillons/:id', sameSite, wrap(async (req, res) => { await store.delete('deroulesBrouillons/' + req.params.id).catch(() => {}); res.json({ ok: true }); }));
  A.post('/deroules/envois', sameSite, json, wrap(async (req, res) => {
    const b = req.body || {}, e = nettoyerEnvoi(b);
    if (!e.texte) return res.status(400).json({ error: 'Le déroulé est vide : choisissez un modèle.' });
    const manque = resteACompleter(e.texte);
    if (manque.length && !b.forcer) return res.status(400).json({ error: 'À compléter dans le texte : ' + manque.join(', ') + '. Remplissez les cases au-dessus, ou corrigez le texte.', manque });
    e.canalEmail = b.email !== false && b.canalEmail !== false; e.canalSms = b.sms !== false && b.canalSms !== false;
    /* aperçu « comme le client » : l'e-mail, la page du déroulé et le SMS, rien n'est envoyé (Jean-Luc, 2026-12-13) */
    if (b.apercu) {
      const R = (await cat.get()).reglages || {}, lien = SITE + '/deroule/apercu';
      return res.json({ ok: true, html: pageHtml({ e: { ...e, statut: 'envoye' }, R, token: 'apercu', siteUrl: SITE }), email: emailHtml({ e, R, lien, siteUrl: SITE }), sms: smsTexte(e, lien), manque });
    }
    if (!(e.canalEmail && isEmail(e.email)) && !(e.canalSms && e.tel)) return res.status(400).json({ error: 'Indiquez l’e-mail ou le portable du client.' });
    const x = { ...e, id: 'den_' + rid(8).replace(/[^A-Za-z0-9]/g, 'x'), token: rid(20).replace(/[^\w-]/g, 'x'), statut: 'envoye', createdAt: new Date().toISOString(), par: req.ctx.name || '', parEmail: req.ctx.email || '', parId: req.ctx.uid || '', envois: [] };
    const envoi = await envoyer(x, req.ctx);
    if (!envoi.emailOk && !envoi.smsOk) return res.status(502).json({ error: 'Le déroulé n’est pas parti : ' + (envoi.erreur || 'erreur d’envoi') + '.' });
    x.envois.push(envoi);
    /* 👥 puis chaque participant de la prestation, séparément (jamais en copie du client) */
    x.tokenEquipe = rid(20).replace(/[^\w-]/g, 'x');
    const lienEq = SITE + '/deroule-equipe/' + x.tokenEquipe, Rg = (await cat.get()).reglages || {};
    x.envoisEquipe = [];
    for (const p of x.equipe.filter(p => p.envoyer)) {
      const o = { nom: p.nom, role: p.role, at: new Date().toISOString() };
      if (isEmail(p.email)) { const html = emailEquipeHtml({ e: x, p, R: Rg, siteUrl: SITE, lien: lienEq }); const r = await brevo.sendEmail({ signature: req.ctx, to: p.email, name: p.nom, replyTo: req.ctx.email || undefined, subject: `Déroulé de la prestation${x.date ? ' du ' + jjmm(x.date) : ''}${x.lieu ? ' · ' + x.lieu : ''}`, html: signer ? await signer(html, { signature: req.ctx }) : html, text: `Bonjour, voici le déroulé de la prestation : ${lienEq}` }).catch(er => ({ error: er.message })); o.emailOk = !r?.error && !r?.skipped; }
      if (p.tel) { const r = await brevo.sendSms({ to: p.tel, content: smsEquipe(x, p, lienEq) }).catch(er => ({ error: er.message })); o.smsOk = !r?.error && !r?.skipped; }
      x.envoisEquipe.push(o);
    }
    /* un nouvel envoi pour le même devis remplace l'ancien non accepté */
    for (const o of (await listeE()).filter(o => o.devisId && o.devisId === x.devisId && !o.reponse && o.statut !== 'annule')) await store.set('deroulesEnvois/' + o.id, { ...o, statut: 'annule', annuleLe: x.createdAt, remplacePar: x.id });
    await store.set('deroulesEnvois/' + x.id, x);
    if (b.brouillonId) await store.delete('deroulesBrouillons/' + ligne(b.brouillonId, 60)).catch(() => {}); /* envoyé : le brouillon disparaît */
    await noterClient(x.clientId, `📋 Déroulé envoyé${x.lieu ? ' (' + x.lieu + ')' : ''} par ${[envoi.emailOk && 'e-mail', envoi.smsOk && 'SMS'].filter(Boolean).join(' et ')}${x.cautionCents ? ' · caution ' + euros(x.cautionCents) : ''}`, req.ctx.name);
    audit(req.ctx, 'déroulé envoyé', 'deroulesEnvois/' + x.id, `${x.nomClient} · ${x.lieu} · ${x.date}`);
    const eqOk = x.envoisEquipe.filter(o => o.emailOk || o.smsOk);
    if (eqOk.length) await noterClient(x.clientId, `👥 Déroulé envoyé à l’équipe de la prestation (interne) : ${eqOk.map(o => o.nom).join(', ')}`, req.ctx.name);
    res.json({ ok: true, envoi: pub(x), resultat: envoi, equipe: x.envoisEquipe, brevo: !!brevo.live });
  }));
  A.post('/deroules/envois/:id/renvoyer', sameSite, json, wrap(async (req, res) => {
    const x = await store.get('deroulesEnvois/' + req.params.id);
    if (!x || x.statut === 'annule') return res.status(404).json({ error: 'Déroulé introuvable ou annulé.' });
    const envoi = await envoyer(x, req.ctx);
    if (!envoi.emailOk && !envoi.smsOk) return res.status(502).json({ error: 'Pas parti : ' + (envoi.erreur || 'erreur d’envoi') });
    await store.set('deroulesEnvois/' + x.id, { ...x, envois: [...(x.envois || []), envoi].slice(-20) });
    res.json({ ok: true, resultat: envoi });
  }));
  /* 🚨 changement de régisseur / de personnel : SMS et/ou e-mail au client, déroulé et bon de commande mis à jour, noté dans l'historique */
  A.post('/deroules/envois/:id/changement', sameSite, json, wrap(async (req, res) => {
    const x = await store.get('deroulesEnvois/' + req.params.id);
    if (!x || x.statut === 'annule') return res.status(404).json({ error: 'Déroulé introuvable ou annulé.' });
    const b = req.body || {}, role = b.role === 'personnel' ? 'personnel' : 'regisseur';
    const nom = nomPropre(ligne(b.nom, 120)) || ligne(b.nom, 120), tel = ligne(b.tel, 40);
    /* textes pré-rédigés pour la fenêtre (rien n'est envoyé) */
    if (b.apercu) return res.json({ ok: true, texteSms: smsChangement(x, { role, nom, tel }), texteEmail: emailChangement(x, { role, nom, tel }) });
    if (!nom || !tel) return res.status(400).json({ error: 'Indiquez le nom et le portable de la personne qui prend le relais.' });
    const parSms = b.sms !== false, parEmail = b.email !== false;
    if (!(parSms && x.tel) && !(parEmail && isEmail(x.email))) return res.status(400).json({ error: 'Cochez SMS ou e-mail (le client doit avoir un portable ou un e-mail sur le déroulé).' });
    const v = { role, nom, tel };
    const tSms = str(b.texteSms, 600) || smsChangement(x, v), tMail = str(b.texteEmail, 6000) || emailChangement(x, v);
    if (/\[(nom|portable)\]/.test(tSms + tMail)) return res.status(400).json({ error: 'Le message contient encore [nom] ou [portable] : complétez-le.' });
    const R = (await cat.get()).reglages || {}, E = R.entreprise || {}, lien = SITE + '/deroule/' + x.token;
    const r = { at: new Date().toISOString(), par: req.ctx.name || '', role, nom, tel, avant: { nom: x.regisseur || '', tel: x.telRegisseur || '' }, test: !brevo.live };
    if (parEmail && isEmail(x.email)) {
      const html = emailChangementHtml({ texte: tMail, R, siteUrl: SITE, lien });
      const o = await brevo.sendEmail({ signature: req.ctx, to: x.email, name: x.nomClient, replyTo: req.ctx.email || E.email || R.email, subject: role === 'personnel' ? 'Changement de contact pour votre événement' : 'Changement de régisseur pour votre événement', html: signer ? await signer(html, { signature: req.ctx }) : html, text: tMail }).catch(er => ({ error: er.message }));
      r.email = x.email; r.emailOk = !o?.error && !o?.skipped; if (!r.emailOk) r.erreur = o?.error || o?.skipped || '';
    }
    if (parSms && x.tel) {
      const o = await brevo.sendSms({ to: x.tel, content: tSms }).catch(er => ({ error: er.message }));
      r.sms = x.tel; r.smsOk = !o?.error && !o?.skipped; if (!r.smsOk) r.erreur = [r.erreur, o?.error || o?.skipped].filter(Boolean).join(' · ');
    }
    if (!r.emailOk && !r.smsOk) return res.status(502).json({ error: 'Le message n’est pas parti : ' + (r.erreur || 'erreur d’envoi') + '.' });
    r.texteSms = r.smsOk ? tSms : ''; r.texteEmail = r.emailOk ? tMail : '';
    const x2 = { ...x, changements: [...(x.changements || []), r].slice(-20) };
    if (role === 'regisseur') Object.assign(x2, { regisseur: nom, telRegisseur: tel, texte: remplacerDansTexte(x.texte, [x.telRegisseur, x.regisseur], [tel, nom]) });
    await store.set('deroulesEnvois/' + x.id, x2);
    /* le bon de commande suit : le nouveau régisseur remplace l'ancien (Bon de commande › Équipe) */
    if (role === 'regisseur' && x.devisId) { const bon = await store.get('prepas/' + x.devisId).catch(() => null); if (bon) await store.set('prepas/' + x.devisId, { ...bon, regisseurs: [{ nom, tel, email: '' }], updatedAt: r.at, majPar: req.ctx.name || '' }); }
    await noterClient(x.clientId, `🚨 Changement de ${role === 'personnel' ? 'personnel' : 'régisseur'} annoncé au client par ${[r.smsOk && 'SMS', r.emailOk && 'e-mail'].filter(Boolean).join(' et ')} : ${r.avant.nom ? r.avant.nom + ' → ' : ''}${nom} (${tel})`, req.ctx.name);
    audit(req.ctx, `changement de ${role === 'personnel' ? 'personnel' : 'régisseur'} envoyé au client`, 'deroulesEnvois/' + x.id, `${x.nomClient} · ${nom} ${tel}`);
    res.json({ ok: true, resultat: r, envoi: pub(x2), brevo: !!brevo.live });
  }));
  A.delete('/deroules/envois/:id', sameSite, wrap(async (req, res) => {
    const x = await store.get('deroulesEnvois/' + req.params.id);
    if (!x) return res.status(404).json({ error: 'Déroulé introuvable.' });
    await store.set('deroulesEnvois/' + x.id, { ...x, statut: 'annule', annuleLe: new Date().toISOString(), annulePar: req.ctx.name || '' });
    audit(req.ctx, 'déroulé annulé', 'deroulesEnvois/' + x.id, x.nomClient);
    res.json({ ok: true });
  }));

  /* ---------- la page du client ---------- */
  app.get('/deroule/:token', wrap(async (req, res, next) => {
    const R = (await cat.get()).reglages || {};
    const e = await parToken(req.params.token);
    if (!e) return next();
    if (!isTeam(req) && !e.reponse && e.statut === 'envoye') await store.set('deroulesEnvois/' + e.id, { ...e, statut: 'vu', vuLe: new Date().toISOString() });
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(pageHtml({ e, R, token: e.token, siteUrl: SITE, equipe: isTeam(req) }));
  }));
  app.get('/deroule-equipe/:token', wrap(async (req, res, next) => {
    const t = req.params.token; if (!/^[\w-]{16,40}$/.test(t)) return next();
    const e = (await listeE()).find(x => x.tokenEquipe === t);
    if (!e) return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(pageHtml({ e, R: (await cat.get()).reglages || {}, token: e.token, siteUrl: SITE, interne: true }));
  }));
  app.get('/acces/:token', wrap(async (req, res, next) => {
    const e = await parToken(req.params.token);
    if (!e || e.statut === 'annule') return next();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(pageAcces({ e, R: (await cat.get()).reglages || {}, siteUrl: SITE }));
  }));
  app.post('/api/deroule/:token', sameSite, require('express').json({ limit: '1mb' }), wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const e = await parToken(req.params.token);
    if (!e || e.statut === 'annule') return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (e.reponse) return res.status(409).json({ error: 'Ce déroulé est déjà accepté.' });
    const x = lireAccord(req.body || {});
    if (x.erreur) return res.status(400).json({ error: x.erreur });
    const e2 = { ...e, reponse: x.reponse, statut: 'accepte', accepteLe: new Date().toISOString(), accepteIp: req.ip || '' };
    await store.set('deroulesEnvois/' + e.id, e2);
    await noterClient(e.clientId, `✅ Déroulé accepté en ligne par ${x.reponse.nom}${x.reponse.commentaire ? ' · remarque : « ' + x.reponse.commentaire + ' »' : ''}`, 'client');
    const sms = `Deroule accepte par ${x.reponse.nom}${e.lieu ? ' (' + e.lieu + ')' : ''}${e.date ? ' pour le ' + e.date.split('-').reverse().join('/') : ''}${x.reponse.commentaire ? '. Remarque : ' + x.reponse.commentaire.slice(0, 120) : ''}`;
    const html = `<p>${esc(sms)}</p><p><a href="${esc(SITE + '/deroule/' + e.token)}">Voir le déroulé accepté</a> · <a href="${esc(SITE + '/admin#/deroules/envoyes')}">Déroulés envoyés</a></p>`;
    try {
      if (isEmail(e.parEmail)) await brevo.sendEmail({ signature: false, to: e.parEmail, name: e.par, subject: `Déroulé accepté : ${x.reponse.nom}`, html, text: sms });
      else await alerterEquipe(`Déroulé accepté : ${x.reponse.nom}`, html, sms);
      /* une question ou une remarque du client : SMS au commercial du déroulé pour qu'il rappelle (Jean-Luc, 2026-12-13) */
      if (x.reponse.commentaire && e.telCommercial) await brevo.sendSms({ to: e.telCommercial, content: sms.slice(0, 300) + ' - magnoliatraiteur.fr', lien: false });
    } catch (err) { log.error?.(err); }
    res.json({ ok: true });
  }));

  /* ---------- rappel automatique ---------- */
  async function tour() {
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const h = +new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit' }).slice(0, 2);
    if (h < 9 || h >= 20) return 0; /* jamais la nuit */
    let n = 0;
    for (const e of await listeE()) {
      if (!rappelDu(e, auj)) continue;
      if (e.devisId && (await store.get('devis/' + e.devisId))?.statut === 'refuse') continue; /* prestation annulée (2026-12-23) : aucun rappel au client */
      const envoi = await envoyer(e, null, { rappel: true });
      await store.set('deroulesEnvois/' + e.id, { ...e, rappelLe: new Date().toISOString(), envois: [...(e.envois || []), envoi].slice(-20) });
      await noterClient(e.clientId, '🔔 Rappel automatique : déroulé pas encore accepté', 'rappel automatique');
      n++;
    }
    return n;
  }
  return { tour };
}
/* l'import peut être gros (50 déroulés) : le json du serveur (2 Mo) suffit, on le garde */
function express_json_large(json) { return json; }

module.exports = { equipeDuBon, nettoyerEquipe, smsEquipe, emailEquipeHtml, smsChangement, emailChangement, emailChangementHtml, remplacerDansTexte, ROLES_CHANGEMENT, lignesEnBlocs, accesHtml, pageAcces, mapsLien, parkingsLien, promptAjout, lieuxDansTexte, balisesTeamleader, RUBRIQUES, CHAMPS, STATUTS, RAPPEL_JOURS, nomDuTitre, lieuxPourTitre, estStandard, nettoyerModele, modelePour, valeurs, remplir, resteACompleter, texteHtml, promptFormat, lireFormat, lireImport, emailHtml, smsTexte, pageHtml, lireAccord, rappelDu, routes };
