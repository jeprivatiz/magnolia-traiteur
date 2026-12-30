'use strict';
/*
 * « Faire confirmer la date par le propriétaire du lieu » (Jean-Luc, 2026-12-30, à la demande de Romain).
 * Quand un client a signé un devis avec un lieu, le commercial relit puis envoie au propriétaire un e-mail et / ou un SMS :
 * « votre lieu a été validé par un de nos clients, merci de confirmer la date ». Le propriétaire répond en ligne
 * (/confirmation-lieu/:token) : il confirme (document daté à son nom, imprimable) ou signale que le lieu n'est pas libre.
 * S'il répond autrement (e-mail, SMS, appel), le commercial le note et peut joindre son document.
 *
 * Règles :
 *  - RIEN ne part tout seul : ni premier envoi, ni relance ; c'est toujours un clic de l'équipe ;
 *  - le propriétaire ne voit jamais le nom ni les coordonnées du client, ni aucun prix ;
 *  - une confirmation vaut pour UNE date : si la date du dossier change, il faut la redemander.
 * Stockage : confirmationsLieu/<dossier>~<lieu> (dossier = opportunité, sinon devis) ; pièces jointes dans prive/confirmations-lieu.
 */
const fs = require('fs'), path = require('path');
const { esc, rid, norm, nomPropre } = require('./util');
const { coordMagnolia } = require('./compte-client');
const LS = require('./lieu-seul');

const COLL = 'confirmationsLieu';
const s = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const bloc = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const estJour = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const isEmail = x => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(x || '').trim());
const dateLongue = d => estJour(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
const jjmmaa = d => estJour(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';
const instant = at => new Date(at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' });
const nomDe = c => s(typeof c === 'string' ? c : c?.nom, 80);
const LIEN = '[lien]';
const FICHIERS = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic' };
const MOYENS = { email: 'e-mail', sms: 'SMS', appel: 'téléphone', autre: 'un autre moyen' };

/* ---------- les lieux loués d'un devis (une ligne de location, pas seulement l'adresse de l'événement) ---------- */
function lieuxLoues(c, d, lieuxDuDevis, noms = LS.nomsLieux(c.lieux)) {
  const L = (d.lignes || []).filter(l => l && l.type !== 'titre' && LS.genreLigne(l, noms) === 'lieu');
  if (!L.length) return [];
  let r = lieuxDuDevis(c, { lignes: L });
  if (!r.length) r = lieuxDuDevis(c, { lignes: [], evenement: d.evenement });
  if (r.length) return r;
  /* lieu qui n'a pas de fiche chez nous (dossiers repris de Teamleader) */
  const nom = s(d.evenement?.lieu || String(L[0].designation || '').replace(/\*\*/g, '').split('\n')[0], 120);
  return nom ? [{ slug: '', nom }] : [];
}

/* ---------- dossiers signés avec un lieu (fonction pure, testée) ---------- */
function lister({ devis = [], demandes = [], confirmations = [], c = {}, lieuxDuDevis }) {
  const demDe = new Map(demandes.map(d => [d.id, d])), confDe = new Map(confirmations.map(x => [x.id, x])), noms = LS.nomsLieux(c.lieux);
  const mort = d => !d || ['refuse', 'annule'].includes(d.statut);
  const signes = new Set(devis.filter(d => d?.statut === 'accepte').map(d => d.demandeId).filter(Boolean)), out = new Map();
  const dernierEnvoye = new Map();
  for (const d of devis) if (d?.statut === 'envoye' && d.demandeId) { const a = dernierEnvoye.get(d.demandeId); if (!a || String(d.createdAt) > String(a.createdAt)) dernierEnvoye.set(d.demandeId, d); }
  for (const d of devis) {
    if (mort(d)) continue;
    const dem = demDe.get(d.demandeId);
    if (dem && (mort(dem) || dem.annulee)) continue;
    /* signé = devis accepté, ou accord noté sur l'opportunité sans devis accepté (le dernier devis envoyé fait foi) */
    if (d.statut !== 'accepte' && !(dem && ['accord', 'reserve'].includes(dem.statut) && !signes.has(dem.id) && dernierEnvoye.get(dem.id) === d)) continue;
    for (const l of lieuxLoues(c, d, lieuxDuDevis, noms)) {
      const id = `${dem?.id || d.id}~${l.slug || 'hors-' + norm(l.nom).replace(/[^a-z0-9]+/g, '-').slice(0, 50)}`;
      if (out.has(id)) continue;
      const e = d.evenement || {}, de = dem?.evenement || {}, x = confDe.get(id) || null;
      const item = { id, devisId: d.id, numero: d.numero || '', demandeId: dem?.id || '', clientId: d.clientId || dem?.clientId || '', client: s(d.clientNom || dem?.contact?.nom || 'Client', 80), commercial: nomDe(d.commercial) || nomDe(dem?.commercial),
        slug: l.slug || '', lieu: l.nom, date: [e.date, de.date].find(estJour) || '', type: s(e.type || de.type, 80), invites: s(e.invites || de.invites, 10), horaire: s(e.horaire || de.horaire, 60),
        contact: { nom: s(l.proprietaire, 120), email: s(l.emailProprietaire, 160).toLowerCase(), tel: s(l.telProprietaire, 40) }, conf: x };
      item.etat = etatDe(item);
      out.set(id, item);
    }
  }
  return [...out.values()].sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.lieu.localeCompare(b.lieu, 'fr'));
}
/* 'afaire' (jamais demandé) | 'date' (la date a changé depuis) | 'attente' | 'confirme' | 'refuse' */
function etatDe(x) {
  const c = x.conf;
  if (!c || (!c.token && !c.reponse)) return 'afaire';
  if (c.date !== x.date) return 'date';
  return !c.reponse ? 'attente' : c.reponse.ok ? 'confirme' : 'refuse';
}

/* ---------- contacts « Responsable de salle » du fichier clients, proposés quand la fiche du lieu est vide ---------- */
const coeur = t => norm(t).replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le |la |les |l )/, '');
function proposer(lieu, clients) {
  const noms = [lieu.nom, ...String(lieu.autresNoms || '').split('\n')].map(coeur).filter(n => n.length >= 5);
  return clients.filter(c => c && !c.supprime && /responsable de salle|propri[eé]taire|g[eé]rant/i.test(c.fonction || '') && (c.email || c.tel)
    && String(c.societe || '').split(/[,()/]| - /).map(coeur).some(p => p.length >= 5 && noms.includes(p)))
    .slice(0, 5).map(c => ({ nom: nomPropre(c.nom || ''), email: s(c.email, 160).toLowerCase(), tel: s(c.tel, 40), societe: s(c.societe, 120) }));
}

