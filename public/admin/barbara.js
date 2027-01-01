/* Barbara, l'assistante du back-office (Jean-Luc, 2026-12-11).
   Bulle avec son portrait en bas à droite de toutes les pages du back-office. On lui parle (micro) ou on lui écrit ;
   elle répond à l'écrit et à voix haute (window.MGVoix), à partir des vraies données du CRM (POST /api/admin/barbara).
   Elle ouvre les écrans demandés et PROPOSE des actions (e-mail, SMS, appel/visio, note) dans une carte :
   rien ne part sans « Oui » (bouton, ou « oui » dit à voix haute). Portrait : Mon entreprise › Barbara. */
(function () {
  'use strict';
  if (window.MGBarbara || /^\/stock/.test(location.pathname)) return;
  var API = '/api/admin';
  var H = { 'content-type': 'application/json', 'x-mg': '1', 'x-mg-app': 'admin' };
  var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var SR = IOS ? null : (window.SpeechRecognition || window.webkitSpeechRecognition || null);
  var CLE = 'mg_barbara';
  var DEFAUT = '/admin/barbara/portrait.webp'; /* photo Adobe Stock achetée par Jean-Luc (2026-12-11), recadrée visage + épaules */
  var B = { session: null, photo: DEFAUT, ouvert: false, reduit: false, voix: true, attente: false, conv: false, rec: null, msgs: [], evoques: [], lu: '' };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim(); };
  var aujourdhui = function () { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); };
  var prenom = function () { return String((B.session && B.session.nom) || '').split(' ')[0]; };

  function api(u, o) {
    o = o || {};
    return fetch(u, { method: o.method || 'GET', headers: H, credentials: 'same-origin', body: o.body !== undefined ? JSON.stringify(o.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status); return j; }); });
  }

  /* conversation en cours, gardée sur cet appareil pour la journée (on la retrouve après un rechargement) ;
     depuis le 2026-12-15 elle est AUSSI rangée sur le serveur (B.convId), avec toutes les autres, sans limite */
  var nouvelId = function () { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  function sauver() {
    try { localStorage.setItem(CLE, JSON.stringify({ jour: aujourdhui(), convId: B.convId, convJour: B.convJour, msgs: B.msgs.slice(-200), evoques: B.evoques.slice(-30), voix: B.voix, lu: B.lu })); }
    catch (e) { try { localStorage.setItem(CLE, JSON.stringify({ jour: aujourdhui(), convId: B.convId, convJour: B.convJour, msgs: B.msgs.slice(-40), evoques: B.evoques.slice(-30), voix: B.voix, lu: B.lu })); } catch (e2) { /* */ } }
    synchro();
  }
  /* toutes les conversations sur le serveur (Jean-Luc, 2026-12-15 : « que Barbara garde toutes les conversations ») :
     on les retrouve sur tous ses appareils, et Barbara peut y revenir (outil anciennes_conversations) */
  var tSynchro = null;
  function visiblesDe(msgs) { return (msgs || []).filter(function (m) { return !m.cache && !m.erreur; }); }
  function envoyerConv(id, jour, msgs) {
    if (!B.session || !id || !visiblesDe(msgs).length) return Promise.resolve();
    return api(API + '/barbara/conversations', { method: 'POST', body: { id: id, jour: jour || aujourdhui(), msgs: msgs } }).catch(function () { /* hors ligne : renvoyée au prochain enregistrement */ });
  }
  function synchro() {
    clearTimeout(tSynchro);
    if (!B.convId || !visiblesDe(B.msgs).length) return;
    var id = B.convId, jour = B.convJour, msgs = B.msgs.slice();
    tSynchro = setTimeout(function () { envoyerConv(id, jour, msgs); }, 1200);
  }
  /* copie locale des anciennes conversations : seulement si le serveur ne répond pas (hors ligne) */
  function archives() { try { return JSON.parse(localStorage.getItem(CLE + '_hist') || '[]'); } catch (e) { return []; } }
  function archiver(msgs, jour, id) {
    var vus = visiblesDe(msgs);
    if (!vus.length) return;
    var q = vus.filter(function (m) { return m.role === 'user'; })[0];
    id = id || nouvelId();
    clearTimeout(tSynchro);
    envoyerConv(id, jour, msgs);
    var l = archives().filter(function (a) { return a.id !== id; });
    l.unshift({ id: id, at: new Date().toISOString(), jour: jour || aujourdhui(), titre: q ? String(q.texte).slice(0, 90) : String(vus[0].texte).slice(0, 90), msgs: msgs.slice(-40) });
    try { localStorage.setItem(CLE + '_hist', JSON.stringify(l.slice(0, 40))); } catch (e) { try { localStorage.setItem(CLE + '_hist', JSON.stringify(l.slice(0, 15))); } catch (e2) { /* */ } }
  }
  function nouvelleConv() { B.convId = nouvelId(); B.convJour = aujourdhui(); }
  function nouvelle() { B.pause = null; marquePause(false); archiver(B.msgs, B.convJour, B.convId); nouvelleConv(); B.msgs = []; B.evoques = []; B.cote = false; B.dossier = null; B.hist = null; taire(); sauver(); redessiner(); }
  function charger() {
    try {
      var d = JSON.parse(localStorage.getItem(CLE) || '{}');
      B.voix = d.voix !== false; B.lu = d.lu || '';
      B.convId = d.convId || ''; B.convJour = d.convJour || d.jour || aujourdhui();
      if (d.jour && d.jour !== aujourdhui() && (d.msgs || []).length) { archiver(d.msgs, d.convJour || d.jour, d.convId); d.msgs = []; B.convId = ''; localStorage.setItem(CLE, JSON.stringify(Object.assign({}, d, { msgs: [], convId: '', jour: aujourdhui() }))); }
      if (d.jour === aujourdhui()) { B.msgs = (d.msgs || []).map(function (m) { if (m.props) m.props.forEach(function (p) { if (p.etat === 'envoi') p.etat = ''; }); return m; }); B.evoques = d.evoques || []; }
      if (!B.convId) nouvelleConv();
    } catch (e) { if (!B.convId) nouvelleConv(); }
    /* une seule fois par appareil : les anciennes conversations gardées sur l'appareil montent sur le serveur */
    try {
      if (!localStorage.getItem(CLE + '_hist_serveur')) {
        var l = archives(), ok = true;
        l.forEach(function (a, i) { if (!a.id) { a.id = 'l' + String(Date.parse(a.at) || Date.now() - i).replace(/\D/g, '') + i; ok = false; } });
        if (!ok) localStorage.setItem(CLE + '_hist', JSON.stringify(l));
        Promise.all(l.map(function (a) { return api(API + '/barbara/conversations', { method: 'POST', body: { id: a.id, jour: a.jour, at: a.at, msgs: a.msgs } }); }))
          .then(function () { localStorage.setItem(CLE + '_hist_serveur', '1'); }).catch(function () { /* réessayé à la prochaine ouverture */ });
      }
      synchro();
    } catch (e) { /* */ }
    try { if (localStorage.getItem(CLE + '_pause') && !B.pause) B.pause = { depuis: Date.now(), posee: false }; } catch (e) { /* */ } /* toujours en pause après un rechargement */
  }

  /* ---------- dessin ---------- */
  function portrait(cl) {
    return '<span class="bb-portrait ' + (cl || '') + '" aria-hidden="true">' + (B.photo ? '<img src="' + esc(B.photo) + '" alt="">' : '<span class="bb-initiale">B</span>') + '</span>';
  }
  function bouton() {
    if (B.eteinte) return;
    var b = $('#bb-bouton');
    if (!b) { b = document.createElement('button'); b.id = 'bb-bouton'; b.type = 'button'; b.setAttribute('aria-label', 'Parler à Barbara, votre assistante'); document.body.appendChild(b); b.addEventListener('click', function () { ouvrir(); }); }
    b.hidden = B.ouvert && !B.reduit;
    b.className = 'bb-bouton' + (B.attente ? ' pense' : '') + (B.reduit ? ' reduit' : '');
    b.innerHTML = portrait() + '<span class="bb-nom">' + (enVraiePause() ? 'Barbara · en pause' : B.reduit ? 'Barbara · revenir' : 'Barbara') + '</span>';
  }
  /* première ouverture de la journée (chaque collaborateur, sur chaque appareil) : Barbara apparaît d'elle-même,
     salue la personne par son prénom et fait le point de SA journée (Jean-Luc, 2026-12-11) */
  function bonjour() {
    if (B.lu === aujourdhui() || B.ouvert || enVraiePause()) return;
    ouvrir(); envoyer('', { briefing: true, auto: true });
  }

  /* photos trouvées ou jointes, sur la carte (Jean-Luc, 2026-12-25) : à cocher, ★ = photo de présentation ; q = n° du produit sur la carte */
  function photosHtml(L, k, q, no, premiere, ecart) {
    if (!(L || []).length) return '';
    var une = premiere ? L.filter(function (x) { return !x.non; })[0] : null;
    return (ecart ? '<p class="bb-ecart">⚠ Photos les plus proches trouvées, pas exactement le plat : ' + esc(ecart) + '</p>' : '') + '<div class="bb-ph">' + L.map(function (x, j) {
      var id = k + '-' + q + '-' + j, src = x.vignette || x.src;
      return '<figure' + (x.non ? ' class="non"' : x === une ? ' class="une"' : '') + '><label>' + (src ? '<img src="' + esc(src) + '" alt="' + esc(x.nom || '') + '" loading="lazy">' : '<span class="bb-ph-pj">📎 ' + esc(x.nom || 'Photo jointe') + '</span>')
        + '<input type="checkbox" data-bbph="' + id + '" aria-label="Garder cette photo"' + (x.non ? '' : ' checked') + no + '></label><figcaption>' + (x === une ? '<b>★ Présentation</b>' : x.non ? 'Retirée' : premiere && !no ? '<button type="button" data-bb-star="' + id + '">☆ Mettre en premier</button>' : 'Galerie')
        + (x.page && /^https:\/\//.test(x.page) ? '<a href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(x.banque) + (x.auteur ? ' · ' + esc(x.auteur) : '') + '</a>' : x.banque ? '<small>' + esc(x.banque === 'Magnolia' ? 'Votre médiathèque' : x.banque) + '</small>' : '') + '</figcaption></figure>';
    }).join('') + '</div>';
  }
  /* après la création ou l'ajout de photos : la fiche à un doigt (Jean-Luc, 2026-12-25, « je ne trouve pas le produit ») */
  function ouvrirFiches(p) {
    var L = p.type === 'produits_neufs' ? (p.produits || []).filter(function (l) { return l.cree; }).map(function (l) { return [l.cree, l.fiche.titre]; }) : p.type === 'photos_produit' ? [[p.produitId, p.nom]] : [];
    return L.map(function (x) { return '<a class="bb-fiche" href="' + (location.pathname === '/barbara' ? '/admin' : '') + '#/catalogue/' + esc(encodeURIComponent(x[0])) + '">📂 Ouvrir la fiche' + (L.length > 1 ? ' « ' + esc(x[1]) + ' »' : '') + '</a>'; }).join('');
  }
  function photosDe(p, q) { return p.type === 'produits_neufs' ? (p.produits[q] || {}).photos || [] : p.photos || []; }
  /* photos cochées → médiathèque, l'une après l'autre ; déjà copiée = pas recommencée si on redit oui */
  function copierPhotos(L, titre) {
    L = (L || []).filter(function (x) { return !x.non; });
    return L.reduce(function (s, ph) {
      return s.then(function () { return ph.src ? null : api(API + (ph.docId ? '/barbara/photo-produit' : '/barbara/photo-web'), { method: 'POST', body: ph.docId ? { docId: ph.docId, titre: titre } : { ref: ph.ref, titre: titre } }).then(function (r) { ph.src = r.url; }); });
    }, Promise.resolve()).then(function () { return L.map(function (ph) { return { src: ph.src, alt: titre }; }); });
  }
  function propHtml(p, mi, pi) {
    var k = mi + '-' + pi, fini = p.etat === 'ok' || p.etat === 'non';
    var CH = { prenom: 'Prénom', nom: 'Nom', societe: 'Société', fonction: 'Fonction', email: 'E-mail', tel: 'Téléphone', adresse: 'Adresse', cp: 'Code postal', ville: 'Ville', naissance: 'Date de naissance', remarque: 'Remarque (interne)' };
    var REP = { jour: 'tous les jours', 'jours-ouvres': 'du lundi au vendredi', semaine: 'chaque semaine', mois: 'chaque mois', an: 'chaque année' };
    var tete = { photos_produit: '📷 Photos pour « ' + esc(p.nom) + ' »', produits_neufs: (p.produits || []).length === 1 ? '🆕 Nouveau produit au catalogue' : '🆕 ' + (p.produits || []).length + ' nouveaux produits au catalogue', rappel_rdv: '🔔 Rappel par SMS', import_taches: '📋 ' + (p.taches || []).length + ' tâche' + ((p.taches || []).length > 1 ? 's' : '') + ' à ajouter dans Mes tâches', annuler_rdv: '🗑 Annuler le rendez-vous avec ' + esc(p.client), deplacer_rdv: '📅 Déplacer le rendez-vous avec ' + esc(p.client), ranger: '📦 Ranger ' + esc(p.nom), sortie_stock: (p.perte ? '🗑 Retirer (perte) ' : '📤 Sortir du stock ') + esc(p.nom), ecoute: '🎧 Barbara écoute l’appel' + (p.client ? ' avec ' + esc(p.client) : ''), tache: '✅ Nouvelle tâche', tache_equipe: '📤 Tâche pour ' + esc(p.pourNom), gmail_reponse: '📧 Réponse à ' + esc(p.de) + ' <small>' + esc(p.a) + '</small>', gmail_demande: '🧾 Opportunité depuis l’e-mail de ' + esc(p.de), tache_faite: '☑️ Tâche faite', taches_effacer: '🗑 Supprimer ' + ((p.taches || []).length > 1 ? (p.taches || []).length + ' tâches' : 'la tâche'), devis: '🧾 Devis en brouillon' + (p.client ? ' pour ' + esc(p.client) : ''), produit: '✏️ Modifier la fiche « ' + esc(p.nom) + ' »', planning: '📋 ' + ((p.lignes || []).length === 1 ? ({ ajouter: 'Ajouter au planning', supprimer: 'Effacer du planning' }[p.lignes[0].action] || 'Modifier le planning') : 'Modifier le planning (' + (p.lignes || []).length + ' lignes)'), plateaux: (p.plateaux || []).length === 1 ? '🧺 Modifier le plateau « ' + esc(p.plateaux[0].nom) + ' »' : '🧺 Modifier ' + (p.plateaux || []).length + ' plateaux', lieux: (p.lieux || []).length === 1 ? '🏛 Mettre à jour le lieu « ' + esc(p.lieux[0].nom) + ' »' : '🏛 Mettre à jour ' + (p.lieux || []).length + ' lieux de réception', devis_modif: '✏️ Modifier le devis ' + esc(p.numero) + (p.client ? ' · ' + esc(p.client) : ''), devis_effacer: '🗑 Effacer le devis ' + esc(p.numero) + (p.client ? ' · ' + esc(p.client) : ''), bons: '📋 ' + ({ commande: 'Bon de commande', livraison: 'Bon de livraison' }[p.bons] || 'Bon de commande et bon de livraison') + (p.client ? ' · ' + esc(p.client) : '') + (p.numero ? ' <small>' + esc(p.numero) + '</small>' : ''), appel: '📞 Appeler ' + esc(p.client) + ' <small>' + esc(p.tel) + '</small>', etape: '🔀 Étape de l’opportunité ' + esc(p.client), attribution: '👤 Commercial de l’opportunité ' + esc(p.client), fiche: p.clientId ? '🪪 Mise à jour de la fiche de ' + esc(p.client) : '🪪 Nouvelle fiche client', email: '✉️ E-mail à ' + esc(p.client) + ' <small>' + esc(p.email) + '</small>', sms: '💬 SMS à ' + esc(p.client) + ' <small>' + esc(p.tel) + '</small>', rdv: (p.rdvType === 'visio' ? '🎥 Visio' : '📞 Appel') + ' avec ' + esc(p.client), note: '📝 Note dans la fiche de ' + esc(p.client) }[p.type];
    var dis = fini ? ' disabled' : '';
    var corps = '';
    if (p.type === 'email') corps = '<label>Objet<input data-bbf="sujet" value="' + esc(p.sujet) + '"' + dis + '></label><label>Message<textarea data-bbf="texte" rows="7"' + dis + '>' + esc(p.texte) + '</textarea></label>' + (p.devisId ? '<p class="bb-mini">Le lien du devis est ajouté sous le message.</p>' : '');
    if (p.type === 'gmail_reponse') corps = '<label>Objet<input data-bbf="sujet" value="' + esc(p.sujet) + '"' + dis + '></label><label>Message<textarea data-bbf="texte" rows="8"' + dis + '>' + esc(p.texte) + '</textarea></label><p class="bb-mini">Elle part de votre boîte ' + (p.depuis ? '<b>' + esc(p.depuis) + '</b>' : 'Gmail') + ', dans la même conversation.</p>';
    if (p.type === 'gmail_demande') corps = '<p><b>' + esc(p.sujet) + '</b></p>' + (p.client ? '<p>Client : <b>' + esc(p.client) + '</b>' + (p.email ? ' <small>' + esc(p.email) + '</small>' : '') + '</p>' : '') + (p.evenement ? '<p class="bb-mini">' + esc(p.evenement) + '</p>' : '') + (p.prestations ? '<p class="bb-mini">' + esc(p.prestations) + '</p>' : '') + '<p class="bb-mini">Fiche client, opportunité à votre nom et devis en <b>brouillon</b> : rien n’est envoyé au client.</p>';
    if (p.type === 'sms') corps = '<label>Message<textarea data-bbf="texte" rows="3" maxlength="320"' + dis + '>' + esc(p.texte) + '</textarea></label>';
    if (p.type === 'devis') corps = (p.client ? '<p>Client : <b>' + esc(p.client) + '</b>' + (p.tel || p.email ? ' <small>' + esc([p.tel, p.email].filter(Boolean).join(' · ')) + '</small>' : '') + '</p>' : '') + (p.manque && p.manque.length ? '<p class="bb-mini">⚠️ À compléter sur le devis : ' + esc(p.manque.join(', ')) + '</p>' : '') + (p.articles && p.articles.length ? '<ul class="bb-dm">' + p.articles.map(function (a) { return '<li class="bb-chg c-ajoute">＋ <b>' + esc(a.titre) + '</b> × ' + esc(a.qte) + (a.unite ? ' ' + esc(a.unite) : '') + ' <small>' + esc(a.prix) + '</small>' + (a.phraseAdaptation ? '<br><small>🥗 ' + esc(a.phraseAdaptation) + '</small>' : '') + (a.alertes || []).map(function (t) { return '<br><small>' + esc(t) + '</small>'; }).join('') + (a.supplements || []).map(function (s) { return '<br><small>＋ ' + esc(s.designation) + ' : ' + esc(s.qte) + ' × ' + esc(eu(s.puCents)) + '</small>'; }).join('') + '</li>'; }).join('') + '</ul><p class="bb-mini">Seulement les produits demandés, rien d’autre.</p>' : '') + (p.libres && p.libres.length ? '<ul class="bb-dm">' + p.libres.map(function (l) { return '<li class="bb-chg c-ajoute">＋ ' + esc(l.designation) + ' × ' + esc(String(l.qte).replace('.', ',')) + ' <small>' + (l.prixAConfirmer ? 'prix à confirmer' : esc(eu(l.puCents))) + ' · hors catalogue</small></li>'; }).join('') + '</ul>' : '') + '<label>Ce que le devis doit contenir<textarea data-bbf="consignes" rows="6"' + dis + '>' + esc(p.consignes) + '</textarea></label><p class="bb-mini">Le devis est rempli avec ces produits du catalogue. Il reste en <b>brouillon</b> : rien n’est envoyé au client, le commercial le vérifie puis l’envoie.</p>' + (p.devisId ? '<a class="bb-lien" href="#/devis/' + esc(p.devisId) + '">↗ Ouvrir le devis</a>' : '');
    if (p.type === 'produit') corps = (p.changements || []).map(function (c) { return '<p class="bb-chg"><small>' + esc(c.label) + '</small><br>' + (c.avant ? '<s>' + esc(c.avant) + '</s> → ' : '') + '<b>' + esc(c.apres) + '</b></p>'; }).join('') + '<p class="bb-mini">La fiche est ouverte à gauche, les changements en couleur. Rien n’est enregistré avant votre oui.</p>';
    if (p.type === 'produits_neufs') { /* nouveaux produits (Jean-Luc, 2026-12-25) : nom et prix corrigeables sur la carte */
      var plus = (p.produits || []).length > 1, eur = function (c) { return c == null ? '' : (c / 100).toFixed(2).replace('.', ','); };
      corps = (fini ? '' : '<p class="bb-attend">⏳ Pas encore au catalogue : appuyez sur le bouton vert en bas de cette carte.</p>') + '<ul class="bb-imp bb-lx bb-np">' + (p.produits || []).map(function (l, i) {
        var f = l.fiche, no = dis || (l.cree ? ' disabled' : '');
        return '<li>' + (plus ? '<label><input type="checkbox" data-bbnpc="' + i + '"' + (l.non ? '' : ' checked') + no + '> <b>' + esc(f.titre) + '</b>' + (l.cree ? ' <small>✓ créé</small>' : '') + '</label>' : '')
          + '<label>Nom<input data-bbnp="' + i + '" data-c="titre" value="' + esc(f.titre) + '"' + no + '></label>'
          + (p.droitPrix ? '<div class="bb-g2"><label>Prix de vente TTC (€)<input data-bbnp="' + i + '" data-c="prix" inputmode="decimal" placeholder="à compléter" value="' + esc(eur(f.prixCents)) + '"' + no + '></label><label>Prix d’achat HT (€)<input data-bbnp="' + i + '" data-c="achat" inputmode="decimal" placeholder="à compléter" value="' + esc(eur(l.achatHtCents)) + '"' + no + '></label></div>' : '')
          + (l.details || []).map(function (d) { return '<p class="bb-chg"><small>' + esc(d[0]) + '</small> <b>' + esc(d[1]) + '</b></p>'; }).join('')
          + photosHtml(l.photos, mi + '-' + pi, i, no, true, l.ecart)
          + '<p class="bb-mini">' + (f.statut === 'visible' ? '🌐 En ligne sur le site dès votre oui.' : '🙈 Masqué du site.' + (l.photos.length ? '' : ' Photo à ajouter.')) + '</p></li>';
      }).join('') + '</ul><p class="bb-mini">' + (plus ? 'Décochez ce qu’il ne faut pas créer. ' : '') + 'Rien n’est créé avant votre oui.</p>';
    }
    if (p.type === 'photos_produit') corps = photosHtml(p.photos, mi + '-' + pi, 0, dis, p.enPremier, p.ecart) + '<p class="bb-mini">' + (p.deja ? 'La fiche a déjà ' + p.deja + ' photo' + (p.deja > 1 ? 's' : '') + ' : elles restent' + (p.enPremier ? ', après celles-ci. ' : ' en premier. ') : '') + 'Décochez celles que vous ne voulez pas. Rien n’est ajouté avant votre oui.</p>';
    if (p.type === 'planning') corps = '<ul class="bb-imp bb-lx">' + (p.lignes || []).map(function (l, i) { return '<li><label><input type="checkbox" data-bbpn="' + i + '"' + (l.non ? '' : ' checked') + dis + '> <b>' + ({ ajouter: '➕ ', supprimer: '🗑 ' }[l.action] || '') + esc(l.titre) + '</b> <small>' + esc(String(l.date || '').split('-').reverse().join('/')) + '</small></label>' + (l.action === 'supprimer' ? '<p class="bb-chg"><b>Effacé du planning</b></p>' : '') + (l.changements || []).map(function (c) { return '<p class="bb-chg"><small>' + esc(c.label) + '</small> ' + (c.avant ? '<s>' + esc(c.avant) + '</s> → ' : '') + '<b>' + esc(c.apres) + '</b></p>'; }).join('') + '</li>'; }).join('') + '</ul><p class="bb-mini">' + ((p.lignes || []).length > 1 ? 'Décochez ce qu’il ne faut pas changer. ' : '') + 'Le planning est commun à toute l’équipe.</p>';
    if (p.type === 'plateaux') corps = '<ul class="bb-imp bb-lx">' + (p.plateaux || []).map(function (l, i) { return '<li><label><input type="checkbox" data-bbpl="' + i + '"' + (l.non ? '' : ' checked') + dis + '> <b>' + esc(l.nom) + '</b></label>' + (l.changements || []).map(function (c) { return '<p class="bb-chg"><small>' + esc(c.label) + '</small> ' + (c.avant ? '<s>' + esc(c.avant) + '</s> → ' : '') + '<b>' + esc(c.apres) + '</b></p>'; }).join('') + '</li>'; }).join('') + '</ul><p class="bb-mini">' + ((p.plateaux || []).length > 1 ? 'Décochez les plateaux à ne pas changer. ' : '') + 'Rien n’est enregistré avant votre oui.</p>';
    if (p.type === 'lieux') corps = '<ul class="bb-imp bb-lx">' + (p.lieux || []).map(function (l, i) { return '<li><label><input type="checkbox" data-bbl="' + i + '"' + (l.non ? '' : ' checked') + dis + '> <b>' + esc(l.nom) + '</b></label>' + (l.changements || []).map(function (c) { return '<p class="bb-chg"><small>' + esc(c.label) + '</small> ' + (c.avant ? '<s>' + esc(c.avant) + '</s> → ' : '') + '<b>' + esc(c.apres) + '</b></p>'; }).join('') + '</li>'; }).join('') + '</ul><p class="bb-mini">' + ((p.lieux || []).length > 1 ? 'Décochez les lieux à ne pas changer. ' : '') + 'Rien n’est enregistré avant votre oui.</p>';
    if (p.type === 'devis_modif') corps = (p.explication ? '<p class="bb-mini">' + esc(p.explication) + '</p>' : '') + '<ul class="bb-dm">' + (p.changements || []).map(function (c) { return '<li class="bb-chg c-' + esc(c.type) + '">' + ({ ajoute: '＋', retire: '−', modifie: '✎' }[c.type] || '•') + ' ' + esc(c.texte) + '</li>'; }).join('') + '</ul><p class="bb-chg">Total TTC : <s>' + esc(eu(p.avantCents)) + '</s> → <b>' + esc(eu(p.apresCents)) + '</b></p><p class="bb-mini">Le devis est ouvert à gauche. Rien n’est enregistré avant votre oui, et rien n’est renvoyé au client.</p>';
    if (p.type === 'devis_effacer') corps = '<p>' + esc(p.statut) + (p.montant ? ' · ' + esc(p.montant) + ' TTC' : '') + '</p>' + (p.raison ? '<p class="bb-mini">' + esc(p.raison) + '</p>' : '') + '<p class="bb-err">Le devis part à la corbeille du back-office. Rien n’est effacé avant votre oui.</p>';
    if (p.type === 'bons') {
      var BC = [['date', 'Date de l’événement', 'date'], ['livraison', 'Heure de livraison'], ['depart', 'Départ du laboratoire'], ['debut', 'Début du service'], ['lieu', 'Lieu (salle)'], ['adresse', 'Adresse de livraison'], ['cp', 'Code postal'], ['ville', 'Ville'], ['contactSurPlace', 'Contact sur place (nom, téléphone)'], ['acces', 'Accès livreurs (étage, code, parking)'], ['allergies', 'Allergies'], ['remarques', 'Remarque pour la préparation']];
      var ch = p.champs || {};
      corps = (p.nonSigne ? '<p class="bb-err">⚠️ Le devis n’est pas encore signé par le client.</p>' : '')
        + '<label>Bons à préparer<select data-bbf="bons"' + dis + '>' + [['les_deux', 'Bon de commande + bon de livraison'], ['commande', 'Bon de commande seulement'], ['livraison', 'Bon de livraison seulement']].map(function (o) { return '<option value="' + o[0] + '"' + (p.bons === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'
        + '<div class="bb-g2">' + BC.slice(0, 4).map(function (c) { return '<label>' + c[1] + '<input' + (c[2] ? ' type="date"' : '') + ' data-bbc="' + c[0] + '" value="' + esc(ch[c[0]] || '') + '"' + (c[2] ? '' : ' placeholder="ex. 14 h 30"') + dis + '></label>'; }).join('') + '</div>'
        + BC.slice(4).map(function (c) { return '<label>' + c[1] + (/acces|remarques/.test(c[0]) ? '<textarea data-bbc="' + c[0] + '" rows="2"' + dis + '>' + esc(ch[c[0]] || '') + '</textarea>' : '<input data-bbc="' + c[0] + '" value="' + esc(ch[c[0]] || '') + '"' + dis + '>') + '</label>'; }).join('')
        + '<p class="bb-mini">' + p.nbProduits + ' produit' + (p.nbProduits > 1 ? 's' : '') + ' repris du devis, sans prix' + ((p.produits || []).length ? ' : ' + esc(p.produits.join(' · ')) + (p.nbProduits > p.produits.length ? '…' : '') : '') + '.</p>'
        + (p.manque && p.manque.length ? '<p class="bb-mini">⚠️ À compléter : ' + esc(p.manque.join(', ')) + '</p>' : '')
        + (p.ajouts && p.ajouts.length ? '<ul class="bb-dm">' + p.ajouts.map(function (a) { return '<li class="bb-chg c-ajoute">＋ ' + esc(a.designation) + ' × ' + esc(a.qteDevis) + (a.unite ? ' ' + esc(a.unite) : '') + ' <small>ajouté au bon, hors devis</small></li>'; }).join('') + '</ul>' : '')
        + '<p class="bb-mini">Enregistré dans Bon de commande' + (p.existe ? ' (seules les cases remplies changent)' : '') + '. Rien n’est envoyé.</p>'
        + (p.etat === 'ok' ? '<p>' + (p.bons !== 'livraison' ? '<a class="bb-lien" target="_blank" rel="noopener" href="/api/admin/prepa/' + encodeURIComponent(p.devisId) + '/document">📄 Ouvrir le bon de commande</a> ' : '') + (p.bons !== 'commande' ? '<a class="bb-lien" target="_blank" rel="noopener" href="/api/admin/prepa/' + encodeURIComponent(p.devisId) + '/document?livraison=1">🚚 Ouvrir le bon de livraison</a>' : '') + '</p>' : '');
    }
    if (p.type === 'rappel_rdv') corps = '<p><b>' + esc(p.titre) + '</b> le ' + esc(p.rdvDate.split('-').reverse().join('/')) + ' à ' + esc(p.rdvHeure.replace(':', ' h ')) + '</p><p class="bb-mini">SMS sur votre portable ' + esc(p.delai) + ' avant, le ' + esc(p.date.split('-').reverse().join('/')) + ' à ' + esc(p.heure.replace(':', ' h ')) + ', même si l’application est fermée.</p>';
    if (p.type === 'import_taches') corps = '<ul class="bb-imp">' + (p.taches || []).map(function (t, i) { return '<li><label><input type="checkbox" data-bbt="' + i + '"' + (t.non ? '' : ' checked') + dis + '> <b>' + esc(t.titre) + '</b> <small>' + (t.date ? esc(t.date.split('-').reverse().join('/')) : 'sans date') + (t.heure ? ' · ' + esc(t.heure) : '') + (t.repete ? ' · 🔁 ' + esc(t.repete) : '') + '</small></label></li>'; }).join('') + '</ul>';
    if (p.type === 'annuler_rdv') corps = '<p>Prévu le ' + esc(p.avant) + '. Il disparaît de l’agenda et plus aucun rappel ne partira.</p>';
    if (p.type === 'deplacer_rdv') corps = '<p class="bb-mini">Avant : ' + esc(p.avant) + '</p><div class="bb-g2"><label>Nouveau jour<input type="date" data-bbf="date" value="' + esc(p.date) + '"' + dis + '></label><label>Heure<input type="time" data-bbf="heure" value="' + esc(p.heure) + '"' + dis + '></label></div>';
    if (p.type === 'tache') corps = '<label>Tâche<input data-bbf="titre" value="' + esc(p.titre) + '"' + dis + '></label><div class="bb-g2"><label>Jour<input type="date" data-bbf="date" value="' + esc(p.date) + '"' + dis + '></label><label>Heure<input type="time" data-bbf="heure" value="' + esc(p.heure) + '"' + dis + '></label></div>' + (p.repete ? '<p class="bb-mini">Se répète ' + esc(REP[p.repete] || p.repete) + '.</p>' : '') + (p.todo ? '<p class="bb-mini">📝 Dans « Ma to-do list ».</p>' : '');
    if (p.type === 'tache_equipe') corps = '<label>Tâche<input data-bbf="titre" value="' + esc(p.titre) + '"' + dis + '></label><div class="bb-g2"><label>Pour le<input type="date" data-bbf="date" value="' + esc(p.date) + '"' + dis + '></label><label>Heure du rappel<input type="time" data-bbf="heure" value="' + esc(p.heure) + '"' + dis + '></label></div>' + (p.note ? '<label>Précisions<textarea data-bbf="note" rows="2"' + dis + '>' + esc(p.note) + '</textarea></label>' : '') + (p.portable ? '<label class="bb-chk"><input type="checkbox" data-bbf="sms"' + (p.sms ? ' checked' : '') + dis + '> 📱 ' + (p.prenoms ? 'Leur' : 'Lui') + ' envoyer aussi un SMS (tout de suite et rappel à l’heure)</label>' : '') + '<p class="bb-mini">' + (p.prenoms ? 'Chacun la reçoit dans ses tâches, avec un e-mail' + (p.sms ? ' et un SMS' : '') + '.' + (p.sansPortable ? ' Pas de portable, donc pas de SMS : ' + esc(p.sansPortable.join(', ')) + '.' : '') + ' Vous verrez dans Mes tâches qui l’a faite.' : p.portable ? esc(p.pourNom) + ' la reçoit dans ses tâches, avec un e-mail' + (p.sms ? ' et un SMS' : '') + '. Vous verrez dans Mes tâches quand c’est fait.' : '⚠️ Pas de portable sur le compte de ' + esc(p.pourNom) + ' : pas de SMS, seulement l’e-mail et la tâche dans ses tâches.') + '</p>';
    if (p.type === 'taches_effacer') corps = '<ul class="bb-imp">' + (p.taches || []).map(function (t, i) { return '<li><label><input type="checkbox" data-bbt="' + i + '"' + (t.non ? '' : ' checked') + dis + '> <b>' + esc(t.titre) + '</b> <small>' + (t.fait ? '✓ faite' : t.date ? esc(t.date.split('-').reverse().join('/')) + (t.heure ? ' · ' + esc(t.heure) : '') : 'sans date') + (t.pour ? ' · confiée à ' + esc(t.pour) : '') + '</small></label></li>'; }).join('') + '</ul><p class="bb-mini">Elles disparaissent de Mes tâches et ne vont pas dans les tâches faites.</p>';
    if (p.type === 'tache_faite') corps = '<p>' + esc(p.titre) + (p.repete ? ' <small>(revient ' + esc(REP[p.repete] || '') + ')</small>' : '') + '</p>';
    if (p.type === 'appel') corps = (p.motif ? '<p class="bb-mini">' + esc(p.motif) + '</p>' : '') + '<button type="button" class="bb-lnk" data-bb-ec="' + esc(p.clientId + '|' + p.client) + '">🎧 Barbara écoute l’appel (haut-parleur)</button>';
    if (p.type === 'sortie_stock') corps = '<p class="bb-mini">Aujourd’hui : ' + esc(p.avant || '—') + '</p>' + (p.devisNumero ? '<p>🧾 Pour le devis <b>' + esc(p.devisNumero) + '</b></p>' : '') + '<label>' + (p.devisNumero ? 'Client' : 'Pour qui, pour quoi <b class="bb-oblig">(obligatoire)</b>') + '<input data-bbf="pour" value="' + esc(p.pour || '') + '" placeholder="Nom de la personne ou intitulé"' + dis + '></label><label>Quantité à ' + (p.perte ? 'retirer' : 'sortir') + '<input type="number" min="0" step="any" inputmode="decimal" data-bbf="qte" value="' + esc(p.qte) + '"' + dis + '></label><p>' + esc(p.unite || '') + (p.de ? ' pris au <b>' + esc(p.de) + '</b>' : ' pris là où il y en a') + '</p>' + '<label>Raison<input data-bbf="motif" value="' + esc(p.motif || '') + '" placeholder="Pourquoi (facultatif)"' + dis + '></label><p class="bb-mini">Noté dans l’historique du stock (Mouvements, « Par Barbara »).' + (p.prevenir ? ' Le responsable est prévenu par SMS.' : '') + '</p>';
    if (p.type === 'ranger') corps = '<p class="bb-mini">Aujourd’hui : ' + esc(p.avant || '—') + '</p><p>' + (p.qte ? esc(p.qte + ' ' + (p.unite || '')) + ' ' : 'Tout ') + (p.de ? 'du ' + esc(p.de) + ' ' : '') + '→ <b>' + esc(p.vers) + '</b></p>';
    if (p.type === 'ecoute') corps = '<p class="bb-mini">Prévenez le client que vous prenez des notes avec votre assistante, mettez le haut-parleur et posez le téléphone près de cet écran.</p>';
    if (p.type === 'etape') corps = '<p>' + esc(p.avant) + ' → <b>' + esc(p.libelle) + '</b></p>';
    if (p.type === 'attribution') corps = '<p>' + esc(p.avant) + ' → <b>' + esc(p.commercial) + '</b></p>';
    if (p.type === 'fiche') corps = Object.keys(p.champs || {}).map(function (c) { return '<label>' + esc(CH[c] || c) + '<input data-bbc="' + esc(c) + '" value="' + esc(p.champs[c]) + '"' + dis + '></label>'; }).join('');
    if (p.type === 'note') corps = '<label>Note<textarea data-bbf="texte" rows="3"' + dis + '>' + esc(p.texte) + '</textarea></label>';
    if (p.type === 'rdv') corps = '<div class="bb-g2"><label>Type<select data-bbf="rdvType"' + dis + '><option value="appel"' + (p.rdvType !== 'visio' ? ' selected' : '') + '>📞 Appel</option><option value="visio"' + (p.rdvType === 'visio' ? ' selected' : '') + '>🎥 Visio</option></select></label><label>Durée<select data-bbf="duree"' + dis + '>' + [15, 30, 45, 60, 90].map(function (d) { return '<option value="' + d + '"' + (+p.duree === d ? ' selected' : '') + '>' + d + ' min</option>'; }).join('') + '</select></label><label>Date<input type="date" data-bbf="date" value="' + esc(p.date) + '"' + dis + '></label><label>Heure<input type="time" data-bbf="heure" value="' + esc(p.heure) + '"' + dis + '></label></div><label>Motif<input data-bbf="motif" value="' + esc(p.motif) + '"' + dis + '></label>'
      + '<label class="bb-chk"><input type="checkbox" data-bbf="envoyerEmail"' + (p.email && p.envoyerEmail !== false ? ' checked' : '') + (p.email ? '' : ' disabled') + dis + '> Prévenir le client par e-mail' + (p.email ? '' : ' (pas d’e-mail)') + '</label><label class="bb-chk"><input type="checkbox" data-bbf="envoyerSms"' + (p.tel && p.envoyerSms ? ' checked' : '') + (p.tel ? '' : ' disabled') + dis + '> et par SMS</label>';
    var pied = p.etat === 'ok' ? '<p class="bb-fait">✓ ' + esc(p.fait || 'Fait') + '</p>' + ouvrirFiches(p) : p.etat === 'non' ? '<p class="bb-annule">' + (p.remplacee ? 'Remplacée par la nouvelle carte, plus bas.' : p.type === 'produits_neufs' ? 'Annulé, rien n’a été créé.' : 'Annulé, rien n’a été envoyé.') + '</p>'
      : '<div class="bb-act"><button type="button" class="bb-oui bb-gros" data-bb-oui="' + k + '"' + (p.etat === 'envoi' ? ' disabled' : '') + '>' + (p.etat === 'envoi' ? 'Un instant…' : { email: '✅ Oui, envoie', sms: '✅ Oui, envoie', rdv: '✅ Oui, programme', note: '✅ Oui, note-le', devis: '✅ Oui, prépare le devis', produit: '✅ Oui, enregistre', photos_produit: '✅ Oui, ajoute les photos', produits_neufs: (p.produits || []).length > 1 ? '✅ Oui, crée les produits cochés' : '✅ Oui, ajoute-le au catalogue', lieux: (p.lieux || []).length > 1 ? '✅ Oui, enregistre les lieux cochés' : '✅ Oui, enregistre', planning: (p.lignes || []).length > 1 ? '✅ Oui, fais les changements cochés' : '✅ Oui, change le planning', plateaux: (p.plateaux || []).length > 1 ? '✅ Oui, enregistre les plateaux cochés' : '✅ Oui, enregistre', devis_modif: '✅ Oui, modifie le devis', devis_effacer: '🗑 Oui, efface-le', bons: '✅ Oui, prépare ' + (p.bons === 'les_deux' ? 'les bons' : 'le bon'), rappel_rdv: '✅ Oui, rappelle-moi', ranger: '✅ Oui, range-le', sortie_stock: '✅ Oui, sors-le', ecoute: '🎧 Oui, écoute', import_taches: '✅ Oui, ajoute les tâches cochées', annuler_rdv: '✅ Oui, annule-le', deplacer_rdv: '✅ Oui, déplace-le', tache: '✅ Oui, ajoute', tache_equipe: p.prenoms ? '📤 Oui, envoie-leur' : '📤 Oui, envoie-lui', gmail_reponse: '✅ Oui, envoie', gmail_demande: '✅ Oui, crée-la', tache_faite: '✅ Oui, c’est fait', taches_effacer: (p.taches || []).length > 1 ? '🗑 Oui, supprime les tâches cochées' : '🗑 Oui, supprime-la', appel: '📞 Oui, appelle', etape: '✅ Oui, change', attribution: '✅ Oui, attribue', fiche: '✅ Oui, enregistre' }[p.type]) + '</button><button type="button" class="bb-non bb-gros" data-bb-non="' + k + '">✖ Non</button></div>' + (p.erreur ? '<p class="bb-err">' + esc(p.erreur) + '</p>' : '') + '<p class="bb-mini">' + (p.type === 'appel' ? 'Votre téléphone compose le numéro quand vous dites oui.' : 'Rien ne part tant que vous n’avez pas dit oui. Vous pouvez corriger avant.') + '</p>';
    return '<div class="bb-prop' + (fini ? ' fini' : '') + '" data-bb-prop="' + k + '"><p class="bb-prop-t">' + tete + '</p>' + corps + pied + '</div>';
  }
  var dateLongue = function (j) { return new Date(String(j).slice(0, 10) + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: String(j).slice(0, 4) !== aujourdhui().slice(0, 4) ? 'numeric' : undefined }); };
  /* 🕘 toutes les anciennes conversations (serveur, sans limite) ; copie de l'appareil si le serveur ne répond pas */
  function histListe() {
    var l = B.histL;
    if (!l) return '<p class="bb-mini">Je cherche vos conversations…</p>';
    if (l.horsLigne) l = l.liste;
    l = l.filter(function (a) { return a.id !== B.convId; });
    if (!l.length) return '<p class="bb-mini">' + (B.histQ ? 'Aucune conversation ne parle de « ' + esc(B.histQ) + ' ».' : 'Pas encore d’ancienne conversation. « ✨ » range la conversation en cours ici.') + '</p>';
    return l.map(function (a) { return '<button type="button" class="bb-hist-l" data-bb-arch="' + esc(a.id) + '"><small>' + esc(dateLongue(a.jour || a.at || a.debut)) + ' · ' + (a.n != null ? a.n : visiblesDe(a.msgs).length) + ' messages</small><b>' + esc(a.titre) + '</b></button>'; }).join('');
  }
  function chargerHist() {
    var q = B.histQ || '';
    return api(API + '/barbara/conversations' + (q ? '?q=' + encodeURIComponent(q) : '')).then(function (r) {
      if ((B.histQ || '') !== q) return;
      B.histL = r.conversations || [];
    }).catch(function () {
      var n = norm(q);
      B.histL = { horsLigne: true, liste: archives().filter(function (a) { return !n || norm(a.titre + ' ' + a.msgs.map(function (m) { return m.texte; }).join(' ')).indexOf(n) >= 0; }) };
    }).then(function () { var z = document.querySelector('[data-bb-hist-zone]'); if (z && B.hist === 'liste') z.innerHTML = histListe(); });
  }
  /* ---------- 📝 Ma to-do list (Jean-Luc 2027-01-01) : la liste « Ma to-do list » de Mes tâches, affichée d'un appui dans Barbara.
     Lue directement (aucun appel à l'IA, rien de facturé) ; on coche, on ajoute, sans quitter Barbara. ---------- */
  var REP = { jour: 'chaque jour', 'jours-ouvres': 'les jours ouvrés', semaine: 'chaque semaine', mois: 'chaque mois', an: 'chaque année' };
  function todoListe() {
    var T = B.todo;
    if (!T) return '<p class="bb-mini">J’ouvre votre liste…</p>';
    if (T.erreur) return '<p class="bb-todo-vide">⚠️ Je n’arrive pas à lire votre liste : ' + esc(T.erreur) + ' <button type="button" class="bb-lnk" data-bb-todo-relire>Réessayer</button></p>';
    var auj = aujourdhui(), l = T.taches.filter(function (t) { return t.todo; }), reste = l.filter(function (t) { return !t.fait; }).length, autres = T.taches.filter(function (t) { return !t.todo && !t.fait; }).length;
    var ligne = function (t) {
      var infos = [t.date && t.date !== auj ? '📅 ' + dateLongue(t.date) : '', t.heure ? '⏰ ' + t.heure.replace(':', ' h ') : '', REP[t.repete] ? '🔁 ' + REP[t.repete] : '', t.projet || '', t.deNom ? '📥 ' + t.deNom : ''].filter(Boolean).join(' · ');
      return '<li class="bb-todo-l' + (t.fait ? ' fait' : t.date && t.date < auj ? ' retard' : t.date === auj ? ' jour' : '') + '"><label><input type="checkbox" data-bb-todo-ok="' + esc(t.id) + '"' + (t.fait ? ' checked' : '') + (t.envoi ? ' disabled' : '') + '><span><b>' + esc(t.titre) + '</b>' + (infos ? '<small>' + esc(infos) + '</small>' : '') + (t.note ? '<small class="bb-todo-n">' + esc(t.note) + '</small>' : '') + '</span></label></li>';
    };
    var groupe = function (titre, x) { return x.length ? '<p class="bb-todo-g">' + titre + ' <small>' + x.length + '</small></p><ul class="bb-todo-ul">' + x.map(ligne).join('') + '</ul>' : ''; };
    return (T.err ? '<p class="bb-todo-vide">⚠️ ' + esc(T.err) + '</p>' : '')
      + (l.length ? '<p class="bb-todo-r">' + (reste ? 'Il vous reste <b>' + reste + ' chose' + (reste > 1 ? 's' : '') + '</b> à faire.' : '🎉 Tout est fait, bravo !') + '</p>' : '<p class="bb-todo-vide">Votre to-do list est vide. Ajoutez une ligne ci-dessus, ou dites-moi « mets-le dans ma to-do list ».</p>')
      + groupe('🔴 En retard', l.filter(function (t) { return t.date && t.date < auj; }))
      + groupe('☀️ Aujourd’hui', l.filter(function (t) { return t.date === auj; }))
      + groupe('📌 Sans date', l.filter(function (t) { return !t.date; }))
      + groupe('🗓 À venir', l.filter(function (t) { return t.date > auj; }))
      + '<button type="button" class="bb-todo-tout" data-bb-todo-tout>' + (autres ? 'Voir aussi ' + (autres > 1 ? 'mes ' + autres + ' autres tâches' : 'mon autre tâche') : 'Ouvrir Mes tâches') + ' →</button>';
  }
  function todoHtml() {
    return '<div class="bb-hist bb-todo"><p class="bb-hist-t">📝 Ma to-do list <button type="button" class="bb-lnk" data-bb-hist-fermer>← Revenir</button></p>'
      + '<div class="bb-todo-a"><input class="bb-hist-q" data-bb-todo-txt maxlength="300" placeholder="Ajouter à ma liste…" value="' + esc(B.todoTxt || '') + '" aria-label="Ajouter à ma to-do list" enterkeyhint="done"><button type="button" class="bb-oui" data-bb-todo-plus aria-label="Ajouter">＋</button></div>'
      + '<div data-bb-todo-zone>' + todoListe() + '</div></div>';
  }
  function majTodo() { var z = document.querySelector('[data-bb-todo-zone]'); if (z) z.innerHTML = todoListe(); }
  function chargerTodo() {
    return api(API + '/taches').then(function (r) { B.todo = { taches: (r.taches || []).filter(function (t) { return !t.fait; }) }; })
      .catch(function (e) { B.todo = { erreur: e.message }; }).then(majTodo);
  }
  function cocherTodo(id, fait) {
    var T = B.todo, t = T && T.taches && T.taches.filter(function (x) { return x.id === id; })[0]; if (!t || t.envoi) return;
    t.fait = fait; t.envoi = true; T.err = ''; majTodo();
    api(API + '/taches/' + encodeURIComponent(id) + '/fait', { method: 'POST', body: { fait: fait } })
      .then(function (r) { t.fait = !!r.tache.fait; t.date = r.tache.date || ''; }) /* une tâche qui se répète passe à sa prochaine date */
      .catch(function (e) { t.fait = !fait; T.err = 'Pas enregistré : ' + e.message; })
      .then(function () { t.envoi = false; majTodo(); });
  }
  function ajouterTodo() {
    var i = document.querySelector('[data-bb-todo-txt]'), v = i ? i.value.trim() : ''; if (!v || B.todoEnvoi) return;
    B.todoEnvoi = true;
    api(API + '/taches', { method: 'POST', body: { titre: v, todo: true } }).then(function () {
      B.todoTxt = ''; var j = document.querySelector('[data-bb-todo-txt]'); if (j) { j.value = ''; j.focus(); }
      return chargerTodo();
    }).catch(function (e) { if (B.todo) B.todo.err = 'Pas ajouté : ' + e.message; majTodo(); }).then(function () { B.todoEnvoi = false; });
  }
  function histHtml() {
    if (B.hist === 'todo') return todoHtml();
    if (B.hist === 'liste') return '<div class="bb-hist"><p class="bb-hist-t">🕘 Toutes vos conversations <button type="button" class="bb-lnk" data-bb-hist-fermer>← Revenir</button></p>'
      + '<input type="search" class="bb-hist-q" data-bb-hist-q placeholder="Chercher un sujet, un client…" value="' + esc(B.histQ || '') + '" aria-label="Chercher dans vos conversations">'
      + (B.histL && B.histL.horsLigne ? '<p class="bb-mini">Hors connexion : seulement celles gardées sur cet appareil.</p>' : '')
      + '<div class="bb-hist" data-bb-hist-zone>' + histListe() + '</div></div>';
    var a = B.histConv;
    if (!a) return '<div class="bb-hist"><p class="bb-mini">J’ouvre la conversation…</p></div>';
    return '<div class="bb-hist"><p class="bb-hist-t">' + esc(dateLongue(a.jour || a.debut || a.at)) + ' <button type="button" class="bb-lnk" data-bb-hist>← Toutes</button></p>'
      + visiblesDe(a.msgs).map(function (m) { return '<div class="bb-m ' + (m.role === 'user' ? 'moi' : 'elle') + '"><p>' + esc(m.texte).replace(/\n/g, '<br>') + '</p></div>'; }).join('')
      + '<button type="button" class="bb-oui bb-reprendre" data-bb-reprendre>↩ Reprendre cette conversation</button></div>';
  }
  function bulles() {
    if (!B.msgs.filter(function (m) { return !m.cache; }).length && B.attente) return '<div class="bb-accueil">' + portrait('grand parle-doux') + '<p><b>Bonjour ' + esc(prenom()) + ' !</b><br><span class="bb-pts"><i></i><i></i><i></i></span> Je prépare le point de votre journée…</p><div data-bb-pastille>' + pastille() + '</div></div>';
    if (!B.msgs.filter(function (m) { return !m.cache; }).length) return '<div class="bb-accueil">' + portrait('grand') + '<p><b>Bonjour ' + esc(prenom()) + ', je suis Barbara.</b><br>Je connais vos rendez-vous, vos clients, vos demandes, vos devis et l’état du site. Parlez-moi ou écrivez-moi.</p><div data-bb-pastille>' + pastille() + '</div></div>';
    var dernier = -1, dernierRole = '';
    B.msgs.forEach(function (m, mi) { if (!m.cache) { dernier = mi; dernierRole = m.role; } });
    return B.msgs.map(function (m, mi) {
      if (m.cache) return '';
      if (m.role === 'user') return '<div class="bb-m moi">' + docsHtml(m.docs) + '<p>' + esc(m.texte).replace(/^\[Tapé à l’écran\] /, '✍️ <small>Tapé à l’écran</small><br>') + '</p></div>';
      if (m.cache) return '';
      var ecoute = m.erreur ? '' : '<button type="button" class="bb-rejouer' + (m.ecouter ? ' fort' : '') + '" data-bb-rejouer="' + mi + '">' + (m.ecouter ? '🔊 Écouter Barbara' : '🔊 Réécouter') + '</button>';
      return '<div class="bb-m elle' + (m.erreur ? ' erreur' : '') + '">' + (m.ecouter ? ecoute : '') + '<p>' + esc(m.texte).replace(/\n/g, '<br>') + '</p>' + (m.ouvrir ? '<a class="bb-lien" href="' + esc(m.ouvrir.lien) + '">↗ ' + esc(m.ouvrir.libelle || 'Revoir l’écran ouvert') + '</a>' : '') + (m.props || []).map(function (p, pi) { return propHtml(p, mi, pi); }).join('') + (mi === dernier && m.reste && m.reste.length && !B.attente ? morceauxHtml(m) : '') + (mi === dernier && !B.attente ? ouiNonHtml(m) : '') + pauseHtml(m, mi, dernier) + (m.ecouter ? '' : ecoute) + (m.erreur ? '' : '<button type="button" class="bb-rejouer bb-partager" data-bb-partager="' + mi + '">📤 Partager</button>') + (mi === dernier && !B.attente ? '<span class="bb-pastille-l" data-bb-pastille>' + pastille() + '</span>' : '') + (m.temps && B.session && B.session.compteurIa ? '<small class="bb-temps">⏱ ' + sec(m.temps.tot) + ' : IA ' + sec(m.temps.ia) + ' (' + m.temps.n + ' appel' + (m.temps.n > 1 ? 's' : '') + (m.temps.d && m.temps.d.length > 1 ? ' : ' + m.temps.d.map(sec).join(' + ') : '') + ') · données ' + sec(m.temps.outils + m.temps.prep) + ' · réseau ' + sec(m.temps.reseau) + (m.temps.mot ? ' · 1ers mots ' + sec(m.temps.mot) : '') + (m.temps.eclair ? ' · ⚡' : '') + '</small>' : '') + '</div>';
    }).join('') + '<div class="bb-pastille-seule" data-bb-pastille>' + pastille() + '</div>' + (B.attente ? '<div class="bb-m elle pense"><p><span class="bb-pts"><i></i><i></i><i></i></span> ' + (B.lecture ? esc(B.lecture) : 'Je regarde…') + '</p></div>' : '');
  }
  var PUCES = [['☀️ Le point du matin', '', true], ['📝 Ma to-do list', '', false, '', 'todo'], ['🎧 Mes appels écoutés', '', false, '#/appels-ecoutes'], ['📅 Mes rendez-vous de la semaine', 'Quels sont mes rendez-vous et prestations de la semaine ?'], ['🆕 Nouvelles demandes', 'Quelles nouvelles demandes sont à traiter ?'], ['📨 Devis à relancer', 'Quels devis faut-il relancer en priorité ?'], ['💶 Chiffre du mois', 'Où en est le chiffre d’affaires signé ce mois-ci ?'], ['🌐 État du site', 'Quel est l’état du site internet ?']];
  /* ---------- réponses longues en morceaux (Jean-Luc, 2026-12-12) ----------
     Barbara annonce son plan, donne le 1er morceau puis demande « C'est clair ? Je répète, ou je passe à la suite ? ».
     Les morceaux suivants arrivent avec la réponse (m.reste) et sont donnés un par un ici, sans refaire appel à l'IA. */
  var QUESTION_SUITE = 'C’est clair ? Je répète, ou je passe à la suite ?';
  function morceauxHtml(m) {
    var n = m.total || 0, i = m.morceau || 1;
    return '<div class="bb-act bb-suite"><button type="button" class="bb-oui" data-bb-suite>▶ Suite' + (n > 1 ? ' <small>(' + (i + 1) + '/' + n + ')</small>' : '') + '</button><button type="button" class="bb-non" data-bb-repete>🔁 Répéter</button><button type="button" class="bb-non" data-bb-assez>✋ Stop</button></div>';
  }
  /* question oui / non de Barbara (Jean-Luc 2026-12-14 : « à la voix elle ne m'entend pas toujours ») : deux gros boutons sous sa réponse ;
     un appui = « Oui » ou « Non » exactement comme s'il l'avait dit ou tapé. Pas de boutons si une carte attend déjà sa réponse (elle a les siens). */
  function ouiNonHtml(m) {
    if (!m.ouiNon || m.erreur || (m.reste && m.reste.length) || (m.props || []).some(function (p) { return !p.etat; })) return '';
    return '<div class="bb-act bb-ouinon"><button type="button" class="bb-oui bb-gros" data-bb-ouinon="Oui">✅ Oui</button><button type="button" class="bb-non bb-gros" data-bb-ouinon="Non">✖ Non</button></div>';
  }
  function questionOuverte() {
    for (var mi = B.msgs.length - 1; mi >= 0; mi--) { var m = B.msgs[mi]; if (m.cache) continue; return m.role === 'assistant' && !!ouiNonHtml(m); }
    return false;
  }
  /* le dernier message visible, s'il reste des morceaux à donner */
  function morceauEnCours() {
    for (var mi = B.msgs.length - 1; mi >= 0; mi--) { var m = B.msgs[mi]; if (m.cache) continue; return m.role === 'assistant' && m.reste && m.reste.length ? mi : -1; }
    return -1;
  }
  function finMorceaux() { B.msgs.forEach(function (m) { if (m.reste) delete m.reste; }); }
  function dire(m) { B.msgs.push(m); sauver(); redessiner(); parler(m.texte); }
  function morceauSuite(dit) {
    var mi = morceauEnCours(); if (mi < 0) return;
    var m = B.msgs[mi], reste = m.reste.slice(), t = reste.shift(); delete m.reste;
    taire();
    B.msgs.push({ role: 'user', texte: dit || '▶ La suite' });
    dire({ role: 'assistant', texte: reste.length ? t + '\n\n' + QUESTION_SUITE : t, reste: reste, morceau: (m.morceau || 1) + 1, total: m.total, ouiNonFin: m.ouiNonFin, ouiNon: !reste.length && !!m.ouiNonFin });
  }
  function morceauRepete(dit) {
    var mi = morceauEnCours(); if (mi < 0) return;
    var m = B.msgs[mi], reste = m.reste; delete m.reste;
    taire();
    B.msgs.push({ role: 'user', texte: dit || '🔁 Répétez, s’il vous plaît' });
    dire({ role: 'assistant', texte: m.texte, reste: reste, morceau: m.morceau, total: m.total, ouiNonFin: m.ouiNonFin, ouiNon: m.ouiNon });
  }
  function morceauStop(dit) {
    if (morceauEnCours() < 0) return;
    taire(); finMorceaux();
    B.msgs.push({ role: 'user', texte: dit || '✋ Stop' });
    dire({ role: 'assistant', texte: 'Très bien, je m’arrête là. Je vous écoute.' });
  }
  /* réponse dite ou écrite à « C'est clair ? Je répète, ou je passe à la suite ? » : 'suite', 'repete', 'stop' ou '' (une vraie question) */
  function reponseMorceau(t) {
    var n = norm(t).replace(/'/g, ' ').replace(/\s+/g, ' ').trim();
    if (!n || n.split(' ').length > 7) return '';
    if (/^(stop|arrete|arretez|arrete toi|ca suffit|ca ira|merci ca ira|c est bon merci|non merci|pas maintenant|plus tard|on arrete|laisse tomber)\b/.test(n)) return 'stop';
    if (/^(non|repete|repetes|repetez|repeter|redis|redites|redis moi|encore|encore une fois|pardon|comment|pas compris|j ai pas compris|je n ai pas compris|tu peux repeter|vous pouvez repeter|recommence|recommencez)\b/.test(n)) return 'repete';
    if (/^(oui|ouais|ok|okay|vas y|va y|allez y|allez|continue|continuez|la suite|suite|suivant|passe|passez|on passe|je passe|c est clair|clair|d accord|parfait|tres bien|bien|compris|j ai compris|go|ensuite|et apres|apres|super|top)\b/.test(n)) return 'suite';
    return '';
  }

  /* ---------- pause dans la conversation (Jean-Luc, 2026-12-15) ----------
     « Quand on la met en pause pour chercher une information, il ne faut pas qu'elle réenchaîne sur autre chose.
     Il faut qu'elle pose la question : est-ce qu'on a terminé ? … Mais pas chevaucher des conversations. »
     Pause = bouton ⏸ ou phrase « attends / je cherche / une seconde… ».
     2026-12-30 (Jean-Luc : « quand on la met en pause, qu'elle attende simplement qu'on retire la pause pour reparler ») :
     pendant la pause, silence complet et aucun service payant (voix, micro écrit par Google, vidéo) : plus de question au bout
     de 2 min ni en revenant dans l'appli. Elle tient après un rechargement et dans les autres onglets. Seule la personne la
     retire (▶ Reprendre, micro, ou une phrase tapée) ; Barbara pose alors UNE fois QUESTION_RETOUR, ou dit la réponse arrivée entre-temps.
     Appli quittée au milieu d'un échange sans ⏸ (pause « auto ») : la question une seule fois, au retour après 20 s. */
  var QUESTION_RETOUR = 'Est-ce qu’on a terminé ? J’attends votre réponse. On passe à autre chose, ou vous avez quelque chose à me dire ?';
  var ECHANGE_MS = 180000, ABSENCE_MS = 20000;
  function nPause(t) { return norm(t).replace(/'/g, ' ').replace(/\s+/g, ' ').trim(); }
  /* « attends », « une seconde », « je cherche l'info », « laisse-moi regarder »… (phrase courte) */
  function demandePause(t) {
    var n = nPause(t), k = n ? n.split(' ').length : 0;
    if (!k || k > 9) return false;
    if (/^(attends?|attendez|attend|patiente[sz]?|pause|en pause|mets? toi en pause|mettez vous en pause|une (seconde|minute|petite seconde|petite minute|sec)|deux (secondes|minutes|sec)|2 (secondes|minutes)|un (instant|moment|petit instant|petit moment)|bouge pas|ne bouge pas|ne quitte pas|ne quittez pas|minute)( (s il (te|vous) plait|stp|svp|barbara))?$/.test(n)) return true;
    if (/\?$/.test(String(t).trim())) return false;
    if (/^(attends?|attendez|attend)( (s il (te|vous) plait|stp|svp|barbara|un peu|deux secondes|deux minutes|une (seconde|minute)|un (instant|moment)))* (je (cherche|regarde|verifie|vais (chercher|regarder|verifier))|laisse[sz]? moi)\b/.test(n)) return true;
    return /\b(je cherche (l|une|un|le|la|les|ca|dans|sur)\b|je vais chercher|je verifie (et|ca|dans)|je vais verifier|laisse[sz]? moi (chercher|regarder|verifier|voir|trouver)|je (te|vous) reviens|je reviens (tout de suite|dans)|deux (secondes|minutes)|une (seconde|minute)|un (instant|moment) (je|s il)|je regarde (ca|et je|dans))\b/.test(n) || /\bje reviens$/.test(n);
  }
  /* réponse à QUESTION_RETOUR (dite, tapée ou bouton) : 'fini', 'dire', 'attendre' ou '' (une vraie phrase : on continue le sujet) */
  function reponseRetour(t) {
    var n = nPause(t); if (!n) return '';
    if (/^(j ai (encore )?quelque chose|oui j ai|j ai encore|j ai une (question|chose|info)|j ai trouve|attends? j ai|non j ai|j ai quelque chose a (te|vous) dire)\b/.test(n)) return 'dire';
    if (n.split(' ').length > 8) return '';
    if (/^(non|pas encore|pas tout a fait|attends?|attendez|patiente[sz]?|une (seconde|minute)|un (instant|moment)|je cherche|je cherche encore|toujours pas|encore une minute|pas fini|on n a pas (fini|termine)|c est pas fini)\b/.test(n)) return 'attendre';
    if (/^(oui|ouais|ok|okay|c est (bon|fini|termine|tout)|termine[e]?|fini|on a (fini|termine)|on passe|passons|on peut passer|autre chose|c est tout|ca ira|merci|tres bien|parfait|d accord)\b/.test(n)) return 'fini';
    return '';
  }
  /* la dernière bulle visible de Barbara est-elle la question du retour ? */
  function questionRetourOuverte() {
    for (var mi = B.msgs.length - 1; mi >= 0; mi--) { var m = B.msgs[mi]; if (m.cache) continue; return m.role === 'assistant' && !!m.retour && !m.repondu; }
    return false;
  }
  function carteDuDernier() {
    for (var mi = B.msgs.length - 1; mi >= 0; mi--) { var m = B.msgs[mi]; if (m.cache) continue; return m.role === 'assistant' && (m.props || []).some(function (p) { return !p.etat; }); }
    return false;
  }
  /* un échange est en cours : Barbara ne lance rien d'autre (rappels, tâches confiées…) */
  function echangeEnCours() {
    return !!(B.pause || B.attente || B.parle || morceauEnCours() >= 0 || questionOuverte() || questionRetourOuverte() || carteDuDernier() || (B.derniere && Date.now() - B.derniere < ECHANGE_MS));
  }
  /* pause voulue par la personne, pas encore retirée */
  function enVraiePause() { return !!(B.pause && !B.pause.auto && !B.pause.posee); }
  function marquePause(on) { try { if (on) localStorage.setItem(CLE + '_pause', '1'); else localStorage.removeItem(CLE + '_pause'); } catch (e) { /* */ } }
  /* voix, micro et vidéo coupés */
  function toutCouper() {
    taire();
    if (B.conv) { try { window.MGEcoute.pause(); } catch (e) { /* */ } }
    if (B.rec) { var rec = B.rec; B.rec = null; try { rec.abort(); } catch (e) { /* */ } }
    try { window.MGAvatar && window.MGAvatar.arreter(); } catch (e) { /* */ }
  }
  function rouvrirMicro() { try { if (B.conv && window.MGEcoute.enPause) window.MGEcoute.reprendre(); } catch (e) { /* */ } }
  function ecrire(t) { B.msgs.push({ role: 'assistant', texte: t, pauseMsg: true }); sauver(); redessiner(); } /* écrit, jamais dit */
  function mettreEnPause(dit) {
    finMorceaux();
    B.pause = { depuis: Date.now(), posee: false }; marquePause(true);
    toutCouper();
    if (dit) B.msgs.push({ role: 'user', texte: dit });
    ecrire('D’accord, je me tais et je vous attends.');
  }
  function finPause() { if (!B.pause) return; B.pause = null; marquePause(false); B.msgs.forEach(function (m) { if (m.retour) m.repondu = true; }); rouvrirMicro(); }
  /* la personne retire la pause : la réponse arrivée entre-temps, sinon la question du retour */
  function retirerPause() {
    if (!enVraiePause()) return;
    var retenu = B.pause.retenu;
    if (retenu || B.attente || !B.msgs.some(function (m) { return !m.cache; })) { finPause(); redessiner(); if (retenu) parler(retenu); return; }
    rouvrirMicro();
    poserQuestionRetour();
  }
  /* Barbara pose la question une fois (jamais deux fois de suite sans réponse) */
  function poserQuestionRetour() {
    if (!B.pause || B.pause.posee || B.attente) return;
    if (B.parle) taire();
    B.pause.posee = true; marquePause(false);
    if (!B.ouvert) ouvrir(); else if (B.reduit) { B.reduit = false; }
    dire({ role: 'assistant', texte: QUESTION_RETOUR, retour: true });
  }
  function repondreRetour(t, dit) {
    var r = reponseRetour(t);
    if (r === 'attendre') { B.msgs.push({ role: 'user', texte: dit || t }); B.msgs.forEach(function (m) { if (m.retour) m.repondu = true; }); mettreEnPause(); return true; }
    if (r === 'fini') { finPause(); B.derniere = 0; B.msgs.push({ role: 'user', texte: dit || t }); dire({ role: 'assistant', texte: 'Très bien, c’est terminé. Je vous écoute pour la suite.' }); return true; }
    if (r === 'dire') { finPause(); B.derniere = Date.now(); B.msgs.push({ role: 'user', texte: dit || t }); dire({ role: 'assistant', texte: 'Je vous écoute.' }); return true; }
    return false;
  }
  /* phrase entendue ou tapée pendant une pause : true si elle est traitée ici */
  function phraseEnPause(t) {
    if (!B.pause) { if (demandePause(t) && B.msgs.some(function (m) { return !m.cache; })) { mettreEnPause(t); return true; } return false; }
    if (questionRetourOuverte()) { if (repondreRetour(t)) return true; finPause(); envoyer(t, { reprise: true }); return true; }
    if (demandePause(t)) { B.msgs.push({ role: 'user', texte: t }); mettreEnPause(); return true; }
    var n = nPause(t);
    if (n.split(' ').length <= 3 || /^(je suis (la|revenu|revenue|de retour)|me revoila|me voila|re|rebonjour|c est moi|voila|bon)\b/.test(n)) { B.msgs.push({ role: 'user', texte: t }); if (enVraiePause()) retirerPause(); else { B.pause.posee = false; poserQuestionRetour(); } return true; }
    finPause(); envoyer(t, { reprise: true }); return true; /* il revient avec l'information : on reste sur le même sujet */
  }
  function pauseHtml(m, mi, dernier) {
    if (mi !== dernier || !B.pause || B.attente) return '';
    if (m.retour && !m.repondu) return '<div class="bb-act bb-retour-q"><button type="button" class="bb-oui bb-gros" data-bb-pause-rep="fini">✅ C’est terminé, on passe à autre chose</button><button type="button" class="bb-oui bb-gros bb-dire" data-bb-pause-rep="dire">💬 J’ai quelque chose à vous dire</button><button type="button" class="bb-non bb-gros" data-bb-pause-rep="attendre">⏸ Pas encore, attendez</button></div>';
    return '';
  }
  /* pause mise ou retirée dans un autre onglet du même appareil */
  addEventListener('storage', function (e) {
    if (!B.session || e.key !== CLE + '_pause') return;
    if (e.newValue) { if (!enVraiePause()) { B.pause = { depuis: Date.now(), posee: false }; toutCouper(); redessiner(); } }
    else if (enVraiePause()) { B.pause = null; rouvrirMicro(); redessiner(); }
  });
  /* il quitte l'appli au milieu d'un échange (pour chercher une info) : pause ; il revient après 20 s ou plus : la question */
  document.addEventListener('visibilitychange', function () {
    if (!B.session || B.eteinte) return;
    if (document.hidden) { B.cacheA = Date.now(); if (!B.pause && B.ouvert && B.derniere && Date.now() - B.derniere < ECHANGE_MS) { B.pause = { depuis: Date.now(), posee: false, auto: true }; } return; }
    var loin = B.cacheA ? Date.now() - B.cacheA : 0; B.cacheA = 0;
    if (!B.pause || !B.pause.auto || B.pause.posee) return; /* pause voulue : elle attend en silence qu'on la retire */
    if (loin >= ABSENCE_MS) setTimeout(function () { if (B.pause && B.pause.auto) poserQuestionRetour(); }, 900);
    else B.pause = null; /* simple coup d'œil ailleurs : rien */
  });

  function panneau() {
    if (B.eteinte) return;
    var p = $('#bb-pan');
    if (!B.ouvert || B.reduit) { if (p) p.hidden = true; bouton(); return; } /* le visage s'arrête seul quand la fenêtre est cachée */
    if (!p) { p = document.createElement('section'); p.id = 'bb-pan'; p.className = 'bb-pan'; p.setAttribute('aria-label', 'Barbara, votre assistante'); p.appendChild(document.createElement('div')).className = 'bb-contenu'; document.body.appendChild(p); lier(p); }
    p.hidden = false;
    var c = $('.bb-contenu', p);
    scene(p);
    var garde = $('[data-bb-texte]', p), brouillon = garde ? garde.value : '';
    var gm = $('[data-bb-memo]', p); if (gm) B.memo = gm.value;
    var etat = B.conv ? (B.convEtat || 'ecoute') : '';
    var TXT = { ecoute: '🟢 Je vous écoute…', entend: '🎙️ Je vous entends…', ecrit: '✍️ J’écris…', parle: '🔊 Je parle…', pause: '⏸ En pause : touchez le micro pour reprendre', erreur: '⚠️ ' + (B.convMsg || 'Problème de micro') };
    var zt = $('[data-bb-todo-zone]', p), hautTodo = zt ? $('[data-bb-fil]', p).scrollTop : 0;
    c.innerHTML = '<header class="bb-tete">' + portrait('moyen' + (B.parle ? ' parle' : '')) + '<div class="bb-qui"><b>Barbara</b><small>Votre assistante</small></div>'
      + '<button type="button" class="bb-ico" data-bb-voix title="' + (B.voix ? 'Couper la voix' : 'Remettre la voix') + '" aria-label="' + (B.voix ? 'Couper la voix' : 'Remettre la voix') + '">' + (B.voix ? '🔊' : '🔇') + '</button>'
      + '<button type="button" class="bb-ico" data-bb-ec="" title="Barbara écoute un appel" aria-label="Barbara écoute un appel">🎧</button>'
      + '<button type="button" class="bb-ico" data-bb-carnet title="Ce que Barbara sait de moi" aria-label="Ce que Barbara sait de moi">📓</button>'
      + '<button type="button" class="bb-ico" data-bb-vider title="Nouvelle conversation (l’écran se vide, rien n’est perdu)" aria-label="Nouvelle conversation">✨</button>'
      + '<button type="button" class="bb-ico' + (B.hist && B.hist !== 'todo' ? ' on' : '') + '" data-bb-hist title="Historique des conversations" aria-label="Historique des conversations">🕘</button>'
      + '<button type="button" class="bb-ico bb-ico-partage" data-bb-partage-tout title="Partager le lien de Barbara" aria-label="Partager le lien de Barbara">📤</button>'
      + '<button type="button" class="bb-ico bb-off' + (B.confOff ? ' on' : '') + '" data-bb-eteindre title="Éteindre Barbara (à rallumer en bas du menu)" aria-label="Éteindre Barbara">⏻</button>'
      + '<button type="button" class="bb-ico" data-bb-reduire title="Réduire" aria-label="Réduire">▁</button>'
      + '<button type="button" class="bb-ico" data-bb-fermer title="Fermer" aria-label="Fermer">✕</button></header>'
      + (B.carnet ? '<div class="bb-carnet"><p><b>📓 Ce que Barbara sait de moi</b><br><small>Votre famille, vos proches, vos habitudes, vos préférences… Une info par ligne. Personne d’autre ne le voit. Vous pouvez aussi lui dire « Barbara, retiens que… ».</small></p><button type="button" class="bb-memo-mic' + (B.dicte ? ' on' : '') + '" data-bb-memo-mic>' + (B.dicte ? '⏹ Arrêter la dictée' : '🎤 Dicter') + '</button><textarea data-bb-memo rows="8" placeholder="Ex. : Léo est mon neveu, il fait du tennis le samedi.">' + esc(B.memo || '') + '</textarea><div class="bb-act"><button type="button" class="bb-oui" data-bb-memo-ok>Enregistrer</button><button type="button" class="bb-non" data-bb-carnet>Fermer</button></div></div>' : '')
      + '<div class="bb-visage" data-bb-visage></div>'
      + '<div class="bb-fil" data-bb-fil aria-live="polite">' + (B.hist ? histHtml() : bulles()) + '</div>'
      + '<div class="bb-puces">' + PUCES.map(function (x, i) { return '<button type="button" data-bb-puce="' + i + '">' + esc(x[0]) + '</button>'; }).join('') + '</div>'
      + '<button type="button" class="bb-stop" data-bb-stop' + (B.parle ? '' : ' hidden') + '>✋ Couper la parole' + (SR && !IOS ? ' <small>(ou dites « Barbara »)</small>' : '') + '</button>'
      + (etat ? '<p class="bb-etat e-' + etat + '">' + esc(TXT[etat] || '') + '</p>' : '')
      + (enVraiePause() ? '<div class="bb-act bb-attend bb-attend-bas"><span>⏸ Barbara se tait jusqu’à la reprise</span><button type="button" class="bb-oui" data-bb-pause-fin>▶ Reprendre</button></div>' : '')
      + '<form class="bb-saisie" data-bb-form><textarea data-bb-texte data-mic-propre="1" rows="1" placeholder="Écrivez ou parlez…" enterkeyhint="send" aria-label="Votre question pour Barbara"></textarea>'
      + '<label class="bb-pj" title="Envoyer un document à Barbara : Excel, Word, PDF, photo, capture, texte…" aria-label="Envoyer un document à Barbara">📎<input type="file" data-bb-pj accept="' + ACCEPTE + '" multiple hidden></label>'
      + (!enVraiePause() ? '<button type="button" class="bb-pause-b" data-bb-pause title="Pause : Barbara se tait jusqu’à ce que vous retiriez la pause" aria-label="Mettre Barbara en pause">⏸</button>' : '')
      + '<button type="button" class="bb-mic' + (B.conv || B.rec ? ' on' : '') + '" data-bb-mic aria-label="' + (B.conv ? 'Arrêter le micro' : 'Parler à Barbara') + '">' + (B.conv || B.rec ? '⏹' : '🎤') + '</button><button class="bb-env" aria-label="Envoyer">➤</button></form>'
      + '<div class="bb-bas"><button type="button" class="bb-retour" data-bb-retour>← Back-office</button><button type="button" class="bb-retour bb-partage" data-bb-partage-tout>📤 Partager</button></div>';
    var ta = $('[data-bb-texte]', p); ta.value = brouillon;
    var fil = $('[data-bb-fil]', p);
    hauteurVisage(p, fil);
    if (B.hist === 'todo') fil.scrollTop = hautTodo; /* la liste se lit depuis le haut */
    if (B.visage) B.visage.regler();
    voirPastille(); setTimeout(voirPastille, 400);
    bouton();
  }
  function redessiner() { panneau(); majCote(); }
  /* ---------- côte à côte sur ordinateur (Jean-Luc 2026-12-12) : quand Barbara prépare un devis, un bon de commande
     ou un bon de livraison, elle se range sur la droite et la page du back-office reste visible à gauche ; une fiche
     « … en préparation » s'y remplit au fil des réponses. Rien n'est enregistré avant le oui. ---------- */
  function coteOk() { return location.pathname !== '/barbara' && !!document.querySelector('#app .bo') && matchMedia('(min-width: 1100px)').matches; }
  function dossierHtml(d) {
    var it = d.items || [], ok = it.filter(function (x) { return x.v; }).length, man = it.filter(function (x) { return !x.v && x.aDemander; }).length;
    return '<div class="bb-d-tete"><span class="bb-d-ico">' + (d.type === 'bons' ? '📋' : d.type === 'produit' || d.type === 'devis_modif' ? '✏️' : '🧾') + '</span><div><b>' + esc(d.titre || '') + (d.client ? ' · ' + esc(d.client) : '') + (d.numero ? ' <small>' + esc(d.numero) + '</small>' : '') + '</b>'
      + (d.type === 'devis_modif' ? '<small>Changements proposés pour ce devis. Rien n’est enregistré avant votre oui.</small></div>' : d.type === 'produit' ? '<small>Les changements apparaissent en couleur dans la fiche ci-dessous. Rien n’est enregistré avant votre oui.</small></div>' : '<small>Barbara remplit cette fiche avec vous' + (man ? ' · encore ' + man + ' renseignement' + (man > 1 ? 's' : '') + ' à donner' : ' · tout est là, dites « oui » sur sa carte') + '. Rien n’est enregistré avant votre oui.</small></div>')
      + '<button type="button" class="bb-d-x" data-bb-dossier-x title="Masquer la fiche" aria-label="Masquer la fiche">✕</button></div>'
      + '<div class="bb-d-g">' + it.filter(function (x) { return x.v || x.aDemander; }).map(function (x) {
        if (x.modif) return '<div class="bb-d-i ok modif" data-bb-cle="' + esc(x.cle || '') + '"><small>' + esc(x.label) + '</small>' + (x.avant ? '<s>' + esc(x.avant) + '</s>' : '') + '<b>' + esc(x.v) + '</b></div>';
        var actif = d.prochaine && x.cle === d.prochaine;
        return '<div class="bb-d-i' + (x.v ? ' ok' : ' man') + (actif ? ' actif' : '') + (x.v && String(x.v).length > 60 ? ' large' : '') + '" data-bb-cle="' + esc(x.cle || '') + '"><small>' + esc(x.label) + '</small>' + (x.v ? '<b>' + esc(x.v).replace(/\n/g, '<br>') + '</b>' : actif ? '<i>👉 Barbara vous le demande maintenant</i>' : '<i>Barbara va vous le demander</i>') + '</div>';
      }).join('') + '</div>' + (d.type === 'devis_modif' ? '' : '<p class="bb-d-pied">' + ok + ' renseignement' + (ok > 1 ? 's' : '') + ' sur ' + it.filter(function (x) { return x.v || x.aDemander; }).length + '</p>');
  }
  function majCote() {
    var on = !!(B.ouvert && !B.reduit && !B.eteinte && coteOk()); /* sur ordinateur, Barbara est toujours à droite et la page à gauche (Jean-Luc 2026-12-12) */
    document.body.classList.toggle('bb-cote', on);
    var el = document.getElementById('bb-dossier');
    if (!on || !B.dossier) { if (el) el.remove(); return; }
    var main = document.querySelector('#app .main'); if (!main) return;
    if (!el) { el = document.createElement('section'); el.id = 'bb-dossier'; el.className = 'bb-dossier'; el.setAttribute('aria-live', 'polite'); el.addEventListener('click', function (e) { if (e.target.closest('[data-bb-dossier-x]')) { B.dossier = null; majCote(); } }); }
    var html = dossierHtml(B.dossier); if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    if (el.parentNode !== main) { var h = main.querySelector('.mtop'); if (h && h.nextSibling) main.insertBefore(el, h.nextSibling); else main.insertBefore(el, main.firstChild); }
    pageCases();
  }
  /* sur la page de gauche (Prépa de commande) : les réponses déjà données s'inscrivent dans leurs cases (en vert, pas encore
     enregistrées), et la case que Barbara demande clignote en doré, la page défile jusqu'à elle (Jean-Luc 2026-12-12 :
     « aller de case en case par rapport à ce qu'elle demandera ») */
  function pageCases() {
    var d = B.dossier; if (!d) return;
    var trouve = function (champ) { return champ ? document.querySelector('#app .main [data-f="' + champ + '"], #app .main form [name="' + champ + '"]') : null; };
    (d.items || []).forEach(function (x) {
      var f = trouve(x.champ); if (!f || !x.brut || f.value === x.brut) return;
      if (f.tagName === 'SELECT' && ![].some.call(f.options, function (o) { return o.value === x.brut; })) { var o = document.createElement('option'); o.textContent = x.brut; f.appendChild(o); }
      f.value = x.brut; f.classList.add('bb-rempli');
    });
    if (d.type === 'produit') { /* modification d'une fiche : chaque case changée en couleur, la page va à la première */
      var prem = null;
      (d.items || []).forEach(function (x) { var f = trouve(x.champ); if (!f) return; var l = f.closest('label') || f; l.classList.add('bb-modif'); prem = prem || l; });
      var vuP = 'produit|' + d.produitId; if (prem && B.vuCible !== vuP) { B.vuCible = vuP; setTimeout(function () { prem.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 200); }
      return;
    }
    var cle = d.prochaine || '', vu = d.type + '|' + (d.devisId || '') + '|' + cle;
    var x = cle ? (d.items || []).filter(function (i) { return i.cle === cle; })[0] || {} : {};
    var f = trouve(x.champ), cible = !cle ? null : f ? (f.closest('label') || f) : document.querySelector('#bb-dossier [data-bb-cle="' + cle + '"]');
    document.querySelectorAll('.bb-cible').forEach(function (e) { if (e !== cible) e.classList.remove('bb-cible'); });
    if (!cible) return;
    vu += f ? '|page' : '|fiche';
    var plie = cible.closest('.plie'); if (plie) { var t = plie.querySelector(':scope > h2'); if (t) t.click(); if (plie.classList.contains('plie')) plie.classList.remove('plie'); }
    cible.classList.add('bb-cible'); cible.dataset.bbCible = cle;
    if (B.vuCible !== vu) { B.vuCible = vu; setTimeout(function () { cible.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); }, 150); }
  }
  /* l'écran du back-office se redessine à chaque changement de page : la fiche est remise en haut */
  (function () {
    var app = document.getElementById('app'); if (!app || !window.MutationObserver) return;
    var prevu = false;
    new MutationObserver(function () {
      if (!B.dossier || !B.cote || prevu) return;
      prevu = true; requestAnimationFrame(function () { prevu = false; if (!document.getElementById('bb-dossier')) majCote(); else pageCases(); });
    }).observe(app, { childList: true, subtree: true });
    addEventListener('resize', function () { if (B.cote) majCote(); });
  })();
  /* case du bon remplie À LA MAIN sur la page de gauche (Jean-Luc 2026-12-12 : « qu'elle détecte ce qu'on a tapé à l'écran »,
     « l'horaire c'est validé, passons maintenant à la date ») : à la validation (Entrée, choix dans la liste, sortie de la case),
     la fiche passe au vert tout de suite, la case suivante clignote, et Barbara est prévenue pour confirmer et enchaîner.
     Rien n'est enregistré : c'est toujours le oui sur sa carte (ou « Enregistrer ») qui enregistre. */
  (function () {
    var EXTRA = { 'evenement.cp': 'Code postal', 'evenement.ville': 'Ville' }, attente = [], minuterie = 0;
    function item(champ) { return ((B.dossier && B.dossier.items) || []).filter(function (x) { return x.champ === champ; })[0] || null; }
    function lisible(f, v) { if (f.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/'); return v; }
    function envoyerSaisies() {
      minuterie = 0;
      if (!attente.length) return;
      if (B.attente) { minuterie = setTimeout(envoyerSaisies, 500); return; }
      var l = attente; attente = [];
      envoyer('[Tapé à l’écran] ' + l.map(function (x) { return x.label + ' : ' + x.v; }).join(' · '), { ecran: true });
    }
    function valider(f) {
      var d = B.dossier, champ = f && f.dataset && f.dataset.f;
      if (!champ || !d || d.type !== 'bons' || !B.ouvert || B.eteinte || location.hash !== '#/prepa/' + d.devisId) return;
      var x = item(champ), label = x ? x.label : EXTRA[champ]; if (!label) return;
      var v = String(f.value || '').trim(); if (!v) return;
      if (!B.saisies || B.saisies.devisId !== d.devisId) B.saisies = { devisId: d.devisId, champs: {} };
      if (B.saisies.champs[champ] === v || (x && x.brut === v && !x.aDemander)) return; /* déjà connu : rien à dire */
      B.saisies.champs[champ] = v;
      if (x) { x.v = lisible(f, v); x.brut = v; x.aDemander = false; }
      var p = (d.items || []).filter(function (i) { return i.aDemander && !i.v; })[0];
      d.prochaine = p ? p.cle : ''; d.prochaineLabel = p ? p.label : '';
      f.classList.add('bb-rempli');
      B.vuCible = ''; /* la page va à la case suivante */
      majCote();
      attente = attente.filter(function (a) { return a.champ !== champ; }).concat([{ champ: champ, label: label, v: lisible(f, v) }]);
      clearTimeout(minuterie); minuterie = setTimeout(envoyerSaisies, f.type === 'date' ? 1400 : 700);
    }
    document.addEventListener('change', function (e) { var f = e.target; if (f && f.closest && f.closest('#app .main') && f.dataset && f.dataset.f) valider(f); }, true);
    document.addEventListener('keydown', function (e) {
      var f = e.target; if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !f || !f.dataset || !f.dataset.f || !f.closest('#app .main')) return;
      if (!B.dossier || B.dossier.type !== 'bons' || !(item(f.dataset.f) || EXTRA[f.dataset.f])) return;
      if (f.tagName === 'TEXTAREA') e.preventDefault(); /* Entrée valide la case ; Maj + Entrée pour aller à la ligne */
      valider(f);
    }, true);
  })();
  /* descendre jusqu'à une partie de la page de gauche (les photos d'un produit) dès qu'elle est affichée */
  function allerA(sel) { var n = 0, t = setInterval(function () { var e = document.querySelector('#app .main ' + sel); if (e || ++n > 30) { clearInterval(t); if (e) { e = e.closest('section') || e; e.scrollIntoView({ behavior: 'smooth', block: 'start' }); e.classList.add('bb-modif'); setTimeout(function () { e.classList.remove('bb-modif'); }, 4000); } } }, 150); }
  /* revoir la page du back-office après un enregistrement, même si on y est déjà */
  function eu(c) { return c == null ? '—' : (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; }
  function rafraichir(hash) { if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; }
  /* grand visage animé de Barbara en fond de sa fenêtre (Jean-Luc, 2026-12-12 : « qu'on ait l'impression qu'elle nous parle »,
     « sa photo doit prendre toute la page ») : public/admin/barbara-visage.js. Sa photo d'origine est animée (bouche, yeux, tête) ;
     une autre photo choisie dans Mon entreprise › Barbara est montrée en grand, sans animation. */
  var SCENE = '/admin/barbara/scene.webp';
  function scene(p) {
    if (!window.MGVisage) return;
    var perso = B.photo && B.photo !== DEFAUT, src = perso ? B.photo : SCENE;
    if (B.visage && B.visageSrc === src) return;
    if (B.visage) B.visage.detruire();
    B.visageSrc = src;
    B.visage = window.MGVisage.monter(p, { src: src, reperes: perso ? null : window.MGVisage.REPERES });
    p.classList.add('bb-avec-scene');
    if (window.MGAvatar && !enVraiePause()) window.MGAvatar.prechauffer($('.bb-scene', p)); /* en pause : pas de vidéo (minutes payantes) */
  }
  /* où en est Barbara, toujours visible en bas de sa photo (Jean-Luc, 2026-12-12 : « je ne sais pas si elle sait que je parle,
     ni si elle prépare la réponse ») : à vous de parler / je vous entends / j'écris / elle prépare sa réponse / elle parle */
  function pastille() {
    var e = '', t = '';
    if (B.attente) { e = 'prepare'; t = '<span class="bb-pts"><i></i><i></i><i></i></span> Je réfléchis'; }
    else if (B.parle) { e = 'parle'; t = '🔊 Je parle'; }
    else if (B.pause) { e = 'pause'; t = B.pause.posee ? '⏸ Je vous attends' : '⏸ En pause'; }
    else if (B.conv) {
      var c = B.convEtat || 'ecoute';
      e = c; t = { ecoute: '🟢 J’écoute', entend: '🎙️ Je vous entends', ecrit: '✍️ J’écris', parle: '🔊 Je parle', pause: '⏸ En pause', erreur: '⚠️ Micro' }[c] || '🟢 J’écoute';
    } else if (B.rec) { e = 'ecoute'; t = '🟢 J’écoute'; }
    return t ? '<span class="bb-pastille e-' + e + '" role="status">' + t + '</span>' : '';
  }
  function majPastille() { var l = document.querySelectorAll('[data-bb-pastille]'), h = pastille(); for (var i = 0; i < l.length; i++) l[i].innerHTML = h; voirPastille(); }
  /* la bulle à côté de « Partager » quand on la voit ; sinon (longue réponse, défilement) la même bulle reste collée en bas à droite */
  function voirPastille() {
    var fil = $('[data-bb-fil]'); if (!fil) return;
    var en = fil.querySelector('.bb-pastille-l'), bas = fil.querySelector('.bb-pastille-seule'); if (!bas) return;
    var vue = false;
    if (en) { var r = en.getBoundingClientRect(), f = fil.getBoundingClientRect(); vue = r.bottom <= f.bottom + 1 && r.top >= f.top; }
    bas.classList.toggle('cache', vue);
  }
  /* place du visage (Jean-Luc, 2026-12-12 : « je ne vois plus les écritures sous la photo ») :
     grand à l'accueil ; plus petit dès qu'il y a une conversation ; encore plus petit si la dernière réponse est longue
     (on voit alors son début) ou quand on fait défiler la conversation (jusqu'au prochain message). */
  function hauteurVisage(p, fil) {
    var n = B.msgs.filter(function (m) { return !m.cache; }).length;
    if (n !== B.nbVus) { B.nbVus = n; p.classList.remove('lit'); }
    p.classList.toggle('conv', !!(n || B.attente || B.hist || B.carnet));
    p.classList.remove('long');
    var els = fil.querySelectorAll('.bb-m.elle'), der = els[els.length - 1];
    if (der && !B.hist && der.offsetHeight > fil.clientHeight - 16) p.classList.add('long');
    fil.scrollTop = fil.scrollHeight;
    if (der && !B.hist && p.classList.contains('long')) {
      var d = der.getBoundingClientRect().top - fil.getBoundingClientRect().top;
      if (d < 0 || der.offsetHeight > fil.clientHeight) fil.scrollTop += d - 6; /* début de la réponse en haut */
    }
  }
  function defile(p) { if (!p.classList.contains('lit') && p.classList.contains('conv')) { p.classList.add('lit'); if (B.visage) B.visage.regler(); } }
  /* téléphone : quand le clavier sort, le visage se fait plus petit pour laisser la place d'écrire */
  function tape(p, on) { p.classList.toggle('tape', on); if (B.visage) { B.visage.regler(); setTimeout(function () { if (B.visage) B.visage.regler(); }, 350); } }

  /* ---------- ouverture ---------- */
  function ouvrir() {
    B.ouvert = true; B.reduit = false; document.querySelector('.bb-bonjour') && document.querySelector('.bb-bonjour').remove();
    if (B.lu !== aujourdhui()) { B.lu = aujourdhui(); sauver(); }
    try { window.MGVoix && window.MGVoix.debloquer(); } catch (e) { /* iPhone : le son doit partir d'un appui */ }
    redessiner();
    var sc = $('#bb-pan .bb-scene'); if (sc && window.MGAvatar && !enVraiePause()) window.MGAvatar.prechauffer(sc);
    var ta = $('[data-bb-texte]'); if (ta && !matchMedia('(max-width: 640px)').matches) ta.focus();
  }
  function fermer() { if (B.hist === 'todo') B.hist = null; B.cote = false; B.dossier = null; B.ouvert = false; arreterMicro(); taire(); try { window.MGAvatar && window.MGAvatar.arreter(); } catch (e) { /* */ } redessiner(); }

  /* ---------- voix ---------- */
  var anim = null;
  function aLOral(t) { return String(t || '').replace(/^\s*-\s+/gm, '').replace(/€/g, ' euros').replace(/\bTTC\b/g, 'T T C').replace(/\bHT\b/g, 'hors taxes'); }
  function parler(t, puis, voulu) {
    if (enVraiePause() && !voulu) { if (t) B.pause.retenu = t; return; } /* en pause : rien n'est dit, c'est gardé pour la reprise */
    if (!B.voix || !t || !window.MGVoix) { if (puis) puis(); return; }
    B.parle = true; B.dit = t; B.guetDebut = Date.now(); B.guetErr = 0; marquerParle(true); guetter();
    var tour = (B.tourVoix = (B.tourVoix || 0) + 1);
    var E = window.MGVoix.etat || {};
    var fini = function () { if (E.enCours && B.avatarParle) { E.enCours = false; E.finA = Date.now(); } B.avatarParle = false; if (tour !== B.tourVoix) return; B.parle = false; marquerParle(false); finGuet(); if (puis) puis(); };
    /* voix de Barbara : ElevenLabs si branchée, sinon Google, sinon le téléphone (public/js/voix.js) */
    /* une seule voix par réponse (Jean-Luc, 2026-12-12) : si ElevenLabs ou la vidéo lâche, un petit mot dit pourquoi */
    var repli = function (raison) { if (tour === B.tourVoix) noteVoix(raison); };
    var classique = function (reste, raison) {
      B.avatarParle = false; if (tour !== B.tourVoix) return;
      if (raison) repli(raison);
      window.MGVoix.parler(reste || aLOral(t), fini, { url: API + '/barbara/voix', repli: repli });
    };
    /* avatar réaliste (Simli) : la voix part dans sa vidéo, lèvres synchronisées ; sinon, comme avant */
    if (window.MGAvatar && window.MGAvatar.pret()) {
      try { if (window.MGEcoute) window.MGEcoute.couper(); } catch (e) { /* l'écoute ne doit pas entendre Barbara */ }
      B.avatarParle = true; E.enCours = true;
      window.MGAvatar.parler(aLOral(t), fini, classique);
    } else classique();
  }
  /* couper la parole à Barbara (Jean-Luc, 2026-12-11) : bouton « ✋ », toucher son portrait, ou dire « Barbara » (ordinateur).
     Elle s'arrête, dit « Oui, je vous écoute » et le micro s'ouvre. */
  function interrompre(parVoix) {
    if (!B.parle) return;
    B.tourVoix = (B.tourVoix || 0) + 1;
    taire(); finGuet();
    var ecoute = function () { if (B.conv) { if (window.MGEcoute && window.MGEcoute.enPause) window.MGEcoute.reprendre(); return; } if (!B.rec) micro(); };
    if (parVoix) parler('Oui, je vous écoute.', ecoute); else ecoute();
  }
  /* sur ordinateur (pas l'iPhone : Safari ne sait pas écouter et parler en même temps), on guette « Barbara » ou « stop »
     pendant qu'elle parle ; ses propres mots sont ignorés grâce à l'annulation d'écho du navigateur et au mot choisi */
  var MOT_STOP = /\b(barbara|stop|stoppe|arr[eê]te[sz]?|attends?|tais[- ]toi|silence)\b/i;
  /* le micro entend aussi les haut-parleurs : un mot que Barbara est justement en train de dire (« attend », « arrête »,
     « stop »…) ne compte pas, sinon elle se coupait toute seule en pleine phrase (Jean-Luc, 2026-12-12) */
  function sansAccent(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function motStop(entendu) {
    var g = new RegExp(MOT_STOP.source, 'gi'), m, dit = sansAccent(B.dit);
    while ((m = g.exec(entendu))) { var mot = sansAccent(m[1]).replace(/[sz]$/, ''); if (!new RegExp('\\b' + mot.replace(/[- ]/g, '[- ]?'), 'i').test(dit)) return true; }
    return false;
  }
  function guetter() {
    if (!SR || IOS || B.guet || B.rec) return;
    try {
      var r = new SR(); r.lang = 'fr-FR'; r.interimResults = true; r.continuous = true; B.guet = r;
      r.onresult = function (e) { for (var i = e.resultIndex; i < e.results.length; i++) if (motStop(e.results[i][0].transcript)) { interrompre(true); return; } };
      /* 2026-12-13 (Jean-Luc : « la dictée s'arrête, à chaque fois réessayer ») : ce guet tenait le micro en boucle ; on ne le
         relance que 90 s au plus après le début de la voix et 3 erreurs de suite l'arrêtent, pour laisser le micro à la dictée */
      r.onend = function () { if (B.guet === r) { B.guet = null; if (B.parle && Date.now() - (B.guetDebut || 0) < 90000 && (B.guetErr || 0) < 3) setTimeout(guetter, 200); } };
      r.onerror = function (ev) { B.guetErr = (B.guetErr || 0) + 1; if (ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')) B.pasDeGuet = true; };
      r.onstart = function () { B.guetErr = 0; };
      if (B.pasDeGuet) { B.guet = null; return; }
      r.start();
    } catch (e) { B.guet = null; }
  }
  function finGuet() { var r = B.guet; B.guet = null; if (r) { try { r.abort(); } catch (e) { /* */ } } }
  function taire() { try { window.MGVoix && window.MGVoix.stop(); } catch (e) { /* */ } try { window.MGAvatar && window.MGAvatar.stop(); } catch (e) { /* */ } B.parle = false; marquerParle(false); finGuet(); }
  /* petit mot sous la fenêtre de Barbara quand sa voix change pour une réponse (la raison datée reste dans Mon espace) */
  function noteVoix(raison) {
    /* 2026-12-13 (Jean-Luc : l'équipe ne doit pas croire que « ça ne marche pas ») : le changement de voix est silencieux ;
       la raison est gardée pour le propriétaire dans Mon espace › Santé de Barbara */
    try { console.info('[barbara] voix de secours :', raison || ''); } catch (e) { /* */ }
    if (!window.MG_BARBARA_NOTE_VOIX) return;
    var p = $('#bb-pan'); if (!p) return;
    var el = $('.bb-voixnote', p);
    if (!el) { el = document.createElement('div'); el.className = 'bb-voixnote'; el.setAttribute('role', 'status'); p.appendChild(el); }
    el.textContent = '🔈 Voix de secours pour cette réponse' + (raison ? ' : ' + raison : '.') + ' Touchez « 🔊 Réécouter » pour réessayer avec sa voix.';
    el.hidden = false; clearTimeout(noteVoix.h); noteVoix.h = setTimeout(function () { el.hidden = true; }, 12000);
    el.onclick = function () { el.hidden = true; };
  }
  /* portrait « qui parle » : halo qui bat comme une voix + léger mouvement */
  function marquerParle(on) {
    var els = document.querySelectorAll('.bb-portrait.moyen, .bb-bouton .bb-portrait');
    for (var i = 0; i < els.length; i++) els[i].classList.toggle('parle', on);
    var st = document.querySelector('[data-bb-stop]'); if (st) st.hidden = !on;
    majPastille();
    clearInterval(anim);
    if (on) anim = setInterval(function () { var v = (0.35 + Math.random() * 0.65).toFixed(2); for (var j = 0; j < els.length; j++) els[j].style.setProperty('--bb-niv', v); }, 120);
  }

  /* ---------- micro ---------- */
  function micro() {
    try { window.MGVoix && window.MGVoix.debloquer(); } catch (e) { /* */ }
    if (enVraiePause()) { if (B.conv) return retirerPause(); finPause(); }
    if (B.parle) { interrompre(false); if (B.conv || B.rec) return; }
    if (B.conv) { if (window.MGEcoute && window.MGEcoute.enPause) { window.MGEcoute.reprendre(); return; } arreterMicro(); redessiner(); return; }
    if (B.rec) { try { B.rec.stop(); } catch (e) { /* */ } return; }
    taire();
    var go = function (mainsLibres) {
      if (mainsLibres) {
        B.conv = true; B.convEtat = 'ecoute'; redessiner();
        window.MGEcoute.demarrer({ texte: function (t) { if (!enVraiePause()) entendu(t); }, etat: function (e, m) { B.convEtat = e; B.convMsg = m; if (e === 'arret') B.conv = false; var el = $('.bb-etat'); if (el || e === 'arret') redessiner(); else majPastille(); } }).then(function (ok) { if (!ok) { B.conv = false; redessiner(); } });
        return;
      }
      if (SR) {
        var r = new SR(); r.lang = 'fr-FR'; r.interimResults = true; r.continuous = false; B.rec = r;
        var ta = $('[data-bb-texte]'), fin = '';
        r.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; fin = t; if (ta) ta.value = t; };
        var raté = false;
        r.onend = function () { if (B.rec !== r) return; B.rec = null; redessiner(); if (raté && !fin.trim() && !go.relance) { go.relance = true; setTimeout(function () { go(false); }, 400); return; } go.relance = false; if (fin.trim()) { var x = $('[data-bb-texte]'); if (x) x.value = ''; entendu(fin.trim()); } };
        /* micro occupé ou coupure passagère : une relance automatique, sans message */
        r.onerror = function (ev) { var er = ev && ev.error; raté = er === 'aborted' || er === 'audio-capture' || er === 'network'; };
        finGuet();
        try { r.start(); } catch (e) { B.rec = null; }
        redessiner(); return;
      }
      /* iPhone sans écoute Google : la case de saisie + le micro du clavier */
      var t2 = $('[data-bb-texte]'); if (t2) { t2.focus(); t2.placeholder = 'Touchez le micro 🎤 du clavier et parlez'; }
    };
    if (window.MGEcoute && window.MGEcoute.dispo) window.MGEcoute.dispo().then(go).catch(function () { go(false); }); else go(false);
  }
  /* carnet « Ce que Barbara sait de moi » : dictée, chaque phrase s'ajoute au texte (iPhone : écoute Google, sinon micro du clavier) */
  function ajouterCarnet(t) {
    var ta = $('[data-bb-memo]'); t = String(t || '').trim(); if (!ta || !t) return;
    t = t.charAt(0).toUpperCase() + t.slice(1); if (!/[.!?]$/.test(t)) t += '.';
    ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + t; B.memo = ta.value; ta.scrollTop = ta.scrollHeight;
  }
  function etatDictee(b) { b = b || $('[data-bb-memo-mic]'); if (b) { b.classList.toggle('on', !!B.dicte); b.textContent = B.dicte ? '⏹ Arrêter la dictée' : '🎤 Dicter'; } }
  function finDictee() {
    if (!B.dicte) return;
    if (B.dicte === 'google') { try { window.MGEcoute.arreter(); } catch (e) { /* */ } }
    else if (B.dicte && B.dicte.stop) { try { B.dicte.stop(); } catch (e) { /* */ } }
    B.dicte = null; etatDictee();
  }
  function dicterCarnet(btn) {
    if (B.dicte) return finDictee();
    arreterMicro(); taire();
    var go = function (google) {
      if (google) {
        B.dicte = 'google'; etatDictee(btn);
        window.MGEcoute.demarrer({ texte: function (t) { var c = window.MGEcoute.commande ? window.MGEcoute.commande(t) : {}; if (c.cmd === 'arret') return finDictee(); ajouterCarnet(t); }, etat: function (e) { if (e === 'arret' || e === 'erreur') { B.dicte = null; etatDictee(); } } }).then(function (ok) { if (!ok) { B.dicte = null; etatDictee(); } });
        return;
      }
      if (SR) {
        var r = new SR(); r.lang = 'fr-FR'; r.interimResults = false; r.continuous = !/iPhone|iPad|iPod/.test(navigator.userAgent);
        r.onresult = function (e) { for (var i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) ajouterCarnet(e.results[i][0].transcript); };
        r.onend = function () { B.dicte = null; etatDictee(); };
        r.onerror = function () { B.dicte = null; etatDictee(); };
        B.dicte = r; etatDictee(btn);
        try { r.start(); } catch (e) { B.dicte = null; etatDictee(); }
        return;
      }
      var ta = $('[data-bb-memo]'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); ta.placeholder = 'Touchez le micro 🎤 du clavier et parlez'; }
    };
    if (window.MGEcoute && window.MGEcoute.dispo) window.MGEcoute.dispo().then(go).catch(function () { go(false); }); else go(false);
  }
  function arreterMicro() { if (B.conv) { B.conv = false; try { window.MGEcoute.arreter(); } catch (e) { /* */ } } if (B.rec) { try { B.rec.abort(); } catch (e) { /* */ } B.rec = null; } }
  /* phrase entendue : « oui » / « non » répondent à la dernière carte en attente, sinon c'est une question */
  function entendu(t) {
    if (!t) return;
    var n = norm(t), mots = n.split(' ').length;
    if (window.MGEcoute && window.MGEcoute.commande) { var c = window.MGEcoute.commande(t); if (c.cmd === 'arret') { finMorceaux(); sauver(); arreterMicro(); redessiner(); parler('À votre service.'); return; } if (c.cmd) t = c.reste || t; n = norm(t); }
    B.derniere = Date.now();
    if (phraseEnPause(t)) return; /* pause demandée, ou réponse pendant la pause (Jean-Luc 2026-12-15) */
    /* un morceau attend « la suite » : oui / répète / stop (avant les cartes) */
    if (morceauEnCours() >= 0) { var rm = reponseMorceau(t); if (rm === 'suite') return morceauSuite(t); if (rm === 'repete') return morceauRepete(t); if (rm === 'stop') return morceauStop(t); }
    var att = questionOuverte() ? null : enAttente(); /* « oui » à sa dernière question oui/non : c'est la réponse à CETTE question, pas à une vieille carte */
    if (att && mots <= 6) {
      if (/^(oui|ok|okay|vas y|va y|envoie|envoie le|envoie la|d'accord|d accord|c'est bon|c est bon|parfait|valide|go|programme|note le|oui merci|oui vas y|oui envoie)\b/.test(n)) { confirmer(att.mi, att.pi); return; }
      if (/^(non|annule|laisse tomber|pas maintenant|non merci)\b/.test(n)) { refuser(att.mi, att.pi); return; }
    }
    /* une liste collée (Todoist…) : plusieurs lignes ou un long texte → découpée en tâches, à cocher avant d'ajouter */
    var lignes = String(t).split(/\n/).filter(function (x) { return x.trim(); }).length;
    if (lignes >= 4 || (t.length > 400 && /todoist|tâche|tache|à faire|a faire/i.test(t))) return importer(t, []);
    envoyer(t);
  }
  function importer(texte, images) {
    if (B.attente) return;
    taire();
    B.msgs.push({ role: 'user', texte: images.length ? '📎 ' + images.length + ' capture' + (images.length > 1 ? 's' : '') + ' de ma liste' + (texte ? '\n' + texte : '') : texte.length > 600 ? texte.slice(0, 600) + '…' : texte });
    B.attente = true; sauver(); redessiner();
    api(API + '/taches/import', { method: 'POST', body: { texte: texte, images: images } }).then(function (r) {
      B.attente = false;
      var n = (r.taches || []).length;
      var m = n ? { role: 'assistant', texte: 'J’ai trouvé ' + n + ' tâche' + (n > 1 ? 's' : '') + ' dans votre liste. Décochez celles que vous ne voulez pas, puis dites oui.', props: [{ type: 'import_taches', id: 'p' + Math.random().toString(36).slice(2, 9), taches: r.taches }] }
        : { role: 'assistant', texte: 'Je n’ai trouvé aucune tâche dans ce que vous avez collé.' };
      B.msgs.push(m); sauver(); redessiner(); parler(m.texte);
    }).catch(function (e) { B.attente = false; B.msgs.push({ role: 'assistant', texte: e.message || 'Je n’ai pas pu lire la liste.', erreur: true }); sauver(); redessiner(); });
  }
  /* 📎 document envoyé à Barbara (Jean-Luc, 2026-12-12 : « qu'elle puisse lire les tableaux Excel et tous les contenus des documents ») :
     Excel, CSV, Word, PowerPoint, PDF, photos, captures, texte. Lu par le serveur (server/documents.js) puis joint à la question ;
     Barbara le garde pour toute la conversation (les 3 derniers documents). La question tapée dans la case part avec le document. */
  function joindre(fichiers) {
    var liste = [].slice.call(fichiers || []).slice(0, 5); if (!liste.length || B.attente) return;
    var ta = document.querySelector('[data-bb-texte]'), question = ta ? ta.value.trim() : ''; if (ta) ta.value = '';
    taire();
    var lireB64 = function (f) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(String(r.result || '').split(',')[1] || ''); }; r.onerror = function () { ko(new Error('Le fichier « ' + f.name + ' » n’a pas pu être ouvert sur cet appareil.')); }; r.readAsDataURL(f); }); };
    /* photo : réduite et mise en JPEG ici (les photos HEIC de l'iPhone sont converties par Safari) */
    var lireImage = function (f) { return new Promise(function (ok) { var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { var k = Math.min(1, 2000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]); }; im.onerror = function () { URL.revokeObjectURL(u); ok(null); }; im.src = u; }); };
    var docs = [], erreurs = [];
    B.attente = true; B.lecture = 'Je lis ' + (liste.length > 1 ? 'vos ' + liste.length + ' documents' : '« ' + liste[0].name + ' »') + '…'; redessiner();
    var suite = liste.reduce(function (p, f) {
      return p.then(function () {
        if (f.size > 15 * 1048576) throw new Error('« ' + f.name + ' » est trop lourd (' + Math.round(f.size / 1048576) + ' Mo) : 15 Mo au maximum.');
        var image = /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name);
        return (image ? lireImage(f).then(function (d) { return d ? { data: d, type: 'image/jpeg' } : lireB64(f).then(function (x) { return { data: x, type: f.type }; }); }) : lireB64(f).then(function (x) { return { data: x, type: f.type }; }))
          .then(function (x) { return api(API + '/barbara/document', { method: 'POST', body: { nom: f.name, type: x.type, data: x.data } }); })
          .then(function (r) { docs.push({ id: r.id, nom: r.nom, genre: r.genre, apercu: r.apercu }); });
      }).catch(function (e) { erreurs.push(e.message || ('Je n’ai pas pu lire « ' + f.name + ' ».')); });
    }, Promise.resolve());
    suite.then(function () {
      B.attente = false; B.lecture = '';
      if (erreurs.length) { B.msgs.push({ role: 'assistant', texte: erreurs.join('\n'), erreur: true }); sauver(); redessiner(); parler(erreurs[0]); }
      if (!docs.length) { if (question && ta) ta.value = question; return; }
      envoyer(question || (docs.length > 1 ? 'Lis ces documents et dis-moi ce qu’ils contiennent.' : 'Lis ce document et dis-moi ce qu’il contient.'), { docs: docs });
    });
  }
  var ACCEPTE = '.xlsx,.xlsm,.xls,.csv,.tsv,.ods,.docx,.doc,.odt,.pptx,.pdf,.txt,.md,.json,.html,.htm,.xml,.ics,.vcf,.rtf,.pages,.numbers,text/*,image/*,application/pdf';
  function docsHtml(docs) {
    if (!docs || !docs.length) return '';
    var ic = { excel: '📊', word: '📄', pdf: '📕', image: '🖼', powerpoint: '📽', texte: '📝' };
    return '<div class="bb-docs">' + docs.map(function (d) { return '<span class="bb-doc">' + (ic[d.genre] || '📎') + ' <b>' + esc(d.nom) + '</b>' + (d.apercu && d.genre !== 'image' ? ' <small>' + esc(d.apercu) + '</small>' : '') + '</span>'; }).join('') + '</div>';
  }
  /* documents de la conversation en cours (les 3 derniers), renvoyés à chaque question pour que Barbara s'en serve */
  function docsConversation() {
    var ids = []; B.msgs.forEach(function (m) { (m.docs || []).forEach(function (d) { if (d.id && ids.indexOf(d.id) < 0) ids.push(d.id); }); });
    return ids.slice(-3);
  }
  function enAttente() {
    for (var mi = B.msgs.length - 1; mi >= 0; mi--) { var ps = B.msgs[mi].props || []; for (var pi = ps.length - 1; pi >= 0; pi--) if (!ps[pi].etat) return { mi: mi, pi: pi }; }
    return null;
  }

  /* ---------- question → réponse ---------- */
  /* réponse au fil de l'eau (2026-12-13, Jean-Luc : « beaucoup trop de latence ») : le serveur envoie une ligne JSON par événement ;
     pendant qu'elle cherche, la bulle dit ce qu'elle consulte, puis son texte s'écrit mot à mot. La voix part à la fin (réponse vérifiée). */
  var LECTURES = { point_du_jour: 'Je regarde votre journée…', chercher_client: 'Je cherche le client…', composition: 'Je vérifie la composition et les allergènes…', dossier_client: 'J’ouvre le dossier du client…', agenda: 'Je regarde l’agenda…', planning: 'Je regarde le planning des prestations…', demandes: 'Je regarde les demandes…', devis: 'Je regarde les devis…', factures: 'Je regarde les factures…', statistiques: 'Je fais les comptes…', etat_site: 'Je vérifie le site…', mes_taches: 'Je regarde vos tâches…', taches_confiees: 'Je regarde les tâches confiées…', stock: 'Je regarde le stock…', appels_ecoutes: 'Je relis les appels…', liste_produits: 'Je cherche dans le catalogue…', produit: 'Je regarde la fiche produit…', proposer_nouveau_produit: 'Je prépare la fiche du produit…', chercher_photos: 'Je cherche de belles photos…', proposer_photos_produit: 'Je prépare les photos…', liste_lieux: 'Je regarde les lieux…', plateaux_gestion: 'Je regarde les plateaux…', lieu: 'Je regarde le lieu…', mes_emails: 'Je regarde vos e-mails…', lire_email: 'Je lis l’e-mail…', bilan_equipe_emails: 'Je regarde les e-mails de l’équipe…', retenir: 'Je le note dans mon carnet…' };
  function bulleFlux() {
    var p = document.querySelector('#bb-pan .bb-m.elle.pense p') || document.querySelector('.bb-m.elle.pense p'); if (!p) return;
    var t = String(B.fluxTexte || '').split('[[suite]]')[0].replace(/\[\[\s*oui\s*\/?\s*non\s*\]\]|\[\[[a-z\/ ]*$/gi, '').replace(/\*\*/g, '').trim();
    p.innerHTML = t ? esc(t).replace(/\n/g, '<br>') + ' <span class="bb-pts"><i></i><i></i><i></i></span>' : '<span class="bb-pts"><i></i><i></i><i></i></span> ' + esc(B.lecture || 'Je réfléchis…');
    var c = p.closest('.bb-conv, .bb-fil') || p.parentNode.parentNode; if (c && c.scrollHeight - c.scrollTop - c.clientHeight < 160) c.scrollTop = c.scrollHeight;
  }
  /* premier morceau d'une longue réponse (« [[suite]] ») : il est complet avant la fin, la voix peut partir tout de suite (2026-12-13) */
  var QUESTION_SUITE = 'C’est clair ? Je répète, ou je passe à la suite ?';
  function premierMorceau(t) {
    var i = String(t || '').search(/\[\[\s*suite\s*\]\]/i); if (i < 0) return '';
    var x = t.slice(0, i).replace(/\[\[\s*oui\s*\/?\s*non\s*\]\]/gi, '').replace(/\n*[^\n]*\b(c.est clair|je (vous )?(le )?r[ée]p[èe]te|(je )?passe (à|a) la suite|on continue)\b[^\n]*\?\s*$/i, '')
      .replace(/\*\*|__|`/g, '').replace(/^#{1,6}\s*/gm, '').replace(/^\s*[*•]\s+/gm, '- ').replace(/https?:\/\/\S+/g, '').replace(/\n{3,}/g, '\n\n').trim();
    return x ? x + '\n\n' + QUESTION_SUITE : '';
  }
  var memeTexte = function (a, b) { var n = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9àâçéèêëîïôûùüÿœ]+/g, ''); }; return n(a) === n(b); };
  function demander(body, surPremier) {
    if (!window.ReadableStream || !window.TextDecoder) return api(API + '/barbara', { method: 'POST', body: body });
    var h = {}; for (var k in H) h[k] = H[k]; h['x-mg-flux'] = '1';
    B.fluxTexte = ''; B.lecture = ''; var nouveau = false, attendu = 0, dit = false;
    /* réseau coupé (iPhone qui passe en 4G, tunnel…) : plus rien reçu pendant 45 s → on arrête avec un message clair (le serveur envoie un signe de vie toutes les 15 s) */
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, garde = 0;
    var veille = function () { clearTimeout(garde); if (ctl) garde = setTimeout(function () { ctl.abort(); }, 45000); };
    veille();
    return fetch(API + '/barbara', { method: 'POST', headers: h, credentials: 'same-origin', body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r.ok || !r.body || !/ndjson/.test(r.headers.get('content-type') || '')) return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status); return j; });
      var lect = r.body.getReader(), dec = new TextDecoder(), reste = '', fin = null, err = null;
      var ligne = function (l) {
        if (!l.trim()) return; var o; try { o = JSON.parse(l); } catch (e) { return; }
        if (o.fin) fin = o.fin;
        else if (o.erreur) err = o.erreur;
        else if (o.etat && o.etat.tour != null) nouveau = true; /* nouvel appel de l'IA : son texte remplacera le précédent */
        else if (o.etat && o.etat.outils) { B.lecture = LECTURES[o.etat.outils[0]] || (/^proposer_/.test(o.etat.outils[0]) ? 'Je vous prépare ça…' : 'Je vérifie…'); B.fluxTexte = ''; nouveau = false; }
        else if (o.t) { if (nouveau) { B.fluxTexte = ''; nouveau = false; } B.fluxTexte += o.t; if (surPremier && !dit) { var pm = premierMorceau(B.fluxTexte); if (pm) { dit = true; surPremier(pm); } } }
        if (o.etat && o.etat.tour != null) dit = false;
        if (!attendu) attendu = requestAnimationFrame(function () { attendu = 0; bulleFlux(); });
      };
      var lire = function () {
        return lect.read().then(function (x) {
          veille();
          if (x.value) { reste += dec.decode(x.value, { stream: true }); var ls = reste.split('\n'); reste = ls.pop(); ls.forEach(ligne); }
          if (!x.done) return lire();
          if (reste) ligne(reste);
          clearTimeout(garde);
          B.fluxTexte = ''; B.lecture = '';
          if (err) throw new Error(err);
          if (!fin) throw new Error('La connexion a été coupée avant la fin de la réponse. Réessayez.');
          return fin;
        });
      };
      return lire();
    }).catch(function (e) { clearTimeout(garde); B.fluxTexte = ''; B.lecture = ''; if (e && e.name === 'AbortError') throw new Error('La connexion internet a coupé pendant ma réponse. Pouvez-vous me reposer la question ?'); if (e && /fetch|network|load failed/i.test(e.message || '')) throw new Error('Je n’arrive pas à joindre le serveur : vérifiez la connexion internet, puis reposez-moi la question.'); throw e; });
  }
  var sec = function (ms) { return (Math.round((ms || 0) / 100) / 10).toLocaleString('fr-FR') + ' s'; };
  function envoyer(texte, o) {
    o = o || {};
    texte = String(texte || '').trim();
    if ((!texte && !o.briefing) || B.attente) return;
    if (!(o.auto && B.hist === 'todo')) B.hist = null; /* le bonjour automatique ne ferme pas la to-do list ouverte entre-temps */
    taire();
    if (B.pause) finPause(); /* une question (puce, carte…) = la pause est finie */
    B.derniere = Date.now();
    finMorceaux(); /* une autre question : les morceaux pas encore donnés sont abandonnés */
    /* fenêtre d'historique qui avance par paquets de 8 messages (8 à 16 messages envoyés) : le début reste identique d'une question
       à l'autre, le serveur d'IA le relit en cache au lieu de le refacturer en entier (coût, 2026-12-16) */
    var tous = B.msgs.filter(function (m) { return !m.erreur; });
    var debut = tous.length <= 16 ? 0 : Math.floor((tous.length - 8) / 8) * 8;
    var historique = tous.slice(debut).map(function (m) { return { role: m.role, texte: (m.docs && m.docs.length ? '[📎 ' + m.docs.map(function (d) { return d.nom; }).join(', ') + '] ' : '') + m.texte + (m.props && m.props.length ? ' [' + m.props.map(function (p) { return p.type + ' ' + (p.etat === 'ok' ? 'fait' : p.etat === 'non' ? 'annulé' : 'en attente') + (p.type === 'produits_neufs' ? (p.etat === 'ok' ? ' : créé au catalogue' : p.etat === 'non' ? '' : ' : PAS encore créé, la personne n’a pas dit oui') + ' (' + (p.produits || []).filter(function (l) { return !l.non; }).map(function (l) { return l.fiche.titre; }).join(' ; ') + ')' : ''); }).join(', ') + ']' : '') }; });
    B.msgs.push(Object.assign({ role: 'user', texte: texte || 'Le point du matin, s’il vous plaît.', cache: !!o.auto }, o.docs && o.docs.length ? { docs: o.docs } : {}));
    B.attente = true; redessiner(); sauver();
    var tEnvoi = Date.now(), dejaDit = '';
    /* longue réponse (point du matin…) : Barbara commence à parler dès que son 1er morceau est écrit, sans attendre la suite */
    var direTot = function (t) { if (o.auto && !B.geste) return; if (dejaDit) taire(); dejaDit = t; parler(t); };
    if (!B.convId) nouvelleConv();
    demander({ message: o.reprise ? '[Retour de pause] ' + texte : texte, convId: B.convId, briefing: !!o.briefing, historique: historique, documents: docsConversation(), evoques: B.evoques, saisies: B.saisies && B.dossier && B.dossier.devisId === B.saisies.devisId ? B.saisies : null, ecran: location.pathname !== '/barbara' && document.querySelector('#app .bo') ? location.hash : '' }, direTot)
      .then(function (r) {
        B.attente = false; B.derniere = Date.now();
        B.evoques = r.evoques || B.evoques;
        var tt = r.temps || {}, tot = Date.now() - tEnvoi;
        var m = { role: 'assistant', temps: tt.total != null ? { tot: tot, ia: tt.ia, n: tt.appelsIa, outils: tt.outils, prep: tt.preparation, reseau: Math.max(0, tot - tt.total), mot: tt.premierMot || 0, eclair: !!tt.eclair, d: (tt.appels || []).map(function (x) { return x.ms; }) } : null, texte: r.texte || '…', ouvrir: r.ouvrir || null, props: (r.propositions || []).map(function (p) { return Object.assign({ etat: '' }, p); }) };
        if (r.morceaux && r.morceaux.length) { m.reste = r.morceaux.slice(); m.morceau = 1; m.total = r.morceaux.length + 1; m.ouiNonFin = !!r.ouiNonFin; }
        else if (r.ouiNon) m.ouiNon = true;
        /* carte refaite (photos ajoutées, prix corrigé…) : l'ancienne n'est plus à valider, sinon le produit serait créé deux fois */
        m.props.forEach(function (p) {
          if (p.type !== 'produits_neufs') return;
          var noms = p.produits.map(function (l) { return norm(l.fiche.titre); });
          B.msgs.forEach(function (x) { (x.props || []).forEach(function (q) { if (q.type === 'produits_neufs' && !q.etat && q.produits.every(function (l) { return !l.cree && noms.indexOf(norm(l.fiche.titre)) >= 0; })) { q.etat = 'non'; q.remplacee = true; } }); });
        });
        B.msgs.push(m); sauver();
        if (r.dossier) {
          if (!B.dossier || B.dossier.devisId !== r.dossier.devisId) B.saisies = null;
          B.dossier = r.dossier; B.cote = true;
          if (r.dossier.type === 'bons' && r.dossier.devisId && coteOk() && location.hash !== '#/prepa/' + r.dossier.devisId) location.hash = '#/prepa/' + r.dossier.devisId;
          else if (r.dossier.type === 'devis' && r.dossier.demandeId && coteOk() && location.hash.indexOf('#/demandes/' + r.dossier.demandeId) !== 0) location.hash = '#/demandes/' + r.dossier.demandeId;
        }
        if (!r.ouvrir && r.montrer && r.montrer.lien && coteOk() && location.hash !== r.montrer.lien) location.hash = r.montrer.lien;
        if (!r.ouvrir && r.montrer && r.montrer.cible === 'photos' && coteOk()) allerA('[data-galnb]'); /* ordinateur : la page de gauche montre ce dont on parle */
        if (r.ouvrir && /^#\/(devis|prepa)\/./.test(r.ouvrir.lien || '')) B.cote = true; /* un devis ou un bon ouvert : il reste à côté de Barbara */
        if (r.ouvrir && r.ouvrir.lien) { location.hash = r.ouvrir.lien; if (matchMedia('(max-width: 640px)').matches && !m.props.length) B.reduit = true; }
        /* ouverture automatique : le navigateur interdit la voix avant le premier geste → bouton « Écouter » + voix au premier toucher */
        var geste = B.geste;
        if (o.auto && !geste) {
          m.ecouter = true; sauver(); redessiner();
          /* au clic et pas dès l'appui : redessiner pendant l'appui effaçait le bouton touché, le premier appui de la journée sur une bulle était perdu (2027-01-01) */
          var go = function () {
            document.removeEventListener('click', go, true); document.removeEventListener('keydown', go, true);
            setTimeout(function () {
              if (!m.ecouter || !B.ouvert || B.attente || B.conv || B.rec || B.hist === 'todo') return; /* la personne a demandé autre chose : « Écouter » reste sous le message */
              m.ecouter = false; sauver(); redessiner(); parler(m.texte);
            }, 60);
          };
          document.addEventListener('click', go, true); document.addEventListener('keydown', go, true);
          return;
        }
        redessiner();
        if (dejaDit && memeTexte(dejaDit, m.texte)) return; /* déjà en train de le dire */
        if (dejaDit) taire();
        parler(m.texte);
      })
      .catch(function (e) { B.attente = false; B.msgs.push({ role: 'assistant', texte: e.message || 'Je n’ai pas pu répondre.', erreur: true }); sauver(); redessiner(); parler(e.message); });
  }

  /* ---------- confirmation d'une proposition ---------- */
  function lireCarte(p, k) {
    var box = document.querySelector('[data-bb-prop="' + k + '"]'); if (!box) return;
    box.querySelectorAll('[data-bbf]').forEach(function (el) { p[el.dataset.bbf] = el.type === 'checkbox' ? el.checked : el.value; });
    box.querySelectorAll('[data-bbc]').forEach(function (el) { p.champs[el.dataset.bbc] = el.value.trim(); });
    box.querySelectorAll('[data-bbnpc]').forEach(function (el) { p.produits[+el.dataset.bbnpc].non = !el.checked; });
    box.querySelectorAll('[data-bbph]').forEach(function (el) { var a = el.dataset.bbph.split('-'), x = photosDe(p, +a[2])[+a[3]]; if (x) x.non = !el.checked; });
    box.querySelectorAll('[data-bbnp]').forEach(function (el) {
      var l = p.produits[+el.dataset.bbnp], v = el.value.trim(), n = parseFloat(v.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.')), c = n > 0 ? Math.round(n * 100) : null;
      if (l.cree) return;
      if (el.dataset.c === 'titre') { if (v) l.fiche.titre = v; }
      else if (el.dataset.c === 'prix') { l.fiche.prixCents = c; if (c == null) l.fiche.statut = 'masque'; }
      else { l.achatHtCents = c; l.fiche.coutCents = c == null ? null : Math.round(c * (1 + l.fiche.tva / 100)); } /* prix d'achat saisi HT, gardé TTC comme dans la fiche */
    });
    box.querySelectorAll('[data-bbt]').forEach(function (el) { p.taches[+el.dataset.bbt].non = !el.checked; });
    box.querySelectorAll('[data-bbl]').forEach(function (el) { p.lieux[+el.dataset.bbl].non = !el.checked; });
    box.querySelectorAll('[data-bbpl]').forEach(function (el) { p.plateaux[+el.dataset.bbpl].non = !el.checked; });
    box.querySelectorAll('[data-bbpn]').forEach(function (el) { p.lignes[+el.dataset.bbpn].non = !el.checked; });
  }
  /* une fiche après l'autre ; en cas de coupure, un deuxième « oui » reprend sans recréer celles déjà faites */
  function creerProduits(p) {
    var L = (p.produits || []).filter(function (l) { return !l.non; });
    if (!L.length) return Promise.reject(new Error('Aucun produit coché.'));
    return L.reduce(function (suite, l) {
      return suite.then(function () {
        if (l.cree) return;
        return copierPhotos(l.photos, l.fiche.titre).then(function (photos) {
          if (!photos.length) l.fiche.statut = 'masque'; /* jamais en ligne sans photo */
          var corps = Object.assign({}, l.fiche, { photos: photos });
          return api(API + '/produits', { method: 'POST', body: corps });
        }).then(function (r) { l.cree = r.id; sauver(); });
      });
    }, Promise.resolve()).then(function () {
      if (B.dossier && B.dossier.type === 'produit_neuf') B.dossier = null;
      dispatchEvent(new CustomEvent('mg-produits')); /* le back-office relit le catalogue (admin.js) */
      L.forEach(function (l) { B.evoques = (B.evoques || []).concat([{ type: 'produit', id: l.cree, nom: l.fiche.titre }]); });
      if (location.pathname !== '/barbara') rafraichir(L.length === 1 ? '#/catalogue/' + L[0].cree : '#/catalogue?r=' + L[0].fiche.rubrique);
      var caches = L.filter(function (l) { return l.fiche.statut === 'masque'; }).length;
      return (L.length === 1 ? '« ' + L[0].fiche.titre + ' » est ajouté au catalogue' : L.length + ' produits ajoutés au catalogue') + (caches === L.length ? (L.length === 1 ? '. Il est masqué : les clients ne le voient pas encore sur le site' : '. Ils sont masqués : les clients ne les voient pas encore sur le site') : '') + '.';
    });
  }
  function confirmer(mi, pi) {
    var p = B.msgs[mi] && B.msgs[mi].props[pi]; if (!p || p.etat) return;
    lireCarte(p, mi + '-' + pi);
    p.etat = 'envoi'; p.erreur = ''; redessiner();
    var q;
    if (p.type === 'email' || p.type === 'sms') q = api(API + '/barbara/envoyer', { method: 'POST', body: { canal: p.type, clientId: p.clientId, sujet: p.sujet, texte: p.texte, devisId: p.devisId || '' } }).then(function (r) { return (p.type === 'sms' ? 'SMS envoyé' : 'E-mail envoyé') + (r.test ? ' (mode essai : Brevo non branché)' : '') + '.'; });
    else if (p.type === 'gmail_reponse') q = api(API + '/gmail/messages/' + encodeURIComponent(p.emailId) + '/repondre', { method: 'POST', body: { texte: p.texte, sujet: p.sujet } }).then(function (r) { return 'Réponse envoyée à ' + r.a + ' depuis votre boîte Gmail.'; });
    else if (p.type === 'gmail_demande') q = api(API + '/gmail/messages/' + encodeURIComponent(p.emailId) + '/demande', { method: 'POST', body: {} }).then(function (r) { if (r.demandeId) location.hash = '#/demandes/' + r.demandeId; return r.deja ? 'L’opportunité existait déjà, je vous l’ouvre.' : 'Opportunité créée à votre nom' + (r.numero ? ', avec le devis ' + r.numero + ' en brouillon' : '') + (r.raisons && r.raisons.length ? ' (à compléter : ' + r.raisons.join(' ; ') + ')' : '') + '.'; });
    else if (p.type === 'appel') { telephoner(p.tel); q = Promise.resolve('Appel lancé vers ' + p.client + '.'); }
    else if (p.type === 'sortie_stock' && !String(p.pour || '').trim() && !p.devisNumero) q = Promise.reject(new Error('Dites d’abord pour qui (ou pour quoi) le produit sort.'));
    else if (p.type === 'sortie_stock') q = api(API + '/stocks/bons', { method: 'POST', body: { type: p.perte ? 'perte' : 'sortie', source: 'barbara', destination: String(p.pour || '').trim(), client: String(p.pour || '').trim(), devisNumero: p.devisNumero || '', remarque: [p.devisNumero ? 'Devis ' + p.devisNumero : '', String(p.pour || '').trim() ? 'Pour : ' + String(p.pour).trim() : '', p.motif || '', 'demandé à Barbara'].filter(Boolean).join(' · '), lignes: [{ articleId: p.articleId, qte: +String(p.qte).replace(',', '.'), emplacement: p.de || '' }] } }).then(function (r) { return p.nom + ' : ' + p.qte + ' ' + (p.unite || '') + (p.perte ? ' retiré' : ' sorti') + (+p.qte > 1 ? 's' : '') + ' du stock' + (r.bon && r.bon.numero ? ' (bon ' + r.bon.numero + ')' : '') + '.'; });
    else if (p.type === 'ranger') q = api(API + '/stocks/articles/ranger', { method: 'POST', body: { ids: [p.articleId], vers: p.vers, de: p.de || '', qte: p.qte || 0, motif: 'Rangé par Barbara : ' + (p.de ? p.de + ' → ' : '') + p.vers } }).then(function (r) { return r.qte ? p.nom + ' : ' + r.qte + ' ' + (p.unite || '') + ' rangé' + (r.qte > 1 ? 's' : '') + ' à ' + r.vers + '.' : p.nom + ' était déjà à ' + r.vers + '.'; });
    else if (p.type === 'ecoute') { ecOuvrir(p.clientId, p.client); q = Promise.resolve('J’écoute l’appel.'); }
    else if (p.type === 'devis') q = preparerDevis(p);
    else if (p.type === 'bons') q = preparerBons(p);
    else if (p.type === 'devis_modif') q = api(API + '/devis/' + encodeURIComponent(p.devisId)).then(function (d) {
      if (d.statut === 'accepte') throw new Error('Ce devis vient d’être signé : il est verrouillé.');
      d.lignes = p.lignes; if (p.remiseCents !== (d.remiseCents || 0)) { d.remiseCents = p.remiseCents; d.remisePct = null; }
      d.evenement = Object.assign({}, d.evenement || {}, p.evenement || {}); delete d._maj;
      return api(API + '/devis/' + encodeURIComponent(p.devisId), { method: 'PUT', body: d });
    }).then(function () { if (B.dossier && B.dossier.type === 'devis_modif') B.dossier = null; rafraichir('#/devis/' + p.devisId); return 'Devis ' + p.numero + ' modifié (pas renvoyé au client).'; });
    else if (p.type === 'devis_effacer') q = api(API + '/devis/' + encodeURIComponent(p.devisId), { method: 'DELETE' }).then(function () { B.evoques = (B.evoques || []).filter(function (e) { return e.id !== p.devisId; }); if (location.hash.indexOf('#/devis/' + p.devisId) === 0) location.hash = '#/devis'; return 'Devis ' + p.numero + ' effacé (il est dans la corbeille).'; });
    else if (p.type === 'produit') q = api(API + '/produits/' + encodeURIComponent(p.produitId)).then(function (f) {
      (p.changements || []).forEach(function (c) { if (c.cle === 'prix') f.prixCents = c.cents; else if (c.cle === 'min') f.min = +c.brut; else f[c.cle] = c.brut; });
      delete f._maj; return api(API + '/produits/' + encodeURIComponent(p.produitId), { method: 'PUT', body: f });
    }).then(function () { if (B.dossier && B.dossier.type === 'produit') B.dossier = null; rafraichir('#/catalogue/' + p.produitId); return 'Fiche « ' + p.nom + ' » enregistrée.'; });
    else if (p.type === 'produits_neufs') q = creerProduits(p);
    else if (p.type === 'photos_produit') q = copierPhotos(p.photos, p.nom).then(function (L) {
      if (!L.length) throw new Error('Aucune photo cochée.');
      return api(API + '/produits/' + encodeURIComponent(p.produitId)).then(function (f) {
        var la = f.photos || [], src = L.map(function (x) { return x.src; });
        f.photos = p.enPremier ? L.concat(la.filter(function (x) { return src.indexOf(x.src) < 0; })) : la.concat(L.filter(function (x) { return !la.some(function (y) { return y.src === x.src; }); }));
        delete f._maj; return api(API + '/produits/' + encodeURIComponent(p.produitId), { method: 'PUT', body: f });
      }).then(function () { dispatchEvent(new CustomEvent('mg-produits')); if (location.pathname !== '/barbara') rafraichir('#/catalogue/' + p.produitId); return L.length + ' photo' + (L.length > 1 ? 's ajoutées' : ' ajoutée') + ' à « ' + p.nom + ' ».'; });
    });
    else if (p.type === 'planning') { /* Planning des prestations modifié par Barbara après le oui (Jean-Luc, 2026-12-14) */
      var pn = (p.lignes || []).filter(function (l) { return !l.non; });
      q = !pn.length ? Promise.reject(new Error('Rien de coché.')) : api(API + '/planning/maj', { method: 'POST', body: { lignes: pn.map(function (l) { return { action: l.action, id: l.id, champs: l.champs }; }) } }).then(function (r) {
        rafraichir('#/planning/' + String((pn[0].champs && pn[0].champs.date) || pn[0].date || '').slice(0, 7));
        return (r.n === 1 ? 'C’est fait dans le planning.' : r.n + ' changements faits dans le planning.') + (r.erreurs && r.erreurs.length ? ' Pas fait : ' + r.erreurs.join(' ; ') : '');
      });
    }
    else if (p.type === 'plateaux') { /* Gestion des plateaux : mise à jour partielle (droits de la personne), Jean-Luc 2026-12-14 */
      var px = (p.plateaux || []).filter(function (l) { return !l.non; });
      q = !px.length ? Promise.reject(new Error('Aucun plateau coché.')) : api(API + '/metro/plateaux/maj', { method: 'POST', body: { lignes: px.map(function (l) { return { id: l.plateauId, champs: l.champs }; }) } }).then(function (r) {
        rafraichir('#/gplateaux');
        return r.n === 1 ? 'Plateau « ' + px[0].nom + ' » enregistré.' : r.n + ' plateaux enregistrés.';
      });
    }
    else if (p.type === 'lieux') { /* lieux de réception : même enregistrement que le Tableau des lieux (mise à jour partielle, droits de la personne) */
      var lx = (p.lieux || []).filter(function (l) { return !l.non; });
      q = !lx.length ? Promise.reject(new Error('Aucun lieu coché.')) : api(API + '/lieux-tableau', { method: 'POST', body: { lignes: lx.map(function (l) { return { id: l.lieuId, champs: l.champs }; }) } }).then(function (r) {
        rafraichir(lx.length === 1 ? '#/lieux/' + lx[0].slug : '#/lieux/tableau');
        return r.n === 1 ? 'Lieu « ' + lx[0].nom + ' » mis à jour.' : r.n + ' lieux mis à jour.';
      });
    }
    else if (p.type === 'rappel_rdv') q = api(API + '/taches', { method: 'POST', body: { titre: '🔔 ' + p.titre + ' à ' + p.rdvHeure.replace(':', ' h ') + ' (dans ' + p.delai + ')', date: p.date, heure: p.heure, sms: true, rdvId: p.rdvId || '', note: 'Rappel du rendez-vous du ' + p.rdvDate.split('-').reverse().join('/'), par: 'barbara' } }).then(function () { return 'C’est noté, je vous enverrai un SMS ' + p.delai + ' avant.'; });
    else if (p.type === 'import_taches') q = api(API + '/taches', { method: 'POST', body: { taches: p.taches.filter(function (t) { return !t.non; }).map(function (t) { var o = {}; ['titre', 'date', 'heure', 'repete', 'priorite', 'projet', 'note', 'todo'].forEach(function (k) { if (t[k] != null) o[k] = t[k]; }); return o; }), par: 'barbara' } }).then(function (r) { return r.n + ' tâche' + (r.n > 1 ? 's' : '') + ' ajoutée' + (r.n > 1 ? 's' : '') + ' dans Mes tâches. Je vous les rappellerai à l’heure dite.'; });
    else if (p.type === 'annuler_rdv') q = api(API + '/rdv/' + encodeURIComponent(p.rdvId), { method: 'DELETE' }).then(function () { if (/^#\/agenda/.test(location.hash)) location.hash = '#/agenda/' + p.avant.slice(0, 7); return 'Rendez-vous annulé.'; });
    else if (p.type === 'deplacer_rdv') q = api(API + '/rdv/' + encodeURIComponent(p.rdvId)).then(function (r) {
      var titre = r.clientId ? r.titre : (p.heure ? p.heure + ' · ' : '') + String(r.titre || '').replace(/^\d{1,2}:\d{2} · /, '');
      return api(API + '/rdv/' + encodeURIComponent(p.rdvId), { method: 'PUT', body: Object.assign({}, r, { date: p.date, heure: p.heure, titre: titre, rappels: {} }) });
    }).then(function () { location.hash = '#/agenda/' + p.date.slice(0, 7) + '/' + p.rdvId; return 'Rendez-vous déplacé.'; });
    else if (p.type === 'tache') q = api(API + '/taches', { method: 'POST', body: { titre: p.titre, date: p.date, heure: p.heure, repete: p.repete, note: p.note, todo: !!p.todo, par: 'barbara' } }).then(function () { return 'Tâche ajoutée' + (p.heure ? ', je vous la rappelle à ' + p.heure.replace(':', ' h ') : '') + '.'; });
    else if (p.type === 'tache_equipe') q = api(API + '/taches', { method: 'POST', body: { pour: p.pour, titre: p.titre, date: p.date, heure: p.heure, note: p.note || '', sms: p.sms === true, par: 'barbara' } }).then(function (r) { if (p.prenoms) { var ns = r.envois.filter(function (x) { return x.smsEnvoye; }).length, nm = r.envois.filter(function (x) { return x.mailEnvoye; }).length, nt = r.envois.length; return 'C’est envoyé à ' + p.prenoms.slice(0, -1).join(', ') + ' et ' + p.prenoms[p.prenoms.length - 1] + (nm === nt ? ', avec un e-mail' : nm ? ', avec un e-mail pour ' + nm + ' sur ' + nt : '') + (ns ? (ns === nt ? ' et un SMS' : ' et un SMS pour ' + ns + ' sur ' + nt) : '') + '. Chacun l’a dans ses tâches, et vous verrez qui l’a faite.'; } var pr = String(p.pourNom || '').split(' ')[0]; return 'C’est envoyé à ' + pr + (r.smsEnvoye && r.mailEnvoye ? ', avec un SMS et un e-mail' : r.smsEnvoye ? ', avec un SMS' : r.mailEnvoye ? ', avec un e-mail' : '') + '. Elle est dans ses tâches, et je la lui annoncerai à sa prochaine connexion. Je vous dirai quand c’est fait.'; });
    else if (p.type === 'taches_effacer') { var te = (p.taches || []).filter(function (t) { return !t.non; }); q = !te.length ? Promise.reject(new Error('Aucune tâche cochée.')) : api(API + '/taches/effacer', { method: 'POST', body: { ids: te.map(function (t) { return t.id; }) } }).then(function (r) { if (/^#\/taches/.test(location.hash)) rafraichir(location.hash); return r.n > 1 ? r.n + ' tâches supprimées. Elles ne sont pas dans les tâches faites.' : 'Tâche supprimée.'; }); }
    else if (p.type === 'tache_faite') q = api(API + '/taches/' + encodeURIComponent(p.tacheId) + '/fait', { method: 'POST', body: { fait: true } }).then(function () { return 'C’est coché. Bravo.'; });
    else if (p.type === 'etape' || p.type === 'attribution') q = api(API + '/demandes/' + encodeURIComponent(p.demandeId)).then(function (d) {
      var maj = p.type === 'etape' ? { statut: p.etape } : { commercial: p.commercial };
      return api(API + '/demandes/' + encodeURIComponent(p.demandeId), { method: 'PUT', body: Object.assign({}, d, maj) });
    }).then(function () { return p.type === 'etape' ? 'Étape changée : ' + p.libelle + '.' : 'Opportunité attribuée à ' + p.commercial + '.'; });
    else if (p.type === 'fiche') q = enregistrerFiche(p);
    else if (p.type === 'note') q = api(API + '/actions/client-journal/' + encodeURIComponent(p.clientId), { method: 'POST', body: { type: 'note', texte: p.texte } }).then(function () { return 'Note ajoutée dans la fiche.'; });
    else q = api(API + '/actions/rdv-client/' + encodeURIComponent(p.clientId), { method: 'POST', body: { type: p.rdvType, date: p.date, heure: p.heure, duree: +p.duree || 30, motif: p.motif, commerciaux: [B.session && B.session.nom].filter(Boolean), envoyerEmail: !!p.envoyerEmail, envoyerSms: !!p.envoyerSms } })
      .then(function (r) { return (p.rdvType === 'visio' ? 'Visio' : 'Appel') + ' programmé, dans votre agenda avec les rappels' + (r.envoye && (r.envoye.email || r.envoye.sms) ? ' ; le client est prévenu' : '') + '.'; });
    q.then(function (msg) { p.etat = 'ok'; p.fait = msg; sauver(); redessiner(); parler(msg.replace(/\(.*\)/, '') + ' Autre chose ?'); })
      .catch(function (e) { p.etat = ''; p.erreur = e.message; redessiner(); parler('Ça n’a pas marché : ' + e.message); });
  }
  /* composer le numéro : le téléphone (ou l'ordinateur) de la personne lance l'appel */
  function telephoner(tel) {
    var n = String(tel || '').replace(/[^\d+]/g, '');
    if (/^0\d{9}$/.test(n)) n = '+33' + n.slice(1);
    if (n) location.href = 'tel:' + n;
  }
  /* devis préparé par l'IA, comme « Devis avec l'IA » : TOUJOURS un brouillon, que le commercial vérifie et envoie */
  function preparerDevis(p) {
    var texte = p.consignes + '\nSans quantité donnée pour une prestation : le minimum de la prestation (par personne : le nombre d’invités). Montants TTC.' + (p.client ? '\nClient : ' + p.client + (p.societe ? ', ' + p.societe : '') + (p.email ? ', ' + p.email : '') + (p.tel ? ', ' + p.tel : '') : '');
    var devisId, fiche;
    var cree = p.demandeId ? api(API + '/actions/devis-depuis-demande/' + encodeURIComponent(p.demandeId), { method: 'POST', body: {} }) : api(API + '/actions/devis-vierge', { method: 'POST', body: { clientId: p.clientId || null } });
    return cree.then(function (v) { devisId = v.id; return api(API + '/ia/fiche', { method: 'POST', body: { texte: texte } }); })
      .then(function (r) {
        fiche = r.fiche || {};
        if (p.client) { var m = String(p.client).trim().split(/\s+/); fiche.prenom = fiche.prenom || m[0] || ''; fiche.nom = fiche.nom || m.slice(1).join(' '); fiche.email = fiche.email || p.email || ''; fiche.tel = fiche.tel || p.tel || ''; fiche.societe = fiche.societe || p.societe || ''; }
        /* produits EXACTS choisis avec le commercial (Jean-Luc 2026-12-12) : l'IA ne choisit plus d'autres produits */
        if (Array.isArray(p.articles)) return { articles: p.articles };
        return api(API + '/ia/produits', { method: 'POST', body: { fiche: fiche, texte: texte } });
      })
      .then(function (r) { return api(API + '/actions/remplir-devis-ia/' + devisId, { method: 'POST', body: { fiche: fiche, texte: texte, articles: (r.articles || []).map(function (a) { return { slug: a.slug, qte: a.qte, note: a.note }; }) } }); })
      .then(function (r) {
        /* lignes hors catalogue (ajouts de dernière minute, avec ou sans prix) : ajoutées à la fin du devis */
        var adaptes = (p.articles || []).filter(function (a) { return a.adaptations && a.adaptations.length; });
        if (!(p.libres && p.libres.length) && !adaptes.length && !p.frais) return r;
        return api(API + '/devis/' + encodeURIComponent(devisId)).then(function (d) {
          /* menus adaptés à une allergie ou un régime (2026-12-23) : retraits et remplaçants sur la ligne du menu, supplément juste en dessous */
          adaptes.forEach(function (a) {
            var i = (d.lignes || []).findIndex(function (l) { return l.produit === a.slug; });
            if (i < 0) throw new Error('Le menu « ' + a.titre + ' » n’est pas sur le devis : l’adaptation (' + a.phraseAdaptation + ') est à faire à la main.');
            d.lignes[i].adaptations = a.adaptations;
            Array.prototype.splice.apply(d.lignes, [i + 1, 0].concat(a.supplements || []));
          });
          d.lignes = (d.lignes || []).concat(p.libres || []); delete d._maj;
          /* frais de livraison dits par le commercial : à la place de ceux calculés (Jean-Luc 2026-12-30) */
          if (p.frais) {
            var LV = window.MGLivr, exL = d.lignes.find(LV.estFrais), sup = p.frais.offert;
            d.lignes = LV.poserFrais({ livraisonCoutKmCents: exL && exL.unite === 'km' ? exL.coutCents : null }, d.lignes, { cents: sup ? p.frais.puBaseCents || 0 : p.frais.puCents, offerte: !!sup, ville: p.frais.detail }, function (L, l) { return window.MGSections ? window.MGSections.inserer(L, l, 'livraison') : L.concat([l]); });
          }
          return api(API + '/devis/' + encodeURIComponent(devisId), { method: 'PUT', body: d });
        }).then(function () { r.nbLignes = (r.nbLignes || 0) + (p.libres || []).length; return r; });
      })
      .then(function (r) {
        p.devisId = devisId;
        B.dossier = null;
        B.evoques = (B.evoques || []).concat([{ type: 'devis', id: devisId, nom: 'devis brouillon de ' + (p.client || 'ce client') }]).slice(-30);
        location.hash = '#/devis/' + devisId;
        if (matchMedia('(max-width: 640px)').matches) B.reduit = true;
        return 'Devis préparé en brouillon (' + (r.nbLignes || 0) + ' ligne' + ((r.nbLignes || 0) > 1 ? 's' : '') + '), je vous l’ouvre. Vérifiez-le puis envoyez-le vous-même. Je peux aussi préparer le bon de commande et le bon de livraison.';
      });
  }
  /* bon de commande (préparation) et bon de livraison de la Prépa de commande, depuis le devis : seules les cases remplies changent */
  function preparerBons(p) {
    var c = p.champs || {}, id = encodeURIComponent(p.devisId);
    return api(API + '/prepa/' + id).then(function (r) {
      var b = r.bon; b.evenement = b.evenement || {}; b.horaires = b.horaires || {};
      ['date', 'lieu', 'adresse', 'cp', 'ville'].forEach(function (k) { if (String(c[k] || '').trim()) b.evenement[k] = String(c[k]).trim(); });
      ['livraison', 'depart', 'debut'].forEach(function (k) { if (String(c[k] || '').trim()) b.horaires[k] = String(c[k]).trim(); });
      ['contactSurPlace', 'acces', 'allergies'].forEach(function (k) { if (String(c[k] || '').trim()) b[k] = String(c[k]).trim(); });
      var rq = String(c.remarques || '').trim();
      if (rq && String(b.remarques || '').indexOf(rq) < 0) b.remarques = [b.remarques, rq].filter(Boolean).join('\n');
      if (b.recuperation && !b.recuperation.date && b.evenement.date) b.recuperation.date = b.evenement.date;
      (p.ajouts || []).forEach(function (a) { if (!(b.lignes || []).some(function (l) { return l.designation === a.designation && l.note === 'Ajouté au dernier moment (hors devis)'; })) b.lignes = (b.lignes || []).concat([{ type: 'produit', designation: a.designation, qteDevis: a.qteDevis, unite: a.unite || '', note: 'Ajouté au dernier moment (hors devis)' }]); });
      return api(API + '/prepa/' + id, { method: 'PUT', body: b });
    }).then(function () {
      B.dossier = null;
      rafraichir('#/prepa/' + p.devisId);
      if (matchMedia('(max-width: 640px)').matches) B.reduit = true;
      var quoi = { commande: 'Le bon de commande est prêt', livraison: 'Le bon de livraison est prêt' }[p.bons] || 'Le bon de commande et le bon de livraison sont prêts';
      return quoi + ', je vous ouvre l’écran Bon de commande. Les liens pour les ouvrir ou les imprimer sont sur la carte.';
    });
  }
  /* fiche client : création, ou seulement les champs donnés (jamais d'effacement) */
  function enregistrerFiche(p) {
    var c = p.champs || {}, extra = function (f) {
      var o = {};
      ['societe', 'fonction', 'email', 'tel', 'adresse', 'cp', 'ville'].forEach(function (k) { if (c[k]) o[k] = c[k]; });
      if (c.naissance) o.naissance = c.naissance;
      if (c.remarque) o.notes = [f && f.notes, c.remarque].filter(Boolean).join('\n');
      var nom = [c.prenom, c.nom].filter(Boolean).join(' ');
      if (nom) o.nom = nom;
      return o;
    };
    if (p.clientId) return api(API + '/clients/' + encodeURIComponent(p.clientId)).then(function (f) { if (c.prenom && !c.nom) { var m = String(f.nom || '').split(/\s+/); c.nom = m.slice(1).join(' '); } if (c.nom && !c.prenom && f.nom) c.prenom = String(f.nom).split(/\s+/)[0]; return api(API + '/clients/' + encodeURIComponent(p.clientId), { method: 'PUT', body: Object.assign({}, f, extra(f)) }); }).then(function () { return 'Fiche de ' + p.client + ' mise à jour.'; });
    return api(API + '/clients', { method: 'POST', body: extra(null) }).then(function (r) { var id = r.id || (r.doc && r.doc.id); if (id) location.hash = '#/clients/' + id; return 'Fiche client créée.'; });
  }
  function refuser(mi, pi) { var p = B.msgs[mi] && B.msgs[mi].props[pi]; if (!p || p.etat) return; p.etat = 'non'; sauver(); redessiner(); parler('Très bien, je n’envoie rien.'); }

  /* « 📤 Partager » sous chaque réponse (Jean-Luc 2026-12-11) : dans l’appli installée sur l’iPhone il n’y a pas le bouton de Safari.
     Téléphone : menu de partage (SMS, WhatsApp, mail, Notes…) ; sinon la réponse est copiée. */
  function partager(mi, btn) {
    var m = B.msgs[mi]; if (!m) return;
    var q = ''; for (var i = mi - 1; i >= 0; i--) { if (B.msgs[i].role === 'user' && !B.msgs[i].cache) { q = B.msgs[i].texte; break; } }
    var texte = (q ? 'Question : ' + q + '\n\n' : '') + 'Barbara : ' + m.texte;
    var ok = function (msg) { var a = btn.textContent; btn.textContent = msg; setTimeout(function () { btn.textContent = a; }, 2500); };
    var copier = function () { (navigator.clipboard ? navigator.clipboard.writeText(texte) : Promise.reject()).then(function () { ok('✓ Copié'); }, function () { window.prompt('Copiez le texte :', texte); }); };
    if (navigator.share) return navigator.share({ title: 'Barbara · Magnolia', text: texte }).catch(function (e) { if (!e || e.name !== 'AbortError') copier(); });
    copier();
  }
  /* « 📤 Partager » du bas (téléphone) / de l'en-tête (ordinateur) : le LIEN de Barbara, pour qu'un collègue l'ouvre et l'installe
     (aperçu = vignette + titre, balises og de /barbara). La réponse se partage seulement sous chaque réponse (Jean-Luc 2026-12-12). */
  function partagerTout(btn) {
    var url = location.origin + '/barbara';
    var copier = function () { if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { var a = btn.textContent; btn.textContent = '✓ Lien copié'; setTimeout(function () { btn.textContent = a; }, 2500); }); };
    if (navigator.share) return navigator.share({ title: 'Barbara · Magnolia Traiteur', url: url }).catch(function (e) { if (!e || e.name !== 'AbortError') copier(); });
    copier();
  }
  function lier(p) {
    ['touchmove', 'wheel'].forEach(function (ev) { p.addEventListener(ev, function (e) { if (e.target.closest && e.target.closest('[data-bb-fil]')) defile(p); }, { passive: true }); });
    p.addEventListener('scroll', function (e) { if (e.target.matches && e.target.matches('[data-bb-fil]')) voirPastille(); }, true);
    p.addEventListener('focusin', function (e) { if (e.target.matches('[data-bb-texte]') && matchMedia('(max-width: 640px)').matches) tape(p, true); });
    p.addEventListener('focusout', function (e) { if (e.target.matches('[data-bb-texte]')) tape(p, false); });
    p.addEventListener('click', function (e) {
      if (B.parle && e.target.closest('.bb-tete .bb-portrait, [data-bb-visage]')) return interrompre(false);
      if (e.target.closest('[data-bb-visage]') && p.classList.contains('lit')) { p.classList.remove('lit'); return; }
      var t = e.target.closest('button, a'); if (!t) return;
      if (t.matches('[data-bb-stop]')) return interrompre(false);
      if (t.matches('[data-bb-eteindre]') && !B.confOff) { B.confOff = true; B.msgs.push({ role: 'assistant', texte: 'Touchez encore ⏻ pour m’éteindre. Vous pourrez me rallumer quand vous voulez, en bas du menu (interrupteur « Barbara »).' }); redessiner(); setTimeout(function () { B.confOff = false; redessiner(); }, 8000); return; }
      if (t.matches('[data-bb-eteindre]')) { taire(); arreterMicro(); return api(API + '/moi/barbara', { method: 'POST', body: { actif: false } }).then(function () { B.eteinte = true; B.ouvert = false; B.session = null; ['#bb-bouton', '#bb-pan', '.bb-bonjour'].forEach(function (s0) { var el = $(s0); if (el) el.remove(); }); setTimeout(function () { location.reload(); }, 300); /* le menu montre « Barbara désactivée » */ }).catch(function (e) { B.msgs.push({ role: 'assistant', texte: e.message, erreur: true }); redessiner(); }); }
      if (t.matches('[data-bb-ec]')) { var ec = (t.dataset.bbEc || '').split('|'); return ecOuvrir(ec[0], ec.slice(1).join('|')); }
      if (t.matches('[data-bb-fermer]')) return fermer();
      if (t.matches('[data-bb-retour]')) { B.reduit = true; taire(); arreterMicro(); try { window.MGAvatar && window.MGAvatar.arreter(); } catch (e) { /* */ } if (location.pathname === '/barbara' && !location.hash) location.hash = '#/'; return redessiner(); }
      if (t.matches('[data-bb-reduire]')) { B.reduit = true; taire(); try { window.MGAvatar && window.MGAvatar.arreter(); } catch (e) { /* */ } return redessiner(); }
      if (t.matches('[data-bb-voix]')) { B.voix = !B.voix; if (!B.voix) taire(); sauver(); return redessiner(); }
      if (t.matches('[data-bb-partage-tout]')) return partagerTout(t);
      if (t.matches('[data-bb-partager]')) return partager(+t.dataset.bbPartager, t);
      if (t.matches('[data-bb-vider]')) return nouvelle();
      if (t.matches('[data-bb-hist]')) { B.hist = B.hist === 'liste' ? null : 'liste'; B.histConv = null; if (B.hist) { B.histL = null; chargerHist(); } return redessiner(); }
      if (t.matches('[data-bb-hist-fermer]')) { B.hist = null; return redessiner(); }
      if (t.matches('[data-bb-arch]')) {
        var idA = t.dataset.bbArch, loc = B.histL && B.histL.horsLigne ? B.histL.liste.filter(function (x) { return x.id === idA; })[0] : null;
        B.hist = 'conv'; B.histConv = loc || null; redessiner();
        if (!loc) api(API + '/barbara/conversations/' + encodeURIComponent(idA)).then(function (c) { B.histConv = c; }).catch(function () { B.histConv = archives().filter(function (x) { return x.id === idA; })[0] || null; if (!B.histConv) B.hist = 'liste'; }).then(function () { if (B.hist) redessiner(); });
        return;
      }
      if (t.matches('[data-bb-reprendre]')) {
        var a = B.histConv; if (!a) return;
        archiver(B.msgs, B.convJour, B.convId);
        B.msgs = (a.msgs || []).slice(); B.convId = a.id || nouvelId(); B.convJour = a.jour || aujourdhui(); B.hist = null; B.histConv = null;
        sauver(); return redessiner();
      }
      if (t.matches('[data-bb-mic]')) return micro();
      if (t.matches('[data-bb-carnet]')) { if (B.carnet) { finDictee(); B.carnet = false; return redessiner(); } return api(API + '/barbara/memo').then(function (r) { B.memo = r.texte || ''; B.carnet = true; redessiner(); }).catch(function (e) { alert(e.message); }); }
      if (t.matches('[data-bb-memo-mic]')) return dicterCarnet(t);
      if (t.matches('[data-bb-memo-ok]')) { finDictee(); var v = ($('[data-bb-memo]', p) || {}).value || ''; return api(API + '/barbara/memo', { method: 'POST', body: { texte: v } }).then(function (r) { B.memo = r.texte; B.carnet = false; redessiner(); }).catch(function (e) { alert(e.message); }); }
      if (t.matches('[data-bb-rejouer]')) { var mm = B.msgs[+t.dataset.bbRejouer]; if (mm) { mm.ecouter = false; sauver(); redessiner(); parler(mm.texte, null, true); } return; }
      if (t.matches('[data-bb-puce]')) { var x = PUCES[+t.dataset.bbPuce]; if (x[4] === 'todo') { B.hist = 'todo'; B.carnet = false; B.todo = null; redessiner(); return chargerTodo(); } if (x[3]) { location.hash = x[3]; if (matchMedia('(max-width: 640px)').matches || location.pathname === '/barbara') fermer(); return; } return envoyer(x[1], { briefing: !!x[2] }); }
      if (t.matches('[data-bb-todo-plus]')) return ajouterTodo();
      if (t.matches('[data-bb-todo-relire]')) { B.todo = null; majTodo(); return chargerTodo(); }
      if (t.matches('[data-bb-todo-tout]')) { location.hash = '#/taches'; if (matchMedia('(max-width: 640px)').matches || location.pathname === '/barbara') fermer(); return; }
      if (t.matches('[data-bb-suite]')) return morceauSuite();
      if (t.matches('[data-bb-repete]')) return morceauRepete();
      if (t.matches('[data-bb-assez]')) return morceauStop();
      if (t.matches('[data-bb-ouinon]')) return envoyer(t.dataset.bbOuinon);
      if (t.matches('[data-bb-pause]')) return mettreEnPause('⏸ Pause');
      if (t.matches('[data-bb-pause-fin]')) return retirerPause();
      if (t.matches('[data-bb-pause-rep]')) { var pr = t.dataset.bbPauseRep; if (B.pause) repondreRetour(pr === 'fini' ? 'c est termine' : pr === 'dire' ? 'j ai quelque chose a vous dire' : 'pas encore', t.textContent.replace(/^\W+/, '')); return; }
      if (t.matches('[data-bb-star]')) { var st = t.dataset.bbStar.split('-'), ps = B.msgs[+st[0]].props[+st[1]]; lireCarte(ps, st[0] + '-' + st[1]); var lp = photosDe(ps, +st[2]); lp.unshift(lp.splice(+st[3], 1)[0]); sauver(); redessiner(); return; }
      if (t.matches('[data-bb-oui]')) { var a = t.dataset.bbOui.split('-'); return confirmer(+a[0], +a[1]); }
      if (t.matches('[data-bb-non]')) { var b = t.dataset.bbNon.split('-'); return refuser(+b[0], +b[1]); }
      if (t.matches('.bb-lien') && matchMedia('(max-width: 640px)').matches) { B.reduit = true; setTimeout(redessiner, 0); }
    });
    p.addEventListener('change', function (e) { if (e.target.matches('[data-bb-todo-ok]')) return cocherTodo(e.target.dataset.bbTodoOk, e.target.checked); if (e.target.matches('[data-bbph]')) { var a = e.target.dataset.bbph.split('-'); lireCarte(B.msgs[+a[0]].props[+a[1]], a[0] + '-' + a[1]); sauver(); redessiner(); return; } if (e.target.matches('[data-bb-pj]')) { joindre(e.target.files); e.target.value = ''; } });
    p.addEventListener('submit', function (e) { e.preventDefault(); var ta = $('[data-bb-texte]', p); var v = ta.value; ta.value = ''; entendu(v); });
    p.addEventListener('keydown', function (e) { if (e.target.matches('[data-bb-todo-txt]') && e.key === 'Enter') { e.preventDefault(); return ajouterTodo(); } if (e.target.matches('[data-bb-texte]') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); p.querySelector('[data-bb-form]').requestSubmit(); } if (e.key === 'Escape') fermer(); });
    var tHistQ = null;
    p.addEventListener('input', function (e) { if (e.target.matches('[data-bb-todo-txt]')) { B.todoTxt = e.target.value; return; } if (e.target.matches('[data-bb-hist-q]')) { B.histQ = e.target.value.trim(); clearTimeout(tHistQ); tHistQ = setTimeout(chargerHist, 350); return; } if (e.target.matches('[data-bb-texte]')) { e.target.style.height = 'auto'; e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px'; } });
  }


  /* ---------- « Barbara en écoute » (Jean-Luc, 2026-12-11) ----------
     Appel client en haut-parleur ; Barbara écoute par le micro de CET appareil (ordinateur, iPad…), écrit tout,
     puis fait le compte rendu (noté sur la fiche du client) et prépare, si besoin, un devis en brouillon. */
  var EC = null;
  var ecMin = function (ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); };
  function ecSauver() { try { if (EC && EC.lignes.length && EC.etape !== 'fin') localStorage.setItem(CLE + '_ecoute', JSON.stringify({ clientId: EC.clientId, client: EC.client, debut: EC.debut, lignes: EC.lignes })); else localStorage.removeItem(CLE + '_ecoute'); } catch (e) { /* */ } }
  function ecOuvrir(clientId, client) {
    if (EC && EC.etape === 'ecoute') return ecDessiner();
    arreterMicro(); taire();
    var vieux = null; try { vieux = JSON.parse(localStorage.getItem(CLE + '_ecoute') || 'null'); } catch (e) { /* */ }
    EC = { etape: 'prep', clientId: clientId || '', client: client || '', lignes: [], q: '', res: [], vieux: vieux && vieux.lignes && vieux.lignes.length ? vieux : null };
    if (matchMedia('(max-width: 640px)').matches) { B.reduit = true; redessiner(); }
    ecDessiner();
  }
  function ecFermer() { if (EC && EC.etape === 'ecoute') return; ecMoteurStop(); EC = null; var o = $('#bb-ec'); if (o) o.remove(); }
  function ecDessiner() {
    var o = $('#bb-ec');
    if (!EC) { if (o) o.remove(); return; }
    if (!o) { o = document.createElement('div'); o.id = 'bb-ec'; o.className = 'bb-ec'; document.body.appendChild(o); ecLier(o); }
    var h = '<div class="bb-ec-box" role="dialog" aria-label="Barbara écoute l’appel"><header><b>🎧 Barbara écoute l’appel</b>' + (EC.etape === 'ecoute' ? '' : '<button type="button" class="bb-ico" data-ec-fermer aria-label="Fermer">✕</button>') + '</header>';
    if (EC.etape === 'prep') {
      h += (EC.vieux ? '<div class="bb-ec-vieux"><p>⚠️ Une écoute a été interrompue (' + EC.vieux.lignes.length + ' phrases' + (EC.vieux.client ? ', ' + esc(EC.vieux.client) : '') + ').</p><button type="button" class="bb-oui" data-ec-reprendre>↩ La reprendre</button> <button type="button" class="bb-lnk" data-ec-oublier>L’oublier</button></div>' : '')
        + '<label class="bb-ec-l">Client au téléphone' + (EC.clientId ? '<span class="bb-ec-cli">👤 ' + esc(EC.client) + ' <button type="button" class="bb-lnk" data-ec-autre>changer</button></span>' : '<input data-ec-q placeholder="Nom, société ou téléphone (facultatif)" value="' + esc(EC.q) + '" autocomplete="off">') + '</label>'
        + (!EC.clientId && EC.res.length ? '<div class="bb-ec-res">' + EC.res.map(function (c, i) { return '<button type="button" data-ec-cli="' + i + '"><b>' + esc(c.nom) + '</b> <small>' + esc([c.societe, c.ville, c.tel].filter(Boolean).join(' · ')) + '</small></button>'; }).join('') + '</div>' : '')
        + '<div class="bb-ec-pre"><b>Avant de commencer</b><ol><li>Prévenez le client : <i>« Je prends des notes avec mon assistante, ça vous convient ? »</i></li><li>Mettez l’appel en <b>haut-parleur</b> et posez le téléphone près de cet écran.</li></ol>'
        + '<p class="bb-mini">L’écoute se fait par le micro de cet appareil (ordinateur, iPad, autre téléphone). Le téléphone qui appelle ne peut pas écouter lui-même : pendant un appel, l’iPhone réserve son micro à l’appel. Le client n’entend rien de Barbara.</p></div>'
        + '<button type="button" class="bb-oui bb-ec-go" data-ec-go>🎧 Commencer l’écoute</button>'
        + '<p class="bb-ec-anc"><a class="bb-lnk" href="#/appels-ecoutes" data-ec-anciens>🗂 Voir les appels déjà écoutés</a></p>';
    } else if (EC.etape === 'ecoute') {
      h += '<p class="bb-ec-etat ' + esc(EC.etat || '') + '">' + (EC.pause ? '⏸ En pause' : EC.etat === 'entend' ? '🔴 J’écoute… j’entends' : EC.etat === 'ecrit' ? '🔴 J’écoute… j’écris' : EC.etat === 'erreur' ? '⚠️ ' + esc(EC.msg || 'Le micro ne répond pas.') : '🔴 J’écoute') + ' <span data-ec-chrono>' + ecMin(Date.now() - EC.debut) + '</span>' + (EC.client ? ' · ' + esc(EC.client) : '') + '</p>'
        + (EC.msg && EC.etat !== 'erreur' ? '<p class="bb-mini">' + esc(EC.msg) + '</p>' : '')
        + '<div class="bb-ec-fil" data-ec-fil>' + (EC.lignes.length ? EC.lignes.map(function (l) { return '<p><small>' + esc(l.t) + '</small> ' + esc(l.texte) + '</p>'; }).join('') : '<p class="bb-mini">Les phrases entendues s’écrivent ici au fur et à mesure.</p>') + '</div>'
        + '<div class="bb-ec-act"><button type="button" class="bb-lnk bb-ec-p" data-ec-pause>' + (EC.pause || EC.etat === 'pause' || EC.etat === 'erreur' ? '▶️ Reprendre' : '⏸ Pause') + '</button><button type="button" class="bb-oui bb-ec-fin" data-ec-fin>⏹ Fin de l’appel</button></div>';
    } else {
      var r = EC.r;
      if (!r) h += '<p class="bb-ec-att"><span class="bb-pts"><i></i><i></i><i></i></span> Je prépare le compte rendu (' + EC.lignes.length + ' phrases)…</p>';
      else if (r.erreur) h += '<p class="bb-ec-err">' + esc(r.erreur) + '</p><button type="button" class="bb-oui" data-ec-refaire>Réessayer</button>';
      else h += (r.resume ? '<h4>Résumé</h4><p>' + esc(r.resume) + '</p>' : '<p class="bb-mini">L’IA n’a pas pu faire le résumé ; la conversation est gardée.</p>')
        + (r.convenu.length ? '<h4>Convenu avec le client</h4><ul>' + r.convenu.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '')
        + (r.aFaire.length ? '<h4>À faire</h4><ul>' + r.aFaire.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '')
        + '<p class="bb-fait">' + (r.client ? '✓ Compte rendu et conversation complète notés sur la fiche de ' + esc(r.client.nom) + ', et rangés dans 🎧 Appels écoutés.' : '✓ Compte rendu et conversation gardés dans 🎧 Appels écoutés (menu du back-office). Vous pouvez aussi les mettre sur une fiche client :') + '</p>'
        + (r.client ? '' : '<label class="bb-ec-l">🔗 Relier à une fiche client<input data-ec-q placeholder="Nom, société ou téléphone du client" value="' + esc(EC.q || '') + '" autocomplete="off"></label>' + (EC.relErr ? '<p class="bb-ec-err">' + esc(EC.relErr) + '</p>' : ''))
        + '<div class="bb-ec-act"><button type="button" class="bb-oui" data-ec-garder>✓ Garder la note</button>' + (r.client ? '<a class="bb-lnk" href="#/clients/' + esc(r.client.id) + '" data-ec-fiche>👤 Ouvrir la fiche</a>' : '') + '<a class="bb-lnk" href="#/appels-ecoutes" data-ec-fiche>🎧 Voir dans Appels écoutés</a>' + (EC.devis === 'ok' ? '<span class="bb-fait">✓ Devis préparé</span>' : '<button type="button" class="bb-lnk bb-ec-dv" data-ec-devis' + (EC.devis === 'envoi' ? ' disabled' : '') + '>' + (EC.devis === 'envoi' ? 'Je prépare le devis…' : '📄 ' + (r.devis.utile ? 'Préparer le devis en brouillon' : 'Préparer quand même un devis')) + '</button>') + '</div>'
        + (EC.devisErr ? '<p class="bb-ec-err">' + esc(EC.devisErr) + '</p>' : '') + '<p class="bb-mini">Le devis est facultatif ; s’il est préparé, il reste un brouillon : vous le vérifiez puis vous l’envoyez vous-même.</p>';
    }
    o.innerHTML = h + '</div>';
    var fil = $('[data-ec-fil]', o); if (fil) fil.scrollTop = fil.scrollHeight;
  }
  function ecLier(o) {
    o.addEventListener('click', function (e) {
      var t = e.target.closest('button, a'); if (!t) return;
      if (t.matches('[data-ec-fermer]')) return ecFermer();
      if (t.matches('[data-ec-autre]')) { EC.clientId = ''; EC.client = ''; return ecDessiner(); }
      if (t.matches('[data-ec-cli]') && EC.etape === 'fin' && EC.r && EC.r.id && !EC.r.client) {
        var cf = EC.res[+t.dataset.ecCli]; EC.relErr = '';
        return api(API + '/barbara/appels/' + encodeURIComponent(EC.r.id) + '/client', { method: 'POST', body: { clientId: cf.id } })
          .then(function (x) { if (!EC) return; EC.r.client = x.client; EC.r.note = true; EC.res = []; EC.q = ''; ecDessiner(); })
          .catch(function (er) { if (!EC) return; EC.relErr = er.message || 'Je n’ai pas pu relier la fiche.'; ecDessiner(); });
      }
      if (t.matches('[data-ec-garder]')) { var clg = EC && EC.r && EC.r.client; ecFermer(); B.msgs.push({ role: 'assistant', texte: 'C’est gardé : le compte rendu et la conversation sont dans Appels écoutés' + (clg ? ' et sur la fiche de ' + clg.nom : '') + '.' }); sauver(); if (B.ouvert) redessiner(); return; }
      if (t.matches('[data-ec-cli]')) { var c = EC.res[+t.dataset.ecCli]; EC.clientId = c.id; EC.client = c.nom; EC.res = []; return ecDessiner(); }
      if (t.matches('[data-ec-oublier]')) { EC.vieux = null; try { localStorage.removeItem(CLE + '_ecoute'); } catch (er) { /* */ } return ecDessiner(); }
      if (t.matches('[data-ec-reprendre]')) { var v = EC.vieux; EC.clientId = v.clientId || ''; EC.client = v.client || ''; EC.lignes = v.lignes; EC.debut = v.debut || Date.now(); EC.vieux = null; return ecDemarrer(true); }
      if (t.matches('[data-ec-go]')) return ecDemarrer(false);
      if (t.matches('[data-ec-pause]')) return ecPause();
      if (t.matches('[data-ec-fin]')) return ecFin();
      if (t.matches('[data-ec-refaire]')) return ecFin();
      if (t.matches('[data-ec-devis]')) return ecDevis();
      if (t.matches('[data-ec-fiche], [data-ec-anciens]')) { setTimeout(function () { ecFermer(); if (matchMedia('(max-width: 640px)').matches || location.pathname === '/barbara') fermer(); }, 0); }
    });
    var minuterie;
    o.addEventListener('input', function (e) {
      if (!e.target.matches('[data-ec-q]')) return;
      EC.q = e.target.value; clearTimeout(minuterie);
      var q = EC.q.trim(); if (q.length < 2) return;
      minuterie = setTimeout(function () {
        api(API + '/clients?q=' + encodeURIComponent(q) + '&par=6&page=1').then(function (r) {
          if (!EC || EC.q.trim() !== q) return;
          EC.res = (r.items || []).map(function (c) { return { id: c.id, nom: c.nom || '', societe: c.societe || '', ville: c.ville || '', tel: c.tel || '' }; });
          var box = $('#bb-ec'), ancien = $('.bb-ec-res', box), html = EC.res.length ? '<div class="bb-ec-res">' + EC.res.map(function (c, i) { return '<button type="button" data-ec-cli="' + i + '"><b>' + esc(c.nom) + '</b> <small>' + esc([c.societe, c.ville, c.tel].filter(Boolean).join(' · ')) + '</small></button>'; }).join('') + '</div>' : '';
          if (ancien) ancien.outerHTML = html || '<div class="bb-ec-res"></div>'; else $('.bb-ec-l', box).insertAdjacentHTML('afterend', html); /* jamais redessiner la case où l'on tape (iPhone) */
        }).catch(function () { /* */ });
      }, 300);
    });
  }
  function ecAjouter(t) {
    t = String(t || '').trim(); if (!EC || EC.etape !== 'ecoute' || !t) return;
    EC.lignes.push({ t: ecMin(Date.now() - EC.debut), texte: t }); ecSauver();
    var fil = $('[data-ec-fil]');
    if (fil) { if (EC.lignes.length === 1) fil.innerHTML = ''; fil.insertAdjacentHTML('beforeend', '<p><small>' + esc(EC.lignes[EC.lignes.length - 1].t) + '</small> ' + esc(t) + '</p>'); fil.scrollTop = fil.scrollHeight; }
  }
  function ecEtat(e, m) {
    if (!EC || EC.etape !== 'ecoute') return;
    if (e === 'arret') { if (!EC.stop && !EC.pause) { EC.etat = 'erreur'; EC.msg = m || 'Le micro s’est arrêté. Touchez « Reprendre ».'; ecDessiner(); } return; }
    var avant = EC.etat; EC.etat = e; EC.msg = m || '';
    if (e === 'pause') EC.msg = 'Le micro s’est coupé (le téléphone l’a repris ?). Touchez « Reprendre ».';
    var el = $('.bb-ec-etat');
    if (avant !== e || e === 'erreur' || e === 'pause') ecDessiner(); else if (el) { /* rien */ }
  }
  /* moteur : Google (comme la conversation mains libres), sinon la reconnaissance du navigateur (ordinateur) */
  function ecMoteur() {
    EC.stop = false;
    var M = window.MGEcoute;
    return (M ? M.dispo() : Promise.resolve(false)).then(function (ok) {
      if (!EC || EC.etape !== 'ecoute') return;
      if (ok) { EC.moteur = 'google'; return M.demarrer({ texte: ecAjouter, etat: ecEtat, silence: 900 }).then(function (b) { if (!b && EC) { EC.etat = 'erreur'; EC.msg = EC.msg || 'Le micro n’a pas pu s’ouvrir.'; ecDessiner(); } }); }
      if (!SR) { EC.etat = 'erreur'; EC.msg = 'L’écoute n’est pas disponible sur cet appareil.'; return ecDessiner(); }
      EC.moteur = 'nav';
      var lancer = function () {
        if (!EC || EC.stop || EC.pause) return;
        var r = new SR(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false;
        r.onresult = function (ev) { for (var i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) ecAjouter(ev.results[i][0].transcript); };
        r.onerror = function (ev) { if (ev.error === 'not-allowed') { EC.stop = true; ecEtat('erreur', 'Le micro est bloqué : autorisez-le dans le navigateur.'); } };
        r.onend = function () { if (EC && EC.rec === r && !EC.stop && !EC.pause) setTimeout(lancer, 250); }; /* le navigateur s'arrête tout seul : on relance */
        EC.rec = r; try { r.start(); ecEtat('ecoute'); } catch (e) { /* */ }
      };
      lancer();
    });
  }
  function ecMoteurStop() {
    if (!EC) return; EC.stop = true;
    if (EC.moteur === 'google') { try { window.MGEcoute.arreter(); } catch (e) { /* */ } }
    if (EC.rec) { try { EC.rec.abort(); } catch (e) { /* */ } EC.rec = null; }
    if (EC.verrou) { try { EC.verrou.release(); } catch (e) { /* */ } EC.verrou = null; }
    clearInterval(EC.chrono);
  }
  function ecDemarrer(reprise) {
    taire(); arreterMicro();
    EC.etape = 'ecoute'; EC.pause = false; EC.etat = 'ecoute'; EC.msg = '';
    if (!reprise) { EC.debut = Date.now(); EC.lignes = []; }
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (v) { if (EC) EC.verrou = v; }).catch(function () { /* */ }); } catch (e) { /* écran allumé pendant l'appel */ }
    EC.chrono = setInterval(function () { var c = $('[data-ec-chrono]'); if (c && EC) c.textContent = ecMin(Date.now() - EC.debut); }, 1000);
    ecSauver(); ecDessiner(); ecMoteur();
  }
  function ecPause() {
    if (!EC) return;
    if (EC.pause || EC.etat === 'pause' || EC.etat === 'erreur') {
      EC.pause = false; EC.etat = 'ecoute'; EC.msg = '';
      if (EC.moteur === 'google' && window.MGEcoute.actif) window.MGEcoute.reprendre(); else ecMoteur();
    } else {
      EC.pause = true;
      if (EC.moteur === 'google') window.MGEcoute.pause(); else if (EC.rec) { try { EC.rec.abort(); } catch (e) { /* */ } }
    }
    ecDessiner();
  }
  function ecFin() {
    if (!EC) return;
    ecMoteurStop();
    if (!EC.lignes.length) { EC.etape = 'prep'; EC.etat = ''; ecDessiner(); return; }
    EC.etape = 'fin'; EC.r = null; ecDessiner();
    api(API + '/barbara/appel', { method: 'POST', body: { clientId: EC.clientId, lignes: EC.lignes, minutes: Math.round((Date.now() - EC.debut) / 60000) } })
      .then(function (r) { if (!EC) return; EC.r = r; ecSauver(); ecDessiner(); if (r.client && /^#\/clients\//.test(location.hash)) window.dispatchEvent(new HashChangeEvent('hashchange')); })
      .catch(function (e) { if (!EC) return; EC.r = { erreur: e.message + ' La conversation reste gardée sur cet appareil.' }; ecDessiner(); });
  }
  function ecDevis() {
    if (!EC || !EC.r) return;
    var r = EC.r;
    EC.devis = 'envoi'; EC.devisErr = ''; ecDessiner();
    var cl = r.client || {};
    var p = { consignes: (r.devis.consignes || r.resume || '') + (r.convenu.length ? '\nConvenu : ' + r.convenu.join(' ; ') : ''), clientId: cl.id || '' };
    if (!cl.id) { var x = EC.r.clientLu || {}; p.client = [x.prenom, x.nom].filter(Boolean).join(' '); p.email = x.email || ''; p.tel = x.tel || ''; p.societe = x.societe || ''; }
    preparerDevis(p).then(function () { if (!EC) return; EC.devis = 'ok'; ecDessiner(); setTimeout(ecFermer, 600); })
      .catch(function (e) { if (!EC) return; EC.devis = ''; EC.devisErr = e.message || 'Le devis n’a pas pu être préparé.'; ecDessiner(); });
  }

  /* ---------- démarrage : seulement pour l'équipe connectée ---------- */
  var essais = 0;
  function demarrer() {
    fetch('/api/session', { credentials: 'same-origin', headers: { 'x-mg-app': 'admin' } }).then(function (r) { return r.json(); }).then(function (s) {
      if (!s.connecte || s.stockSeul) { if (++essais < 120) setTimeout(demarrer, 5000); return; } /* pas encore connecté : on réessaie après la connexion */
      /* Barbara éteinte par la personne (⏻) : le lien « Barbara » ne doit plus ouvrir une page sans elle (Jean-Luc 2026-12-13,
         « elle a disparu » sur iPhone) → écran « Rallumer Barbara » ; coupée par le responsable → on le dit */
      /* pause automatique fixée par le responsable (ex. 19 h → 9 h) : on regarde toutes les 5 min, elle revient toute seule à l'heure dite */
      if (s.barbara === false) { if (location.pathname === '/barbara') eteinteEcran(s); if (s.barbaraPause) setTimeout(function () { var e = $('#bb-eteinte'); if (e) e.remove(); demarrer(); }, 5 * 60 * 1000); return; }
      B.session = s; CLE = 'mg_barbara_' + String(s.email || s.nom || '').toLowerCase(); charger();
      api(API + '/site').then(function (R) { B.photo = (R.barbara && R.barbara.photo) || DEFAUT; bouton(); if (B.ouvert) redessiner(); }).catch(function () { /* */ });
      bouton(); if (location.pathname === '/barbara') { B.reduit = false; ouvrir(); } else setTimeout(bonjour, 1200); setTimeout(rappelsTaches, 8000); /* l'appli « Barbara » de l'écran d'accueil : elle s'ouvre tout de suite */
    }).catch(function () { if (++essais < 120) setTimeout(demarrer, 5000); });
  }
  function eteinteEcran(s) {
    if ($('#bb-eteinte')) return;
    var chef = !!s.barbaraChef, d = document.createElement('div');
    d.id = 'bb-eteinte'; d.className = 'bb-eteinte'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Barbara est éteinte');
    d.innerHTML = '<div class="bb-et-carte"><img src="' + DEFAUT + '" alt="" class="bb-et-photo">'
      + (s.barbaraPause ? '<h2>Barbara est en pause</h2><p>Elle revient à ' + String(s.barbaraPause).replace(/[<>&"]/g, '') + ', toute seule. Les horaires sont fixés par le responsable.</p>'
        : chef ? '<h2>Barbara n’est pas activée pour votre compte</h2><p>Demandez au responsable de la rallumer pour vous.</p>'
        : '<h2>Barbara est éteinte</h2><p>Vous l’avez éteinte avec le bouton ⏻. Touchez le bouton ci-dessous pour la retrouver.</p><button type="button" class="bb-et-on" data-bb-rallumer>👩‍💼 Rallumer Barbara</button>')
      + '<button type="button" class="bb-et-bo" data-bb-et-bo>← Back-office</button></div>';
    document.body.appendChild(d);
    api(API + '/site').then(function (R) { var im = $('.bb-et-photo', d); if (im && R.barbara && R.barbara.photo) im.src = R.barbara.photo; }).catch(function () { /* */ });
    d.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : e.target; if (!t) return;
      if (t.matches('[data-bb-et-bo]')) { d.remove(); return; }
      if (t.matches('[data-bb-rallumer]')) {
        t.disabled = true; t.textContent = 'Un instant…';
        api(API + '/moi/barbara', { method: 'POST', body: { actif: true } }).then(function () { location.reload(); })
          .catch(function (er) { t.disabled = false; t.textContent = '👩‍💼 Rallumer Barbara'; var p = document.createElement('p'); p.className = 'bb-et-err'; p.textContent = er.message; t.after(p); });
      }
    });
  }
  /* « Mes tâches » : à l'heure dite, Barbara affiche et dit le rappel (le SMS part du serveur) */
  function rappelsTaches() {
    if (!B.session) return;
    if (echangeEnCours()) return; /* jamais au milieu d'une conversation ni pendant une pause : le rappel attend la minute suivante (Jean-Luc 2026-12-15) */
    api(API + '/taches/maintenant').then(function (r) {
      var vus = {}; try { vus = JSON.parse(localStorage.getItem('mg_tache_rappel') || '{}'); } catch (e) { /* */ }
      /* tâche confiée par quelqu'un de l'équipe : Barbara l'annonce une fois (Jean-Luc 2026-12-11) */
      (r.recues || []).forEach(function (t) {
        var quand = t.date ? ' pour ' + new Date(t.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + (t.heure ? ' à ' + t.heure.replace(':', ' h ') : '') : '';
        /* le prénom et le nom de qui l'envoie, et le jour et l'heure de l'envoi (Jean-Luc 2026-12-12) */
        var envoi = t.confieeLe ? new Date(t.confieeLe) : null, le = '';
        if (envoi && !isNaN(envoi)) le = ' le ' + envoi.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + envoi.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
        var dit = (t.de || 'Quelqu’un') + ' vous a confié une tâche' + le + (quand ? ', à faire' + quand : '') + ' : ' + t.titre + '.' + (t.note ? ' ' + t.note : '') + ' Elle est dans Mes tâches.';
        if (B.hist === 'todo') B.hist = null; ouvrir();
        B.msgs.push({ role: 'assistant', texte: '📥 ' + dit, props: [{ type: 'tache_faite', id: 'p' + Math.random().toString(36).slice(2, 9), tacheId: t.id, titre: t.titre }] });
        sauver(); redessiner(); parler(dit);
      });
      var neufs = (r.dues || []).filter(function (t) { return !vus[t.id + t.date + t.heure]; });
      if (!neufs.length) return;
      neufs.forEach(function (t) { vus[t.id + t.date + t.heure] = 1; });
      try { localStorage.setItem('mg_tache_rappel', JSON.stringify(vus)); } catch (e) { /* */ }
      var txt = (neufs.length > 1 ? 'Rappels : ' : 'Rappel : ') + neufs.map(function (t) { return t.titre + ' (' + t.heure.replace(':', ' h ') + ')'; }).join(' ; ') + '.';
      if (B.hist === 'todo') B.hist = null; ouvrir();
      B.msgs.push({ role: 'assistant', texte: '⏰ ' + txt, props: neufs.map(function (t) { return { type: 'tache_faite', id: 'p' + Math.random().toString(36).slice(2, 9), tacheId: t.id, titre: t.titre }; }) });
      sauver(); redessiner(); parler(txt);
    }).catch(function () { /* */ });
  }
  setInterval(rappelsTaches, 60000);
  /* un geste a-t-il déjà eu lieu sur la page ? (sinon le navigateur, l'iPhone surtout, coupe la voix) */
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, function () { B.geste = true; }, { capture: true, passive: true }); });
  /* la dictée des autres cases libère d'abord le micro tenu par Barbara (guet du mot « stop », écoute, carnet) */
  window.MGBarbaraMicro = { liberer: function () { finGuet(); arreterMicro(); finDictee(); } };
  window.MGBarbara = { devis: function (p) { return preparerDevis(p); }, ecouter: function (id, nom) { ecOuvrir(id, nom); }, ouvrir: ouvrir, fermer: fermer, demander: function (t) { ouvrir(); envoyer(t); }, point: function () { ouvrir(); envoyer('', { briefing: true }); }, photo: function (u) { B.photo = u || DEFAUT; bouton(); if (B.ouvert) redessiner(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
