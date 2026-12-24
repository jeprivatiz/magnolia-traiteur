'use strict';
/* Fabrique le PDF de la brochure à partir de la page /brochure d'un site en marche.
   node scripts/brochure-pdf.js <adresse du site> [adresse des QR codes] [fichier PDF]
   ex. node scripts/brochure-pdf.js https://magnolia-traiteur-production.up.railway.app
   Il faut Playwright (npm i --no-save playwright && npx playwright install chromium) ; le site lui-même n'en dépend pas.
   Le script signale les pages dont un texte dépasse de son cadre.
   Option --vistaprint (Jean-Luc, 2026-12-10 : impression en brochure agrafée A4 chez Vistaprint) : en plus du PDF léger,
   fabrique seulement <fichier>-vistaprint.pdf (pas le PDF léger du site) : fond perdu 3 mm (216 × 303 mm, coupe A4 au centre), textes à plus de 5 mm de la coupe,
   CMJN FOGRA39, photos à 300 ppp, textes vectorisés (Vistaprint refuse les polices Type 3), pages complétées à un multiple de 4. */
const path = require('path');

/* --a5 (Jean-Luc, 2026-12-11 : la brochure s'imprime finalement en A5) : même mise en page réduite à 148 × 210 mm, fichier 154 × 216 mm (fond perdu 3 mm) */
const A5 = process.argv.includes('--a5');
const VISTAPRINT = A5 || process.argv.includes('--vistaprint');
process.argv = process.argv.filter(a => a !== '--vistaprint' && a !== '--a5');
const [LARG, HAUT] = A5 ? [154, 216] : [216, 303];

