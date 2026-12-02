// Le site public reste dans ses couleurs de jour, même en mode nuit (Jean-Luc, 2026-12-02) :
// une règle « mode sombre » rendait des textes clairs sur des encadrés clairs, illisibles sur iPhone.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('site.css : aucune règle prefers-color-scheme: dark, et color-scheme forcé en clair', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'site.css'), 'utf8');
  assert.ok(!/prefers-color-scheme\s*:\s*dark/.test(css), 'règle mode sombre trouvée dans site.css');
  assert.match(css, /color-scheme:\s*light only/);
  const ouv = (css.match(/\/\*/g) || []).length, fer = (css.match(/\*\//g) || []).length;
  assert.strictEqual(ouv, fer, 'commentaire CSS non fermé');
});
