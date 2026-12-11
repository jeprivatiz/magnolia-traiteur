'use strict';
/* Import d'agendas (Jean-Luc, 2026-12-11) : export PDF Teamleader et .ics → Agenda du CRM, sans doublon, annulable. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const AI = require('../server/agenda-import');

/* PDF minimal au format FPDF de Teamleader (texte « x y Td (…) Tj », WinAnsi, flux compressé) */
function pdfTeamleader(calendrier, lignes) {
  const enc = t => Buffer.from(t, 'latin1').toString('latin1').replace(/[\\()]/g, m => '\\' + m);
  let y = 700, c = `BT 465.17 799.04 Td (Calendrier) Tj ET\nBT 400.73 781.60 Td (${enc(calendrier)}) Tj ET\nBT 31.18 739.08 Td (Planifi\xe9) Tj ET\n`;
  c += 'BT 31.18 709.10 Td (Date) Tj ET\nBT 87.87 709.10 Td (Heure) Tj ET\nBT 144.57 709.10 Td (Type) Tj ET\nBT 187.09 709.10 Td (Description) Tj ET\n';
  for (const l of lignes) { y -= 11.34; for (const [x, t] of l) if (t) c += `q 0.000 g BT ${x} ${y.toFixed(2)} Td (${enc(t)}) Tj ET Q\n`; }
  y -= 20; c += `BT 31.18 ${y} Td (Pas encore planifi\xe9) Tj ET\n`; y -= 12; c += `BT 31.18 ${y} Td (\xc9ch\xe9ance) Tj ET\nBT 120 ${y} Td (Description) Tj ET\n`;
  y -= 12; c += `BT 120 ${y} Td (LIV TIREUSE SANS DATE) Tj ET\n`;
  const z = zlib.deflateSync(Buffer.from(c, 'latin1'));
  return Buffer.concat([Buffer.from('%PDF-1.3\n3 0 obj\n<</Filter /FlateDecode /Length ' + z.length + '>>\nstream\n', 'latin1'), z, Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')]);
}
const L = (d, h, t, desc) => [[31.18, d], [87.87, h], [144.57, t], [187.09, desc]];

test('lecture de l’export PDF Teamleader', () => {
  const buf = pdfTeamleader('Planning des PRESTATIONS', [
    L('28/12/2026', '06:00 - 06:30', 'T\xe2che', 'TAYLOR CONGES - TAYLOR CONGES'),
    L('29/12/2026', '09:30 - 14:30', 'Rendez-v', '**2 SERV //DUPONT// ANNIV 12 px'), L('', '', 'ous', 'Buffet libanais (8 m\xe9zz\xe9s)'),
    L('', '', '', 'Interne: St\xe9phanie DE CAMPOS, Jean*Luc BERNARD, Planning'), L('', '', '', 'des PRESTATIONS'),
    L('', '', '', 'Localisation: 12 chemin des Menuets,'), L('', '', '', '91310 Montlh\xe9ry, France'),
  ]);
  const r = AI.lireFichier('Agenda.pdf', buf);
  assert.equal(r.calendrier, 'Planning des PRESTATIONS');
  assert.equal(r.sansDate, 1);
  assert.equal(r.evenements.length, 2);
  assert.deepEqual(r.evenements[0], { date: '2026-12-28', heure: '06:00', heureFin: '06:30', type: 'Tâche', titre: 'TAYLOR CONGES', description: '', lieu: '', participants: [] });
  const e = r.evenements[1];
  assert.equal(e.type, 'Rendez-vous'); assert.equal(e.titre, '**2 SERV //DUPONT// ANNIV 12 px');
  assert.equal(e.description, 'Buffet libanais (8 mézzés)');
  assert.equal(e.lieu, '12 chemin des Menuets, 91310 Montlhéry, France');
  assert.deepEqual(e.participants, ['Stéphanie DE CAMPOS', 'Jean-Luc BERNARD']);
});

test('lecture d’un .ics (UTC → heure de Paris, journée entière, annulé ignoré)', () => {
  const ics = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Romain GOUJON', 'BEGIN:VEVENT', 'UID:a1', 'DTSTART:20270115T090000Z', 'DTEND:20270115T100000Z', 'SUMMARY:Dégustation\\, client', 'LOCATION:Villebon', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a2', 'DTSTART;VALUE=DATE:20270116', 'SUMMARY:Salon', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:a3', 'STATUS:CANCELLED', 'DTSTART:20270117T090000Z', 'SUMMARY:Annulé', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const r = AI.lireFichier('x.ics', Buffer.from(ics));
  assert.equal(r.calendrier, 'Romain GOUJON');
  assert.equal(r.evenements.length, 2);
  assert.equal(r.evenements[0].heure, '10:00'); assert.equal(r.evenements[0].heureFin, '11:00'); assert.equal(r.evenements[0].titre, 'Dégustation, client');
  assert.equal(r.evenements[1].heure, '');
});

test('import dans l’Agenda : commun / commercial, sans doublon, annulation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, form } = {}) => {
    const r = await fetch(base + u, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const fd = new FormData();
    fd.append('fichier', new Blob([pdfTeamleader('Planning des PRESTATIONS', [L('28/12/2030', '06:00 - 06:30', 'T\xe2che', 'RECUP PAELLA'), L('29/12/2030', '09:30 - 14:30', 'Rendez-vous', '**LIV //DUPONT// 40 PAX')])]), 'Agenda_Planning.pdf');
    const an = await call('/api/admin/actions/agenda-import/analyser', { method: 'POST', form: fd });
    assert.equal(an.status, 200, JSON.stringify(an.j));
    assert.equal(an.j.evenements.length, 2); assert.equal(an.j.evenements[0].dejaLa, false);
    const evts = an.j.evenements.map(({ id, dejaLa, ...e }) => e);
    const i1 = await call('/api/admin/actions/agenda-import', { method: 'POST', body: { evenements: evts, pour: '', fichier: 'Agenda_Planning.pdf', calendrier: 'Planning des PRESTATIONS', source: 'Teamleader' } });
    assert.deepEqual([i1.j.crees, i1.j.maj, i1.j.idem], [2, 0, 0]);
    let ag = (await call('/api/admin/actions/agenda')).j.filter(x => x.rdv);
    assert.equal(ag.length, 2);
    assert.deepEqual(ag[1].commerciaux, [], 'calendrier commun = toute l’équipe');
    assert.equal(ag[1].titre, '09:30 · **LIV //DUPONT// 40 PAX');
    /* même fichier réimporté : rien en double */
    const i2 = await call('/api/admin/actions/agenda-import', { method: 'POST', body: { evenements: evts, pour: '' } });
    assert.deepEqual([i2.j.crees, i2.j.maj, i2.j.idem], [0, 0, 2]);
    /* agenda personnel : un nouveau rendez-vous pour Romain */
    const i3 = await call('/api/admin/actions/agenda-import', { method: 'POST', body: { evenements: [{ date: '2031-01-05', heure: '10:00', titre: 'Visite salle' }], pour: 'Romain GOUJON' } });
    assert.equal(i3.j.crees, 1);
    ag = (await call('/api/admin/actions/agenda')).j.filter(x => x.rdv);
    assert.deepEqual(ag.find(x => x.titre === '10:00 · Visite salle').commerciaux, ['Romain GOUJON']);
    /* annulation du premier import : ses 2 rendez-vous partent, celui de Romain reste */
    const hist = (await call('/api/admin/actions/agenda-import')).j;
    assert.equal(hist.length, 3);
    const a = await call(`/api/admin/actions/agenda-import/${i1.j.id}/annuler`, { method: 'POST', body: {} });
    assert.equal(a.j.retires, 2);
    ag = (await call('/api/admin/actions/agenda')).j.filter(x => x.rdv);
    assert.deepEqual(ag.map(x => x.titre), ['10:00 · Visite salle']);
  } finally { srv.close(); }
});
