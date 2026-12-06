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
    /* ouvre le clavier sur la case, curseur à la fin */
    ouvrirClavier: function (champ) {
      if (!champ) return;
      try { champ.focus({ preventScroll: true }); } catch (e) { champ.focus(); }
      try { var n = champ.value.length; champ.setSelectionRange(n, n); } catch (e) {}
      setTimeout(function () { try { champ.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }, 300);
    }
  };
})();
