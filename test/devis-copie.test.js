'use strict';
/* case « M'envoyer une copie » à l'envoi d'un devis (Jean-Luc, 2026-12-24) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('copie du devis à la personne connectée, à part du client et sans son lien', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-copie-'));
  const { createApp } = require('../server/index');
  const envoyes = []; let panne = false;
  const brevo = { live: true, sendSms: async () => ({ ok: true }), compte: async () => ({}), expediteurs: async () => ({}),
    sendEmail: async o => { envoyes.push(o); return panne ? { error: 'panne' } : { messageId: 'x' }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: {} });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const A = '/api/admin', lire = async id => (await call(`${A}/devis/${id}`)).j;
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const cl = (await call(A + '/clients', { nom: 'Sophie Durand', email: 'sophie@example.test', tel: '06 12 34 56 78' })).j;
    const creer = async () => {
      const id = (await call(A + '/actions/devis-vierge', { clientId: cl.id })).j.id;
      await call(`${A}/devis/${id}`, { ...await lire(id), evenement: { date: '2027-06-12', type: 'Mariage' }, lignes: [{ designation: 'Colombo de poulet', qte: 100, unite: 'portion', puCents: 1500, tva: 10 }] }, 'PUT');
      return id;
    };
    const envoi = async (u, body) => { envoyes.length = 0; const r = await call(A + u, body); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
    /* le client reçoit son e-mail sans trace de la copie ; la copie n'a aucun lien du client */
    const verifie = async (r, ids) => {
      assert.equal(r.copie, 'chef@magnolia.test');
      assert.deepEqual(envoyes.map(x => x.to), ['sophie@example.test', 'chef@magnolia.test']);
      const [c, k] = envoyes;
      assert.ok(!c.cc && !c.bcc); assert.ok(!/chef@magnolia/.test(c.html + c.text));
      assert.equal(k.subject, '[Copie] ' + c.subject); assert.match(k.html, /Copie de l’e-mail envoyé à .*sophie@example\.test/);
      assert.equal(k.equipe, true);
      for (const id of ids) {
        const d = await lire(id);
        assert.ok(c.html.includes('/devis/' + d.token)); assert.ok(!(k.html + k.text).includes(d.token), 'pas de lien du client dans la copie');
        assert.ok(k.html.includes('/devis-equipe/' + d.cleEquipe)); assert.equal(d.envois.at(-1).copie, 'chef@magnolia.test');
        const page = await call('/devis-equipe/' + d.cleEquipe); assert.equal(page.status, 200);
        assert.ok(!(await lire(id)).vuLe, 'ouvrir la copie ne marque pas le devis vu par le client');
      }
    };

    const id = await creer();
    let r = await envoi('/actions/envoyer-devis/' + id, { canaux: ['email'] });
    assert.equal(r.copie, ''); assert.equal(envoyes.length, 1, 'case non cochée : seulement le client');
    await verifie(await envoi('/actions/envoyer-devis/' + id, { canaux: ['email'], copie: true }), [id]);
    assert.equal((await lire(id)).envois.length, 2);
    const id2 = await creer();
    await verifie(await envoi('/actions/envoyer-devis-groupe', { ids: [id, id2], canaux: ['email'], copie: true }), [id, id2]);

    const R = (await call(A + '/site')).j;
    await call(A + '/site', { paiement: { lien: 'https://pay.sumup.com/b2c/MAGNOLIA', titulaire: 'MAGNOLIA', iban: 'FR76 3000 4000 0500 0012 3456 789', bic: 'BNPAFRPPXXX' }, entreprise: R.entreprise }, 'PUT');
    await verifie(await envoi('/actions/envoyer-paiement/' + id, { moyens: ['virement'], montantCents: 75000, canaux: ['email'], copie: true }), [id]);

    /* SMS seul : pas d'e-mail, donc pas de copie ; e-mail du client en panne : pas de copie trompeuse */
    r = await envoi('/actions/envoyer-devis/' + id, { canaux: ['sms'], copie: true });
    assert.equal(r.copie, ''); assert.equal(envoyes.length, 0);
    panne = true; r = await envoi('/actions/envoyer-devis/' + id, { canaux: ['email'], copie: true });
    assert.equal(r.copie, ''); assert.equal(envoyes.length, 1);
  } finally { srv.close(); }
});
