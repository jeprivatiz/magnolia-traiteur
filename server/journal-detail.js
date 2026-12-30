'use strict';
/*
 * Détail des lignes de « Qui a fait quoi » (Jean-Luc, 2026-12-30 : « quand je vois Barbara action voix, on ne sait pas ce qui a été
 * demandé ; est-ce possible, quand on clique dessus, de savoir quelle était la requête ? »).
 * - Une phrase claire à la place de « barbara : action ».
 * - _auditDetail/<n> (même numéro que la ligne) : ce qui a été demandé ou changé. À part du journal chaîné, qui ne change pas.
 * - Les échanges techniques (voix qui lit la réponse, vidéo, sauvegarde de la conversation) ne sont pas des actions : ni notés, ni montrés.
 * - Questions à Barbara : lues par le propriétaire seulement (compte ADMIN_EMAIL). Le carnet « Ce que Barbara sait de moi » reste privé,
 *   comme promis à chacun à l'écran : une demande « retiens que… » n'est jamais montrée. Idem Mes tâches et la boîte Gmail personnelle.
 */
const COL = '_auditDetail';
const str = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').slice(0, n).trim();
const sansAccent = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const TECHNIQUE = /^\/(barbara\/(voix|avatar\/(jeton|minutes|panne)|conversations(\/recherche)?)|voix\/(essai|etat)|stocks\/(voix|empreintes)|actions\/medias\/usages|actions\/presence|(gmail)\/synchroniser)$/;
const technique = chemin => TECHNIQUE.test(String(chemin || ''));
const estQuestion = chemin => String(chemin || '') === '/barbara';
/* contenu personnel : la ligne reste, son contenu n'est ni gardé ni montré */
const PERSONNEL = /^\/(barbara\/memo|taches|gmail|moi|google)(\/|$)/;

