'use strict';
/* Avis clients du back-office : nom, étoiles, date de parution, date de l'événement, lien en ligne (Jean-Luc 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { completerAvis, nomsAvisPublics } = require('../server/seed');

test('avis de l’ancien site : nom du client et date de parution complétés une fois, date de l’événement jamais devinée', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, srv = app.listen(0);
  try {
    const L = (await store.list('avis')).map(d => ({ id: d.id, ...d.data }));
    const anciens = L.filter(a => a.id.startsWith('mt_'));
    assert.ok(anciens.length >= 690);
    assert.ok(anciens.every(a => a.client && a.note === 5 && /^\d{4}-\d\d-\d\d$/.test(a.dateIso) && !a.dateEvenement));
    const v = L.find(a => a.id === 'a000');
    assert.equal(v.client, 'Gwenaël Van Acker'); assert.equal(v.dateIso, '2026-07-11');
    assert.ok(L.every(a => a.client && a.dateIso), 'aucun avis sans nom ni date');
    assert.ok(L.every(a => a.client && a.dateIso && a.auteur), 'aucun avis sans nom ni date');
    /* « afficher le nom de tous les clients, comme sur l'ancien site » (Jean-Luc 2026-12-27) */
    const url = `http://127.0.0.1:${srv.address().port}`, page = await (await fetch(url + '/temoignages')).text();
    assert.match(page, /id="avis-mt_59587"[\s\S]*?<b class="avis-nom">Chantal MANDRET<\/b>INSEE Montrouge · 23 octobre 2026/);
    /* les 3 avis signés Jean-Luc BERNARD : gardés, mais masqués (sa demande du 2026-12-27) */
    assert.equal(L.filter(a => a.statut === 'masque').length, 3);
    assert.equal((page.match(/class="avis-nom"/g) || []).length, L.length - 3);
    assert.ok(!/Jean[- ]Luc BERNARD|BERNARD Jean-Luc/.test(page));
    assert.ok(!/AckerAnniversaire/.test(page + await (await fetch(url + '/')).text()));
    await store.set('avis/mt_59561', { ...(await store.get('avis/mt_59561')), auteur: '' });
    assert.equal((await nomsAvisPublics(store, { log: {} })).fait, false, 'un nom retiré par l’équipe ne revient pas');
    /* un seul passage : une correction de l'équipe reste */
    await store.set('avis/mt_59587', { ...(await store.get('avis/mt_59587')), client: 'Corrigé', dateEvenement: '2026-10-20' });
    assert.equal((await completerAvis(store, { log: {} })).fait, false);
    assert.equal((await store.get('avis/mt_59587')).client, 'Corrigé');
  } finally { srv.close(); }
});
