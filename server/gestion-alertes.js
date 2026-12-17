'use strict';
/* Gestion des alertes (Jean-Luc, 2026-12-04) : Back-office › Gestion des alertes.
   À chaque nouvelle demande du site, les règles sont lues de haut en bas : la PREMIÈRE qui correspond s'applique
   (recherche multicritère : type d'événement, montant TTC, nombre d'invités, date, spécialité, origine, situation).
   Si aucune ne correspond, la règle « par défaut » (en bas) s'applique, si elle est allumée.
   Une règle envoie :
   - au client : un e-mail et/ou un SMS type (modèles modifiables, avec des variables {prenom}, {date}…) ;
     l'e-mail remplace l'accusé de réception habituel ; rien ne part au client dès qu'un devis lui part tout seul, exact OU estimatif de l'IA
     (Jean-Luc 2026-12-16 : un seul e-mail, celui du devis)
     (le client a déjà son devis par e-mail et SMS) ;
   - à l'équipe : un SMS et/ou un e-mail d'alerte au texte choisi (« ⚠ Demande mariage reçue… »), aux personnes choisies ;
     ces personnes ne reçoivent pas en plus l'alerte habituelle de « Qui prévenir selon la demande » (pas de doublon). */

const isEmail = e => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(e || '').trim());
const cle = n => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
const liste = v => String(v || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
const txt = (v, n) => String(v ?? '').replace(/\r/g, '').slice(0, n);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ORIGINES = { site: 'Site (sélection de prestations)', entreprises: 'Page Entreprises', anniversaire: 'Page Anniversaire' };
const SITUATIONS = { '': 'Peu importe', incomplete: 'Devis à préparer à la main', auto: 'Devis parti tout seul' };
const TYPES = { devis: 'Demande de devis', contact: 'Simple question (formulaire Contact)', tous: 'Les deux' };
const CANAUX = ['sms', 'email', 'les2'];

/* phrase {devis} de l'accusé de réception (Jean-Luc, 2026-12-12) : le premier devis est en général déjà parti (devis estimatif de l'IA) */
const DEVIS_ENVOYE = 'Vous avez dû recevoir votre premier devis, établi à partir de ce que vous nous avez indiqué. C’est une base de départ : nous pouvons l’ajuster selon vos envies, votre budget ou le nombre d’invités.';
const DEVIS_A_VENIR = 'Nous préparons votre premier devis à partir de ce que vous nous avez indiqué. Ce sera une base de départ : nous pourrons l’ajuster selon vos envies, votre budget ou le nombre d’invités.';
const ACCUSE_STANDARD = 'Bonjour {prenom},\n\nMerci d’avoir pensé à Magnolia Traiteur pour votre réception.\n\n{devis}\n\nUn membre de notre équipe vous appellera très prochainement pour faire le point avec vous sur votre événement, répondre à vos questions et vous conseiller sur les quantités.\n\nEn attendant, vous pouvez retrouver votre demande et votre devis dans votre espace : {lien}\n\nÀ très bientôt,';
const VARIABLES = [
  ['prenom', 'prénom du client', 'Marie'],
  ['nom', 'Prénom NOM du client', 'Marie DUPONT'],
  ['evenement', 'type d’événement', 'Mariage'],
  ['date', 'date de l’événement', 'samedi 12 juin 2027'],
  ['invites', 'nombre d’invités', '120'],
  ['montant', 'montant estimé TTC', '6 480 €'],
  ['ville', 'ville de l’événement', 'Massy'],
  ['telephone', 'téléphone du client', '06 12 34 56 78'],
  ['email', 'e-mail du client', 'marie.dupont@exemple.fr'],
  ['societe', 'société du client', ''],
  ['ref', 'numéro de la demande', 'DEM-2026-0142'],
  ['lien', 'lien de l’espace client (suivi de la demande)', 'https://magnoliatraiteur.fr/espace-client'],
  ['lienDevis', 'lien court du devis du client (son espace client tant que le devis n’est pas prêt)', 'https://nouveau.magnoliatraiteur.fr/d/Ab3dEf7h'],
  ['devis', 'phrase sur le premier devis (déjà envoyé ou en préparation)', DEVIS_ENVOYE],
  ['lienDemande', 'lien de la demande dans le back-office (équipe)', 'https://magnoliatraiteur.fr/admin#/demandes/…'],
  ['telMagnolia', 'téléphone de Magnolia', '07 63 66 98 92'],
];

/* ---------- modèles prêts à l'emploi ---------- */
const SIGN = 'L’équipe Magnolia Traiteur\n**{telMagnolia}**';
const MODELES_DEFAUT = {
  emails: [
    { id: 'e-mariage', nom: 'Mariage · accusé de réception', objet: 'Votre mariage du {date} : nous préparons votre devis', corps: `Bonjour {prenom},\n\nFélicitations pour votre mariage, et merci de penser à Magnolia Traiteur pour ce grand jour !\n\nNous avons bien reçu votre demande pour le **{date}**, pour **{invites} invités**. Notre équipe prépare votre devis sur mesure et vous appelle très vite pour en parler : menu, service, déroulé de la journée.\n\nVous pouvez suivre votre demande à tout moment dans votre espace : {lien}\n\nÀ très vite,\n${SIGN}` },
    { id: 'e-anniversaire', nom: 'Anniversaire · accusé de réception', objet: 'Votre anniversaire du {date} : votre demande est bien reçue', corps: `Bonjour {prenom},\n\nMerci pour votre demande pour votre anniversaire du **{date}** ({invites} invités) !\n\nNous préparons votre devis et revenons vers vous très vite. Si vous le souhaitez, nous pouvons aussi vous conseiller sur l’animation, les boissons et le personnel de service.\n\nVotre espace pour suivre la demande : {lien}\n\nÀ très vite,\n${SIGN}` },
    { id: 'e-entreprise', nom: 'Entreprise · accusé de réception', objet: 'Votre événement d’entreprise du {date} : demande bien reçue', corps: `Bonjour {prenom},\n\nMerci pour votre demande pour l’événement du **{date}** ({invites} personnes).\n\nUn membre de notre équipe vous recontacte rapidement avec un devis détaillé : prestations, livraison, personnel et conditions de règlement pour les entreprises.\n\nSuivi de votre demande : {lien}\n\nBien cordialement,\n${SIGN}` },
    { id: 'e-gros', nom: 'Grand événement · accusé de réception', objet: 'Votre événement du {date} : un conseiller vous appelle', corps: `Bonjour {prenom},\n\nMerci pour votre demande pour le **{date}**, pour **{invites} invités** (environ **{montant} TTC**).\n\nPour un événement de cette taille, un conseiller Magnolia vous appelle personnellement pour affiner le menu et l’organisation avec vous.\n\nSuivi de votre demande : {lien}\n\nÀ très vite,\n${SIGN}` },
    { id: 'e-standard', nom: 'Standard · accusé de réception', objet: 'Magnolia Traiteur : votre demande {ref} est bien reçue', corps: ACCUSE_STANDARD },
  ],
  sms: [
    { id: 's-mariage', nom: 'SMS Mariage', texte: 'Bonjour {prenom}, merci pour votre demande de mariage du {date}. Votre devis : {lienDevis}' },
    { id: 's-anniversaire', nom: 'SMS Anniversaire', texte: 'Bonjour {prenom}, merci pour votre demande d’anniversaire du {date}. Votre devis : {lienDevis}' },
    { id: 's-entreprise', nom: 'SMS Entreprise', texte: 'Bonjour {prenom}, merci pour votre demande du {date}. Un conseiller vous rappelle. Votre devis : {lienDevis}' },
    { id: 's-gros', nom: 'SMS Grand événement', texte: 'Bonjour {prenom}, merci pour votre demande du {date}. Un conseiller vous appelle vite. Votre devis : {lienDevis}' },
    { id: 's-standard', nom: 'SMS Standard', texte: 'Bonjour {prenom}, merci pour votre demande. Nous vous rappelons très vite. Votre devis : {lienDevis}' },
  ],
};
const ALERTE_DEFAUT = '⚠ Demande {evenement} reçue : {nom}, {invites} pers. le {date} ({montant}). Appelez au {telephone}.';
const vide = () => ({ evenements: [], montant: { op: '', val: null }, invites: { op: '', val: null }, delai: { op: '', jours: null }, du: '', au: '', specialites: [], origines: [], situation: '', type: 'devis' });
const REGLES_DEFAUT = [
  { id: 'r-gros-anniv', nom: 'Anniversaire de 3 000 € et plus, 40 personnes et plus', criteres: { ...vide(), evenements: ['Anniversaire'], montant: { op: 'min', val: 3000 }, invites: { op: 'min', val: 40 } }, client: { email: 'e-gros', sms: 's-gros' }, equipe: { message: '⚠ Gros anniversaire ({montant}) : {nom}, {invites} pers. le {date}. Appelez au {telephone}.' } },
  { id: 'r-mariage', nom: 'Mariage', criteres: { ...vide(), evenements: ['Mariage'] }, client: { email: 'e-mariage', sms: 's-mariage' }, equipe: { message: '⚠ Demande pour un MARIAGE reçue : {nom}, {invites} pers. le {date}. Il faut contacter ce client au {telephone}.' } },
  { id: 'r-anniv', nom: 'Anniversaire', criteres: { ...vide(), evenements: ['Anniversaire'] }, client: { email: 'e-anniversaire', sms: 's-anniversaire' }, equipe: { message: ALERTE_DEFAUT } },
  { id: 'r-entreprise', nom: 'Entreprise', criteres: { ...vide(), evenements: ['Entreprise'] }, client: { email: 'e-entreprise', sms: 's-entreprise' }, equipe: { message: '⚠ Demande ENTREPRISE : {nom} ({societe}), {invites} pers. le {date}. Appelez au {telephone}.' } },
  { id: 'r-gros', nom: 'Gros devis (5 000 € et plus)', criteres: { ...vide(), montant: { op: 'min', val: 5000 } }, client: { email: 'e-gros', sms: 's-gros' }, equipe: { message: '⚠ Gros devis {montant} : {nom}, {evenement}, {invites} pers. le {date}. Appelez au {telephone}.' } },
].map(r => ({ actif: false, ...r, equipe: { qui: [], tels: '', emails: '', canal: 'sms', ...r.equipe } }));
const DEFAUT_DEFAUT = { id: 'defaut', nom: 'Toutes les autres demandes', actif: false, client: { email: 'e-standard', sms: '' }, equipe: { qui: [], tels: '', emails: '', canal: 'sms', message: ALERTE_DEFAUT } };

/* ---------- nettoyage de ce qui vient du back-office ---------- */
function modeleNet(m, type, i) {
  m = m || {};
  const id = String(m.id || (type === 'sms' ? 's-' : 'e-') + Date.now().toString(36) + i).replace(/[^\w-]/g, '').slice(0, 30);
  return type === 'sms' ? { id, nom: txt(m.nom, 80).trim() || 'SMS sans nom', texte: txt(m.texte, 612) }
    : { id, nom: txt(m.nom, 80).trim() || 'E-mail sans nom', objet: txt(m.objet, 200).replace(/\n/g, ' '), corps: txt(m.corps, 8000) };
}
function equipeNette(e) {
  e = e || {};
  return {
    qui: [...new Set((Array.isArray(e.qui) ? e.qui : []).map(x => String(x || '').trim().slice(0, 80)).filter(Boolean))].slice(0, 20),
    tels: liste(e.tels).map(x => x.slice(0, 30)).slice(0, 10).join(', '),
    emails: liste(e.emails).filter(isEmail).slice(0, 10).join(', '),
    canal: CANAUX.includes(e.canal) ? e.canal : 'sms',
    message: txt(e.message, 600).trim(),
  };
}
function criteresNets(c) {
  c = c || {};
  const cond = (x, max) => { const op = ['min', 'max'].includes(x?.op) ? x.op : '', val = num(x?.val); return op && val != null ? { op, val: Math.min(val, max) } : { op: '', val: null }; };
  const j = num(c.delai?.jours), d = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
  const L = (v, n) => [...new Set((Array.isArray(v) ? v : []).map(x => String(x || '').trim().slice(0, n)).filter(Boolean))].slice(0, 30);
  return {
    evenements: L(c.evenements, 60), montant: cond(c.montant, 1e7), invites: cond(c.invites, 1e5),
    delai: ['moins', 'plus'].includes(c.delai?.op) && j != null ? { op: c.delai.op, jours: Math.min(Math.round(j), 3650) } : { op: '', jours: null },
    du: d(c.du), au: d(c.au), specialites: L(c.specialites, 120), origines: L(c.origines, 20).filter(x => x in ORIGINES),
    situation: c.situation in SITUATIONS ? c.situation : '', type: c.type in TYPES ? c.type : 'devis',
  };
}
function regleNette(r, i = 0) {
  r = r || {};
  return {
    id: String(r.id || 'r' + Date.now().toString(36) + i).replace(/[^\w-]/g, '').slice(0, 30),
    nom: txt(r.nom, 100).trim(), actif: r.actif === true,
    criteres: criteresNets(r.criteres),
    client: { email: String(r.client?.email || '').slice(0, 30), sms: String(r.client?.sms || '').slice(0, 30) },
    equipe: equipeNette(r.equipe),
  };
}
function confNette(c) {
  c = c || {};
  const emails = (Array.isArray(c.modeles?.emails) ? c.modeles.emails : MODELES_DEFAUT.emails).slice(0, 60).map((m, i) => modeleNet(m, 'email', i));
  const sms = (Array.isArray(c.modeles?.sms) ? c.modeles.sms : MODELES_DEFAUT.sms).slice(0, 60).map((m, i) => modeleNet(m, 'sms', i));
  const ids = new Set([...emails, ...sms].map(m => m.id));
  const lien = r => ({ ...r, client: { email: ids.has(r.client.email) ? r.client.email : '', sms: ids.has(r.client.sms) ? r.client.sms : '' } });
  const d = c.defaut || DEFAUT_DEFAUT;
  return {
    actif: c.actif !== false,
    regles: (Array.isArray(c.regles) ? c.regles : REGLES_DEFAUT).slice(0, 40).map(regleNette).map(lien),
    defaut: lien({ ...regleNette({ ...d, id: 'defaut' }), criteres: criteresNets({}), nom: txt(d.nom, 100).trim() || 'Toutes les autres demandes' }),
    modeles: { emails, sms },
  };
}

/* ---------- profil d'une demande : ce que les règles regardent ---------- */
function profil(demande, auto, cat, now = new Date()) {
  const e = demande?.evenement || {};
  const auj = Date.parse(new Date(now).toISOString().slice(0, 10) + 'T12:00:00');
  const ev = /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? Date.parse(e.date + 'T12:00:00') : NaN;
  const canal = String(demande?.canal || '');
  const spe = new Set();
  for (const l of demande?.lignes || []) {
    const p = cat?.bySlug?.get?.(l.slug) || null;
    const rubs = [p?.rubrique || l.rubrique, ...(p?.autresRubriques || [])].filter(Boolean);
    const sous = [p?.sous, ...(p?.autresSous || [])].filter(Boolean);
    for (const r of rubs) { spe.add(r); for (const s of sous) spe.add(r + '/' + s); }
    for (const s of sous) spe.add('saveurs-du-monde/' + s);
  }
  return {
    type: demande?.type === 'contact' ? 'contact' : 'devis',
    evenement: String(e.type || ''),
    montantCents: Math.max(0, Math.round(+(auto?.ttcCents ?? demande?.totalEstimeCents ?? 0) || 0)),
    invites: +e.invites > 0 ? +e.invites : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? e.date : '',
    jours: Number.isNaN(ev) ? null : Math.round((ev - auj) / 864e5),
    specialites: [...spe],
    origine: demande?.entreprise || /Entreprises/.test(canal) ? 'entreprises' : /Anniversaire/.test(canal) ? 'anniversaire' : 'site',
    situation: demande?.type === 'contact' ? '' : auto?.envoye ? 'auto' : 'incomplete',
  };
}

const eur = c => (c / 100).toLocaleString('fr-FR', { maximumFractionDigits: 0 }).replace(/ | /g, ' ') + ' €';
const dateCourte = d => d ? d.split('-').reverse().join('/') : '';
/* chaque critère : rempli ou non, avec la phrase à montrer dans le test */
function examiner(r, p, noms = {}) {
  const c = [], k = r.criteres;
  if (k.type !== 'tous') c.push({ ok: p.type === k.type, txt: `${TYPES[k.type].toLowerCase()} (ici : ${TYPES[p.type].toLowerCase()})` });
  /* « Anniversaire » vaut pour « Anniversaire 50 ans » (début du nom, donc « Anniversaire de mariage » n'est pas un mariage) ;
     « Entreprise » vaut aussi pour toute demande venue de la page Entreprises */
  if (k.evenements.length) { const e = cle(p.evenement); c.push({ ok: k.evenements.some(x => (!!e && (e === cle(x) || e.startsWith(cle(x) + ' '))) || (cle(x) === 'entreprise' && p.origine === 'entreprises')), txt: `événement : ${k.evenements.join(' ou ')} (ici : ${p.evenement || 'non indiqué'}${p.origine === 'entreprises' ? ', page Entreprises' : ''})` }); }
  if (k.montant.op) { const v = k.montant.val * 100, ok = k.montant.op === 'min' ? p.montantCents >= v : p.montantCents < v; c.push({ ok, txt: `montant ${k.montant.op === 'min' ? 'd’au moins' : 'de moins de'} ${eur(v)} TTC (ici ${eur(p.montantCents)})` }); }
  if (k.invites.op) { const v = k.invites.val, n = p.invites; c.push({ ok: n != null && (k.invites.op === 'min' ? n >= v : n < v), txt: `${k.invites.op === 'min' ? 'au moins' : 'moins de'} ${v} personnes (ici ${n == null ? 'non indiqué' : n})` }); }
  if (k.delai.op) { const j = p.jours; c.push({ ok: j != null && (k.delai.op === 'moins' ? j >= 0 && j < k.delai.jours : j >= k.delai.jours), txt: `événement dans ${k.delai.op === 'moins' ? 'moins' : 'plus'} de ${k.delai.jours} jours (ici ${j == null ? 'date non indiquée' : j < 0 ? 'date passée' : j + ' jour' + (j > 1 ? 's' : '')})` }); }
  if (k.du || k.au) c.push({ ok: !!p.date && (!k.du || p.date >= k.du) && (!k.au || p.date <= k.au), txt: `date de l’événement ${k.du && k.au ? `entre le ${dateCourte(k.du)} et le ${dateCourte(k.au)}` : k.du ? `à partir du ${dateCourte(k.du)}` : `jusqu’au ${dateCourte(k.au)}`} (ici ${p.date ? dateCourte(p.date) : 'non indiquée'})` });
  if (k.specialites.length) c.push({ ok: k.specialites.some(x => p.specialites.includes(x)), txt: `spécialité : ${k.specialites.map(x => noms[x] || x).join(' ou ')}` });
  if (k.origines.length) c.push({ ok: k.origines.includes(p.origine), txt: `origine : ${k.origines.map(x => ORIGINES[x]).join(' ou ')} (ici : ${ORIGINES[p.origine]})` });
  if (k.situation) c.push({ ok: p.situation === k.situation, txt: SITUATIONS[k.situation].toLowerCase() });
  return { ok: c.every(x => x.ok), conditions: c };
}

/* la règle qui s'applique : la première allumée qui correspond, sinon la règle par défaut (demandes de devis seulement) */
function choisir(conf, p, noms) {
  const C = confNette(conf), detail = [];
  let regle = null;
  C.regles.forEach((r, i) => {
    const nom = r.nom || 'Règle ' + (i + 1);
    if (!C.actif) return detail.push({ n: i + 1, id: r.id, nom, statut: 'arret', conditions: [] });
    if (!r.actif) return detail.push({ n: i + 1, id: r.id, nom, statut: 'inactive', conditions: [] });
    if (regle) return detail.push({ n: i + 1, id: r.id, nom, statut: 'sautee', conditions: [] });
    const ex = examiner(r, p, noms);
    detail.push({ n: i + 1, id: r.id, nom, statut: ex.ok ? 'ok' : 'non', conditions: ex.conditions });
    if (ex.ok) regle = { ...r, nom };
  });
  const parDefaut = !regle && C.actif && C.defaut.actif && p.type === 'devis';
  if (parDefaut) regle = { ...C.defaut };
  return { regle, parDefaut, detail, conf: C };
}

/* ---------- textes ---------- */
function valeurs(demande, { lien = '', lienDevis = '', lienDemande = '', R = {}, montantCents, devisEnvoye = true } = {}) {
  const ct = demande?.contact || {}, e = demande?.evenement || {};
  const nom = String(ct.nom || '').trim();
  const dateFr = /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? new Date(e.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  const m = montantCents ?? demande?.totalEstimeCents ?? 0;
  return {
    prenom: nom.split(/\s+/)[0] || '', nom, evenement: String(e.type || '').trim() || 'événement', date: dateFr, invites: +e.invites > 0 ? String(e.invites) : '',
    montant: m > 0 ? eur(m) : '', ville: String(e.ville || ''), telephone: String(ct.tel || ''), email: String(ct.email || ''), societe: String(ct.societe || ''),
    ref: String(demande?.ref || ''), lien, lienDevis: lienDevis || lien, lienDemande, devis: devisEnvoye ? DEVIS_ENVOYE : DEVIS_A_VENIR, telMagnolia: String(R.telephone || '07 63 66 98 92'),
  };
}
/* lien du devis dans un SMS déjà enregistré (Jean-Luc, 2026-12-12) : « Votre devis : {lienDevis} » posé avant la signature
   « Magnolia Traiteur {telMagnolia} » / « {telMagnolia} » de la fin, sinon tout au bout ; le reste du texte est gardé tel quel */
function ajouterLienDevis(t) {
  t = String(t || '');
  if (/\{\{?\s*lienDevis\s*\}?\}/.test(t)) return t;
  const m = t.match(/\s*((Magnolia Traiteur\s*)?\{\{?\s*telMagnolia\s*\}?\}\.?)\s*$/);
  return m ? t.slice(0, m.index).trimEnd() + ' Votre devis : {lienDevis} ' + m[1] : t.trimEnd() + ' Votre devis : {lienDevis}';
}
const SMS_LIEN_DEVIS = ['s-mariage', 's-anniversaire', 's-entreprise', 's-gros', 's-standard'];
/* les 5 SMS tels que livrés le 2026-12-04 : s'ils n'ont pas été retouchés, ils prennent le nouveau texte */
const SMS_AVANT_LIEN = {
  's-mariage': 'Bonjour {prenom}, merci pour votre demande pour votre mariage du {date} ({invites} invités). Nous préparons votre devis et vous appelons très vite. Magnolia Traiteur {telMagnolia}',
  's-anniversaire': 'Bonjour {prenom}, merci pour votre demande pour votre anniversaire du {date}. Votre devis arrive très vite ! Magnolia Traiteur {telMagnolia}',
  's-entreprise': 'Bonjour {prenom}, merci pour votre demande pour le {date} ({invites} pers.). Un conseiller vous recontacte rapidement. Magnolia Traiteur {telMagnolia}',
  's-gros': 'Bonjour {prenom}, merci pour votre demande pour le {date} ({invites} invités). Un conseiller Magnolia vous appelle personnellement très vite. {telMagnolia}',
  's-standard': 'Bonjour {prenom}, merci pour votre demande. Nous revenons vers vous très vite avec votre devis. Magnolia Traiteur {telMagnolia}',
};
/* reprise unique de la configuration enregistrée : rend la nouvelle config, ou null si rien à changer */
function migrerLienDevis(c) {
  if (!c?.modeles?.sms?.length) return null;
  let n = 0;
  const sms = c.modeles.sms.map(m => {
    if (!SMS_LIEN_DEVIS.includes(m?.id)) return m;
    const texte = String(m.texte || '').trim() === SMS_AVANT_LIEN[m.id] ? MODELES_DEFAUT.sms.find(x => x.id === m.id).texte : ajouterLienDevis(m.texte);
    if (texte === m.texte) return m;
    n++; return { ...m, texte };
  });
  return n ? { ...c, modeles: { ...c.modeles, sms } } : null;
}
/* UN seul SMS par client (Jean-Luc, 2026-12-12 : « un seul SMS, pas plus ») : textes courts + lien court /d/<code>.
   Les 5 SMS livrés (versions du 04/12 et du 12/12 matin) prennent le texte court ; un SMS retouché qui ferait plus d'un SMS aussi.
   Si malgré tout un texte dépasse au moment de l'envoi, c'est SMS_SECOURS qui part. */
const SMS_SECOURS = 'Bonjour {prenom}, merci pour votre demande. Votre devis : {lienDevis}';
const SMS_ANCIENS = {"s-mariage": ["Bonjour {prenom}, merci pour votre demande pour votre mariage du {date} ({invites} invités). Nous préparons votre devis et vous appelons très vite. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}"], "s-anniversaire": ["Bonjour {prenom}, merci pour votre demande pour votre anniversaire du {date}. Votre devis arrive très vite ici : {lienDevis} Magnolia Traiteur {telMagnolia}"], "s-entreprise": ["Bonjour {prenom}, merci pour votre demande pour le {date} ({invites} pers.). Un conseiller vous recontacte rapidement. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}"], "s-gros": ["Bonjour {prenom}, merci pour votre demande pour le {date} ({invites} invités). Un conseiller Magnolia vous appelle personnellement très vite. Votre devis : {lienDevis} {telMagnolia}"], "s-standard": ["Bonjour {prenom}, merci pour votre demande. Nous revenons vers vous très vite. Votre devis : {lienDevis} Magnolia Traiteur {telMagnolia}"]};
for (const [id, t] of Object.entries(SMS_AVANT_LIEN)) SMS_ANCIENS[id].push(t);
const EXEMPLE = Object.fromEntries(VARIABLES.map(([k, , ex]) => [k, ex]));
/* valeurs d'exemple des aperçus qui suivent la règle en cours (Jean-Luc, 2026-12-15 : la règle Anniversaire montrait
   « Demande Mariage reçue ») : type d'événement, invités, montant, date, origine. nomModele : à défaut de critère,
   le type d'événement est deviné dans le nom du modèle (« SMS Anniversaire »). */
const EV_CONNUS = ['Mariage', 'Anniversaire', 'Entreprise', 'Baptême', 'Communion', 'Bar-mitsva', 'Fiançailles', 'Séminaire', 'Cocktail', 'Deuil'];
function exempleRegle(criteres, nomModele = '', now = new Date()) {
  const k = criteresNets(criteres), v = {};
  let ev = k.evenements[0] || '';
  if (!ev && k.origines.length === 1 && k.origines[0] !== 'site') ev = k.origines[0] === 'entreprises' ? 'Entreprise' : 'Anniversaire';
  if (!ev && nomModele) { const n = cle(nomModele); ev = EV_CONNUS.find(x => new RegExp('\\b' + cle(x) + '\\b').test(n)) || ''; }
  if (ev) v.evenement = ev;
  const e = cle(ev);
  if (e === 'entreprise' || e === 'seminaire') { v.societe = 'Société Exemple'; v.invites = '60'; v.montant = '2 940 €'; }
  else if (e.startsWith('anniversaire')) { v.invites = '50'; v.montant = '2 450 €'; }
  else if (ev && e !== 'mariage') { v.invites = '40'; v.montant = '1 960 €'; }
  let inv = +(v.invites || EXEMPLE.invites);
  if (k.invites.op === 'min' && inv < k.invites.val) inv = Math.ceil(k.invites.val);
  if (k.invites.op === 'max' && inv >= k.invites.val) inv = Math.max(1, Math.ceil(k.invites.val) - 1);
  if (String(inv) !== (v.invites || EXEMPLE.invites)) v.invites = String(inv);
  let mt = num(String(v.montant || EXEMPLE.montant).replace(/[^\d]/g, ''));
  if (inv !== +EXEMPLE.invites && !v.montant) mt = inv * 49;
  if (k.montant.op === 'min' && mt < k.montant.val) mt = Math.ceil(k.montant.val / 10) * 10;
  if (k.montant.op === 'max' && mt >= k.montant.val) mt = Math.max(10, Math.floor((k.montant.val - 1) / 10) * 10);
  if (String(mt) !== String(EXEMPLE.montant).replace(/[^\d]/g, '')) v.montant = eur(mt * 100);
  /* date : un samedi dans environ 6 mois, ramené dans le délai / l'intervalle de la règle */
  const auj = new Date(new Date(now).toISOString().slice(0, 10) + 'T12:00:00Z'), j = 864e5;
  let d = new Date(+auj + 180 * j);
  if (k.delai.op === 'moins') d = new Date(+auj + Math.max(0, Math.min(k.delai.jours - 1, Math.floor(k.delai.jours / 2))) * j);
  if (k.delai.op === 'plus') d = new Date(+auj + Math.max(180, k.delai.jours + 14) * j);
  if (k.du && d < new Date(k.du + 'T12:00:00Z')) d = new Date(k.du + 'T12:00:00Z');
  if (k.au && d > new Date(k.au + 'T12:00:00Z')) d = new Date(k.au + 'T12:00:00Z');
  if (!k.delai.op && !k.du && !k.au) while (d.getUTCDay() !== 6) d = new Date(+d + j);
  v.date = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return v;
}
/* texte du SMS client qui tient en UN SMS : le modèle rempli ; sinon le même sans la date ; sinon SMS_SECOURS.
   fin(texte) -> texte tel qu'il partira (caractères GSM, adresse du site) ; compte(texte) -> nombre de SMS */
function smsUnique(modele, v, fin, compte) {
  const essais = [modele, String(modele || '').replace(/\s*(du|pour le|le)\s+\{\{?\s*date\s*\}?\}/gi, ''), SMS_SECOURS];
  for (const m of essais) { const t = fin(remplir(m, v).trim()); if (compte(t) <= 1) return t; }
  return fin(remplir(SMS_SECOURS, v).trim());
}
/* compte(texte) -> nombre de SMS du texte final ; rend la config raccourcie, ou null */
function raccourcirSms(c, compte) {
  if (!c?.modeles?.sms?.length) return null;
  let n = 0;
  const sms = c.modeles.sms.map(m => {
    if (!SMS_LIEN_DEVIS.includes(m?.id)) return m;
    const t = String(m.texte || '').trim();
    if (!SMS_ANCIENS[m.id].includes(t) && compte(remplir(t, EXEMPLE)) <= 1) return m;
    const texte = MODELES_DEFAUT.sms.find(x => x.id === m.id).texte;
    if (texte === m.texte) return m;
    n++; return { ...m, texte };
  });
  return n ? { ...c, modeles: { ...c.modeles, sms } } : null;
}
/* {variable} ou {{variable}} (comme dans l'ancien outil) */
function remplir(t, v) {
  return String(t || '')
    .replace(/\{\{?\s*(\w+)\s*\}?\}/g, (m, k) => (k in v ? v[k] : m))
    .replace(/ +([,.)])/g, '$1').replace(/\( *\)/g, '').replace(/[ \t]{2,}/g, ' ').replace(/Bonjour\s+,/i, 'Bonjour,');
}
function emailClient({ modele, v, corpsHtml, site = '', apres = '' }) {
  /* apres : bloc posé à la toute fin de la carte, après la signature (avis clients, Jean-Luc 2026-12-17) */
  const objet = remplir(modele.objet, v).trim(), corps = remplir(modele.corps, v);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(objet)}</title></head>
<body style="margin:0;padding:0;background:#f6f1e8"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e3ddd2">
<tr><td style="background:#1d3b2f;padding:22px 32px;text-align:center"><img src="${esc(site)}/brand/monogramme-email-clair.png" alt="Magnolia Traiteur" width="56" height="48" style="width:56px;height:48px;margin:0 auto 8px;display:block;border:0"><div style="font:400 28px/1.1 Georgia,'Times New Roman',serif;color:#ffffff">Magnolia</div><div style="font:600 11px/1.6 Arial,Helvetica,sans-serif;color:#d9c49b;letter-spacing:3px">TRAITEUR</div></td></tr>
<tr><td style="padding:30px 32px 14px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#1b211e">${corpsHtml(corps)}<!--pied-->${apres}</td></tr>
<tr><td style="background:#efe7da;padding:16px 32px;text-align:center;font:12px/1.6 Arial,Helvetica,sans-serif;color:#5d6661"><b style="color:#1d3b2f">Magnolia Traiteur</b> · <a href="${esc(site)}/" style="color:#5d6661">www.magnoliatraiteur.fr</a><br>Livraison 7 j/7 sur Paris et toute l’Île-de-France</td></tr>
</table></td></tr></table></body></html>`;
  return { objet, html, text: corps.replace(/\*\*/g, '') };
}

/* annuaire de l'équipe (même carnet que les alertes de l'équipe) -> destinataires d'une alerte interne */
function destinataires(e, annuaire) {
  const can = e.canal === 'email' ? ['email'] : e.canal === 'sms' ? ['sms'] : ['email', 'sms'];
  const out = [];
  for (const n of e.qui || []) { const a = annuaire.get(cle(n)); out.push({ nom: a?.nom || n, tel: can.includes('sms') ? a?.tel || '' : '', email: can.includes('email') ? a?.email || '' : '', manque: [can.includes('sms') && !a?.tel ? 'portable' : '', can.includes('email') && !a?.email ? 'e-mail' : ''].filter(Boolean) }); }
  if (can.includes('sms')) for (const t of liste(e.tels)) out.push({ nom: t, tel: t, email: '', manque: [] });
  if (can.includes('email')) for (const m of liste(e.emails).filter(isEmail)) out.push({ nom: m, tel: '', email: m, manque: [] });
  return out;
}
const cleTel = t => String(t || '').replace(/\D/g, '').slice(-9);

module.exports = { exempleRegle, smsUnique, SMS_SECOURS, raccourcirSms, EXEMPLE, ajouterLienDevis, migrerLienDevis, ACCUSE_STANDARD, DEVIS_ENVOYE, DEVIS_A_VENIR, confNette, regleNette, criteresNets, modeleNet, profil, examiner, choisir, valeurs, remplir, emailClient, destinataires, cleTel, cle, VARIABLES, ORIGINES, SITUATIONS, TYPES, MODELES_DEFAUT, REGLES_DEFAUT, ALERTE_DEFAUT };