/* phrase de chaque adresse sans ligne à elle dans le journal */
const PHRASES = [
  [/^\/barbara$/, 'a posé une question à Barbara'],
  [/^\/barbara\/document$/, 'a envoyé un document à Barbara'],
  [/^\/barbara\/memo$/, 'a complété son carnet personnel Barbara'],
  [/^\/barbara\/photo-(produit|web)$/, 'a ajouté une photo de produit avec Barbara'],
  [/^\/barbara\/appels\/[^/]+\/resumer$/, 'a fait résumer un appel par Barbara'],
  [/^\/barbara\/appels\/[^/]+\/client$/, 'a relié un appel à un client'],
  [/^\/barbara(-avatar|\/avatar)/, 'a réglé la vidéo de Barbara'],
  [/^\/ia\/fiche$/, 'a fait lire une demande de client à l’IA'],
  [/^\/ia\/produits$/, 'a fait composer un devis par l’IA'],
  [/^\/ia\/modifier-devis$/, 'a demandé à l’IA de modifier un devis'],
  [/^\/ia\/texte-produit$/, 'a fait écrire un texte de produit par l’IA'],
  [/^\/ia\/seo$/, 'a fait écrire un texte Google par l’IA'],
  [/^\/ia\/relance$/, 'a fait écrire une relance par l’IA'],
  [/^\/ia\/diffusion-(email|sms)$/, 'a fait écrire un envoi groupé par l’IA'],
  [/^\/actions\/commande-ia$/, 'a créé un devis avec l’IA'],
  [/^\/boite\/[^/]+\/ia-reponse$/, 'a fait écrire une réponse e-mail par l’IA'],
  [/^\/boite\/[^/]+\/en-cours$/, 'a classé un e-mail en opportunité en cours'],
  [/^\/boite\/[^/]+\/tache$/, 'a créé une tâche depuis un e-mail'],
  [/^\/prepa\/[^/]+\/ia$/, 'a fait écrire un message par l’IA (bon de commande)'],
  [/^\/prepa\/[^/]+\/ligne$/, 'a modifié une ligne d’un bon de commande'],
  [/^\/deroules\/[^/]+\/ia$|^\/deroules\/ia-ajout$/, 'a fait écrire un déroulé par l’IA'],
  [/^\/deroules\/envois\/[^/]+\/renvoyer$/, 'a renvoyé un déroulé'],
  [/^\/deroules/, 'a travaillé sur un déroulé client'],
  [/^\/bons\/lettre-ia$/, 'a fait écrire une lettre de bon d’achat par l’IA'],
  [/^\/stocks\/dictee$/, 'a dicté un mouvement de stock'],
  [/^\/stocks\/question$/, 'a posé une question sur le stock'],
  [/^\/stocks\/commandes\/[^/]+\/sortie$/, 'a sorti du stock pour une commande'],
  [/^\/stocks\/tableau\/xlsx$/, 'a téléchargé le tableau des stocks'],
  [/^\/plateaux\/prets\/dicter$/, 'a dicté une commande de plateaux prêtés'],
  [/^\/plateaux\/[^/]+\/facture$/, 'a préparé la facture d’une commande de plateaux repas'],
  [/^\/actions\/heures-sup\/dictee$/, 'a dicté des heures de travail'],
  [/^\/actions\/heures-sup$/, 'a noté des heures de travail'],
  [/^\/actions\/upload$/, 'a envoyé une photo ou un fichier'],
  [/^\/actions\/adresses-devis\//, 'a changé les adresses d’un devis'],
  [/^\/actions\/envoyer-facture\//, 'a envoyé une facture'],
  [/^\/actions\/relancer-facture\//, 'a relancé une facture'],
  [/^\/actions\/reglement-devis\//, 'a enregistré un règlement sur un devis'],
  [/^\/actions\/rappel-sms\//, 'a envoyé un SMS de rappel'],
  [/^\/actions\/rappel-traite\//, 'a marqué un rappel client comme fait'],
  [/^\/actions\/(depenses|factures-recues)/, 'a travaillé sur les dépenses'],
  [/^\/envois-a-valider\/[^/]*envoyer$/, 'a validé des envois'],
  [/^\/envois-a-valider\/[^/]*refuser$/, 'a refusé des envois'],
  [/^\/taches\/[^/]+\/fait$/, 'a coché une tâche'],
  [/^\/taches/, 'a travaillé sur ses tâches'],
  [/^\/gmail/, 'a utilisé sa boîte Gmail'],
  [/^\/moi\/menu$/, 'a rangé son menu'],
  [/\/apercu(-envoi)?$/, 'a regardé un aperçu avant envoi'],
  [/\/essai$/, 'a fait un envoi d’essai'],
];
/* « barbara : action », « Devis : modification »… : lignes écrites par le filet du journal, sans phrase à elles */
const generique = r => /^.+ : (action|modification|suppression)$/.test(String(r?.op || '')) && String(r?.path || '').startsWith('/');
const UN = { devis: 'un devis', clients: 'un contact', demandes: 'une opportunité', factures: 'une facture', produits: 'un produit', lieux: 'un lieu', rubriques: 'une rubrique', avis: 'un avis', rdv: 'un rendez-vous', modeles: 'un modèle', pages: 'une page', blog: 'un reportage', entreprises: 'une entreprise' };
const FAIT = { 'création': 'a créé', modification: 'a modifié', 'suppression (corbeille)': 'a supprimé' };
function phrase(r, d = null) {
  if (d?.auto) return 'a eu le point du matin de Barbara';
  if (!generique(r)) { const u = UN[String(r?.path || '').split('/')[0]]; return FAIT[r?.op] && u ? FAIT[r.op] + ' ' + u : ''; }
  const p = PHRASES.find(([re]) => re.test(r.path));
  return p ? p[1] : '';
}

/* cases reçues : seulement des noms connus, jamais un mot de passe, une clé ou un fichier */
const CASES = {
  message: 'Message', texte: 'Texte', consigne: 'Demande', question: 'Question', sujet: 'Sujet', objet: 'Objet', note: 'Note', notes: 'Notes', commentaire: 'Commentaire', raison: 'Raison', motif: 'Motif', motifRefus: 'Raison du refus',
  titre: 'Titre', nom: 'Nom', nomFamille: 'Nom de famille', prenom: 'Prénom', societe: 'Société', fonction: 'Fonction', email: 'E-mail', tel: 'Téléphone', adresse: 'Adresse', cp: 'Code postal', ville: 'Ville', canal: 'Origine', canaux: 'Envoyé par',
  statut: 'Étape', commercial: 'Commercial', date: 'Date', heure: 'Heure', horaire: 'Horaire', debut: 'Début', fin: 'Fin', lieu: 'Lieu', type: 'Type', invites: 'Invités', budget: 'Budget', quantite: 'Quantité', qte: 'Quantité', unite: 'Unité', designation: 'Désignation',
  prixCents: 'Prix de vente', coutCents: 'Prix d’achat', montantCents: 'Montant', remiseCents: 'Remise', minimum: 'Minimum', rubrique: 'Rubrique', description: 'Description', sousPhoto: 'Description sous la photo', accroche: 'Accroche', fournisseur: 'Fournisseur', fournisseurs: 'Fournisseurs', champ: 'Texte demandé', observation: 'Observation', article: 'Article', photos: 'Photos', capacite: 'Capacité',
  validite: 'Validité', conditions: 'Conditions', naissance: 'Date de naissance', evenement: 'Événement', livraison: 'Livraison', facturation: 'Facturation', fiche: 'Fiche',
};
const VALEURS = { envoye: 'envoyé', accepte: 'signé', refuse: 'refusé', brouillon: 'brouillon', masque: 'masqué', visible: 'visible', sousPhoto: 'description sous la photo', email: 'e-mail', sms: 'SMS' };
const SECRET = /pass|mdp|secret|token|jeton|^cle|Cle$|apikey|iban|^bic|url|ical/i;
const euros = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, ' ') + ' €';
function valeur(k, v, n = 1500) {
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (k === 'photos') return Array.isArray(v) ? v.length + ' photo' + (v.length > 1 ? 's' : '') : '';
  if (typeof v === 'number') return /Cents$/.test(k) ? euros(v) : String(v);
  if (typeof v === 'string') {
    if (/^data:/.test(v)) return '';
    const j = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return j ? `${j[3]}/${j[2]}/${j[1]}` : VALEURS[v] || str(v, n);
  }
  if (Array.isArray(v)) return v.every(x => ['string', 'number'].includes(typeof x)) ? v.slice(0, 30).map(x => valeur(k, x, 200)).filter(Boolean).join(', ') : '';
  if (typeof v === 'object') return Object.entries(v).filter(([c, x]) => CASES[c] && !SECRET.test(c) && (typeof x !== 'object' || Array.isArray(x))).map(([c, x]) => [CASES[c], valeur(c, x, 300)]).filter(x => x[1]).map(x => x.join(' : ')).join(' · ').slice(0, n);
  return '';
}
function infosDe(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  const out = [];
  for (const [k, v] of Object.entries(body)) {
    if (!CASES[k] || SECRET.test(k)) continue;
    const t = valeur(k, v); if (t) out.push([CASES[k], t]);
    if (out.length >= 20) break;
  }
  return out;
}
/* ligne du filet : ce que la personne a tapé ou choisi */
function deRequete(chemin, body) {
  if (PERSONNEL.test(chemin) || technique(chemin) || estQuestion(chemin)) return null;
  const infos = infosDe(body);
  return infos.length ? { infos } : null;
}

/* fiche modifiée : avant → après ; lignes d'un devis ou d'une facture : ajoutées, retirées, quantités et prix changés */
const egal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const nomLigne = l => str(l?.designation || l?.titre || l?.nom, 120);
function lignesChangees(avant, apres) {
  const P = new Map(), out = [];
  for (const l of avant || []) if (nomLigne(l)) { const k = nomLigne(l); if (!P.has(k)) P.set(k, []); P.get(k).push(l); }
  for (const l of apres || []) {
    const k = nomLigne(l); if (!k) continue;
    const a = P.get(k)?.shift();
    if (!a) { out.push(['Ligne ajoutée', '', `${k}${l.qte != null ? ' × ' + l.qte : ''}`]); continue; }
    if (+a.qte !== +l.qte && l.qte != null) out.push([`Quantité · ${k}`, String(a.qte ?? ''), String(l.qte)]);
    for (const c of ['puCents', 'prixCents', 'puTtcCents', 'puHtCents']) if (Number.isFinite(l[c]) && Number.isFinite(a[c]) && a[c] !== l[c]) { out.push([`Prix · ${k}`, euros(a[c]), euros(l[c])]); break; }
  }
  for (const [k, r] of P) for (let i = 0; i < r.length; i++) out.push(['Ligne retirée', k, '']);
  return out;
}
function changements(avant, apres) {
  if (!avant || !apres) return null;
  const L = [];
  for (const k of new Set([...Object.keys(avant), ...Object.keys(apres)])) {
    if (!CASES[k] || SECRET.test(k) || egal(avant[k], apres[k])) continue;
    if (['evenement', 'livraison', 'facturation'].includes(k)) {
      const a = avant[k] || {}, b = apres[k] || {};
      for (const c of new Set([...Object.keys(a), ...Object.keys(b)])) if (CASES[c] && !SECRET.test(c) && !egal(a[c], b[c])) L.push([`${CASES[k]} · ${CASES[c].toLowerCase()}`, valeur(c, a[c], 400), valeur(c, b[c], 400)]);
    } else L.push([CASES[k], valeur(k, avant[k], 700), valeur(k, apres[k], 700)]);
  }
  if (Array.isArray(avant.lignes) || Array.isArray(apres.lignes)) L.push(...lignesChangees(avant.lignes, apres.lignes));
  const changes = L.filter(x => x[1] !== x[2]).slice(0, 40);
  return { changes };
}

/* question à Barbara : « retiens que… » va dans son carnet, promis privé à l'écran */
const POUR_CARNET = /\b(retien[st]?|retenir|retenez|souvien[st]?[- ]toi|souvenez[- ]vous|rappelle[- ]toi que|n ?oublie pas que|mon carnet|carnet personnel)\b/;
const pourCarnet = t => POUR_CARNET.test(sansAccent(t).replace(/[’']/g, ' '));
/* seulement la question : la réponse peut citer le carnet ou la boîte Gmail personnelle de la personne */
function deBarbara(body, rep) {
  const b = body || {}, q = str(b.message, 4000);
  if (b.briefing) return { barbara: true, auto: true, question: q || 'Le point du matin (il s’ouvre tout seul le matin, ou sur demande)' };
  const carnet = (rep?.temps?.appels || []).some(d => (d.lents || []).some(x => String(x).startsWith('retenir ')));
  if (carnet || pourCarnet(q)) return { barbara: true, prive: true };
  return { barbara: true, question: q, documents: Array.isArray(b.documents) ? b.documents.length : 0 };
}
/* lignes d'avant le 30/12/2026 : la question n'était pas notée, on retrouve la conversation gardée par Barbara à cette heure-là */
async function conversationDuMoment(store, uid, at) {
  const t = Date.parse(at), marge = 5 * 60e3;
  if (!uid || !Number.isFinite(t)) return null;
  const c = (await store.list('_barbaraConv/' + uid)).map(d => d.data).filter(x => x?.msgs && Date.parse(x.debut) - marge <= t && t <= Date.parse(x.maj) + marge)
    .sort((a, b) => Date.parse(b.debut) - Date.parse(a.debut))[0];
  if (!c) return null;
  const questions = c.msgs.filter(m => m && m.role === 'user' && !m.cache && !m.erreur).map(m => pourCarnet(m.texte) ? { prive: true } : { texte: str(m.texte, 4000) }).slice(-100);
  return questions.length ? { debut: c.debut, fin: c.maj, questions } : null;
}
/* petit texte sous la ligne, avant même de cliquer */
function extrait(d) {
  if (!d) return '';
  if (d.auto) return '';
  if (d.barbara) return d.prive ? '🔒 Note pour son carnet personnel (privé)' : d.question ? '« ' + d.question.slice(0, 160) + (d.question.length > 160 ? '…' : '') + ' »' : '';
  if (d.changes?.length) return d.changes.length + ' changement' + (d.changes.length > 1 ? 's' : '') + ' : ' + [...new Set(d.changes.map(x => x[0]))].slice(0, 4).join(', ') + (d.changes.length > 4 ? '…' : '');
  const t = (d.infos || []).find(x => ['Demande', 'Question', 'Texte', 'Message'].includes(x[0]));
  return t ? '« ' + t[1].slice(0, 160) + (t[1].length > 160 ? '…' : '') + ' »' : '';
}

/* fiche concernée par la ligne : nom + lien du back-office */
const ECRANS = { devis: 'devis', clients: 'clients', demandes: 'demandes', factures: 'factures', produits: 'catalogue', blog: 'blog', promos: 'promos', bons: 'bons', boite: 'boite', prepa: 'prepa' };
const GENRES = { devis: 'Devis', clients: 'Contact', demandes: 'Opportunité', factures: 'Facture', produits: 'Produit', blog: 'Reportage', promos: 'Offre', bons: 'Bon d’achat', boite: 'E-mail', prepa: 'Bon de commande' };
const SOURCE = { prepa: 'devis', boite: 'tickets', bons: '' };
const PAR_ACTION = [[/^\/actions\/(?:adresses-devis|reglement-devis|rappel-traite|rappel-sms|remplir-devis-ia)\/([^/]+)/, 'devis'], [/^\/actions\/(?:envoyer-facture|relancer-facture)\/([^/]+)/, 'factures'], [/^\/stocks\/commandes\/([^/]+)/, 'devis']];
async function ficheDe(store, chemin) {
  const c = String(chemin || '');
  let coll = '', id = '';
  const a = PAR_ACTION.find(([re]) => re.test(c));
  if (a) { coll = a[1]; id = c.match(a[0])[1]; }
  else { const s = c.split('/').filter(Boolean); if (s.length < 2 || !ECRANS[s[0]]) return null; [coll, id] = s; }
  try { id = decodeURIComponent(id); } catch { return null; }
  const src = coll in SOURCE ? SOURCE[coll] : coll; if (!src) return null;
  const d = await store.get(src + '/' + id); if (!d) return null;
  const nom = str(d.titre || d.nom || d.numero || d.ref || d.sujet, 160), client = str(d.contact?.nom || d.client?.nom || (coll === 'demandes' || coll === 'devis' ? (d.clientId && (await store.get('clients/' + d.clientId))?.nom) : ''), 120);
  return { genre: GENRES[coll], nom: [nom, client].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ') || id, lien: '#/' + ECRANS[coll] + '/' + encodeURIComponent(id) };
}

const cleDe = n => COL + '/' + String(n).padStart(10, '0');
module.exports = { COL, cleDe, technique, estQuestion, generique, phrase, deRequete, changements, deBarbara, conversationDuMoment, extrait, ficheDe, pourCarnet, PERSONNEL };
