'use strict';
/* Barbara lit les documents envoyés avec 📎 (Jean-Luc, 2026-12-12) : Excel (toutes les feuilles, .xlsx et .xls), Word, PDF, images, texte.
   L'IA est simulée : on vérifie ce qu'elle reçoit (texte du tableau, bloc PDF / image), que le document reste dans la conversation,
   et qu'elle peut en tirer des tâches à valider. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ecrireXlsx, ecrireZip } = require('../server/tableur');
const { lireDocument } = require('../server/documents');

const docx = paras => ecrireZip([
  ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="w"><w:body>' + paras.map(p => '<w:p><w:r><w:t>' + p + '</w:t></w:r></w:p>').join('')
    + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Prestation</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Invités</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Buffet antillais</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>80</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'],
]);

test('lecture des fichiers : Excel toutes feuilles, Word avec tableau, CSV, PDF, refus clairs', () => {
  const x = lireDocument({ nom: 'tarifs.xlsx', octets: ecrireXlsx([{ nom: 'Tarifs', lignes: [['Produit', 'Prix'], ['Accras', 12.5]] }, { nom: 'Invités', lignes: [['Nom'], ['Martine DUPONT']] }]) });
  assert.equal(x.genre, 'excel');
  assert.match(x.texte, /Feuille « Tarifs »[\s\S]*L2 : Accras \| 12\.5[\s\S]*Feuille « Invités »[\s\S]*Martine DUPONT/);
  const w = lireDocument({ nom: 'cahier.docx', octets: docx(['Mariage de 80 personnes', 'Le 14 juin à Massy']) });
  assert.equal(w.genre, 'word');
  assert.match(w.texte, /Mariage de 80 personnes\nLe 14 juin à Massy\n\[Tableau\]\nPrestation \| Invités\nBuffet antillais \| 80/);
  const c = lireDocument({ nom: 'liste.csv', octets: Buffer.from('Nom;Tel\nDupont;0612\n') });
  assert.match(c.texte, /L2 : Dupont \| 0612/);
  const p = lireDocument({ nom: 'devis.pdf', octets: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF') });
  assert.equal(p.genre, 'pdf'); assert.equal(p.bloc.media, 'application/pdf');
  const ole = Buffer.alloc(600); ole.writeUInt32BE(0xd0cf11e0, 0);
  assert.throws(() => lireDocument({ nom: 'vieux.doc', octets: ole }), e => /ancien format Office[\s\S]*\.docx/.test(e.texte));
  assert.throws(() => lireDocument({ nom: 'vieux.xls', octets: ole }), e => /Enregistrer sous › Classeur Excel/.test(e.texte));
  assert.throws(() => lireDocument({ nom: 'gros.pdf', octets: Buffer.alloc(16 * 1024 * 1024) }), e => /15 Mo/.test(e.texte));
  assert.throws(() => lireDocument({ nom: 'note.numbers', octets: Buffer.from('abc') }), e => /Numbers/.test(e.texte));
});

test('Excel « difficiles » : préfixes x:, ligne vide <row/>, <si/> vide, noms en majuscules, XML 2003, HTML, protégé, vide', () => {
  const { ecrireZip } = require('../server/tableur');
  const rels = '<?xml version="1.0"?><Relationships xmlns="r"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wbRels = '<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x/sharedStrings" Target="sharedStrings.xml"/></Relationships>';
  const classeur = (sheet, sst, noms = {}) => ecrireZip([['_rels/.rels', rels], [noms.wb || 'xl/workbook.xml', '<x:workbook xmlns:x="m" xmlns:r="r"><x:sheets><x:sheet name="Tarifs" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>'], ['xl/_rels/workbook.xml.rels', wbRels], [noms.ss || 'xl/sharedStrings.xml', sst], ['xl/worksheets/sheet1.xml', sheet]]);
  const sheet = '<x:worksheet xmlns:x="m"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>2</x:v></x:c></x:row><x:row r="2" spans="1:2"/><x:row r="3"><x:c r="A3" t="s"><x:v>3</x:v></x:c><x:c r="B3"><x:v>12.5</x:v></x:c></x:row></x:sheetData></x:worksheet>';
  const sst = '<x:sst xmlns:x="m"><x:si><x:t>Produit</x:t></x:si><x:si/><x:si><x:t>Prix</x:t></x:si><x:si><x:t>Accras</x:t></x:si></x:sst>';
  for (const ss of ['xl/sharedStrings.xml', 'XL/SharedStrings.xml']) {
    const r = lireDocument({ nom: 'export.xlsx', octets: classeur(sheet, sst, { ss }) });
    assert.match(r.texte, /Feuille « Tarifs »[\s\S]*L1 : Produit \| Prix\nL3 : Accras \| 12\.5/);
  }
  const x03 = lireDocument({ nom: 'export.xls', octets: Buffer.from('<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Export"><Table><Row><Cell><Data ss:Type="String">Produit</Data></Cell><Cell ss:Index="3"><Data ss:Type="Number">4</Data></Cell></Row></Table></Worksheet></Workbook>') });
  assert.equal(x03.genre, 'excel'); assert.match(x03.texte, /L1 : Produit \|  \| 4/);
  const html = lireDocument({ nom: 'export.xls', octets: Buffer.from('<html><table><tr><td>Nom</td><td>Tel</td></tr><tr><td>Martine</td><td>06</td></tr></table></html>') });
  assert.match(html.texte, /L2 : Martine \| 06/);
  const ole = Buffer.alloc(1200); ole.writeUInt32BE(0xd0cf11e0, 0); Buffer.from('EncryptedPackage', 'utf16le').copy(ole, 700);
  assert.throws(() => lireDocument({ nom: 'secret.xlsx', octets: ole }), e => /mot de passe/.test(e.texte));
  assert.throws(() => lireDocument({ nom: 'vide.xlsx', octets: classeur('<worksheet><sheetData/></worksheet>', '<sst/>') }), e => /aucune case remplie/.test(e.texte));
  assert.throws(() => lireDocument({ nom: 'faux.xlsx', octets: Buffer.from('bonjour, je ne suis pas un Excel') }), e => /n’en est pas un/.test(e.texte));
});

test('Barbara reçoit le document, le garde pour la conversation et propose des tâches', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = []; let scenario = null;
  const iaChat = async ({ system, messages, tools }) => { vus.push({ messages: JSON.parse(JSON.stringify(messages)), tools }); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'a.txt', data: 'YQ==' } })).status, 401, 'réservé à l’équipe');
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const xl = ecrireXlsx([{ nom: 'À faire', lignes: [['Tâche', 'Date'], ['Appeler le fleuriste', '2026-12-15'], ['Commander les nappes', '2026-12-16']] }]);
    const up = await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'liste.xlsx', type: 'application/vnd.ms-excel', data: xl.toString('base64') } });
    assert.equal(up.status, 200, JSON.stringify(up.j));
    assert.equal(up.j.genre, 'excel'); assert.match(up.j.apercu, /1 feuille · 3 lignes/); assert.match(up.j.id, /^doc_/);
    /* le fichier est gardé dans le dossier privé, jamais dans les médias publics */
    assert.ok(fs.readdirSync(path.join(dir, 'prive', 'barbara-docs')).length === 1);
    /* 1) Barbara lit le tableau et propose les tâches (sans contrôle « chiffres non vérifiés » : le document est la source) */
    scenario = msgs => {
      const der = msgs[msgs.length - 1];
      if (Array.isArray(der.content) && der.content.some(b => b.type === 'tool_result')) return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous ai préparé les 2 tâches du 15 et du 16 décembre : je les ajoute ?' }] };
      return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_taches_liste', input: { taches: [{ titre: 'Appeler le fleuriste', date: '2026-12-15' }, { titre: 'Commander les nappes', date: '2026-12-16', heure: '9:30' }, { titre: '' }] } }] };
    };
    const r1 = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Fais-en des tâches', documents: [up.j.id] } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    /* les documents sont en tête de la conversation (même place à chaque question, relus en cache), la question à la fin */
    const envoye = vus[0].messages.flatMap(m => [].concat(m.content));
    assert.ok(Array.isArray(envoye));
    assert.match(envoye.map(b => b.text || '').join('\n'), /Document joint par la personne : « liste\.xlsx »[\s\S]*L2 : Appeler le fleuriste \| 2026-12-15[\s\S]*Fais-en des tâches/);
    assert.ok(vus[0].tools.some(t => t.name === 'proposer_taches_liste'));
    const carte = r1.j.propositions.find(p => p.type === 'import_taches');
    assert.ok(carte, 'carte de tâches à valider');
    assert.deepEqual(carte.taches.map(t => [t.titre, t.date, t.heure]), [['Appeler le fleuriste', '2026-12-15', ''], ['Commander les nappes', '2026-12-16', '09:30']]);
    assert.equal(vus.length, 2, 'pas de relance de contrôle quand un document est joint');
    /* 2) PDF + image : envoyés tels quels ; un document disparu est signalé */
    const pdf = await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'brief.pdf', data: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') } });
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b70000000049454e44ae426082', 'hex');
    const img = await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'capture.png', type: 'image/png', data: png.toString('base64') } });
    assert.equal(pdf.j.genre, 'pdf'); assert.equal(img.j.genre, 'image');
    vus.length = 0;
    scenario = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Le brief parle d’un cocktail.' }] });
    const r2 = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Résume', historique: [{ role: 'user', texte: '[📎 liste.xlsx] Fais-en des tâches' }, { role: 'assistant', texte: 'Je les ajoute ?' }], documents: [up.j.id, pdf.j.id, img.j.id, 'doc_inconnu123'] } });
    assert.equal(r2.status, 200);
    const blocs = vus[0].messages.flatMap(m => [].concat(m.content));
    assert.ok(vus[0].messages[0].content.some(b => b.type === 'document'), 'documents en tête de la conversation (même place à chaque question)');
    assert.ok(blocs.some(b => b.type === 'document' && b.source.media_type === 'application/pdf'));
    assert.ok(blocs.some(b => b.type === 'image' && b.source.media_type === 'image/png'));
    assert.ok(!blocs.some(b => /liste\.xlsx/.test(b.text || '') && /Appeler le fleuriste/.test(b.text || '')), 'seulement les 3 derniers documents');
    assert.match(blocs[blocs.length - 1].text, /1 document\(s\) joint\(s\) plus tôt ne sont plus disponibles/);
    /* 3) un fichier illisible : message clair */
    const bad = await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'vieux.doc', data: Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]).toString('base64') } });
    assert.equal(bad.status, 400); assert.match(bad.j.error, /ancien format Office/);
  } finally { srv.close(); }
});
