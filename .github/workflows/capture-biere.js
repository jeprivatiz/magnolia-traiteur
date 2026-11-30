const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'https://magnolia-traiteur-production.up.railway.app';
const ENTOURE = e => { e.style.outline = '4px solid #e0245e'; e.style.outlineOffset = '6px'; e.style.borderRadius = '14px'; };
async function une(b, ctx, nom) {
  const p = await b.newPage(ctx);
  await p.goto(BASE + '/saveurs-du-monde/buffet-chinois', { waitUntil: 'load' }); await p.waitForTimeout(2000);
  await p.evaluate(() => { const d = document.querySelector('details.compo-fr'); d.open = true; });
  await p.fill('details.compo-fr input[name=invites]', '40');
  await p.click('details.compo-fr input[name=boissons][value=oui]', { force: true });
  await p.click('details.compo-fr input[name=biere][value=oui]', { force: true });
  const fs = p.locator('details.compo-fr input[name=biere]').first().locator('xpath=ancestor::fieldset');
  await fs.evaluate(ENTOURE); await fs.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(500);
  await p.screenshot({ path: nom + '-choix.png' });
  await p.evaluate(() => document.querySelector('details.compo-fr form').requestSubmit()); await p.waitForTimeout(6000);
  await p.evaluate(ENT => { const l = [...document.querySelectorAll('.compo-fr .compo-l')].find(x => /Tsingtao/.test(x.textContent)); if (l) { l.style.outline = '4px solid #e0245e'; l.style.outlineOffset = '4px'; l.style.borderRadius = '14px'; l.scrollIntoView({ block: 'center' }); } });
  await p.waitForTimeout(800); await p.screenshot({ path: nom + '-resultat.png' });
  await p.close();
}
(async () => {
  const b = await chromium.launch();
  await une(b, { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, 'ordi');
  await une(b, { ...devices['iPhone 13'] }, 'iphone');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