/* ---------- textes proposés, que le commercial relit et corrige ---------- */
const prenomDe = n => s(n).split(' ')[0] || '';
function textes(x, contact, commercial) {
  const p = prenomDe(contact.nom), jour = dateLongue(x.date), qui = prenomDe(commercial);
  const faits = [['Lieu', x.lieu], ['Date', jour], ['Horaires', x.horaire], ['Type d’événement', x.type], ['Nombre de personnes', x.invites]].filter(l => l[1]);
  return {
    objet: `Votre lieu ${x.lieu} est réservé pour le ${jjmmaa(x.date)} : merci de confirmer`,
    texte: `Bonjour${p ? ' ' + p : ''},\n\nBonne nouvelle : votre lieu « ${x.lieu} » a été validé par un de nos clients pour le ${jour}.\n\n${faits.map(([k, v]) => `${k} : ${v}`).join('\n')}\n\nPour bloquer définitivement cette date, merci de nous confirmer par écrit que votre lieu est bien réservé pour nous ce jour-là. Un clic sur le bouton ci-dessous suffit : vous indiquez votre nom et vous validez.\n\nVous pouvez aussi répondre à cet e-mail avec votre propre document de confirmation.\n\nMerci beaucoup,`,
    sms: `Bonjour${p ? ' ' + p : ''}, votre lieu ${x.lieu} a été validé par un de nos clients pour le ${jjmmaa(x.date)}. Merci de confirmer la date ici : ${LIEN} ${qui ? qui + ', ' : ''}Magnolia Traiteur`,
  };
}

