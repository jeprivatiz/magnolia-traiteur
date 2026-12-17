#!/usr/bin/env node
'use strict';
/*
 * Lire les VRAIES données du site, en lecture seule, depuis un conteneur Claude (Jean-Luc, 2026-12-17).
 *
 *   node scripts/diag.js "sante" "migr" "liste:demandes?n=20&champs=ref,client.nom,canal,priseEnCharge.par" "doc:tickets/<id>"
 *   node scripts/diag.js "cherche:tickets:ABC Salles" "outbox:30"
 *
 * Ce que fait le script :
 *  1. crée (une fois) une clé RSA 4096 dans ~/.magnolia-diag (la clé privée ne quitte jamais le conteneur) ;
 *  2. écrit diag/demande.json (requêtes + clé PUBLIQUE), le pousse sur la branche courante → workflow diagnostic.yml ;
 *  3. attend la réponse chiffrée sur la branche diag-reponse/<branche>, la déchiffre dans /tmp/magnolia-diag/<nonce>.json ;
 *  4. retire diag/demande.json de la branche (commit + push) pour ne rien laisser dans la PR.
 * Requêtes possibles : voir executer() dans server/diagnostic.js. Rien n'est jamais modifié sur le site.
 */
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { dechiffrer } = require('../server/diagnostic');

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const pause = ms => new Promise(r => setTimeout(r, ms));
async function pousser(branche) {
  for (let i = 0, d = 2000; ; i++, d *= 2) {
    try { git('push', '-q', '-u', 'origin', branche); return; }
    catch (e) { if (i >= 3) throw e; await pause(d); }
  }
}

(async () => {
  const args = process.argv.slice(2);
  let url = '';
  const i = args.indexOf('--url'); if (i >= 0) { url = args[i + 1]; args.splice(i, 2); }
  if (!args.length) { console.error('Usage : node scripts/diag.js "sante" "liste:demandes?n=20" …'); process.exit(2); }
  const dir = path.join(os.homedir(), '.magnolia-diag');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fPriv = path.join(dir, 'cle.pem'), fPub = path.join(dir, 'cle.pub.pem');
  if (!fs.existsSync(fPriv)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 4096 });
    fs.writeFileSync(fPriv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    fs.writeFileSync(fPub, publicKey.export({ type: 'spki', format: 'pem' }));
  }
  const branche = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branche === 'main' || branche === 'HEAD') throw new Error('à lancer depuis une branche de travail (pas main)');
  const nonce = Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  fs.mkdirSync('diag', { recursive: true });
  fs.writeFileSync('diag/demande.json', JSON.stringify({ nonce, cle: fs.readFileSync(fPub, 'utf8'), requetes: args, ...(url ? { url } : {}) }, null, 1));
  git('add', '-f', 'diag/demande.json');
  git('commit', '-q', '-m', 'Lecture seule des données (demande ' + nonce + ')');
  await pousser(branche);
  console.error(`Demande ${nonce} envoyée, attente de la réponse (1 à 3 min)…`);
  const rep = 'diag-reponse/' + branche;
  let r = null;
  for (let t = 0; t < 36 && !r; t++) {
    await pause(t ? 10000 : 25000);
    try {
      git('fetch', '-q', 'origin', rep);
      const j = JSON.parse(git('show', 'FETCH_HEAD:reponse.json'));
      if (j.nonce === nonce) r = j;
    } catch { /* pas encore là */ }
  }
  /* on retire la demande de la branche, quoi qu'il arrive */
  try { git('rm', '-q', 'diag/demande.json'); git('commit', '-q', '-m', 'Lecture seule : demande retirée'); await pousser(branche); } catch (e) { console.error('Retrait de diag/demande.json :', e.message); }
  if (!r) throw new Error('pas de réponse après 6 min : voir l’onglet Actions (workflow « Lecture seule des données (Claude) »)');
  if (!r.donnees) throw new Error(`refusé (${r.statut}) : ${r.error}`);
  const clair = dechiffrer(r, fs.readFileSync(fPriv, 'utf8'));
  const out = path.join(os.tmpdir(), 'magnolia-diag');
  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  const f = path.join(out, nonce + '.json');
  fs.writeFileSync(f, JSON.stringify(clair, null, 1), { mode: 0o600 });
  console.log(f);
})().catch(e => { console.error('Erreur :', e.message); process.exit(1); });
