'use strict';
/*
 * Petit client de stockage compatible S3 (OVH Object Storage), sans paquet : envoi, lecture, effacement, liste.
 * Signature AWS v4. Un fichier est envoyé en flux (jamais chargé entier en mémoire).
 */
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');

const hex = b => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const VIDE = hex('');
const dexml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&');

/* en-têtes signés ; `quand` est réglable pour vérifier la signature avec l'exemple officiel d'AWS */
function signer({ methode, chemin, query = {}, entetes, corpsSha, acces, secret, region, quand = new Date() }) {
  const date = quand.toISOString().replace(/[-:]|\.\d{3}/g, ''), jour = date.slice(0, 8);
  const h = { ...Object.fromEntries(Object.entries(entetes).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), 'x-amz-content-sha256': corpsSha, 'x-amz-date': date };
  const noms = Object.keys(h).sort();
  const qs = Object.keys(query).sort().map(k => enc(k) + '=' + enc(query[k])).join('&');
  const canon = [methode, chemin, qs, ...noms.map(n => n + ':' + h[n]), '', noms.join(';'), corpsSha].join('\n');
  const portee = `${jour}/${region}/s3/aws4_request`;
  const cle = ['s3', 'aws4_request'].reduce(hmac, hmac(hmac('AWS4' + secret, jour), region));
  const sig = hmac(cle, ['AWS4-HMAC-SHA256', date, portee, hex(canon)].join('\n')).toString('hex');
  return { entetes: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${acces}/${portee},SignedHeaders=${noms.join(';')},Signature=${sig}` }, qs };
}

function createS3({ adresse, conteneur, acces, secret, region, essais = 3, pause = 2000 }) {
  const base = new URL(/^https?:\/\//.test(adresse) ? adresse : 'https://' + adresse);
  region = region || (/^s3\.([a-z0-9-]+)\./.exec(base.hostname) || [])[1] || 'us-east-1';
  const lib = base.protocol === 'http:' ? http : https;

  function unEssai(methode, cle, { query, corps, fichier, taille, entetes = {} }) {
    return new Promise((resolve, reject) => {
      const chemin = '/' + [conteneur, ...(cle ? cle.split('/') : [])].map(enc).join('/');
      const corpsSha = fichier ? 'UNSIGNED-PAYLOAD' : corps ? hex(corps) : VIDE;
      const s = signer({ methode, chemin, query, entetes: { host: base.host, ...entetes }, corpsSha, acces, secret, region });
      const long = fichier ? taille : corps ? corps.length : 0;
      const req = lib.request({ protocol: base.protocol, hostname: base.hostname, port: base.port || undefined, method: methode, path: chemin + (s.qs ? '?' + s.qs : ''), headers: { ...s.entetes, 'content-length': long } }, res => {
        const bouts = [];
        res.on('data', b => bouts.push(b)); res.on('error', reject);
        res.on('end', () => {
          const c = Buffer.concat(bouts);
          if (res.statusCode < 300) return resolve({ entetes: res.headers, corps: c });
          const code = (/<Code>([^<]+)/.exec(c.toString()) || [])[1] || '';
          reject(Object.assign(new Error(message(res.statusCode, code)), { status: res.statusCode, code }));
        });
      });
      req.setTimeout(120e3, () => req.destroy(new Error('Le stockage ne répond pas.')));
      req.on('error', reject);
      if (fichier) { const f = fs.createReadStream(fichier); f.on('error', e => req.destroy(e)); f.pipe(req); } else req.end(corps);
    });
  }
  async function appel(methode, cle, o = {}) {
    for (let i = 1; ; i++) {
      try { return await unEssai(methode, cle, o); }
      catch (e) {
        /* refus clair (mauvaise clé, conteneur absent, fichier disparu) : inutile de recommencer */
        if (i >= essais || (e.status && e.status < 500 && e.status !== 429) || e.code === 'ENOENT') throw e;
        await new Promise(r => setTimeout(r, pause * i));
      }
    }
  }
  const envoye = r => ({ version: r.entetes['x-amz-version-id'] || '' });
  return {
    region,
    async envoyer(cle, corps, { verrouJusqua } = {}) {
      const entetes = { 'content-md5': crypto.createHash('md5').update(corps).digest('base64'), ...(verrouJusqua ? { 'x-amz-object-lock-mode': 'COMPLIANCE', 'x-amz-object-lock-retain-until-date': verrouJusqua.toISOString() } : {}) };
      return envoye(await appel('PUT', cle, { corps, entetes }));
    },
    async envoyerFichier(cle, fichier, taille) { return envoye(await appel('PUT', cle, { fichier, taille })); },
    async lire(cle) { return (await appel('GET', cle)).corps; },
    async effacer(cle, version) { await appel('DELETE', cle, version ? { query: { versionId: version } } : {}); },
    /* le conteneur accepte-t-il le verrou (Object Lock) ? */
    async verrou() {
      try { return /<ObjectLockEnabled>Enabled</.test((await appel('GET', '', { query: { 'object-lock': '' } })).corps.toString()); }
      catch (e) { if (e.status === 404 && e.code !== 'NoSuchBucket') return false; throw e; }
    },
    async lister(prefixe) {
      const out = [];
      for (let suite = ''; ;) {
        const x = (await appel('GET', '', { query: { 'list-type': '2', prefix: prefixe, ...(suite ? { 'continuation-token': suite } : {}) } })).corps.toString();
        for (const m of x.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ cle: dexml(/<Key>([\s\S]*?)<\/Key>/.exec(m[1])[1]), octets: +(/<Size>(\d+)/.exec(m[1]) || [])[1] || 0 });
        suite = /<IsTruncated>true/.test(x) ? dexml((/<NextContinuationToken>([\s\S]*?)</.exec(x) || [])[1] || '') : '';
        if (!suite) return out;
      }
    },
  };
}
function message(status, code) {
  if (code === 'NoSuchBucket') return 'Conteneur introuvable : vérifiez SAUVEGARDE_CONTENEUR et SAUVEGARDE_ADRESSE.';
  if (code === 'InvalidAccessKeyId' || code === 'SignatureDoesNotMatch') return 'Clé refusée par le stockage : vérifiez SAUVEGARDE_ACCES et SAUVEGARDE_SECRET.';
  if (status === 403) return 'Accès refusé par le stockage' + (code ? ` (${code})` : '') + '.';
  return `Le stockage a répondu ${status}${code ? ' ' + code : ''}.`;
}

module.exports = { createS3, signer };
