'use strict';
/* Avis clients : bouton « Replier / Déplier les avis » (Jean-Luc 2026-12-23) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('page des avis : un bouton pour plier la liste, en haut et sous les avis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  try {
    const page = await (await fetch(`http://127.0.0.1:${srv.address().port}/temoignages`)).text();
    assert.equal((page.match(/data-avis-plier/g) || []).length, 2);
    const haut = page.indexOf('data-avis-plier'), liste = page.indexOf('id="avis-pli"'), bas = page.indexOf('data-avis-plier="bas"'), form = page.indexOf('id="laisser-un-avis"');
    assert.ok(haut < liste && liste < bas && bas < form, 'bouton, liste, bouton du bas, puis formulaire');
  } finally { srv.close(); }
});