function emailHtml({ texte = '', R = {}, siteUrl = '', lien = '#' }) {
  const M = coordMagnolia(R, siteUrl);
  const corps = String(texte).split(LIEN).join(lien).split(/\n{2,}/).map(p => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#efe9dc;font-family:Jost,Poppins,Helvetica,Arial,sans-serif;color:#22312a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:24px 10px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffdf8;border-radius:6px">
<tr><td style="padding:24px 30px 14px;border-bottom:3px solid #b08a4f"><img src="${esc(M.logo)}" alt="" width="50" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#1d3b2f;vertical-align:middle">${esc(M.nomM)}</span></td></tr>
<tr><td style="padding:22px 30px 4px;font-size:16px;line-height:1.6">${corps}</td></tr>
<tr><td style="padding:4px 30px 10px" align="center"><a href="${esc(lien)}" style="background:#1d3b2f;color:#fff;padding:15px 26px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:700;font-size:16px">Répondre : confirmer la date</a></td></tr>
<tr><td style="padding:4px 30px 24px;font-size:15px"><!--signature--></td></tr>
</table></td></tr></table></body></html>`;
}

/* ---------- la page du propriétaire : demande, puis document de confirmation daté ---------- */
function pageHtml({ x = {}, R = {}, siteUrl = '', perime = false, apercu = false }) {
  const M = coordMagnolia(R, siteUrl), r = x.reponse, jour = dateLongue(x.date), ouvert = !r && !perime;
  const titre = perime ? 'Demande périmée' : !r ? 'Confirmer la date' : r.ok ? 'Confirmation de réservation du lieu' : 'Lieu non disponible';
  const faits = [['Lieu', x.lieu], ['Adresse', x.adresse], ['Date', jour], ['Horaires', x.horaire], ['Type d’événement', x.type], ['Nombre de personnes', x.invites], ['Référence', x.numero]].filter(l => l[1]);
  const contact = `${x.commercial ? esc(x.commercial) + ', ' : ''}${esc(M.nomM)}${M.tel ? ` · <a href="tel:${esc(String(M.tel).replace(/[^\d+]/g, ''))}">${esc(M.tel)}</a>` : ''}`;
  const corps = perime ? `<section class="c"><p>Cette demande n’est plus à jour : la date a changé ou la réservation a été annulée. Contactez-nous avant de bloquer quoi que ce soit.</p></section>`
    : r ? `<section class="c ${r.ok ? 'ok' : 'non'}"><p>${r.ok ? `Je soussigné(e) <b>${esc(r.nom)}</b> confirme que le lieu <b>${esc(x.lieu)}</b> est réservé pour ${esc(M.nomM)} le <b>${esc(jour)}</b>.` : `<b>${esc(r.nom)}</b> a indiqué que le lieu <b>${esc(x.lieu)}</b> n’est pas disponible le <b>${esc(jour)}</b>.`}</p>${r.commentaire ? `<p>Remarque : « ${esc(r.commentaire)} »</p>` : ''}<p class="mu">${r.manuel ? `Réponse reçue par ${esc(MOYENS[r.moyen] || MOYENS.autre)}, notée par ${esc(M.nomM)} le ${esc(instant(r.at))}.` : `Réponse donnée en ligne le ${esc(instant(r.at))}.`}</p></section>${r.ok ? '<button type="button" class="bt2" onclick="window.print()">Imprimer ou enregistrer en PDF</button>' : ''}`
    : `<form id="fm" class="c" novalidate><h2>Votre réponse</h2>
      <div class="f2"><div><label for="p">Votre prénom</label><input id="p" name="prenom" autocomplete="given-name" value="${esc(prenomDe(x.contact?.nom))}"></div><div><label for="n">Votre nom</label><input id="n" name="nomFamille" autocomplete="family-name" value="${esc(s(x.contact?.nom).split(' ').slice(1).join(' '))}"></div></div>
      <label for="co">Une remarque ? <small>(facultatif)</small></label><textarea id="co" name="commentaire" rows="3"></textarea>
      <p id="err" role="alert" hidden></p>
      <button class="bt" type="submit" data-ok="1">Je confirme : le lieu est réservé ce jour-là</button>
      <button class="bt2" type="button" data-ok="0">Le lieu n’est pas disponible</button></form>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titre)} · ${esc(M.nomM)}</title>
