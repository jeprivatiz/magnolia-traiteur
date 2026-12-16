'use strict';
/* Petit budget 1001 Salles / ABC Salles (Jean-Luc, 2026-12-15) : budget < 800 € → pas de devis de lieu, e-mail « mairie + partie traiteur »
   avec le lien « Demander un devis » ; la case « Réponse automatique » et le mode essai s'appliquent. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PB = require('../server/petit-budget');

test('outils : qui est concerné', () => {
  assert.equal(PB.concerne({ portail: '1001 salles', budget: 600 }, null).budgetEur, 600);
  assert.equal(PB.concerne({ portail: 'ABC salles', budget: 799 }, {}).seuilEur, 800);
  assert.equal(PB.concerne({ portail: '1001 salles', budget: 800 }, null), null, '800 € pile : on fait le devis');
  assert.equal(PB.concerne({ portail: '1001 salles', budget: 0 }, null), null, 'pas de budget annoncé');
  assert.equal(PB.concerne({ portail: 'Mariages.net', budget: 300 }, null), null, 'autres portails non concernés');
  assert.equal(PB.concerne({ portail: '1001 salles', budget: 600 }, { actif: false }), null, 'règle coupée');
  assert.equal(PB.concerne({ portail: '1001 salles', budget: 900 }, { seuilEur: 1000 }).seuilEur, 1000);
  const h = PB.contenu({ prenom: 'Léa', texte: 'Un.\n\nDeux.', site: 'https://s.test' });
  assert.match(h, /Bonjour Léa,<\/p><p>Un\.<\/p><p>Deux\.<\/p>.*href="https:\/\/s\.test\/#demander-un-devis".*Demander un devis/);
  assert.match(PB.TEXTE_DEFAUT, /premiers prix/); assert.doesNotMatch(PB.TEXTE_DEFAUT, /mairie/); assert.match(PB.TEXTE_DEFAUT, /champagne/);
  assert.equal(PB.conf({ texte: 'Voyez votre mairie.' }).texte, PB.TEXTE_DEFAUT, 'ancien texte « mairie » remplacé');
  /* lieux premiers prix (Jean-Luc 2026-12-16) : Nicolas + Sèvres, sinon les moins chers assez grands */
  const pr = l => l.p, LX = [{ slug: 'la-peniche-de-nicolas', nom: 'Péniche de Nicolas', capacite: 40, p: 5e4 }, { slug: 'la-petite-peniche-de-sevres', nom: 'Petite péniche de Sèvres', capacite: 35, p: 6e4 }, { slug: 'a', nom: 'A', capacite: 100, p: 15e4 }, { slug: 'b', nom: 'B', capacite: 80, p: 9e4 }, { slug: 'c', nom: 'C', capacite: 200, p: 1e4, statut: 'masque' }];
  assert.deepEqual(PB.lieuxPremierPrix(LX, { invites: 30, prix: pr }).map(l => l.slug), ['la-peniche-de-nicolas', 'la-petite-peniche-de-sevres']);
  assert.deepEqual(PB.lieuxPremierPrix(LX, { invites: 70, prix: pr }).map(l => l.slug), ['b', 'a'], '70 invités : les 2 moins chers assez grands');
  assert.deepEqual(PB.lieuxPremierPrix(LX, { invites: 38, prix: pr }).map(l => l.slug), ['la-peniche-de-nicolas', 'b']);
  const h2 = PB.contenu({ prenom: '', texte: PB.TEXTE_DEFAUT, site: 'https://s.test', devis: [] });
  assert.doesNotMatch(h2, /joignons/, 'sans devis trouvé : pas de phrase sur les devis joints');
  assert.equal(PB.budgetDuTexte('Nombre de personnes : 40\nBudget : 600 €'), 600);
  assert.equal(PB.budgetDuTexte('Budget max. 1 200€ TTC'), 1200);
  assert.equal(PB.budgetDuTexte('budget de 750 euros environ'), 750);
  assert.equal(PB.budgetDuTexte('Pas de budget précisé. 40 invités'), 0);
});

