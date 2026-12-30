'use strict';
/*
 * Commande préparée par l'IA (comme « ✨ Devis avec l'IA » de JEPRIVATIZ) :
 * infos du client en vrac (texte ou dictée) → fiche client → prestations du catalogue Magnolia → devis à vérifier.
 * L'IA ne voit que le catalogue visible (titres, prix TTC, unités, minimums) ; jamais de coût d'achat ni de fournisseur.
 * Le serveur revérifie tout ce qu'elle propose : prestation existante et visible, quantité au moins égale au minimum.
 */
const { avecPortion } = require('./util');
const LIVR = require('../public/js/livraison-paliers');

/* client Anthropic : clé ANTHROPIC_API_KEY (variable Railway). opts.ask permet aux tests de simuler l'IA. */
function createIa({ env = process.env, ask, chat, log = console, conso, sante } = {}) {
  /* compteur des dépenses (server/ia-conso.js) : chaque réponse de l'IA y est notée */
  const noter = (r, quoi) => { try { if (r?.usage) conso?.noter(r.model || env.AI_MODEL || 'claude-opus-5-5', r.usage, quoi); } catch { /* */ } };
  const actif = !!(ask || chat || env.ANTHROPIC_API_KEY);
  let eclairRefuse = 0;
  /* images : photos jointes (JPEG en base64, réduites par le navigateur) pour que l'IA les voie */
  async function demander(prompt, { effort = 'low', maxTokens = 4000, images = [], usage, auto, modele } = {}) {
    if (ask) { const t = await ask(prompt, { images }); if (t && typeof t === 'object' && t.usage) { noter(t, { usage, auto }); return String(t.texte ?? ''); } return String(t); }
    if (!env.ANTHROPIC_API_KEY) throw Object.assign(new Error('Clé IA non configurée.'), { code: 'not_granted' });
    const Anthropic = require('@anthropic-ai/sdk');
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}) });
    /* la réflexion de l'IA (toujours active sur Opus 5.5) compte dans max_tokens : on laisse toujours de la marge
       (seuls les mots vraiment écrits sont payés) et on passe en flux pour ne jamais buter sur un délai d'attente.
       Avant (2026-12-04), un reportage avec photos dépassait les 8 000 et l'écran disait seulement « L'IA n'a pas répondu ». */
    const plafond = Math.max(maxTokens * 3, 16000);
    let r;
    try {
      r = await client.messages.stream({
        model: modele || env.AI_MODEL || 'claude-opus-5-5',
        max_tokens: plafond,
        /* modele : tri des e-mails Gmail en Haiku (server/gmail.js), sans réglage d'effort */
        ...(/haiku/.test(modele || '') ? {} : { output_config: { effort } }),
        messages: [{ role: 'user', content: images.length ? [...images.map(data => String(data).startsWith('pdf:') ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: String(data).slice(4) } } : { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }), { type: 'text', text: String(prompt).slice(0, 150000) }] : String(prompt).slice(0, 150000) }],
      }).finalMessage();
    } catch (e) {
      log.error?.('[ia]', e.status || '', e.message);
      throw erreurIa(e);
    }
    noter(r, { usage, auto });
    if (r.stop_reason === 'refusal') throw Object.assign(new Error('refus'), { code: 'refused', texte: 'L’IA a refusé ce texte.' });
    if (r.stop_reason === 'max_tokens') {
      log.error?.('[ia] réponse coupée (max_tokens', plafond + ')');
      throw Object.assign(new Error('coupée'), { code: 'ai_failed', texte: 'La réponse de l’IA était trop longue et a été coupée. Réessayez avec un texte plus court ou moins de photos.' });
    }
    return r.content.filter(b => b.type === 'text').map(b => b.text).join('');
  }
  /* conversation avec outils (Barbara, server/barbara.js) : renvoie le message complet de l'IA (texte + appels d'outils).
     opts.chat permet aux tests de simuler l'IA. */
  /* rapide : Sonnet 5.5 sans réflexion (Barbara, 2026-12-11 : « le temps de réponse est assez long ») ; en cas de refus de l'API, on repasse sur le modèle normal.
     cache : outils + début du prompt + conversation gardés 5 min par Anthropic (moins de temps et moins cher au tour suivant) */
  /* éclair (Barbara, 2026-12-13 : « beaucoup trop de latence ») : même Opus, même réflexion, mais en vitesse rapide d'Anthropic
     (speed: 'fast', texte écrit ~2,5 fois plus vite, prix ×2) ; si le compte ne l'a pas (400/403/429), on refait l'appel en vitesse normale.
     surTexte(morceau) : le texte arrive au fil de l'eau (l'écran de Barbara l'affiche sans attendre la fin). */
  async function converser({ system, messages, tools, effort = 'low', maxTokens = 3000, usage, rapide = false, eclair = false, surTexte }) {
    if (chat) {
      const r = await chat({ system, messages, tools, rapide, eclair });
      if (surTexte && r && r.content) for (const b of r.content) if (b.type === 'text' && b.text) surTexte(b.text);
      noter(r, { usage }); return r;
    }
    /* cache gardé 1 h (et pas 5 min) pour les outils et le début du prompt : Barbara est souvent rouverte après une pause */
    const outils = (tools || []).map((t, i, L) => i === L.length - 1 ? { ...t, cache_control: { type: 'ephemeral', ttl: '1h' } } : t);
    const sys = Array.isArray(system) ? system.map(b => b.cache_control ? { ...b, cache_control: { type: 'ephemeral', ttl: '1h' } } : b) : system;
    /* repères de cache : 4 au plus par appel (outils, prompt système, fin de la partie stable de la conversation, dernier message).
       Un repère posé par l'appelant dans la conversation (Barbara : fin des documents + historique) est gardé s'il reste de la place. */
    const L0 = messages || [];
    let place = 4 - (outils.length ? 1 : 0) - (Array.isArray(sys) ? sys.filter(b => b.cache_control).length : 0) - 1;
    const garder = new Set();
    for (let i = L0.length - 2; i >= 0 && place > 0; i--) {
      const c = L0[i].content;
      if (Array.isArray(c) && c.some(b => b && b.cache_control)) { garder.add(i); place--; }
    }
    const msgs = L0.map((m, i, L) => {
      const blocs = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content || []).map(b => { if (garder.has(i)) return b; const { cache_control, ...x } = b; return x; });
      if (i === L.length - 1 && blocs.length) blocs[blocs.length - 1] = { ...blocs[blocs.length - 1], cache_control: { type: 'ephemeral' } };
      return { ...m, content: blocs };
    });
    if (!env.ANTHROPIC_API_KEY) throw Object.assign(new Error('Clé IA non configurée.'), { code: 'not_granted', texte: 'La clé ANTHROPIC_API_KEY n’est pas dans Railway.' });
    const Anthropic = require('@anthropic-ai/sdk');
    /* fiabilité (2026-12-13, toute l'équipe sur Barbara) : un appel ne traîne jamais plus de 60 s, un seul nouvel essai automatique */
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: +env.BARBARA_IA_DELAI_MS || 60000, maxRetries: 1, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}) });
    const lancer = params => {
      const s = client.messages.stream(params);
      if (surTexte) s.on('text', d => { try { surTexte(d); } catch { /* l'écran a pu fermer */ } });
      return s.finalMessage();
    };
    let r;
    try {
      const base = { model: env.AI_MODEL || 'claude-opus-5-5', max_tokens: Math.max(maxTokens * 3, 16000), output_config: { effort }, system: sys, messages: msgs, tools: outils };
      const normal = async () => {
        if (!eclair || eclairRefuse > Date.now()) return lancer(base);
        try { return await lancer({ ...base, speed: 'fast' }); }
        catch (e) {
          if (![400, 403, 404, 429].includes(e.status)) throw e;
          /* pas de vitesse rapide pour ce compte (ou limite atteinte) : on n'insiste pas pendant 10 min */
          eclairRefuse = Date.now() + 10 * 60e3; log.error?.('[ia] vitesse rapide refusée (' + e.status + '), vitesse normale :', e.message);
          return lancer(base);
        }
      };
      const sonnet = () => lancer({ model: env.BARBARA_MODEL || 'claude-sonnet-5-5', max_tokens: Math.max(maxTokens * 2, 8000), thinking: { type: 'between_tools' }, output_config: { effort }, system: sys, messages: msgs, tools: outils });
      if (rapide) {
        try { r = await sonnet(); }
        catch (e) { if (e.status !== 400 && e.status !== 404) throw e; log.error?.('[ia] mode rapide refusé, modèle normal :', e.message); r = await normal(); }
      } else {
        try { r = await normal(); }
        catch (e) {
          /* Opus surchargé, limite atteinte, délai dépassé ou coupure : la même question part sur Sonnet, sans rien dire à l'équipe */
          const passager = e.status === 429 || e.status === 529 || e.status >= 500 || !e.status;
          if (!passager || /credit balance|billing/i.test(String(e?.error?.error?.message || e?.message || ''))) throw e;
          log.error?.('[ia] Opus indisponible (' + (e.status || e.name) + '), repli sur Sonnet :', e.message);
          sante?.signaler('ia-lente', { niveau: 'attention', texte: 'L’IA principale de Barbara (Opus) a été indisponible ou trop lente (' + (e.status || 'délai') + ') : réponse donnée par Sonnet.', conseil: 'Rien à faire si c’est rare. Si cela revient souvent, voir la page status.anthropic.com.' });
          r = await sonnet();
        }
      }
    } catch (e) {
      log.error?.('[ia]', e.status || '', e.message);
      const err = erreurIa(e);
      if (err.code === 'credits') sante?.signaler('ia-credits', { texte: 'Les crédits Anthropic sont épuisés : Barbara et toute l’IA du site ne répondent plus.', conseil: 'Recharger sur console.anthropic.com › Billing (et activer la recharge automatique).' });
      else if (err.code === 'cle') sante?.signaler('ia-cle', { texte: 'La clé Anthropic est refusée : Barbara ne répond plus.', conseil: 'Créer une nouvelle clé sur console.anthropic.com et la mettre dans Railway (ANTHROPIC_API_KEY).' });
      throw err;
    }
    sante?.effacer('ia-credits'); sante?.effacer('ia-cle');
    noter(r, { usage });
    if (r.stop_reason === 'refusal') throw Object.assign(new Error('refus'), { code: 'refused', texte: 'L’IA a refusé cette demande.' });
    return r;
  }
  return { actif, demander, converser };
}