<style>*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f4eee2;font-family:Jost,Poppins,-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#22312a;font-size:17px;line-height:1.55}
main{max-width:680px;margin:0 auto;padding:18px 14px 50px}a{color:#1d3b2f}
header{background:#1d3b2f;color:#fff;border-radius:14px;padding:22px 24px;display:flex;gap:16px;align-items:center}header img{width:54px;height:54px;border-radius:50%;background:#fff;padding:4px}h1{font-family:Georgia,serif;font-weight:400;font-size:26px;line-height:1.2;margin:0}header p{margin:4px 0 0;color:#e8d6a8;font-size:15px}
.c{background:#fff;border:1px solid #e6dcc6;border-radius:14px;padding:18px 20px;margin-top:14px}.c p{margin:0 0 10px}.c p:last-child{margin:0}h2{font-family:Georgia,serif;font-weight:400;font-size:21px;color:#1d3b2f;margin:0 0 12px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0}dt{color:#6b6250}dd{margin:0;font-weight:600}
.ok{border:2px solid #2f7a4f;background:#f1f9f3}.non{border:2px solid #b4412f;background:#fdf2f0}.mu{color:#5f665f;font-size:15px}
.f2{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}label{display:block;font-weight:600;font-size:15px;margin:12px 0 5px}label small{font-weight:400}input,textarea{font:inherit;width:100%;padding:11px 12px;border:1.5px solid #cdbf9f;border-radius:10px;background:#fffdf8;color:#22312a}input:focus,textarea:focus{outline:3px solid #b08a4f66;border-color:#1d3b2f}
.bt,.bt2{display:block;width:100%;margin-top:16px;border-radius:12px;padding:16px;font:inherit;font-weight:700;cursor:pointer;border:2px solid #1d3b2f;background:#1d3b2f;color:#fff}.bt2{margin-top:10px;background:#fff;color:#1d3b2f;font-weight:600}button:disabled{opacity:.6}
#err{background:#fdecea;border:1px solid #e8b4ae;color:#8a1f17;border-radius:10px;padding:12px 14px;margin:14px 0 0;font-weight:600}
@media(max-width:520px){.f2{grid-template-columns:1fr}h1{font-size:23px}dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:10px}}
@media print{body{background:#fff}.bt2{display:none}header{background:#fff;color:#1d3b2f;border:2px solid #1d3b2f}header p{color:#6b6250}}</style></head><body><main>
<header><img src="${esc(M.logo)}" alt=""><div><h1>${esc(titre)}</h1><p>${esc(x.lieu)}</p></div></header>
${ouvert ? `<section class="c"><p>Un de nos clients a validé votre lieu. Merci de vérifier la date et de nous confirmer qu’elle est bien réservée pour nous.</p></section>` : ''}
${perime ? '' : `<section class="c"><dl>${faits.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>`}
${corps}
<p class="mu" style="text-align:center;margin-top:20px">Une question ? ${contact}</p></main>
${ouvert ? `<script>(function(){var f=document.getElementById('fm'),err=document.getElementById('err');
function dire(t){err.textContent=t;err.hidden=false;err.scrollIntoView({behavior:'smooth',block:'center'});}
async function env(ok){err.hidden=true;${apercu ? 'return dire("Ceci est un aperçu : rien n’est envoyé.");' : ''}
if(!f.prenom.value.trim()||!f.nomFamille.value.trim())return dire('Indiquez votre prénom et votre nom.');
if(!ok&&!confirm('Nous dire que le lieu n’est pas disponible ce jour-là ?'))return;
var B=f.querySelectorAll('button');B.forEach(function(b){b.disabled=true;});
try{var r=await fetch(${JSON.stringify('/api/confirmation-lieu/' + (x.token || ''))},{method:'POST',headers:{'content-type':'application/json','x-mg':'1'},body:JSON.stringify({ok:ok,prenom:f.prenom.value,nomFamille:f.nomFamille.value,commentaire:f.commentaire.value})}),j=await r.json().catch(function(){return{};});
if(!r.ok)throw new Error(j.error||'Envoi impossible : réessayez.');location.reload();}
catch(e){B.forEach(function(b){b.disabled=false;});dire(e.message||'Pas de réseau : réessayez.');}}
f.addEventListener('submit',function(e){e.preventDefault();env(true);});f.querySelector('[data-ok="0"]').addEventListener('click',function(){env(false);});})();</script>` : ''}
</body></html>`;
}

/* ---------- routes ---------- */
function routes(app, A, { visibles, sameSite, json, wrap, audit, store, cat, brevo, SITE, signer, isTeam, publicWrites, commercialDuDevis, prevenirCommercial, lieuxDuDevis, multer, priveDir, log = console }) {
  const dossier = path.join(priveDir, 'confirmations-lieu');
  const datas = async k => (await store.list(k)).filter(x => x.data).map(x => ({ ...x.data, id: x.data.id || x.id }));
  const tous = async () => { const [devis, demandes, confirmations, c] = await Promise.all([datas('devis'), datas('demandes'), datas(COLL), cat.get()]);
    const L = lister({ devis, demandes, confirmations, c, lieuxDuDevis });
    /* beaucoup de devis ne portent que le numéro de la fiche client */
    for (const x of L) if (x.client === 'Client' && x.clientId) x.client = s((await store.get('clients/' + x.clientId).catch(() => null))?.nom, 80) || x.client;
    return L; };
  const siens = async req => { const v = await visibles(req), L = await tous(); return v ? L.filter(x => v.devis.has(x.devisId)) : L; };
  const trouver = async req => (await siens(req)).find(x => x.id === req.params.id);
  const lienDe = t => SITE + '/confirmation-lieu/' + t;
  const pub = x => { const c = x.conf, r = c?.reponse; return { ...x, conf: c ? { date: c.date, contact: c.contact, envois: c.envois || [], vuLe: c.vuLe || '', lien: c.token ? lienDe(c.token) : '', reponse: r ? { ...r, ip: undefined, fichier: r.fichier ? r.fichier.nom : '' } : null } : null }; };
  const auj = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const absent = res => res.status(404).json({ error: 'Dossier introuvable : le devis n’est plus signé, ou le lieu a changé. Rechargez la page.' });
  async function noter(x, texte, par) {
    const c = x.clientId ? await store.get('clients/' + x.clientId).catch(() => null) : null;
    if (c) await store.set('clients/' + x.clientId, { ...c, journal: [...(c.journal || []), { id: rid(6), at: new Date().toISOString(), type: 'note', texte, par: par || '' }] });
  }
  /* ce que l'équipe a relu : destinataire, canaux, textes */
  function lire(b = {}) {
    return { contact: { nom: nomPropre(s(b.nom, 120)) || s(b.nom, 120), email: s(b.email, 160).toLowerCase(), tel: s(b.tel, 40) }, parEmail: b.parEmail !== false, parSms: b.parSms !== false, horaire: s(b.horaire, 60), objet: s(b.objet, 200), texte: bloc(b.texte, 6000), sms: s(b.sms, 480) };
  }
  const avecLien = (t, lien) => t.includes(LIEN) ? t.split(LIEN).join(lien) : t + ' ' + lien;
  /* ancienne demande ou réponse gardée quand on recommence (date changée, lieu refusé, note retirée) */
  const passe = c => c && (c.token || c.reponse) ? [...(c.historique || []), { date: c.date, envois: c.envois || [], reponse: c.reponse || null, jusqu: new Date().toISOString() }].slice(-10) : c?.historique || [];

  A.get('/proprietaires', wrap(async (req, res) => {
    const j = auj(), { devis, demande } = req.query;
    const L = (await siens(req)).filter(x => devis ? x.devisId === devis : demande ? x.demandeId === demande : !x.date || x.date >= j);
    res.set('Cache-Control', 'no-store').json({ aujourdhui: j, liste: L.map(pub) });
  }));
  A.get('/proprietaires/:id/preparer', wrap(async (req, res) => {
    const x = await trouver(req); if (!x) return absent(res);
    const l = x.slug ? ((await cat.get()).lieux || []).find(y => y.slug === x.slug) : null;
    const contact = x.contact.email || x.contact.tel ? x.contact : x.conf?.contact || x.contact;
    const propositions = contact.email || contact.tel ? [] : proposer(l || { nom: x.lieu }, await datas('clients'));
    res.set('Cache-Control', 'no-store').json({ x: pub(x), contact, propositions, ...textes(x, contact, req.ctx.name || x.commercial), essai: !brevo.live });
  }));
  const complet = (x, b, req, l, token) => ({ id: x.id, devisId: x.devisId, numero: x.numero, demandeId: x.demandeId, slug: x.slug, lieu: x.lieu, adresse: l ? [l.adresse, [l.cp, l.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '', date: x.date, horaire: b.horaire, type: x.type, invites: x.invites, commercial: s(req.ctx.name, 80) || x.commercial, contact: b.contact, token });
  const fiche = async x => x.slug ? ((await cat.get()).lieux || []).find(y => y.slug === x.slug) || null : null;

  /* aperçu : l'e-mail, le SMS et la page, rien n'est envoyé ni enregistré */
  A.post('/proprietaires/:id/apercu', sameSite, json, wrap(async (req, res) => {
    const x = await trouver(req); if (!x) return absent(res);
    const b = lire(req.body), R = (await cat.get()).reglages || {}, lien = lienDe('apercu');
    res.json({ email: await signer(emailHtml({ texte: b.texte, R, siteUrl: SITE, lien }), { signature: req.ctx }), sms: avecLien(b.sms, lien), page: pageHtml({ x: complet(x, b, req, await fiche(x), ''), R, siteUrl: SITE, apercu: true }) });
  }));
  A.post('/proprietaires/:id/envoyer', sameSite, json, wrap(async (req, res) => {
    const x = await trouver(req); if (!x) return absent(res);
    if (!x.date) return res.status(400).json({ error: 'Le dossier n’a pas de date : ajoutez-la sur le devis avant de demander la confirmation.' });
    if (x.etat === 'confirme') return res.status(409).json({ error: 'Le propriétaire a déjà confirmé cette date.' });
    const b = lire(req.body), mail = b.parEmail && !!b.contact.email, sms = b.parSms && !!b.contact.tel;
    if (mail && !isEmail(b.contact.email)) return res.status(400).json({ error: 'L’adresse e-mail du propriétaire n’est pas valide.' });
    if (sms && !/^\+?[\d .()-]{9,20}$/.test(b.contact.tel)) return res.status(400).json({ error: 'Le portable du propriétaire n’est pas valide.' });
    if (!mail && !sms) return res.status(400).json({ error: 'Indiquez l’e-mail ou le portable du propriétaire.' });
    if ((mail && (!b.objet || !b.texte)) || (sms && !b.sms)) return res.status(400).json({ error: 'Le message est vide.' });
    const relance = x.etat === 'attente', token = relance ? x.conf.token : rid(24).replace(/[^\w-]/g, 'x'), lien = lienDe(token), now = new Date().toISOString();
    const l = await fiche(x), R = (await cat.get()).reglages || {}, envoi = { at: now, par: req.ctx.name || '', test: !brevo.live };
    const doc = { ...complet(x, b, req, l, token), par: req.ctx.name || '', parId: req.ctx.uid || '', createdAt: relance ? x.conf.createdAt : now, envois: relance ? x.conf.envois || [] : [], ...(relance && x.conf.vuLe ? { vuLe: x.conf.vuLe } : {}), historique: relance ? x.conf.historique || [] : passe(x.conf) };
    /* enregistré avant l'envoi : le lien marche dès que le message arrive */
    await store.set(`${COLL}/${x.id}`, doc);
    const erreurs = [];
    if (mail) {
      const r = await brevo.sendEmail({ signature: req.ctx, to: b.contact.email, name: b.contact.nom, replyTo: req.ctx.email || undefined, subject: b.objet, html: emailHtml({ texte: b.texte, R, siteUrl: SITE, lien }), text: b.texte.split(LIEN).join(lien) + '\n\nConfirmer la date : ' + lien }).catch(e => ({ error: e.message }));
      envoi.email = b.contact.email; envoi.emailOk = !r?.error && !r?.skipped; if (!envoi.emailOk) erreurs.push('e-mail : ' + (r?.error || r?.skipped));
    }
    if (sms) {
      const r = await brevo.sendSms({ to: b.contact.tel, content: avecLien(b.sms, lien), lien: false }).catch(e => ({ error: e.message }));
      envoi.tel = b.contact.tel; envoi.smsOk = !r?.error && !r?.skipped; if (!envoi.smsOk) erreurs.push('SMS : ' + (r?.error || r?.skipped));
    }
    if (!envoi.emailOk && !envoi.smsOk) {
      if (x.conf) await store.set(`${COLL}/${x.id}`, x.conf); else await store.delete(`${COLL}/${x.id}`);
      return res.status(502).json({ error: 'Rien n’est parti. ' + erreurs.join(' · ') });
    }
    /* relu : le propriétaire a pu ouvrir la page ou répondre pendant l'envoi */
    const apres = (await store.get(`${COLL}/${x.id}`)) || doc;
    await store.set(`${COLL}/${x.id}`, { ...apres, envois: [...(apres.envois || []), envoi].slice(-20) });
    /* coordonnées gardées sur la fiche du lieu pour la prochaine fois */
    if (l) {
      const doc0 = (await store.list('lieux')).find(y => y.data?.slug === l.slug), cle = doc0?.id, f = doc0?.data, n = { proprietaire: b.contact.nom, emailProprietaire: b.contact.email, telProprietaire: b.contact.tel };
      const ch = f ? Object.keys(n).filter(k => n[k] && n[k] !== (f[k] || '')) : [];
      if (ch.length) { await store.set('lieux/' + cle, { ...f, ...Object.fromEntries(ch.map(k => [k, n[k]])), updatedAt: now }); cat.invalidate(); audit(req.ctx, 'coordonnées du propriétaire', 'lieux/' + cle, f.nom); }
    }
    const par = [envoi.emailOk && 'e-mail', envoi.smsOk && 'SMS'].filter(Boolean).join(' et ');
    await noter(x, `🏠 ${relance ? 'Relance' : 'Demande de confirmation'} envoyée au propriétaire de ${x.lieu} par ${par}, pour le ${jjmmaa(x.date)}`, req.ctx.name);
    audit(req.ctx, relance ? 'propriétaire du lieu relancé' : 'confirmation demandée au propriétaire du lieu', x.demandeId ? 'demandes/' + x.demandeId : 'devis/' + x.devisId, `${x.lieu} · ${jjmmaa(x.date)}`);
    res.json({ ok: true, par, avertissement: erreurs.join(' · '), essai: !brevo.live, x: pub(await trouver(req) || x) });
  }));

  /* réponse reçue autrement (e-mail, SMS, appel), avec son document si on l'a */
  const up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
  const recevoir = (req, res, next) => up.single('fichier')(req, res, e => e ? res.status(400).json({ error: e.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (15 Mo au plus).' : 'Fichier illisible.' }) : next());
  A.post('/proprietaires/:id/recu', sameSite, recevoir, wrap(async (req, res) => {
    const x = await trouver(req); if (!x) return absent(res);
    if (!x.date) return res.status(400).json({ error: 'Le dossier n’a pas de date : ajoutez-la d’abord sur le devis.' });
    const b = req.body || {}, ok = b.ok !== '0', nom = nomPropre(s(b.nom, 120)) || x.conf?.contact?.nom || x.contact.nom || 'Le propriétaire';
    const r = { ok, nom, commentaire: bloc(b.commentaire, 1000), at: new Date().toISOString(), manuel: true, moyen: MOYENS[b.moyen] ? b.moyen : 'autre', par: req.ctx.name || '' };
    if (req.file) {
      const nomF = s(Buffer.from(req.file.originalname, 'latin1').toString('utf8'), 120), ext = path.extname(nomF).toLowerCase();
      if (!FICHIERS[ext]) return res.status(400).json({ error: 'Document accepté : PDF ou photo (JPG, PNG, WEBP, HEIC).' });
      fs.mkdirSync(dossier, { recursive: true });
      r.fichier = { nom: nomF, f: rid(16).replace(/[^\w-]/g, 'x') + ext };
      fs.writeFileSync(path.join(dossier, r.fichier.f), req.file.buffer);
    }
    const memeDate = x.conf && x.conf.date === x.date, garde = memeDate ? x.conf : { ...complet(x, { horaire: x.horaire, contact: x.contact }, req, await fiche(x), ''), createdAt: r.at };
    await store.set(`${COLL}/${x.id}`, { ...garde, reponse: r, historique: memeDate && !x.conf.reponse ? x.conf.historique || [] : passe(x.conf) });
    await noter(x, `🏠 ${ok ? 'Date confirmée' : 'Lieu non disponible'} : ${x.lieu}, ${jjmmaa(x.date)} (réponse du propriétaire reçue par ${MOYENS[r.moyen]})`, req.ctx.name);
    audit(req.ctx, ok ? 'confirmation du propriétaire notée' : 'refus du propriétaire noté', x.demandeId ? 'demandes/' + x.demandeId : 'devis/' + x.devisId, `${x.lieu} · ${jjmmaa(x.date)}`);
    res.json({ ok: true, x: pub(await trouver(req) || x) });
  }));
  /* erreur de saisie : seule une réponse notée à la main se retire ; le document joint reste gardé */
  A.delete('/proprietaires/:id/recu', sameSite, wrap(async (req, res) => {
    const x = await trouver(req); if (!x) return absent(res);
    if (!x.conf?.reponse?.manuel) return res.status(400).json({ error: 'Cette réponse a été donnée en ligne par le propriétaire : elle ne se retire pas.' });
    const { reponse: _r, ...c } = x.conf;
    await store.set(`${COLL}/${x.id}`, { ...c, historique: passe(x.conf) });
    audit(req.ctx, 'réponse du propriétaire retirée', x.demandeId ? 'demandes/' + x.demandeId : 'devis/' + x.devisId, `${x.lieu} · ${jjmmaa(x.date)}`);
    res.json({ ok: true, x: pub(await trouver(req) || x) });
  }));
  A.get('/proprietaires/:id/fichier', wrap(async (req, res) => {
    const x = await trouver(req), f = x?.conf?.reponse?.fichier; if (!f) return res.status(404).send('Document introuvable.');
    const p = path.join(dossier, path.basename(f.f)); if (!fs.existsSync(p)) return res.status(404).send('Document introuvable.');
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': FICHIERS[path.extname(f.f)] || 'application/octet-stream', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.nom)}` });
    fs.createReadStream(p).pipe(res);
  }));

  /* ---------- le propriétaire ---------- */
  async function parToken(t) {
    const c = /^[\w-]{16,40}$/.test(t || '') ? (await datas(COLL)).find(x => x.token === t) : null;
    if (!c) return null;
    const x = (await tous()).find(y => y.id === c.id);
    return { c, x, perime: !x || x.date !== c.date };
  }
  app.get('/confirmation-lieu/:token', wrap(async (req, res, next) => {
    const q = await parToken(req.params.token); if (!q) return next();
    if (!q.perime && !q.c.reponse && !q.c.vuLe && !isTeam(req)) await store.set(`${COLL}/${q.c.id}`, { ...q.c, vuLe: new Date().toISOString() });
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').type('html').send(pageHtml({ x: q.c, R: (await cat.get()).reglages || {}, siteUrl: SITE, perime: q.perime }));
  }));
  app.post('/api/confirmation-lieu/:token', sameSite, json, wrap(async (req, res) => {
    if (!publicWrites(req.ip)) return res.status(429).json({ error: 'Trop d’envois. Réessayez dans quelques minutes ou appelez-nous.' });
    const q = await parToken(req.params.token);
    if (!q) return res.status(404).json({ error: 'Ce lien n’est plus valable : appelez-nous.' });
    if (q.perime) return res.status(409).json({ error: 'Cette demande n’est plus à jour (date changée ou annulée) : appelez-nous.' });
    if (q.c.reponse) return res.status(409).json({ error: 'Une réponse est déjà enregistrée pour cette date : rechargez la page.' });
    const b = req.body || {}, prenom = s(b.prenom, 60), famille = s(b.nomFamille, 80);
    if (!prenom || !famille) return res.status(400).json({ error: 'Indiquez votre prénom et votre nom.' });
    if (typeof b.ok !== 'boolean') return res.status(400).json({ error: 'Choisissez votre réponse.' });
    const r = { ok: b.ok, nom: nomPropre(`${prenom} ${famille}`) || `${prenom} ${famille}`, commentaire: bloc(b.commentaire, 1000), at: new Date().toISOString(), ip: req.ip || '' };
    await store.set(`${COLL}/${q.c.id}`, { ...q.c, vuLe: q.c.vuLe || r.at, reponse: r });
    res.json({ ok: true });
    /* le commercial est prévenu ; un problème d'alerte ne fait jamais échouer la réponse du propriétaire */
    try {
      const x = q.x, d = await store.get('devis/' + x.devisId), lien = `${SITE}/admin#/${x.demandeId ? 'demandes/' + x.demandeId : 'devis/' + x.devisId}`;
      await noter(x, `🏠 ${r.ok ? 'Date confirmée' : '⚠ Lieu NON disponible'} par le propriétaire (${r.nom}) : ${x.lieu}, ${jjmmaa(x.date)}${r.commentaire ? ` · « ${r.commentaire} »` : ''}`, 'propriétaire du lieu');
      let com = await commercialDuDevis(d);
      if (!com?.email && !com?.tel && q.c.par) com = await commercialDuDevis({ commercial: { nom: q.c.par } });
      const sujet = `${r.ok ? 'Date confirmée' : 'URGENT, lieu non disponible'} : ${x.lieu}, ${jjmmaa(x.date)}`;
      await prevenirCommercial(com, { sujet, replyTo: q.c.contact?.email || undefined,
        html: `<p>${r.ok ? `<b>${esc(r.nom)}</b> confirme que <b>${esc(x.lieu)}</b> est réservé le <b>${esc(dateLongue(x.date))}</b>.` : `<b>${esc(r.nom)}</b> indique que <b>${esc(x.lieu)}</b> n’est <b>pas disponible</b> le <b>${esc(dateLongue(x.date))}</b>. Il faut appeler le propriétaire et prévenir le client.`}</p>${r.commentaire ? `<p>Sa remarque : « ${esc(r.commentaire)} »</p>` : ''}<p>Client : ${esc(x.client)} · devis ${esc(x.numero)}</p><p><a href="${esc(lien)}">Ouvrir le dossier</a> · <a href="${esc(lienDe(q.c.token))}">Voir le document</a></p>`,
        sms: `Magnolia : ${r.ok ? 'date confirmée par le propriétaire' : 'URGENT, lieu NON disponible'}, ${x.lieu}, ${jjmmaa(x.date)}, client ${x.client}. ${lien}` });
    } catch (e) { log.error?.('[confirmation lieu]', e); }
  }));
}

module.exports = { lister, etatDe, lieuxLoues, proposer, textes, emailHtml, pageHtml, routes, COLL };
