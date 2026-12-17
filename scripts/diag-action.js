'use strict';
/* Étape du workflow diagnostic.yml : demande un jeton OIDC à GitHub, appelle /api/diag du site, garde la réponse CHIFFRÉE.
   N'écrit jamais le contenu dans le journal (seulement la taille et le statut). */
const fs = require('fs');
(async () => {
  if (!fs.existsSync('diag/demande.json')) { console.log('Pas de demande (fichier retiré) : rien à faire.'); return; }
  const d = JSON.parse(fs.readFileSync('diag/demande.json', 'utf8'));
  const url = String(d.url || 'https://nouveau.magnoliatraiteur.fr').replace(/\/+$/, '');
  if (!/^https:\/\/([a-z0-9-]+\.)*(magnoliatraiteur\.fr|up\.railway\.app)$/.test(url)) throw new Error('adresse refusée : ' + url);
  const r0 = await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=magnolia-diag', { headers: { authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
  if (!r0.ok) throw new Error('jeton GitHub refusé : ' + r0.status);
  const jeton = (await r0.json()).value;
  const r = await fetch(url + '/api/diag', { method: 'POST', headers: { authorization: 'Bearer ' + jeton, 'content-type': 'application/json' }, body: JSON.stringify({ cle: d.cle, nonce: d.nonce, requetes: d.requetes }) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { error: 'réponse illisible (' + t.length + ' car.)' }; }
  /* en cas d'erreur, seul le message d'erreur (jamais de données) est gardé, en clair */
  const out = r.ok && j.donnees ? j : { nonce: d.nonce, statut: r.status, error: String(j.error || 'erreur ' + r.status).slice(0, 300) };
  fs.mkdirSync('diag-out', { recursive: true });
  fs.writeFileSync('diag-out/reponse.json', JSON.stringify({ ...out, statut: r.status, nonce: d.nonce }));
  console.log(`Réponse ${r.status}, ${t.length} car. (chiffrée).`);
})().catch(e => {
  fs.mkdirSync('diag-out', { recursive: true });
  let nonce = ''; try { nonce = JSON.parse(fs.readFileSync('diag/demande.json', 'utf8')).nonce; } catch { /* */ }
  fs.writeFileSync('diag-out/reponse.json', JSON.stringify({ nonce, statut: 0, error: String(e.message).slice(0, 300) }));
  console.error(e.message);
});