/* erreur de l'API Anthropic → message clair en français (e.texte), pour que l'équipe sache quoi faire */
function erreurIa(e) {
  const m = String(e?.error?.error?.message || e?.message || '');
  const st = e?.status;
  let code = 'ai_failed', texte = 'L’IA n’a pas répondu. Réessayez dans un instant.';
  if (/credit balance|billing|purchase credits/i.test(m)) { code = 'credits'; texte = 'L’IA ne peut plus répondre : les crédits du compte Anthropic sont épuisés. Rechargez-les sur console.anthropic.com › Billing, puis réessayez.'; }
  else if (st === 401 || st === 403) { code = 'cle'; texte = 'L’IA refuse la clé : la clé ANTHROPIC_API_KEY de Railway n’est plus valable (supprimée ou expirée). Créez-en une nouvelle sur console.anthropic.com et remplacez-la dans Railway.'; }
  else if (st === 429) { code = 'limite'; texte = 'L’IA reçoit trop de demandes en ce moment (ou la limite de dépense du compte Anthropic est atteinte). Réessayez dans une minute.'; }
  else if (st === 529 || st >= 500) { code = 'surcharge'; texte = 'Le service de l’IA est surchargé. Réessayez dans une minute.'; }
  else if (st === 413 || /too large|exceed/i.test(m)) { code = 'trop_gros'; texte = 'Trop de données envoyées à l’IA (photos trop lourdes). Réessayez avec moins de photos.'; }
  else if (st === 400) { texte = 'L’IA a refusé la demande (' + m.slice(0, 160) + ').'; }
  return Object.assign(new Error(texte), { code, texte, status: st });
}

