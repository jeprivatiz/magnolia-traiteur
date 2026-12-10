/* Zone de livraison des plateaux repas (Jean-Luc, 2026-11-30) : carte du laboratoire (Villebon-sur-Yvette) et cercle de 8 km,
   case « Vérifier mon adresse » (Base Adresse Nationale). Dans le cercle : livraison offerte dès le minimum de commande ;
   8-15 km : 15 €, 15-25 km : 29 € (zones ZONES_PLATEAUX de public/js/livraison-paliers.js), au-delà : sur devis. */
(function () {
  'use strict';
  const root = document.querySelector('[data-zp]'); if (!root) return;
  const $ = s => root.querySelector(s);
  const LABO = { lat: 48.692674, lon: 2.212317 }, RAYON = (window.MGLivr && window.MGLivr.ZONE_PLATEAUX.rayonKm) || 8;
  const MIN = +root.dataset.zpMin || 15000;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const euros = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
  const rad = x => x * Math.PI / 180;
  const dist = (a, b) => 2 * 6371 * Math.asin(Math.sqrt(Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2));
  /* cercle de RAYON km en polygone (128 points) */
  const cercle = (R = RAYON) => {
    const pts = [];
    for (let i = 0; i <= 128; i++) {
      const t = i / 128 * 2 * Math.PI, dLat = R / 111.32 * Math.cos(t), dLon = R / (111.32 * Math.cos(rad(LABO.lat))) * Math.sin(t);
      pts.push([LABO.lon + dLon, LABO.lat + dLat]);
    }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
  };

  /* ---------- carte ---------- */
  let map = null, mk = null;
  function carte() {
    const ml = window.maplibregl, box = $('[data-zp-map]');
    if (!ml || !box) return;
    try { const cv = document.createElement('canvas'); if (!(cv.getContext('webgl2') || cv.getContext('webgl'))) return; } catch (e) { return; }
    /* fond de carte : Plan IGN v2 de la Géoplateforme (gratuit, sans clé) ; CARTO demande désormais une clé (« API key required ») */
    const tuiles = ['https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'];
    map = new ml.Map({
      container: box, attributionControl: { compact: true }, cooperativeGestures: true,
      locale: { 'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + molette pour zoomer la carte', 'CooperativeGesturesHandler.MacHelpText': '⌘ + molette pour zoomer la carte', 'CooperativeGesturesHandler.MobileHelpText': 'Utilisez deux doigts pour déplacer la carte', 'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer' },
      style: { version: 8, sources: { fond: { type: 'raster', tiles: tuiles, tileSize: 256, maxzoom: 18, attribution: '© IGN · Géoplateforme' } }, layers: [{ id: 'fond', type: 'raster', source: 'fond' }] },
      center: [LABO.lon, LABO.lat], zoom: 10.4,
    });
    map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => {
      /* zones à forfait (Jean-Luc, 2026-12-03) : 15 km (15 €) et 25 km (29 €), en pointillés dorés */
      const ZP = (window.MGLivr && window.MGLivr.ZONES_PLATEAUX) || [];
      ZP.slice(1).forEach((z, i) => {
        map.addSource('zone' + (i + 2), { type: 'geojson', data: cercle(z.jusquaKm) });
        map.addLayer({ id: 'zone' + (i + 2) + '-l', type: 'line', source: 'zone' + (i + 2), paint: { 'line-color': '#b08a4f', 'line-width': 2, 'line-dasharray': [1.5, 1.5] } });
      });
      map.addSource('zone', { type: 'geojson', data: cercle() });
      map.addLayer({ id: 'zone-f', type: 'fill', source: 'zone', paint: { 'fill-color': '#1d3b2f', 'fill-opacity': .14 } });
      map.addLayer({ id: 'zone-l', type: 'line', source: 'zone', paint: { 'line-color': '#1d3b2f', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
      const b = cercle(ZP[1] ? ZP[1].jusquaKm : RAYON).geometry.coordinates[0].reduce((bb, [x, y]) => [[Math.min(bb[0][0], x), Math.min(bb[0][1], y)], [Math.max(bb[1][0], x), Math.max(bb[1][1], y)]], [[180, 90], [-180, -90]]);
      map.fitBounds(b, { padding: 28, duration: 0 });
    });
    const el = document.createElement('div'); el.className = 'zp-labo'; el.innerHTML = '<span>Notre laboratoire</span>';
    new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([LABO.lon, LABO.lat]).addTo(map);
  }
  /* audit téléphone (Jean-Luc 2026-12-10) : le programme de la carte (maplibre, 0,8 Mo) n'est téléchargé que quand le client
     approche de la carte en descendant, et plus au chargement de la page */
  let chargement = null;
  const avecCarte = () => {
    if (window.maplibregl) { carte(); return; }
    if (!chargement) {
      chargement = document.createElement('script');
      chargement.src = '/vendor/maplibre/maplibre-gl.js';
      chargement.onload = () => carte();
      document.head.appendChild(chargement);
    }
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); avecCarte(); } }, { rootMargin: '600px' });
    io.observe(root);
  } else avecCarte();

  /* ---------- vérifier une adresse ---------- */
  const q = $('[data-zp-q]'), sugg = $('[data-zp-sugg]'), out = $('[data-zp-res]');
  let tq = 0, list = [];
  const chercher = async val => {
    const p = `?q=${encodeURIComponent(val)}&limit=6&autocomplete=1`;
    for (const base of ['https://data.geopf.fr/geocodage/search', 'https://api-adresse.data.gouv.fr/search/']) {
      try { const r = await fetch(base + p); if (r.ok) return ((await r.json()).features || []).filter(f => f.geometry); } catch (e) { /* adresse suivante */ }
    }
    return null;
  };
  q.addEventListener('input', () => {
    clearTimeout(tq);
    const val = q.value.trim();
    if (val.length < 3) { sugg.hidden = true; return; }
    tq = setTimeout(async () => {
      const r = await chercher(val);
      list = r || [];
      sugg.innerHTML = r == null ? '<li class="vide">Recherche indisponible pour le moment</li>' : list.length ? list.map((f, i) => `<li role="option"><button type="button" data-i="${i}">${esc(f.properties.label)}</button></li>`).join('') : '<li class="vide">Aucune adresse trouvée</li>';
      sugg.hidden = false;
    }, 250);
  });
  sugg.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const f = list[+b.dataset.i]; clearTimeout(tq); sugg.hidden = true; q.value = f.properties.label; verdict(f); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = sugg.querySelector('button'); if (b) b.click(); } });
  root.querySelector('[data-zp-go]')?.addEventListener('click', async () => {
    const val = q.value.trim(); if (val.length < 3) { q.focus(); return; }
    clearTimeout(tq);
    const r = await chercher(val);
    /* adresse sûre : on répond tout de suite ; sinon on laisse choisir dans la liste (ex. « rue de Paris, Massy » ≠ « rue de Passy ») */
    if (r && r.length && (r.length === 1 || (r[0].properties.score || 0) >= 0.75)) { q.value = r[0].properties.label; sugg.hidden = true; verdict(r[0]); }
    else if (r && r.length) { list = r; sugg.innerHTML = '<li class="vide">Choisissez votre adresse :</li>' + r.map((f, i) => `<li role="option"><button type="button" data-i="${i}">${esc(f.properties.label)}</button></li>`).join(''); sugg.hidden = false; }
    else { out.hidden = false; out.className = 'zp-res'; out.innerHTML = r == null ? 'La recherche d’adresse est indisponible pour le moment. Appelez-nous ou faites-nous une demande.' : 'Adresse introuvable : vérifiez l’orthographe ou indiquez le code postal.'; }
  });
  function verdict(f) {
    const [lon, lat] = f.geometry.coordinates, d = dist(LABO, { lat, lon }), ville = f.properties.city || f.properties.label;
    const L = window.MGLivr, T = (window.MG && MG.tarifs) || {}, kmAR = Math.max(10, Math.round(d * 1.3 * 2));
    out.hidden = false;
    if (d <= RAYON) {
      out.className = 'zp-res ok';
      out.innerHTML = `<b>✓ Bonne nouvelle : nous livrons vos plateaux repas à ${esc(ville)}.</b> Vous êtes à ${d.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km de notre laboratoire : <b>livraison offerte</b> dès 3 plateaux ou ${euros(MIN)} de commande.`;
    } else if (L && L.horsZone(f.properties.postcode)) {
      out.className = 'zp-res loin';
      out.innerHTML = `<b>${esc(ville)} est hors Île-de-France.</b> Faites-nous une demande : nous vous dirons si nous pouvons vous livrer. <a class="btn btn-or" href="/contact">Faire une demande</a>`;
    } else {
      /* frais fixes par zone (Jean-Luc, 2026-12-03) : 8-15 km 15 € (offerte dès 250 €), 15-25 km 29 € (offerte dès 600 €), au-delà sur devis */
      const fp = L && L.fraisPlateaux ? L.fraisPlateaux(Math.max(1, Math.round(d * 1.3 * 2)), 0) : null, km = Math.round(d);
      out.className = !fp || fp.devis ? 'zp-res loin' : 'zp-res ok';
      out.innerHTML = !fp || fp.devis
        ? `<b>${esc(ville)} est à ${km} km de notre laboratoire.</b> Au-delà de 25 km, la livraison des plateaux repas se fait sur devis. <a class="btn btn-or" href="/contact">Faire une demande</a>`
        : `<b>✓ Nous livrons vos plateaux repas à ${esc(ville)}</b> (${km} km de notre laboratoire). Livraison <b>${euros(fp.plein)} TTC</b>${fp.minCents > MIN ? `, dès ${euros(fp.minCents)} de commande` : ''}, <b>offerte dès ${euros(fp.offerteDesCents)}</b>.`;
    }
    if (map) {
      if (mk) mk.remove();
      mk = new window.maplibregl.Marker({ color: d <= RAYON ? '#2b5242' : '#b08a4f' }).setLngLat([lon, lat]).addTo(map);
      const b = [[Math.min(lon, LABO.lon - .12), Math.min(lat, LABO.lat - .08)], [Math.max(lon, LABO.lon + .12), Math.max(lat, LABO.lat + .08)]];
      map.fitBounds(b, { padding: 40, duration: 700, maxZoom: 11.5 });
    }
  }
  document.addEventListener('click', e => { if (!e.target.closest('.zp-q')) sugg.hidden = true; });
})();