(async () => {
  const site = String(process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');
  const base = String(process.argv[3] || site).replace(/\/+$/, '');
  const sortie = process.argv[4] || path.join(__dirname, '..', 'public', 'magnolia-traiteur-brochure.pdf');
  const { chromium } = require('playwright');
  const nav = await chromium.launch();
  const page = await nav.newPage({ viewport: { width: 1000, height: 1400 } });
  const url = `${site}/brochure?impression${VISTAPRINT ? '&vistaprint' : ''}&base=${encodeURIComponent(base)}`;
  const r = await page.goto(url, { waitUntil: 'networkidle', timeout: 180000 });
  if (!r || !r.ok()) throw new Error('Page /brochure introuvable : ' + (r && r.status()));
  await page.evaluate(() => document.fonts.ready);
  /* toutes les photos chargées (sinon la page partirait avec des trous) */
  await page.evaluate(async () => { await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(ok => { i.onload = i.onerror = ok; }))); });
  const soucis = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('.pg').forEach((pg, i) => {
      const bas = pg.getBoundingClientRect().bottom - pg.getBoundingClientRect().height * 0.03;
      const pied = pg.querySelector('.form-bas, .som-plus, .pg-f');
      const limite = pied ? pied.getBoundingClientRect().top : bas;
      pg.querySelectorAll('.compo, .cartes, .gammes, .accomp, .fdm, .etapes, .cmd-2, .som-l, .monde-g, .chiffres, .lieux-mos, .lieux-txt').forEach(b => {
        if (b.getBoundingClientRect().bottom > limite + 1) out.push(`page ${i + 1} : « ${b.className} » dépasse de ${Math.round(b.getBoundingClientRect().bottom - limite)} px`);
      });
      pg.querySelectorAll('.carte-b p, .compo').forEach(b => { if (b.scrollHeight > b.clientHeight + 2 && getComputedStyle(b).overflow === 'hidden') out.push(`page ${i + 1} : texte coupé`); });
    });
    const sansPhoto = [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src'));
    return { out, sansPhoto, pages: document.querySelectorAll('.pg').length };
  });
  /* papier : le pied de page remonte (à plus de 5 mm de la coupe une fois le fond perdu ajouté), le cadre du QR code et les cartes remontent d'autant ; les liens « Envoyer » ne servent à rien */
  if (VISTAPRINT) await page.addStyleTag({ content: '.pg-f{bottom:11.5mm!important}.form-bas{bottom:20mm!important;height:34.5mm!important;padding:1.8mm 3.5mm!important}.form-bas-t a{margin-top:1mm!important}.som-plus{bottom:20mm!important}.grille.g2:not(.avec-bandeau):not(.g-remplit) .cartes{grid-auto-rows:71.5mm!important}.g-remplit .pg-in,.monde .pg-in{bottom:22.5mm!important}.couv-env,.pf-env{display:none!important}' + (A5 ? '.monde-aide{bottom:8.5mm!important}' : '') });
  const brut = sortie.replace(/\.pdf$/, '') + '-brut.pdf';
  await page.pdf({ path: brut, format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await nav.close();
  /* photos ramenées à 150 dpi (Ghostscript) : un PDF léger à envoyer par e-mail, les liens des QR codes restent cliquables */
  const fs = require('fs'), { execFileSync } = require('child_process');
  if (VISTAPRINT) {
    /* A4 agrandi de 216/210 (= 2,86 %) et centré sur 216 × 303 mm : le fond va jusqu'au bord du fond perdu */
    const icc = ['/usr/share/color/icc/colord/FOGRA39L_coated.icc'].find(f => fs.existsSync(f));
    const pt = mm => (mm * 72 / 25.4).toFixed(3), k = LARG / 210, dy = -(297 * k - HAUT) / 2;
    const vp = sortie.replace(/\.pdf$/, '') + '-vistaprint.pdf';
    const args = (safer, avecIcc) => ['-dNOPAUSE', '-dBATCH', ...(safer ? ['-dSAFER'] : []), '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.6', '-dPDFSETTINGS=/prepress',
      '-dFIXEDMEDIA', '-dDEVICEWIDTHPOINTS=' + pt(LARG), '-dDEVICEHEIGHTPOINTS=' + pt(HAUT), '-dNoOutputFonts',
      '-dDownsampleColorImages=true', '-dColorImageResolution=300', '-dColorImageDownsampleThreshold=1.2', '-dColorImageDownsampleType=/Bicubic', '-dAutoFilterColorImages=false', '-dColorImageFilter=/DCTEncode', '-dJPEGQ=92',
      '-sColorConversionStrategy=CMYK', '-sProcessColorModel=DeviceCMYK', ...(icc && avecIcc ? ['-sOutputICCProfile=' + icc] : []),
      '-sOutputFile=' + vp, '-c', `<</BeginPage{0 ${pt(dy)} translate ${k.toFixed(6)} dup scale}>> setpagedevice`, '-f', brut];
    /* Ghostscript change selon la machine : si une option est refusée, on réessaie sans -dSAFER, puis sans profil (CMJN générique) */
    let fait = false;
    for (const [safer, avecIcc] of [[true, true], [false, true], [false, false]]) {
      try { execFileSync('gs', args(safer, avecIcc), { stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 << 20 }); fait = true; if (!avecIcc && icc) console.log('⚠ profil FOGRA39 refusé : CMJN générique'); break; }
      catch (e) { console.log(`⚠ Ghostscript (safer=${safer}, icc=${avecIcc}) : ${String(e.stderr || e.message).trim().split('\n').slice(-6).join(' | ')}`); }
    }
    if (!fait) throw new Error('Ghostscript : PDF Vistaprint impossible');
    console.log(`Vistaprint : ${(fs.statSync(vp).size / 1048576).toFixed(1)} Mo → ${vp}${icc ? '' : ' (profil FOGRA39 absent : CMJN générique)'}`);
    fs.unlinkSync(brut);
    console.log(`${soucis.pages} pages`);
    for (const s of soucis.out) console.log('⚠ ' + s);
    for (const s of soucis.sansPhoto) console.log('⚠ photo non chargée : ' + s);
    return;
  }
  try {
    execFileSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.6', '-dPDFSETTINGS=/ebook',
      '-dDownsampleColorImages=true', '-dColorImageResolution=150', '-dColorImageDownsampleType=/Bicubic', '-dAutoFilterColorImages=false', '-dColorImageFilter=/DCTEncode', '-dJPEGQ=82',
      '-sOutputFile=' + sortie, brut]);
    fs.unlinkSync(brut);
  } catch (e) { console.log('Ghostscript absent : PDF non compressé (' + e.message + ')'); fs.renameSync(brut, sortie); }
  console.log(`${(fs.statSync(sortie).size / 1048576).toFixed(1)} Mo`);
  console.log(`${soucis.pages} pages → ${sortie}`);
  for (const s of soucis.out) console.log('⚠ ' + s);
  for (const s of soucis.sansPhoto) console.log('⚠ photo non chargée : ' + s);
})().catch(e => { console.error(e); process.exit(1); });