/* premier objet ou tableau JSON trouvé dans la réponse */
function json(t) {
  const s = String(t || ''), a = s.search(/[[{]/), b = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (a < 0 || b < a) throw Object.assign(new Error('json'), { code: 'ai_failed' });
  return JSON.parse(s.slice(a, b + 1));
}

const str = (v, n = 200) => (v == null ? '' : String(v).trim().slice(0, n));
const euro = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

function promptFiche(texte, evenements, aujourdhui, sources = []) {
  return `Tu aides l'équipe de Magnolia Traiteur (traiteur événementiel à Villebon-sur-Yvette, livraison 7 j/7 à Paris et dans toute l'Île-de-France) à créer une fiche client à partir de notes prises au téléphone. Aujourd'hui : ${aujourdhui}.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour, avec ces clés (chaîne vide ou null si l'info n'est pas donnée, n'invente rien) :
{"prenom":"","nom":"","tel":"","email":"","societe":"","type":une valeur EXACTE de ${JSON.stringify(evenements)} ou "","date":"AAAA-MM-JJ (date de l'événement ; si l'année manque, la prochaine occurrence)","horaire":"heure de livraison ou de début, ex. 19 h","invites":nombre d'invités,"cp":"code postal du lieu de livraison (5 chiffres)","ville":"ville de livraison","adresse":"adresse de livraison","facturation":{"adresse":"n° et rue de facturation, SEULEMENT si elle est donnée et différente de la livraison","cp":"","ville":""},"serveurs":nombre de serveurs ou maîtres d'hôtel demandés (0 si rien),"heures":nombre d'heures de service (0 si rien),"vaisselle":"petit" (vaisselle jetable éco-responsable) ou "grand" (vaisselle en dur, nappage) ou "","budget":budget TTC en euros (nombre) ou null,"source":${sources.length ? `par où le client nous a connus : une valeur EXACTE de ${JSON.stringify(sources)} ou ""` : '""'},"lieu":"nom de la salle ou du lieu de réception s'il est donné (ex. une salle à privatiser), sinon \"\"","notes":"autres précisions utiles pour le devis (allergies, régimes, horaires, accès…)"}

Notes du commercial :
"""${String(texte).slice(0, 6000)}"""`;
}

/* catalogue compact pour l'IA : une ligne par prestation visible */
function catalogueCompact(c) {
  const rub = new Map((c.rubriques || []).map(r => [r.slug, r]));
  const visibles = (c.produits || []).filter(p => p.statut !== 'masque' && rub.get(p.rubrique)?.statut !== 'masque');
  const lignes = visibles.map(p => {
    const choix = (p.groupes || []).filter(g => !g.compris).flatMap(g => g.mode === 'gateaux' ? [`dessert ${(g.options || []).map(o => o.label).join(' / ')} (petits fours OU grands gâteaux ; pour un petit groupe un supplément est calculé tout seul, ne pas l’ajouter ni annoncer « même prix » ; assez de parts pour tous les invités ; écrire le choix du client dans le détail, ex. « Fraisier 32 parts × 1 »)`] : (g.options || []).map(o => o.label && (o.supCents && g.mode === 'quantites' ? `${o.label} (supplément + ${euro(o.supCents)} TTC la part)` : o.label))).filter(Boolean);
    return [p.slug, p.titre, rub.get(p.rubrique)?.nom || p.rubrique,
      p.prixCents == null ? 'prix à confirmer' : euro(p.prixCents) + ' TTC / ' + (p.unite || 'unité'),
      'min ' + (p.min || 1),
      p.regime === 'vegan' ? 'VÉGAN' : p.regime === 'vegetarien' ? 'VÉGÉTARIEN' : '',
      choix.length ? 'au choix : ' + [...new Set([...choix.slice(0, 12), ...choix.filter(x => x.includes('supplément'))])].join(', ') + (choix.length > 12 ? '…' : '') : ''].filter(Boolean).join(' | ');
  });
  return { visibles, texte: lignes.join('\n') };
}

function promptProduits(fiche, texte, compact, tarifs, anciens = []) {
  return `Tu es conseiller commercial chez Magnolia Traiteur. À partir de la demande du client, compose sa commande en choisissant UNIQUEMENT des prestations de la liste ci-dessous (une ligne par prestation : identifiant | titre | rubrique | prix TTC / unité | minimum | choix possibles).
Règles :
- RÈGLE ABSOLUE (Jean-Luc) : le devis ne contient QUE ce que le client demande. JAMAIS de devis « à tiroirs », long et cher : n'ajoute aucune entrée, salade, dessert, pâtisserie, gâteau, pièce montée, boisson, animation, autre spécialité ni aucun complément qu'il n'a pas demandé. « Un couscous pour 50 personnes » = UNE ligne de couscous (la formule la plus simple, ex. Couscous 1 viande) pour 50, rien d'autre.
- Le TYPE d'événement (« Cocktail », « Mariage », « Anniversaire »…) n'est JAMAIS un produit demandé : un événement de type « Cocktail » ne donne pas un cocktail dans le devis.
- S'il reste vague sur la formule (« un buffet antillais pour 40 »), choisis UNE formule de ce qu'il demande et les quantités pour ses invités.
- demande : pour chaque article, les mots du client (ou la case cochée) auxquels il répond, ex. « couscous pour 50 personnes ». Un article sans demande du client n'a rien à faire dans le devis.
- suggestions : tes autres idées utiles (entrées, desserts, boissons…), 3 identifiants de prestations au maximum, qui NE vont PAS dans le devis (on les cite seulement dans l'e-mail). Liste vide si rien.
- Quantité : pour une prestation « par personne », mets le nombre d'invités ; pour une prestation à la pièce ou à la portion, une quantité raisonnable pour le nombre d'invités ; JAMAIS moins que le minimum indiqué.
- Ne propose pas le personnel, la livraison ni la vaisselle (déjà gérés à part : personnel ${euro(tarifs.personnel?.heureCents || 4188)} TTC/h, livraison au km aller-retour selon le total de la commande : ${LIVR.tranches(tarifs).map(t => `${t.libelle} → ${t.prix}`).join(', ')} ; hors Île-de-France : sur consultation).
- Si le client donne un budget, respecte-le autant que possible.
- Si le client veut un repas végan (ou vegan), ne prends QUE des prestations marquées VÉGAN. S'il veut un repas végétarien (sans viande ni poisson), ne prends QUE des prestations marquées VÉGAN ou VÉGÉTARIEN.
- note : les choix du client pour cette prestation (ex. « entrées : accras, boudins »), sinon "". Pour un plat « supplément … la part » (ex. coq roussi), écris le nombre de parts : « plats : colombo de poulet × 20, coq roussi × 20 » (le supplément est ajouté tout seul sur le devis).
- pourquoi : raison courte en français (12 mots maximum).
- introuvables : tout ce que le client demande EXPLICITEMENT (plat, boisson, matériel, appareil, animation, service…) et qui n'est PAS dans la liste. Ne le remplace JAMAIS par une prestation différente : écris-le simplement dans "introuvables" (ex. « appareil à raclette »). Les envies vagues (« quelque chose de festif ») n'y vont pas. Liste vide si tout est trouvé.
${anciens.length ? `- Voici d'anciens devis de Magnolia qui ressemblent à cette demande (les signés ont plu à un client) : si l'un d'eux correspond bien, PARS DE CE DEVIS mais garde SEULEMENT ses prestations qui répondent à la demande du client (jamais le reste), adapte les quantités au nombre d'invités, ajoute ce qu'il demande en plus. Indique son numéro dans "base" ; sinon "base" vaut "".
Anciens devis proches :
${anciens.map(a => `${a.numero} (${a.statut}${a.modele ? ', modèle' : ''}${a.type ? ', ' + a.type : ''}${a.invites ? ', ' + a.invites + ' invités' : ''}) : ${a.lignes.map(l => l.slug + ' × ' + l.qte).join(', ')}`).join('\n')}
` : ''}Réponds UNIQUEMENT avec un objet JSON, sans texte autour : {"base":"${anciens.length ? 'numéro de l’ancien devis repris, ou vide' : ''}","articles":[{"slug":"identifiant","qte":nombre,"note":"","pourquoi":"","demande":""}],"introuvables":[],"suggestions":[]} (20 articles maximum).

Client : ${JSON.stringify(fiche)}

Demande d'origine :
"""${String(texte).slice(0, 6000)}"""

Prestations :
${compact.texte}`;
}

/* demandes explicites du client absentes du catalogue (réponse de promptProduits) → textes courts, sans doublon */
function introuvables(rep) {
  const l = Array.isArray(rep?.introuvables) ? rep.introuvables : [];
  return [...new Set(l.map(x => str(typeof x === 'string' ? x : x?.nom || x?.titre || '', 80)).filter(Boolean))].slice(0, 10);
}

/* idées de l'IA hors devis (réponse de promptProduits) → titres de prestations visibles du catalogue, jamais un texte inventé ;
   elles vont dans l'e-mail, jamais dans le devis (Jean-Luc 2026-12-16, D-2026-0055) */
function suggestions(rep, visibles, exclus = []) {
  const ok = new Map(visibles.map(p => [p.slug, p])), non = new Set(exclus);
  const l = Array.isArray(rep?.suggestions) ? rep.suggestions : [];
  return [...new Set(l.map(x => str(typeof x === 'string' ? x : x?.slug, 160)).filter(x => ok.has(x) && !non.has(x)))].slice(0, 3).map(x => ok.get(x).titre);
}

/* fiche lue par l'IA → valeurs propres et sûres */
function nettoyerFiche(j, evenements, sources = []) {
  const n = v => Math.max(0, Math.round(+v || 0));
  const fact = require('./devis-adresses').nette(j.facturation);
  const src = sources.find(x => x.toLowerCase() === str(j.source, 60).toLowerCase()) || '';
  return {
    prenom: str(j.prenom, 60), nom: str(j.nom, 80), tel: str(j.tel, 30), email: str(j.email, 160).toLowerCase(), societe: str(j.societe, 120),
    type: evenements.includes(j.type) ? j.type : '', date: /^\d{4}-\d{2}-\d{2}$/.test(str(j.date)) ? str(j.date) : '', horaire: str(j.horaire, 60),
    invites: Math.min(10000, n(j.invites)) || '', cp: /^\d{5}$/.test(str(j.cp)) ? str(j.cp) : '', ville: str(j.ville, 80), adresse: str(j.adresse, 200),
    serveurs: Math.min(50, n(j.serveurs)) || '', heures: Math.min(24, n(j.heures)) || '', vaisselle: ['petit', 'grand'].includes(j.vaisselle) ? j.vaisselle : '',
    budget: n(j.budget) || '', notes: str(j.notes, 1500), source: src, lieu: str(j.lieu, 120), ...(fact ? { facturation: fact } : {}),
  };
}

/* propositions de l'IA → lignes vérifiées (prestation visible, quantité ≥ minimum, prix du catalogue) */
function nettoyerArticles(liste, c, visibles) {
  const ok = new Map(visibles.map(p => [p.slug, p])), vus = new Set();
  return (Array.isArray(liste) ? liste : []).map(x => {
    const p = ok.get(str(x?.slug, 160)); if (!p || vus.has(p.slug)) return null; vus.add(p.slug);
    const min = Math.max(1, +p.min || 1);
    return { slug: p.slug, titre: p.titre, rubrique: c.rubriques.find(r => r.slug === p.rubrique)?.nom || '', unite: p.unite || '', prixCents: p.prixCents ?? null, min,
      qte: Math.max(min, Math.min(100000, Math.round(+x.qte || min))), note: str(x.note, 300), pourquoi: str(x.pourquoi, 140), demande: str(x.demande, 160), photo: p.photos?.[0]?.src || '' };
  }).filter(Boolean).slice(0, 25);
}

/* ---------- « Demander à l'IA de modifier ce devis » ----------
   L'IA reçoit les lignes actuelles + la consigne de l'équipe (« supprime le DJ et mets une contorsionniste »)
   et répond par une liste d'opérations. Le serveur applique ces opérations lui-même : prix, coût et TVA
   viennent toujours du catalogue, quantité jamais sous le minimum. Rien n'est enregistré : l'équipe valide. */
function promptModif({ lignes, evenement, remiseCents, consigne, compact, tarifs }) {
  const L = (lignes || []).map((l, i) => l.type === 'titre' && l.note
    ? `${i} | OBSERVATION (sans prix, à garder) | ${str(l.designation, 200)}`
    : l.type === 'titre'
    ? `${i} | TITRE | ${str(l.designation, 120)}`
    : `${i} | ${str(l.designation, 120)}${l.detail ? ' (' + str(l.detail, 120) + ')' : ''} | qte ${l.qte} ${l.unite || ''} | ${euro(l.puCents || 0)} TTC l'unité${l.produit ? ' | catalogue : ' + l.produit : ' | ligne libre'}`).join('\n');
  return `Tu es conseiller commercial chez Magnolia Traiteur. Voici un devis en cours. L'équipe te demande une modification. Applique EXACTEMENT ce qui est demandé, rien de plus.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"operations":[...],"explication":"une phrase en français qui résume ce que tu as fait"}
Opérations possibles (indices = numéros de ligne ci-dessous, ceux du devis AVANT modification) :
- {"op":"supprimer","ligne":3}
- {"op":"quantite","ligne":3,"qte":80}
- {"op":"prix","ligne":3,"puTTC":12.5}  (seulement si l'équipe demande un prix précis)
- {"op":"texte","ligne":3,"designation":"…","detail":"…"}
- {"op":"ajouter","slug":"identifiant du catalogue","qte":40,"detail":"","apres":3}  ("apres" = indice de la ligne après laquelle insérer, -1 pour le début, absent = à la fin ; pour REMPLACER une ligne, supprime-la et ajoute la nouvelle avec "apres" = son indice)
- {"op":"personnel","serveurs":2,"heures":5,"apres":3}  (personnel de service à ${euro(tarifs.personnel?.heureCents || 4188)} TTC l'heure)
- {"op":"libre","designation":"…","detail":"","qte":1,"unite":"forfait","puTTC":150,"tva":20,"apres":3}  (seulement si rien ne convient dans le catalogue ET que l'équipe donne le prix)
- {"op":"titre","designation":"…","apres":3}
- {"op":"invites","nombre":80}  (change le nombre d'invités de l'événement ; si l'équipe le demande, adapte aussi avec "quantite" les lignes vendues par personne)
- {"op":"livraison","euros":85,"offerte":false}  (frais de livraison : TOUJOURS cette opération pour les ajouter, changer leur montant TTC total, les mettre à 0 ou les enlever ("euros":0) ou les offrir ("offerte":true) ; la livraison n'est pas dans le catalogue et c'est normal ; si l'équipe demande de l'ajouter sans donner de montant, ne l'ajoute pas et demande le montant dans "explication")
- {"op":"remise","euros":50}  (remise TTC sur le total ; 0 pour l'enlever)
Règles : choisis les prestations UNIQUEMENT dans le catalogue ci-dessous (une ligne : identifiant | titre | rubrique | prix | minimum) ; quantité jamais sous le minimum. Si la demande est impossible ou floue, renvoie "operations":[] et explique pourquoi dans "explication".

Événement : ${JSON.stringify({ type: evenement?.type || '', date: evenement?.date || '', invites: evenement?.invites || '', lieu: evenement?.lieu || '' })}
Remise actuelle : ${euro(remiseCents || 0)}

Lignes du devis (indice | désignation | quantité | prix TTC | origine) :
${L || '(aucune ligne)'}

Demande de l'équipe :
"""${String(consigne).slice(0, 3000)}"""

Catalogue :
${compact.texte}`;
}

function appliquerModif(rep, { lignes, evenement, remiseCents }, c, visibles, tarifs = {}, { fraisLibres = true } = {}) {
  const ok = new Map(visibles.map(p => [p.slug, p]));
  const src = (lignes || []).map(l => ({ ...l }));
  const ops = (Array.isArray(rep?.operations) ? rep.operations : []).slice(0, 60);
  const idx = v => { const n = Math.round(+v); return Number.isInteger(n) && n >= 0 && n < src.length ? n : null; };
  const suppr = new Set(), inserts = new Map(), changes = [];
  const pos = v => { const n = Math.round(+v); return v == null || v === '' || Number.isNaN(n) ? 'fin' : n < 0 ? -1 : Math.min(n, src.length - 1); };
  const inserer = (apres, l) => { const k = pos(apres); if (!inserts.has(k)) inserts.set(k, []); inserts.get(k).push(l); };
  let inv = evenement?.invites ?? null, remise = remiseCents || 0, frais = null, fraisRefuses = false; /* fraisLibres = droit « Modifier les frais de livraison » (Jean-Luc, 2026-12-30) */
  for (const o of ops) {
    const op = str(o?.op, 20);
    if (op === 'supprimer') { const i = idx(o.ligne); if (i != null && LIVR.estFrais(src[i])) { if (fraisLibres) frais = frais || { cents: 0, offerte: false }; else fraisRefuses = true; continue; } /* la livraison se met à 0 €, elle ne se retire pas */ if (i != null && !suppr.has(i)) { suppr.add(i); changes.push({ type: 'retire', texte: src[i].designation + (src[i].type === 'titre' ? ' (titre)' : ` · ${src[i].qte} ${src[i].unite || ''}`.trimEnd()) }); } }
    else if (op === 'quantite') {
      const i = idx(o.ligne); if (i == null || src[i].type === 'titre') continue;
      if (!fraisLibres && LIVR.estFrais(src[i])) { fraisRefuses = true; continue; }
      const p = src[i].produit ? c.bySlug?.get(src[i].produit) : null, min = Math.max(1, +(p?.min || 1));
      const q = Math.max(p ? min : 0.01, Math.min(100000, +String(o.qte).replace(',', '.') || 0));
      if (q && q !== +src[i].qte) { changes.push({ type: 'modifie', texte: `${src[i].designation} : quantité ${src[i].qte} → ${q}${p && q === min && +o.qte < min ? ' (minimum)' : ''}` }); src[i].qte = q; }
    } else if (op === 'prix') {
      const i = idx(o.ligne), pu = Math.round(+String(o.puTTC).replace(',', '.') * 100); if (i == null || src[i].type === 'titre' || !(pu >= 0)) continue;
      if (LIVR.estFrais(src[i])) { if (fraisLibres) frais = { cents: pu, offerte: false }; else fraisRefuses = true; continue; }
      if (pu !== src[i].puCents) { changes.push({ type: 'modifie', texte: `${src[i].designation} : prix ${euro(src[i].puCents || 0)} → ${euro(pu)}` }); src[i].puCents = pu; }
    } else if (op === 'texte') {
      const i = idx(o.ligne); if (i == null || (!fraisLibres && LIVR.estFrais(src[i]))) continue;
      const d = str(o.designation, 200), det = o.detail != null ? str(o.detail, 400) : null;
      if (d && d !== src[i].designation) { changes.push({ type: 'modifie', texte: `« ${src[i].designation} » → « ${d} »` }); src[i].designation = d; }
      if (det != null && det !== (src[i].detail || '')) { src[i].detail = det; if (!d) changes.push({ type: 'modifie', texte: `${src[i].designation} : détail modifié` }); }
    } else if (op === 'ajouter') {
      const p = ok.get(str(o.slug, 160)); if (!p) continue;
      const min = Math.max(1, +p.min || 1), q = Math.max(min, Math.min(100000, Math.round(+o.qte || min)));
      const l = { designation: avecPortion(p.titre), detail: str(o.detail, 400), qte: q, unite: p.unite || 'unité', puCents: p.prixCents ?? 0, coutCents: p.coutCents ?? null, tva: p.tva ?? 10, produit: p.slug };
      inserer(o.apres, l);
      /* grands gâteaux du Grand Cocktail : le supplément éventuel suit la ligne */
      if ((p.groupes || []).some(g => g.mode === 'gateaux')) {
        const D = require('./devis'), x = D.supplementsParPart({ qte: q, choix: D.choixDepuisNote(l.detail, p, q) }, p).find(y => y.id === 'gateaux');
        if (x) { inserer(o.apres, { designation: x.ligne, detail: avecPortion(p.titre), qte: 1, unite: x.unite, puCents: x.puCents, coutCents: x.coutCents, tva: l.tva, supplement: x.id }); changes.push({ type: 'ajoute', texte: `${x.ligne} · ${euro(x.puCents)}` }); }
      }
      changes.push({ type: 'ajoute', texte: `${p.titre} · ${q} ${p.unite || ''} × ${p.prixCents == null ? 'prix à confirmer' : euro(p.prixCents)}`.replace(/\s+·/, ' ·') });
    } else if (op === 'personnel') {
      const nb = Math.max(1, Math.min(50, Math.round(+o.serveurs || 1))), h = Math.max(tarifs.personnel?.minHeures || 4, Math.min(24, Math.round(+o.heures || 0)));
      inserer(o.apres, { designation: tarifs.personnel?.label || 'Personnel de service', detail: `${nb} pers. × ${h} h`, qte: nb * h, unite: 'heure', personnel: true, puCents: tarifs.personnel?.heureCents || 4188, coutCents: require('./devis').achatPersonnelService(c), tva: 20 });
      changes.push({ type: 'ajoute', texte: `Personnel de service · ${nb} pers. × ${h} h` });
    } else if (op === 'libre') {
      const d = str(o.designation, 200), pu = Math.round(+String(o.puTTC).replace(',', '.') * 100); if (!d || !(pu >= 0)) continue;
      if (!fraisLibres && /^\W*(frais de )?livraison\b/i.test(d)) { fraisRefuses = true; continue; }
      const q = Math.max(0.01, Math.min(100000, +o.qte || 1));
      inserer(o.apres, { designation: d, detail: str(o.detail, 400), qte: q, unite: str(o.unite, 30) || 'forfait', puCents: pu, coutCents: null, tva: [5.5, 10, 20].includes(+o.tva) ? +o.tva : 20 });
      changes.push({ type: 'ajoute', texte: `${d} · ${q} × ${euro(pu)} (ligne libre)` });
    } else if (op === 'titre') {
      const d = str(o.designation, 120); if (!d) continue; inserer(o.apres, { type: 'titre', designation: d }); changes.push({ type: 'ajoute', texte: `Titre « ${d} »` });
    } else if (op === 'invites') {
      const n = Math.max(1, Math.min(10000, Math.round(+o.nombre || 0))); if (n && n !== +inv) { changes.push({ type: 'modifie', texte: `Invités : ${inv || '—'} → ${n}` }); inv = n; }
    } else if (op === 'livraison') {
      const e = o.euros == null || o.euros === '' ? NaN : Math.round(+String(o.euros).replace(',', '.') * 100), offerte = o.offerte === true; if (!offerte && !(e >= 0)) continue;
      if (!fraisLibres && !offerte) { fraisRefuses = true; continue; }
      frais = { cents: e >= 0 ? e : 0, offerte };
    } else if (op === 'remise') {
      const r = Math.max(0, Math.round(+String(o.euros).replace(',', '.') * 100) || 0); if (r !== remise) { changes.push({ type: 'modifie', texte: `Remise : ${euro(remise)} → ${euro(r)}` }); remise = r; }
    }
  }
  const out = [...(inserts.get(-1) || [])];
  src.forEach((l, i) => { if (!suppr.has(i)) out.push(l); out.push(...(inserts.get(i) || [])); });
  out.push(...(inserts.get('fin') || []));
  /* frais de livraison donnés par l'équipe (Jean-Luc, 2026-12-30) : une seule ligne, montant tapé à la main */
  let lignesF = out.slice(0, 300);
  let refusLivraison = '';
  if (frais && !fraisLibres) { /* commercial : offrir seulement, et si la marge du devis reste suffisante */
    const D = require('./devis'), i = lignesF.findIndex(LIVR.estFrais), L = lignesF.slice();
    if (i < 0) refusLivraison = 'Pour offrir la livraison, ajoutez-la d’abord avec « Calculer selon la distance ».';
    else if (!LIVR.estOfferte(L[i])) {
      L[i] = LIVR.offrirLigne(L[i]); const p = D.peutOffrirLivraison({ lignes: L, remiseCents: remise });
      if (p.ok) { changes.push({ type: 'modifie', texte: `Frais de livraison : ${euro(Math.round((lignesF[i].puCents || 0) * (+lignesF[i].qte || 0)))} → offerte` }); lignesF = L; } else refusLivraison = `Livraison offerte impossible : ${p.raison}.`;
    }
    frais = null;
  }
  if (fraisRefuses) refusLivraison = [require('./devis').FRAIS_RESERVES, refusLivraison].filter(Boolean).join(' ');
  if (frais) {
    const S = require('../public/js/devis-sections'), ex = lignesF.find(LIVR.estFrais), tot = l => Math.round((l?.puCents || 0) * (+l?.qte || 0));
    lignesF = LIVR.poserFrais(tarifs, lignesF, { ...frais, ville: evenement?.ville }, (L, l) => S.inserer(L, l, 'livraison'));
    const n = lignesF.find(LIVR.estFrais), txt = l => l.offert ? 'offerte' : euro(tot(l));
    changes.push(ex ? { type: 'modifie', texte: `Frais de livraison : ${txt(ex)} → ${txt(n)}` } : { type: 'ajoute', texte: `Frais de livraison : ${txt(n)}` });
  }
  return { lignes: lignesF, invites: inv, remiseCents: remise, changements: changes, explication: refusLivraison ? (changes.length ? str(rep?.explication, 400) + ' ⚠ ' : '') + refusLivraison : str(rep?.explication, 400), ...(refusLivraison ? { refusLivraison } : {}) };
}

/* ---------- envois groupés : e-mail et SMS d'information rédigés par l'IA ---------- */
const MAISON = `Magnolia Traiteur : traiteur événementiel (Villebon-sur-Yvette, 91), livraison 7 j/7 à Paris et dans toute l'Île-de-France. Dix cuisines du monde (antillaise, libanaise, indienne, chinoise, japonaise, italienne, africaine…), la carte du chef, cocktails, buffets, plateaux, animations, personnel de service, vaisselle, lieux de réception. Ton : chaleureux, élégant, simple, vouvoiement.`;
function promptEmail(infos, { ton = '', site = '' } = {}) {
  return `${MAISON}
Rédige un e-mail d'information envoyé à nos clients à partir des informations ci-dessous (données en vrac par l'équipe).
Règles :
- En français, vouvoiement, phrases courtes et claires, sans fautes. N'invente AUCUN prix, date, pourcentage ou offre qui n'est pas dans les informations.
- Commence le corps par « Bonjour {prenom}, » ({prenom} sera remplacé par le prénom du client).
- Corps : 3 à 6 courts paragraphes séparés par une ligne vide. Tu peux mettre en gras avec **…** les 2 ou 3 informations clés, et une liste avec des lignes commençant par « - » si utile. Pas de signature (elle est ajoutée automatiquement), pas de lien de désinscription (ajouté automatiquement).
- objet : accrocheur, 60 caractères maximum, sans majuscules partout, un emoji au plus.
- titre : grand titre affiché en haut de l'e-mail, 8 mots maximum.
- bouton : texte d'un bouton d'action (4 mots maximum, ex. « Demander un devis ») et lien : une adresse donnée dans les informations, sinon "${site}/contact".
${ton ? '- Ton souhaité : ' + ton + '.\n' : ''}Réponds UNIQUEMENT avec un objet JSON, sans texte autour : {"objet":"","titre":"","corps":"","bouton":{"texte":"","lien":""}}

Informations :
"""${String(infos).slice(0, 6000)}"""`;
}
function promptSms(infos, { nbSms = 1, max = 160 } = {}) {
  return `${MAISON}
Rédige un SMS d'information envoyé à nos clients à partir des informations ci-dessous (données en vrac par l'équipe).
Règles impératives :
- ${max} caractères MAXIMUM au total (espaces compris) — c'est ${nbSms} SMS. Compte bien.
- Commence par « Magnolia Traiteur : » puis « Bonjour {prenom}, » ou directement le message si la place manque ({prenom} sera remplacé par le prénom).
- Écris sans accents circonflexes ni ç (ex. « fete », « garcon ») et sans guillemets typographiques, pour que le SMS reste au format standard. Les é è à ù sont permis.
- N'invente AUCUN prix, date ou offre absente des informations. Mets le numéro 07 63 66 98 92 si la place le permet. N'écris PAS l'adresse du site internet : elle est ajoutée automatiquement à la fin.
- N'ajoute PAS la mention STOP (ajoutée automatiquement), ni emoji.
Réponds UNIQUEMENT avec un objet JSON : {"texte":""}

Informations :
"""${String(infos).slice(0, 4000)}"""`;
}
function nettoyerEmail(j, site = '') {
  const b = j?.bouton || {};
  const lien = str(b.lien, 300);
  return { objet: str(j?.objet, 120), titre: str(j?.titre, 120), corps: str(j?.corps, 6000).replace(/\r/g, ''), bouton: { texte: str(b.texte, 40), lien: /^https?:\/\//.test(lien) || lien.startsWith('/') ? lien : site + '/contact' } };
}

module.exports = { introuvables, suggestions, erreurIa, promptEmail, promptSms, nettoyerEmail, createIa, json, promptFiche, catalogueCompact, promptProduits, nettoyerFiche, nettoyerArticles, promptModif, appliquerModif };
