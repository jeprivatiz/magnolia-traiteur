/* Dictée commune (Jean-Luc, 2026-12-06) — appli des heures, et à réutiliser ailleurs (stocks…).
   Sur iPhone/iPad, la reconnaissance vocale du navigateur est peu fiable : depuis l'icône de l'écran d'accueil,
   le micro s'allume (« J'écoute… ») mais rien ne s'écrit. La dictée du clavier d'Apple, elle, marche toujours.
   Donc sur iPhone : on met le curseur dans la case (le clavier s'ouvre) et la personne touche le micro 🎤 du clavier.
   À appeler DANS un geste (clic, toucher) : iOS n'ouvre le clavier que sur un geste. */
(function () {
  var ua = navigator.userAgent || '';
  var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  window.MGDictee = {
    ios: ios,
    ecranAccueil: !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)),
    /* true = passer par le micro du clavier plutôt que par la reconnaissance du navigateur */
    clavier: ios || !SR,
    SR: ios ? null : SR,
    AIDE: 'Touchez le micro 🎤 du clavier (en bas, à droite de la barre d’espace), parlez, puis touchez « Suivant ».',
    /* voix de femme française, la plus naturelle disponible (Jean-Luc, 2026-12-06 : « une voix de femme, pas synthétique »).
       Sur iPhone la voix française par défaut est « Thomas » (homme) : on choisit Audrey / Aurélie / Amélie…,
       en priorité leur version « améliorée » ou « Premium » si elle est téléchargée dans les réglages de l'iPhone. */
    voixFemme: function () {
      if (!window.speechSynthesis) return null;
      var v = speechSynthesis.getVoices().filter(function (x) { return /^fr/i.test(x.lang); });
      if (!v.length) return null;
      var FEMMES = /audrey|aur[ée]lie|am[ée]lie|marie|julie|denise|hortense|c[ée]line|l[ée]a|virginie|chantal|sylvie|eloise|[ée]lo[iï]se|vivienne|brigitte|coralie|jacqueline|yvette|female|femme/i;
      var HOMMES = /thomas|nicolas|daniel|henri|paul|jacques|claude|antoine|jean|fred|eddy|reed|rocko|grandpa|male(?!.*female)/i;
      var BONNE = /premium|enhanced|am[ée]lior|natural|neural|online/i;
      var note = function (x) {
        var n = x.name || '', s = 0;
        if (FEMMES.test(n)) s += 10; else if (HOMMES.test(n)) s -= 20;
        if (BONNE.test(n) || x.localService === false) s += 5;
        if (/fr[-_]FR/i.test(x.lang)) s += 3;
        if (/google/i.test(n)) s += 2; /* voix Google français d'Android/Chrome : féminine */
        return s;
      };
      return v.slice().sort(function (a, b) { return note(b) - note(a); })[0];
    },
    /* ouvre le clavier sur la case, curseur à la fin */
    ouvrirClavier: function (champ) {
      if (!champ) return;
      try { champ.focus({ preventScroll: true }); } catch (e) { champ.focus(); }
      try { var n = champ.value.length; champ.setSelectionRange(n, n); } catch (e) {}
      setTimeout(function () { try { champ.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }, 300);
    }
  };
})();
