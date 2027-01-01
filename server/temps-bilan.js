'use strict';
/*
 * Bilan des heures (demande du 2026-12-31) : à chaque fin de semaine, un message à l'écran pour les personnes cochées dans les réglages.
 *   - seuil de la semaine respecté : félicitations ; dépassé : avertissement, dès que le seuil est passé ;
 *   - à partir de la 3e semaine dépassée dans le même mois, et au-delà du maximum du mois : SMS au responsable.
 * Personne n'est suivi par défaut, et aucun nom ne figure ici : le choix est dans les réglages (dépôt public).
 * Une semaine (lundi → dimanche) compte dans le mois où elle se termine. RIEN avant la semaine du 4/01/2027 (demande du 2027-01-01, « très important ») : premier e-mail le lundi 11 janvier, aucun le 4.
 * Collection : tempsAlertes/<uid> { vus: { cle: date }, sms: { cle: { at, ok, essais } } }.
 */
const DEFAUT = { semMax: 35, moisMax: 151.67, alertes: {}, alerteTel: '', bilanMail: true, bilans: {} };
const DEPUIS = '2027-01-04', MOIS_DEPUIS = '2027-01', ESSAIS = 3;

const plusJ = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const lundi = d => plusJ(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const hTxt = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : ''); };
const jm = (d, o = { day: 'numeric', month: 'long' }) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { ...o, timeZone: 'UTC' });
const moisTxt = m => jm(m + '-15', { month: 'long', year: 'numeric' });
const paris = now => ({ auj: now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }), heure: now.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }) });
const suivi = (R, uid) => R.alertes?.[uid] === true;
/* e-mail du lundi : 'bureau', 'production' (mêmes rubriques, conseils adaptés au métier) ou '' ; indépendant des alertes. Sans choix : les personnes suivies, comme avant */
const METIERS = ['bureau', 'production'];
const bilanDe = (R, uid) => typeof R.bilans?.[uid] === 'string' ? R.bilans[uid] : R.bilanMail && suivi(R, uid) ? 'bureau' : '';

/* semaines (avec leur rang parmi les dépassées du mois) et total des mois */
function compter(fiches, R) {
  const S = new Map(), M = new Map();
  for (const x of fiches) {
    const l = lundi(x.date), m = x.date.slice(0, 7);
    if (l >= DEPUIS) S.set(l, (S.get(l) || 0) + (x.minutes || 0));
    if (m >= MOIS_DEPUIS) M.set(m, (M.get(m) || 0) + (x.minutes || 0));
  }
  const rang = new Map();
  const semaines = [...S].sort((a, b) => a[0].localeCompare(b[0])).map(([l, minutes]) => {
    const fin = plusJ(l, 6), mois = fin.slice(0, 7), depasse = minutes > Math.round(R.semMax * 60);
    if (depasse) rang.set(mois, (rang.get(mois) || 0) + 1);
    return { lundi: l, fin, mois, minutes, depasse, rang: depasse ? rang.get(mois) : 0 };
  });
  return { semaines, mois: [...M].map(([mois, minutes]) => ({ mois, minutes, depasse: minutes > Math.round(R.moisMax * 60) })) };
}

/* messages à montrer maintenant : la semaine en cours et la précédente, le mois en cours et le précédent */
function messages(fiches, R, now = new Date()) {
  const { auj, heure } = paris(now), C = compter(fiches, R), l0 = lundi(auj), l1 = plusJ(l0, -7), L = [], max = hTxt(Math.round(R.semMax * 60));
  for (const s of C.semaines.filter(x => x.lundi === l0 || x.lundi === l1)) {
    const quand = `Semaine du ${jm(s.lundi)} au ${jm(s.fin)} : ${hTxt(s.minutes)}`;
    if (s.depasse) L.push({ cle: `s:${s.lundi}:non`, type: 'attention', titre: 'Attention', texte: 'Vous êtes en avance sur vos horaires. Merci de respecter le nombre d’heures à effectuer dans le mois, pour ne pas dépasser le quota d’heures mensuelles.', detail: `${quand}, au lieu de ${max}.${s.rang > 1 ? ` C’est la ${s.rang}e semaine au-dessus de ${max} ce mois-ci.` : ''}` });
    /* finie = à partir du vendredi 17 h */
    else if (s.minutes > 0 && (s.lundi === l1 || auj > plusJ(l0, 4) || (auj === plusJ(l0, 4) && heure >= '17:00'))) L.push({ cle: `s:${s.lundi}:oui`, type: 'bravo', titre: 'C’est très bien !', texte: `Vous avez respecté vos ${max} cette semaine.`.replace('cette semaine', s.lundi === l1 ? 'la semaine dernière' : 'cette semaine'), detail: quand + '.' });
  }
  const m1 = plusJ(auj.slice(0, 7) + '-01', -1).slice(0, 7);
  for (const m of C.mois.filter(x => x.depasse && (x.mois === auj.slice(0, 7) || x.mois === m1))) L.push({ cle: `m:${m.mois}`, type: 'depasse', titre: 'Vous êtes en dépassement d’horaire', texte: '', detail: `${hTxt(m.minutes)} notées en ${moisTxt(m.mois)}, pour ${hTxt(Math.round(R.moisMax * 60))} prévues.` });
  return L;
}

