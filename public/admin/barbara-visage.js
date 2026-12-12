/* Visage animé de Barbara (Jean-Luc, 2026-12-12) : « qu'on ait l'impression qu'elle nous parle », sur iPhone et ordinateur.
   Gratuit, sans service extérieur : la photo de Barbara est déformée en direct par la carte graphique (WebGL) :
   - la bouche s'ouvre au rythme de SA voix (volume du son lu par public/js/voix.js : MGVoix.niveau()) ;
   - elle cligne des yeux toutes les 2 à 6 s, hausse un peu les sourcils sur les mots forts ;
   - la tête bouge très légèrement (respiration, petits hochements quand elle parle).
   Les repères (yeux, bouche) correspondent à la photo d'origine public/admin/barbara/scene.webp (Adobe Stock achetée par Jean-Luc,
   recadrée 1200 × 1440). Une autre photo (Mon entreprise › Barbara) est montrée en grand, sans animation du visage.
   window.MGVisage.monter(conteneur, { src, reperes }) → { regler(), detruire() } */
(function () {
  'use strict';
  if (window.MGVisage) return;
  var REPERES = {
    taille: [1200, 1440],
    bouche: [605, 685, 0.046, 108],          /* centre (entre les lèvres), angle, demi-largeur */
    oeilG: [490, 443, 0.05, 57, 19, 20],     /* centre, angle, demi-largeur, demi-hauteur dessus / dessous */
    oeilD: [737, 455, 0.05, 63, 17, 19],
    sourcils: [488, 388, 738, 398],          /* centres des sourcils gauche / droit */
    tete: [600, 560, 440, 580],              /* centre et rayons de la zone qui bouge (tête + cheveux) */
    pivot: [605, 980],                       /* le cou */
    cadre: [170, 1000],                      /* bande verticale à montrer dans la zone du visage (front → bas du cou) */
    bande: [385, 860, 725]                   /* sourcils, menton, bouche : gardés visibles quand la zone du visage rapetisse */
  };
  var VS = 'attribute vec2 a;uniform vec2 uS;varying vec2 vP;void main(){vP=a*uS;gl_Position=vec4(a.x*2.0-1.0,1.0-a.y*2.0,0.0,1.0);}';
  var FS = [
    'precision highp float;',
    'varying vec2 vP;uniform sampler2D uT;uniform vec2 uS;',
    'uniform float uO,uB,uBr;uniform vec3 uH;uniform vec4 uHZ;uniform vec2 uPv;',
    'uniform vec4 uM,uEL,uER,uEH,uBw;',
    'vec2 rot(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}',
    /* paupière fermée : la zone entre les cils du haut et le bord de la paupière qui descend est recouverte de peau
       (prise juste sous l'œil), avec une ligne de cils sombre au bord ; les sourcils ne bougent pas.
       Renvoie (x, y source, ombre) ; ombre = 0 : pas de paupière ici */
    'vec4 oeil(vec2 p,vec4 E,vec2 H){',
    '  vec2 l=rot(p-E.xy,-E.z);float u=l.x/E.w;float k=max(0.0,1.0-u*u);',
    '  float t=-H.x*k,b=H.y*k,h=b-t,Lp=t+uB*h,lh=1.05*H.x*sqrt(k)*min(1.0,uB*3.0),a0=t-lh;',
    '  if(uB<=0.02||k<=0.0||l.y<a0||l.y>=Lp)return vec4(0.0);',
    '  float f=(l.y-a0)/max(Lp-a0,0.001);',
    '  vec2 sl=vec2(l.x*0.92,H.y+8.0+f*22.0);',
    '  float d=Lp-l.y;',
    '  float om=mix(0.3,1.0,smoothstep(0.0,6.0,d))*mix(0.78,0.95,smoothstep(0.0,0.5,f));',
    '  om=mix(1.0,om,smoothstep(0.0,0.25,k));',
    '  return vec4(E.xy+rot(sl,E.z),om,smoothstep(0.0,5.0,l.y-a0)*smoothstep(0.0,0.2,k));}',
    'void main(){',
    '  vec2 p=vP;',
    /* tête : petit déplacement + rotation autour du cou, fondu vers le décor */
    '  float hw=1.0-smoothstep(0.62,1.0,length((p-uHZ.xy)/uHZ.zw));',
    '  vec2 mv=uPv+rot(p-uPv,uH.z)+uH.xy;p=p-hw*(mv-p);',
    /* sourcils */
    '  float w1=1.0-smoothstep(0.2,1.0,length((p-uBw.xy)/vec2(75.0,45.0)));',
    '  float w2=1.0-smoothstep(0.2,1.0,length((p-uBw.zw)/vec2(75.0,45.0)));',
    '  p.y+=uBr*4.0*max(w1,w2);',
    /* yeux */
    '  vec4 eL=oeil(p,uEL,uEH.xy),eR=oeil(p,uER,uEH.zw);',
    '  if(eL.z>0.0||eR.z>0.0){vec4 e=eL.z>0.0?eL:eR;vec3 ce=texture2D(uT,clamp(e.xy/uS,0.0,1.0)).rgb*vec3(0.9,0.82,0.79)*e.z;vec3 co=texture2D(uT,clamp(p/uS,0.0,1.0)).rgb;gl_FragColor=vec4(mix(co,ce,e.w),1.0);return;}',
    /* bouche : la lèvre du bas et le menton descendent, la lèvre du haut monte un peu ; entre les deux, l'intérieur */
    '  vec2 m=rot(p-uM.xy,-uM.z);float u=m.x/uM.w,au=abs(u);',
    '  float ul=au/0.9;float lens=ul<1.0?pow(1.0-ul*ul,1.25):0.0;',
    '  float jaw=1.0-smoothstep(0.9,1.9,au);',
    '  float G=uO*uM.w*0.22;',
    '  float s=smoothstep(0.0,0.4*uM.w,m.y);',
    '  float fall=1.0-smoothstep(1.45*uM.w,2.2*uM.w,m.y);',
    '  float Dl=G*mix(lens,jaw,s)*fall;',
    '  float Du=-G*0.22*lens*(1.0-smoothstep(0.0,0.45*uM.w,-m.y));',
    '  float sy=m.y-(m.y>0.0?Dl:Du);',
    '  vec2 src=uM.xy+rot(vec2(m.x,sy),uM.z);',
    '  vec4 c=texture2D(uT,clamp(src/uS,0.0,1.0));',
    '  float top=-G*0.22*lens,bot=G*lens;',
    '  if(G>0.05&&lens>0.0&&m.y>top&&m.y<bot){',
    '    float q=(m.y-top)/max(bot-top,0.001);',
    '    float bord=min(m.y-top,bot-m.y);',
    '    vec3 fond=mix(vec3(0.36,0.13,0.12),vec3(0.12,0.035,0.035),smoothstep(0.0,0.35,min(q,1.0-q)));',
    '    float dents=(1.0-smoothstep(0.18,0.42,q))*(1.0-smoothstep(0.25,0.6,au))*smoothstep(0.35,0.85,uO);',
    '    vec3 blanc=vec3(0.80,0.74,0.69)*(0.7+0.3*(1.0-q/0.42));',
    '    vec3 in_=mix(fond,blanc,dents*0.6);',
    '    in_=mix(in_,vec3(0.42,0.17,0.16),smoothstep(0.72,1.0,q)*0.45*(1.0-smoothstep(0.3,0.8,au)));',
    '    in_*=0.55+0.45*smoothstep(0.0,0.12,q);',
    '    c.rgb=mix(c.rgb,in_,smoothstep(0.0,2.4,bord)*smoothstep(0.0,0.12,lens));',
    '  }',
    '  gl_FragColor=c;}'
  ].join('\n');

  function niveau() { try { return window.MGVoix && window.MGVoix.niveau ? window.MGVoix.niveau() : 0; } catch (e) { return 0; } }
  var REDUIT = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function monter(boite, o) {
    o = o || {};
    var R = o.reperes || null, src = o.src;
    var scene = document.createElement('div'); scene.className = 'bb-scene'; scene.setAttribute('aria-hidden', 'true');
    var img = new Image(); img.decoding = 'async'; img.alt = ''; img.className = 'bb-scene-img';
    var cv = null, gl = null, U = {}, raf = 0, fini = false, pret = false;
    scene.appendChild(img); boite.insertBefore(scene, boite.firstChild);
    var etat = { o: 0, lent: 0, cligne: -1, prochain: perf() + 1800, double: false, br: 0 };
    function perf() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

    /* cadrage : la bande [cadre] de la photo remplit la zone du visage (hauteur --bb-visage), le reste dépasse en dessous */
    var dernierHz = -1;
    function regler() {
      var W = boite.clientWidth || 1, Hz = parseFloat(getComputedStyle(boite).getPropertyValue('--bb-visage-px')) || 0;
      var zone = boite.querySelector('.bb-visage');
      if (zone) Hz = zone.getBoundingClientRect().bottom - boite.getBoundingClientRect().top;
      if (!Hz) Hz = boite.clientHeight * 0.5;
      boite.style.setProperty('--bb-vb', Math.round(Hz) + 'px');
      var T = (R && R.taille) || [img.naturalWidth || 1200, img.naturalHeight || 1440];
      var cad = (R && R.cadre) || [T[1] * 0.08, T[1] * 0.72];
      var k = Math.max(Hz / (cad[1] - cad[0]), W / T[0]);
      var w = T[0] * k, h = T[1] * k, left = (W - w) / 2, top = Hz - cad[1] * k;
      /* zone basse (conversation longue) : le visage reste entier sous l'en-tête, sinon on garde des sourcils à la bouche */
      var tete = boite.querySelector('.bb-tete'), H0 = tete ? tete.getBoundingClientRect().bottom - boite.getBoundingClientRect().top : 0, bd = R && R.bande;
      if (bd && top + bd[0] * k < H0) {
        top = H0 - bd[0] * k;
        if (top + bd[1] * k > Hz) top = Math.max(top - (top + bd[1] * k - Hz), (H0 + Hz) / 2 - ((bd[0] + bd[2]) / 2) * k);
      }
      if (top > 0) top = 0;
      dernierHz = Hz;
      [img, cv].forEach(function (el) { if (!el) return; el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.left = left + 'px'; el.style.top = top + 'px'; });
      if (cv) {
        var dpr = Math.min(window.devicePixelRatio || 1, 2.5), f = Math.min(1, (w * dpr) / T[0]);
        var bw = Math.round(T[0] * f), bh = Math.round(T[1] * f);
        if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; if (gl) gl.viewport(0, 0, bw, bh); }
      }
    }

    function webgl() {
      if (!R) return false;
      cv = document.createElement('canvas'); cv.className = 'bb-scene-img';
      try { gl = cv.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false }) || cv.getContext('experimental-webgl'); } catch (e) { gl = null; }
      if (!gl) { cv = null; return false; }
      function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
      try {
        var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        gl.useProgram(pr);
        var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
        var a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        var tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        ['uT', 'uS', 'uO', 'uB', 'uBr', 'uH', 'uHZ', 'uPv', 'uM', 'uEL', 'uER', 'uEH', 'uBw'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
        var T = R.taille;
        gl.uniform1i(U.uT, 0); gl.uniform2f(U.uS, T[0], T[1]);
        gl.uniform4f(U.uHZ, R.tete[0], R.tete[1], R.tete[2], R.tete[3]); gl.uniform2f(U.uPv, R.pivot[0], R.pivot[1]);
        gl.uniform4f(U.uM, R.bouche[0], R.bouche[1], R.bouche[2], R.bouche[3]);
        gl.uniform4f(U.uEL, R.oeilG[0], R.oeilG[1], R.oeilG[2], R.oeilG[3]); gl.uniform4f(U.uER, R.oeilD[0], R.oeilD[1], R.oeilD[2], R.oeilD[3]);
        gl.uniform4f(U.uEH, R.oeilG[4], R.oeilG[5], R.oeilD[4], R.oeilD[5]);
        gl.uniform4f(U.uBw, R.sourcils[0], R.sourcils[1], R.sourcils[2], R.sourcils[3]);
      } catch (e) { try { console.warn('[barbara] visage animé indisponible', e); } catch (e2) { /* */ } gl = null; cv = null; return false; }
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); arreter(); if (cv && cv.parentNode) cv.parentNode.removeChild(cv); cv = null; gl = null; img.style.visibility = ''; }, false);
      scene.appendChild(cv);
      img.style.visibility = 'hidden';
      return true;
    }

    /* clignement : fermeture 70 ms, réouverture 120 ms, parfois double */
    function paupiere(t) {
      if (etat.cligne < 0 && t >= etat.prochain) { etat.cligne = t; }
      if (etat.cligne < 0) return 0;
      var d = t - etat.cligne;
      if (d < 70) return d / 70;
      if (d < 110) return 1;
      if (d < 230) return 1 - (d - 110) / 120;
      etat.cligne = -1;
      if (!etat.double && Math.random() < 0.18) { etat.double = true; etat.prochain = t + 160; }
      else { etat.double = false; etat.prochain = t + 2200 + Math.random() * 4200; }
      return 0;
    }
    var dernier = 0;
    function image(t) {
      raf = 0;
      if (fini || boite.hidden) return;
      var z = boite.querySelector('.bb-visage');
      if (z && Math.abs(z.getBoundingClientRect().bottom - boite.getBoundingClientRect().top - dernierHz) > 0.5) regler(); /* la zone change de taille (animation) */
      var parle = niveau(), cible = Math.max(0, Math.min(1, parle));
      /* bouche : s'ouvre vite, se referme un peu moins vite (comme une vraie bouche) */
      etat.o += (cible - etat.o) * (cible > etat.o ? 0.55 : 0.32);
      etat.lent += (cible - etat.lent) * 0.06;
      var actif = etat.o > 0.01 || etat.lent > 0.02;
      if (!actif && t - dernier < 33) { raf = requestAnimationFrame(image); return; } /* au repos : 30 images/s suffisent */
      dernier = t;
      var s = t / 1000, bl = typeof window.__bbCligne === 'number' ? window.__bbCligne : paupiere(t); /* __bbCligne : essais seulement */
      var mvt = REDUIT ? 0 : 1;
      var hx = mvt * (2.6 * Math.sin(s * 0.37) + 1.2 * Math.sin(s * 0.91 + 1.3));
      var hy = mvt * (1.8 * Math.sin(s * 0.52 + 0.4) + 3.2 * etat.lent * Math.sin(s * 5.1));
      var ang = mvt * (0.0055 * Math.sin(s * 0.29) + 0.004 * etat.lent * Math.sin(s * 2.3 + 0.7));
      /* sourcils : se lèvent un peu quand la voix monte fort */
      var br = Math.max(0, etat.o - etat.lent - 0.18) * 2.2;
      etat.br += (Math.min(1, br) - etat.br) * 0.12;
      if (gl) {
        gl.uniform1f(U.uO, etat.o); gl.uniform1f(U.uB, bl); gl.uniform1f(U.uBr, etat.br * mvt);
        gl.uniform3f(U.uH, hx, hy, ang);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      raf = requestAnimationFrame(image);
    }
    function lancer() { if (!raf && !fini && pret && gl && !document.hidden && !boite.hidden) raf = requestAnimationFrame(image); }
    function arreter() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    function vis() { if (document.hidden) arreter(); else lancer(); }
    document.addEventListener('visibilitychange', vis);
    var ro = window.ResizeObserver ? new ResizeObserver(function () { regler(); }) : null;
    if (ro) ro.observe(boite); else window.addEventListener('resize', regler);

    img.onload = function () {
      if (fini) return;
      pret = true;
      if (webgl()) scene.classList.add('anime'); else scene.classList.add('fixe');
      regler(); lancer();
    };
    img.src = src;

    return {
      regler: function () { regler(); lancer(); },
      detruire: function () {
        fini = true; arreter(); document.removeEventListener('visibilitychange', vis);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', regler);
        try { var ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) { /* */ }
        if (scene.parentNode) scene.parentNode.removeChild(scene);
      },
      etat: function () { return { webgl: !!gl, bouche: etat.o, pret: pret }; }
    };
  }
  window.MGVisage = { monter: monter, REPERES: REPERES };
})();