test('boîte mail : 1001 Salles avec 600 € → e-mail mairie + partie traiteur, sans devis ; réponse auto coupée → rien ne part', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pb-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) {
      const m = /BUDGET-(\d+)-(\w+)/.exec(p);
      return JSON.stringify({ categorie: 'devis', resume: 'Demande de lieu', portail: '1001 Salles', aRepondre: true, client: { prenom: 'inès', nom: m[2], email: m[2] + '@client.test' }, evenement: { type: 'Anniversaire', date: dans3mois, invites }, lieu: 'Le Loft de Tito', prestations: '', budget: +m[1] });
    }
    return JSON.stringify({ articles: produits });
  };
  let produits = [], invites = 30; /* la Petite péniche de Sèvres : 35 personnes */
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const recevoir = async (cle, id, budget, nom) => {
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: `<${id}@1001salles.com>`, From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande ' + id, RawTextBody: `Nouvelle demande via 1001 Salles BUDGET-${budget}-${nom}\nLieu : Le Loft de Tito`, Attachments: [] }] } });
    for (let i = 0; i < 100; i++) { const t = (await app.locals.store.list('tickets')).map(x => x.data).find(x => x?.sujet === 'Nouvelle demande ' + id); if (t && !t.enCours && t.ia?.devis) return t; await new Promise(r => setTimeout(r, 50)); }
    throw new Error('analyse trop longue');
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* la Petite péniche de Sèvres est « Sur devis » dans les données de départ : on lui donne un prix */
    const sv = (await call('/api/admin/lieux/la-petite-peniche-de-sevres')).j;

    assert.equal((await call('/api/admin/lieux/la-petite-peniche-de-sevres', { method: 'PUT', body: { ...sv, prixTexte: '1 290 € TTC' } })).status, 200);
    const reg = (await call('/api/admin/boite/reglages')).j, cle = reg.url.split('/').pop();
    assert.deepEqual([reg.petitBudget.actif, reg.petitBudget.seuilEur], [true, 800], 'règle allumée par défaut, 800 €');
    assert.equal(reg.essai, true);

    /* 1) 600 € : e-mail envoyé (mode essai : à l'adresse d'essai), avec 2 devis indicatifs des premiers prix, pas de devis du lieu demandé */
    const t1 = await recevoir(cle, 'a1', 600, 'martin');
    assert.equal(t1.ia.devis.envoye, true, JSON.stringify(t1.ia.devis));
    assert.ok(t1.ia.devis.essai && t1.ia.devis.essai !== 'martin@client.test', 'mode essai respecté');
    const dv1 = (await app.locals.store.list('devis')).map(x => x.data).filter(v => v?.demandeId === t1.demandeId);
    assert.deepEqual(dv1.map(v => v.lignes.find(l => /^lieu-/.test(l.produit || ''))?.produit).sort(), ['lieu-la-peniche-de-nicolas', 'lieu-la-petite-peniche-de-sevres'], JSON.stringify(dv1.map(v => v.titre)));
    assert.ok(dv1.every(v => v.indicatif && v.statut === 'envoye' && /à titre indicatif/.test(v.titre)));
    assert.ok(!dv1.some(v => v.lignes.some(l => /tito/i.test(l.produit || ''))), 'pas de devis du lieu demandé');
    assert.ok(t1.messages.some(m => m.sens === 'systeme' && /Petit budget.*600 €.*PAS au client/.test(m.texte)));
    const dem = (await app.locals.store.get('demandes/' + t1.demandeId));
    assert.equal(dem.petitBudget.budgetEur, 600);
    assert.equal(dem.petitBudget.envoye, true);
    assert.equal(dem.petitBudget.devisIndicatifs.length, 2);
    const mail = (await app.locals.store.list('_outbox')).map(x => x.data).find(o => o.kind === 'email' && /\[ESSAI.*Votre demande sur 1001 Salles/.test(o.payload.subject));
    assert.ok(mail, 'e-mail d’essai');
    assert.match(mail.payload.htmlContent, /Bonjour Inès,.*premiers prix.*Voir ce devis.*Voir ce devis.*champagne.*#demander-un-devis/s);
    assert.ok(dv1.every(v => mail.payload.htmlContent.includes(v.token)), 'liens des 2 devis');
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE, mail.payload.htmlContent);

    /* 2) réponse automatique coupée : rien ne part, la demande attend l'équipe */
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false } });
    const t2 = await recevoir(cle, 'a2', 500, 'durand');
    assert.equal(t2.ia.devis.envoye, false);
    assert.ok(t2.suspens);
    assert.match(t2.ia.devis.raisons.join(), /réponse automatique coupée/);
    assert.equal((await app.locals.store.get('demandes/' + t2.demandeId)).petitBudget.envoye, false);
    assert.ok(!(await app.locals.store.list('_outbox')).map(x => x.data).some(o => o.kind === 'email' && /durand/.test(JSON.stringify(o.payload.to))));

    /* 3) 900 € : règle non concernée, chemin habituel (devis) */
    await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: true } });
    const t3 = await recevoir(cle, 'a3', 900, 'leroy');
    assert.ok(!t3.ia.devis.petitBudget);
    assert.ok(t3.ia.devis.devisId, 'devis préparé comme avant');

    /* 4) réglage modifiable */
    const r4 = await call('/api/admin/boite/reglages', { method: 'POST', body: { petitBudget: { actif: true, seuilEur: '1000', texte: 'Mon texte.' } } });
    assert.deepEqual([r4.j.petitBudget.seuilEur, r4.j.petitBudget.texte], [1000, 'Mon texte.']);

    /* 5) bouton « 💶 Voir l'e-mail petit budget » du ticket : aperçu avec le prénom, raison, essai envoyé seulement à soi */
    const v1 = (await call('/api/admin/boite/' + t1.id + '/petit-budget')).j;
    assert.equal(v1.concerne, true); assert.equal(v1.budgetEur, 600); assert.equal(v1.deja, 'envoye');
    assert.match(v1.html, /Bonjour Inès,.*Mon texte\..*#demander-un-devis/s);
    const v3 = (await call('/api/admin/boite/' + t3.id + '/petit-budget')).j;
    assert.equal(v3.concerne, true, 'seuil passé à 1000 € : 900 € est concerné');
    await call('/api/admin/boite/reglages', { method: 'POST', body: { petitBudget: { actif: true, seuilEur: 800, texte: '' } } });
    const v3b = (await call('/api/admin/boite/' + t3.id + '/petit-budget')).j;
    assert.equal(v3b.concerne, false); assert.match(v3b.raison, /900 €.*800 €/);
    const avant = (await app.locals.store.list('_outbox')).length;
    const e = await call('/api/admin/boite/' + t1.id + '/petit-budget/essai', { method: 'POST', body: {} });
    assert.equal(e.j.a, 'chef@magnolia.test');
    const sortis = (await app.locals.store.list('_outbox')).map(x => x.data).slice(avant);
    assert.ok(sortis.length >= 1 && sortis.every(o => !/martin@client/.test(JSON.stringify(o.payload.to))), 'jamais au client');
    /* 6) « 👁 Voir l'e-mail envoyé au client » du ticket : l'e-mail du mode essai est retrouvé avec ?essai=1, pas sans */
    const vu = (await call('/api/admin/actions/messages-client/' + t1.demandeId + '?essai=1')).j;
    assert.ok(vu.messages.some(m => m.kind === 'email' && m.essai && /Votre demande sur 1001 Salles/.test(m.sujet) && /premiers prix/.test(m.html)), JSON.stringify(vu.messages.map(m => m.sujet)));
    assert.ok(!(await call('/api/admin/actions/messages-client/' + t1.demandeId)).j.messages.some(m => m.essai), 'sans ?essai : seulement le vrai client');

    /* 7) 70 invités : trop pour les petites péniches → les 2 lieux les moins chers qui peuvent les accueillir (Jean-Luc 2026-12-16) */
    invites = 70;
    const t7 = await recevoir(cle, 'a7', 600, 'bernard');
    assert.equal(t7.ia.devis.envoye, true, JSON.stringify(t7.ia.devis));
    const dv7 = (await app.locals.store.list('devis')).map(x => x.data).filter(v => v?.demandeId === t7.demandeId);
    const cat7 = await app.locals.catalogue.get();
    assert.ok(dv7.length >= 1 && dv7.length <= 2, String(dv7.length));
    for (const v of dv7) { const l = cat7.lieux.find(x => 'lieu-' + x.slug === v.lignes.find(y => /^lieu-/.test(y.produit || ''))?.produit); assert.ok(l && +l.capacite >= 70, v.titre); }
    invites = 30;
    if (process.env.MG_CAPTURE2) fs.writeFileSync(process.env.MG_CAPTURE2, v1.html);
  } finally { srv.close(); }
});

/* budget PAR PERSONNE (2026-12-16) : « 45 € par personne » n'est pas un budget de 45 € → jamais l'e-mail « petit budget » pour ça */
test('budget par personne : multiplié par les invités, jamais pris pour le budget total', () => {
  const P = require('../server/petit-budget');
  assert.equal(P.budgetDuTexte('Budget par personne : 45 €'), 0);
  assert.equal(P.budgetDuTexte('Budget : 45 € / pers.'), 0);
  assert.equal(P.budgetDuTexte('Budget : 600 €'), 600);
  assert.equal(P.budgetTotal({ budget: 45, evenement: { invites: 60 } }, 'Budget : 45 € par personne'), 2700);
  assert.equal(P.budgetTotal({ budget: 600 }, 'Budget : 600 €'), 600);
  assert.equal(P.concerne({ portail: '1001 salles', budget: P.budgetTotal({ budget: 45, evenement: { invites: 60 } }, 'Budget : 45 € par personne') }, {}), null);
});