/* SMS dus au responsable (rien de plus vieux que 14 jours : corriger une vieille fiche ne réveille pas une alerte passée) */
function smsDus(nom, fiches, R, now = new Date()) {
  const { auj } = paris(now), C = compter(fiches, R), max = hTxt(Math.round(R.semMax * 60)), limite = plusJ(auj, -14);
  return [
    ...C.semaines.filter(s => s.rang >= 3 && s.fin >= limite).map(s => ({ cle: `s:${s.lundi}`, texte: `Attention, heures dépassées : ${nom}, ${s.rang}e semaine au-dessus de ${max} ce mois-ci (${hTxt(s.minutes)} du ${jm(s.lundi)} au ${jm(s.fin)}).` })),
    ...C.mois.filter(m => m.depasse && plusJ(m.mois + '-28', 3) >= limite).map(m => ({ cle: `m:${m.mois}`, texte: `Attention, heures dépassées : ${nom} a noté ${hTxt(m.minutes)} en ${moisTxt(m.mois)}, pour ${hTxt(Math.round(R.moisMax * 60))} prévues.` })),
  ];
}

function creer({ store, brevo, tout, personnes, portable = async () => '' }) {
  const reglages = async () => ({ ...DEFAUT, ...((await store.get('_temps/reglages')) || {}) });
  const fiche = async uid => (await store.get('tempsAlertes/' + uid)) || {};
  async function aMontrer(uid, nom, now = new Date()) {
    const R = await reglages(); if (!suivi(R, uid)) return [];
    const F = await fiche(uid);
    return messages((await tout()).filter(x => x.uid === uid), R, now).filter(m => !F.vus?.[m.cle]);
  }
  async function vu(uid, nom, cle, now = new Date()) {
    if (!(await aMontrer(uid, nom, now)).some(m => m.cle === cle)) return;
    const F = await fiche(uid); await store.set('tempsAlertes/' + uid, { ...F, vus: { ...F.vus, [cle]: now.toISOString() } });
  }
  let enCours = false;
  /* toutes les 15 minutes, de 8 h à 21 h ; noté AVANT l'envoi : jamais deux fois le même SMS. Un envoi refusé est retenté 3 fois au plus */
  async function sms(now = new Date()) {
    const { heure } = paris(now); if (enCours || heure < '08:00' || heure > '21:00') return 0;
    enCours = true; let n = 0;
    try {
      const R = await reglages(), P = (await personnes()).filter(p => suivi(R, p.uid)); if (!P.length) return 0;
      const tel = R.alerteTel || await portable(); if (!tel) return 0;
      const T = await tout();
      for (const p of P) for (const d of smsDus(p.nom, T.filter(x => x.uid === p.uid), R, now)) {
        const e = (await fiche(p.uid)).sms?.[d.cle]; if (e && (e.ok || e.essais >= ESSAIS)) continue;
        const note = async ok => { const F = await fiche(p.uid); await store.set('tempsAlertes/' + p.uid, { ...F, sms: { ...F.sms, [d.cle]: { at: now.toISOString(), ok, essais: (e?.essais || 0) + 1 } } }); };
        await note(true);
        const r = await brevo.sendSms({ to: tel, content: d.texte, lien: false, equipe: true, tag: 'suivi-temps' }).catch(er => ({ error: er.message }));
        if (r?.error || r?.skipped) await note(false); else n++;
      }
    } finally { enCours = false; }
    return n;
  }
  return { aMontrer, vu, sms };
}

module.exports = { jourPlus: plusJ, lundi, hTxt, jm, paris, DEPUIS, creer, messages, smsDus, compter, suivi, METIERS, bilanDe, DEFAUT };
