'use strict';
/*
 * Barbara, l'assistante du back-office (Jean-Luc, 2026-12-11).
 * On lui parle (micro) ou on lui écrit ; elle répond à l'écrit et à voix haute, à partir des VRAIES données du CRM.
 * - Elle lit le CRM avec les droits de la personne connectée : chaque outil appelle l'API du back-office
 *   avec le cookie de la personne (mêmes filtres « seulement ses opportunités », mêmes droits factures…).
 * - Elle peut ouvrir un écran (fiche client, devis, agenda…) et PROPOSER une action (e-mail, SMS, appel/visio, note) :
 *   la proposition s'affiche dans une carte ; rien ne part tant que la personne n'a pas dit oui (bouton ou voix).
 * - Elle n'invente rien : si un outil ne répond pas, elle le dit.
 */

const PIZZ = require('../public/js/pizzaiolo.js');
const LIVR = require('../public/js/livraison-paliers'), SECTIONS = require('../public/js/devis-sections.js');
const { blocsPourIa } = require('./documents');
const RG = require('./regimes');
const PHOTOS = require('./barbara-photos'), NP = require('./barbara-produits');
const LIEN_OK = /^#\/[a-z-]*(?:\/[A-Za-z0-9_-]{1,80}){0,2}$/;
const str = (v, n = 300) => (v == null ? '' : String(v).trim().slice(0, n));
const euros = c => c == null ? null : Math.round(c / 100).toLocaleString('fr-FR') + ' €';
const eurosC = c => c == null ? null : (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; /* prix d'un produit : au centime (2,50 €) */
const ici = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const nomDe = x => String((typeof x === 'string' ? x : x?.nom) || '').trim();
const net = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STATUT_DEM = { demande: 'nouvelle demande', devis_envoye: 'devis envoyé', relance: 'relancé', discussion: 'en discussion', accord: 'accord du client', reserve: 'réservé (acompte reçu)', refuse: 'refusé', termine: 'terminé' };
const typeAg = x => x.type === 'evenement' || x.type === 'devisSigne' ? 'prestation' : x.type === 'anniversaire' ? 'anniversaire' : x.type === 'visio' ? 'visio' : x.type === 'appel' ? 'appel' : 'rendez-vous';
const STATUT_DEVIS = { brouillon: 'brouillon', envoye: 'envoyé, en attente de signature', accepte: 'signé', refuse: 'refusé', annule: 'annulé' };

/* régimes et allergies (Jean-Luc 2026-12-23) : mêmes cases pour lire une composition et pour adapter un menu */
const BESOINS = {
  allergenes: { type: 'array', items: { type: 'string', enum: [...require('./allergenes').ORDRE, 'lactose'] }, description: 'allergènes à éviter' },
  regimes: { type: 'array', items: { type: 'string', enum: Object.keys(RG.REGIMES) } },
  aliments: { type: 'array', items: { type: 'string' }, description: 'autres aliments à éviter ou pas aimés (kiwi, coriandre, champignon…)' },
};
const ADAPTATION = {
  pour: { type: 'number', description: 'nombre de personnes concernées si ce n’est PAS tout le monde (ex. 3 allergiques sur 50) ; vide = tous les invités' },
  ...BESOINS,
  retirerTout: { type: 'boolean', description: 'true = retirer TOUS les éléments qui ne conviennent pas à ces besoins (neConviennentPas de composition), quand la personne est d’accord ; retraits sert alors seulement à dire les remplaçants' },
  retraits: { type: 'array', description: 'éléments du menu à retirer, avec leur nom exact donné par composition', items: { type: 'object', properties: { element: { type: 'string' }, remplacant: { type: 'string', description: 'nom exact d’un remplaçant proposé par composition, accepté par la personne ; vide = retiré sans remplacement' }, supplementTTC: { type: 'number', description: 'supplément TTC par personne ou par unité, SEULEMENT si la personne l’a dit' } }, required: ['element'] } },
};
const OUTILS = [
  { name: 'point_du_jour', description: 'Situation du jour : rendez-vous et appels du jour et des 7 prochains jours, événements à venir, nouvelles demandes à traiter, clients qui demandent à être rappelés, devis à relancer, devis en attente, chiffre d’affaires signé du mois, factures impayées, anniversaires de clients, état du site. À utiliser pour le briefing du matin.', input_schema: { type: 'object', properties: {} } },
  { name: 'chercher_client', description: 'Cherche des clients (contacts) par nom, prénom, société, ville, téléphone, e-mail ou numéro de devis. Renvoie au plus 8 fiches avec leur identifiant.', input_schema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'] } },
  { name: 'dossier_client', description: 'Tout le dossier d’un client à partir de son identifiant : fiche (coordonnées, société, remarques), historique (demandes, devis, envois, appels, notes, anciennes affaires), rendez-vous programmés.', input_schema: { type: 'object', properties: { clientId: { type: 'string' } }, required: ['clientId'] } },
  { name: 'agenda', description: 'Agenda entre deux dates (AAAA-MM-JJ) : appels et visios programmés avec les clients, événements des clients (prestations), anniversaires.', input_schema: { type: 'object', properties: { du: { type: 'string' }, au: { type: 'string' } }, required: ['du', 'au'] } },
  { name: 'demandes', description: 'Demandes de devis / opportunités. filtre : "a_traiter" (nouvelles demandes que personne n’a encore prises), "en_cours" (pas refusées ni terminées), "toutes". texte : mot à chercher (nom, ville, type d’événement), facultatif.', input_schema: { type: 'object', properties: { filtre: { type: 'string', enum: ['a_traiter', 'en_cours', 'toutes'] }, texte: { type: 'string' } } } },
  { name: 'devis', description: 'Liste des devis. statut : "envoye" (en attente de signature), "accepte" (signés), "refuse", "brouillon", "tous". texte : client ou numéro, facultatif. du / au : période de création (AAAA-MM-JJ), facultatif.', input_schema: { type: 'object', properties: { statut: { type: 'string', enum: ['envoye', 'accepte', 'refuse', 'brouillon', 'tous'] }, texte: { type: 'string' }, du: { type: 'string' }, au: { type: 'string' } } } },
  { name: 'factures', description: 'Factures émises et ce qui reste à payer. impayees : true pour seulement celles qui ne sont pas soldées.', input_schema: { type: 'object', properties: { impayees: { type: 'boolean' } } } },
  { name: 'statistiques', description: 'Statistiques commerciales : ventes par rubrique, sources des demandes (Google, bouche-à-oreille…), historique des années passées (ancien CRM), meilleurs clients.', input_schema: { type: 'object', properties: {} } },
  { name: 'etat_site', description: 'État du site internet magnoliatraiteur.fr et du serveur : en ligne, temps de réponse, dernière mise en ligne, espace disque, e-mails/SMS (Brevo), paiement Stripe, pages désactivées, demandes reçues par le site ces 7 derniers jours.', input_schema: { type: 'object', properties: {} } },
  { name: 'ouvrir_ecran', description: 'Ouvre un écran du back-office pour la personne (quand elle demande de montrer, ouvrir, afficher). lien : "#/clients/<clientId>", "#/devis/<devisId>", "#/demandes/<demandeId>", "#/clients/entreprises/<id>", "#/agenda", "#/agenda/p/<AAAA-MM-JJ>_<AAAA-MM-JJ>" (agenda sur une période, ex. la semaine : une colonne par jour), "#/suivi", "#/demandes", "#/devis", "#/factures", "#/clients", "#/statistiques", "#/boite" (boîte mail partagée), "#/gmail" (sa boîte Gmail), "#/stocks/voir" (voir le stock), "#/" (tableau de bord).', input_schema: { type: 'object', properties: { lien: { type: 'string' }, libelle: { type: 'string' } }, required: ['lien'] } },
  { name: 'proposer_email', description: 'Prépare un e-mail à un client. RIEN n’est envoyé : la personne voit le brouillon et doit dire oui. devisId facultatif (relance d’un devis : le lien du devis est ajouté sous le texte).', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, sujet: { type: 'string' }, texte: { type: 'string', description: 'Corps du message, vouvoiement, signé « L’équipe Magnolia Traiteur »' }, devisId: { type: 'string' } }, required: ['clientId', 'sujet', 'texte'] } },
  { name: 'proposer_sms', description: 'Prépare un SMS (160 caractères maximum) à un client. RIEN n’est envoyé sans le oui de la personne.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, texte: { type: 'string' } }, required: ['clientId', 'texte'] } },
  { name: 'proposer_rdv', description: 'Prépare un appel téléphonique ou une visio avec un client (invitation au client, agenda, rappels SMS au commercial). RIEN n’est créé sans le oui de la personne. Vérifie d’abord l’agenda pour éviter un conflit.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, type: { type: 'string', enum: ['appel', 'visio'] }, date: { type: 'string', description: 'AAAA-MM-JJ' }, heure: { type: 'string', description: 'HH:MM' }, duree: { type: 'number', enum: [15, 30, 45, 60, 90] }, motif: { type: 'string' } }, required: ['clientId', 'type', 'date', 'heure'] } },
  { name: 'proposer_devis', description: 'Prépare un DEVIS EN BROUILLON avec l’IA (comme « Devis avec l’IA ») : fiche client, prestations du catalogue, quantités. Le devis n’est JAMAIS envoyé au client : le commercial le vérifie puis l’envoie lui-même. Rien n’est créé sans le oui de la personne. AVANT de l’appeler, prends TOUS les renseignements comme une vraie assistante (voir « DEVIS ET BONS » dans tes consignes) : client (clientId s’il existe déjà, sinon prénom, nom, téléphone ou e-mail, société), type d’événement, date, heure, lieu ou ville, nombre d’invités, prestations voulues. L’outil répond ce qui manque : demande-le. manquantsAcceptes = true SEULEMENT si la personne a dit de préparer quand même sans ces renseignements.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, demandeId: { type: 'string', description: 'opportunité concernée, si on la connaît' }, prenom: { type: 'string' }, nom: { type: 'string' }, societe: { type: 'string' }, tel: { type: 'string' }, email: { type: 'string' }, typeEvenement: { type: 'string', description: 'mariage, anniversaire, cocktail d’entreprise, baptême…' }, date: { type: 'string', description: 'AAAA-MM-JJ' }, heure: { type: 'string', description: 'HH:MM' }, lieu: { type: 'string', description: 'nom de la salle ou adresse' }, ville: { type: 'string' }, cp: { type: 'string' }, invites: { type: 'number' }, prestations: { type: 'string', description: 'ce que le client veut (buffet antillais, cocktail 12 pièces, serveurs, boissons, vaisselle…), avec les quantités dites ; sans quantité dite, le minimum de la prestation' }, budget: { type: 'string' }, regimes: { type: 'string', description: 'allergies, végétariens, halal…' }, consignes: { type: 'string', description: 'toute autre précision' }, produits: { type: 'array', description: 'les produits du catalogue DEMANDÉS, retrouvés EXACTEMENT avec l’outil produit (produitId), avec la quantité dite (sinon vide : minimum, ou nombre d’invités par personne). Jamais un produit non demandé.', items: { type: 'object', properties: { produitId: { type: 'string' }, qte: { type: 'number' }, note: { type: 'string' }, adaptations: { type: 'array', description: 'menu adapté à une allergie ou un régime (éléments retirés ou remplacés, voir composition) ; une entrée par groupe de personnes', items: { type: 'object', properties: ADAPTATION } } }, required: ['produitId'] } }, fraisLivraison: { type: 'number', description: 'FRAIS DE LIVRAISON en euros TTC, montant total dit par la personne (0 = à 0 €). Ils ne sont PAS au catalogue et c’est normal : ne les cherche jamais avec l’outil produit et ne dis pas qu’ils n’existent pas ; sans montant dit, demande-le.' }, livraisonOfferte: { type: 'boolean', description: 'true = livraison offerte au client (marquée « Offert » sur le devis)' }, lignesLibres: { type: 'array', description: 'ce qui N’EST PAS au catalogue et qu’on demande d’ajouter (ajout de dernière minute) : désignation, quantité, prix TTC à l’unité SEULEMENT s’il est dit (un prix donné HORS TAXES, par exemple recopié d’un devis Teamleader dont les prix sont HT, est converti en TTC : × 1,10 pour le traiteur, × 1,20 pour le matériel, la livraison, le personnel et les lieux) (sinon sans prix, « prix à confirmer »)', items: { type: 'object', properties: { designation: { type: 'string' }, qte: { type: 'number' }, unite: { type: 'string' }, prixTTC: { type: 'number' }, tva: { type: 'number' } }, required: ['designation'] } }, plateaux: { type: 'array', description: 'PLATEAUX de Gestion des plateaux demandés (plateauId donné par plateaux_gestion) avec le nombre de plateaux : ils vont sur le devis au prix client TTC (fixé, sinon estimé, marqué « à confirmer »), avec leur prix d’achat pour la marge.', items: { type: 'object', properties: { plateauId: { type: 'string' }, qte: { type: 'number' } }, required: ['plateauId'] } }, horsCatalogue: { type: 'boolean', description: 'true seulement si les prestations demandées ne sont pas au catalogue (sur mesure)' }, manquantsAcceptes: { type: 'boolean' } } } },
  { name: 'proposer_bons', description: 'Prépare le BON DE COMMANDE (bon de préparation de commande, pour la cuisine) et/ou le BON DE LIVRAISON (remis au client, signé à la réception) d’un devis, dans l’écran Bon de commande : produits et quantités repris du devis, sans prix. Il faut un devis (devisId, ou devis = numéro ou nom du client) ; sans devis, propose d’abord de préparer le devis. AVANT de l’appeler, demande ce qui manque (l’outil le dit) : date, adresse de livraison, heure de livraison, heure de départ du laboratoire, personne à contacter sur place (nom et téléphone), accès pour les livreurs (étage, code, parking), allergies (ou « aucune »). bons : "commande", "livraison" ou "les_deux". manquantsAcceptes = true SEULEMENT si la personne a dit de préparer quand même. Rien n’est enregistré sans le oui ; rien n’est envoyé à personne.', input_schema: { type: 'object', properties: { devisId: { type: 'string' }, devis: { type: 'string', description: 'numéro du devis ou nom du client' }, bons: { type: 'string', enum: ['commande', 'livraison', 'les_deux'] }, date: { type: 'string', description: 'AAAA-MM-JJ, jour de l’événement' }, heureLivraison: { type: 'string', description: 'HH:MM' }, heureDepart: { type: 'string', description: 'HH:MM, départ du laboratoire' }, heureDebut: { type: 'string', description: 'HH:MM, début de l’événement' }, lieu: { type: 'string' }, adresse: { type: 'string' }, cp: { type: 'string' }, ville: { type: 'string' }, contactSurPlace: { type: 'string', description: 'nom et téléphone' }, acces: { type: 'string' }, allergies: { type: 'string', description: '« aucune » si le client n’en a pas' }, remarques: { type: 'string', description: 'remarque pour la préparation' }, ajouts: { type: 'array', description: 'choses à ajouter au bon qui ne sont pas dans le devis (dernière minute), sans prix', items: { type: 'object', properties: { designation: { type: 'string' }, qte: { type: 'number' }, unite: { type: 'string' } }, required: ['designation'] } }, manquantsAcceptes: { type: 'boolean' } } } },
  { name: 'proposer_appel', description: 'Propose de COMPOSER le numéro d’un client : le téléphone (ou l’ordinateur) de la personne lance l’appel après son oui. motif : pourquoi on appelle, en quelques mots.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, motif: { type: 'string' } }, required: ['clientId'] } },
  { name: 'proposer_etape', description: 'Propose de changer l’étape d’une opportunité dans le Suivi client. etape : demande (nouvelle), devis_envoye, relance, discussion, accord (accord du client), reserve (réservé, acompte reçu), refuse, termine. Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { demandeId: { type: 'string' }, etape: { type: 'string', enum: ['demande', 'devis_envoye', 'relance', 'discussion', 'accord', 'reserve', 'refuse', 'termine'] } }, required: ['demandeId', 'etape'] } },
  { name: 'proposer_attribution', description: 'Propose d’attribuer une opportunité à un commercial (son nom exact, ou « moi » pour la personne connectée). Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { demandeId: { type: 'string' }, commercial: { type: 'string' } }, required: ['demandeId', 'commercial'] } },
  { name: 'proposer_fiche_client', description: 'Propose de CRÉER une fiche client (sans clientId) ou de METTRE À JOUR une fiche (avec clientId) : seulement les champs donnés changent. Jamais d’effacement. Rien n’est enregistré sans le oui. Cherche d’abord avec chercher_client pour éviter un doublon.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, prenom: { type: 'string' }, nom: { type: 'string' }, societe: { type: 'string' }, fonction: { type: 'string' }, email: { type: 'string' }, tel: { type: 'string' }, adresse: { type: 'string' }, cp: { type: 'string' }, ville: { type: 'string' }, naissance: { type: 'string', description: 'AAAA-MM-JJ' }, remarque: { type: 'string', description: 'ajoutée à la remarque interne' } } } },
  { name: 'mes_taches', description: 'Tâches personnelles de la personne connectée (sa liste « Mes tâches », qui remplace Todoist) : en retard, du jour, à venir, sans date. Chaque tâche a un identifiant. quoi = "faites" : seulement ses tâches déjà faites (pour les retrouver ou les supprimer).', input_schema: { type: 'object', properties: { quoi: { type: 'string', enum: ['aujourdhui', 'semaine', 'toutes', 'faites'] } } } },
  { name: 'proposer_tache', description: 'Propose d’AJOUTER une tâche (ou un rappel) à SES « Mes tâches » (pour la personne connectée elle-même ; pour quelqu’un d’autre de l’équipe, utilise proposer_tache_equipe) : titre, date AAAA-MM-JJ et heure HH:MM si données (rappel par SMS à l’heure dite), repete : jour, jours-ouvres, semaine, mois, an ou vide. todo = true quand la personne dit « mets-la dans ma to-do list » (ou « dans ma todo », « dans ma liste ») : la tâche porte alors l’étiquette « 📝 Ma to-do list ». Rien n’est ajouté sans le oui.', input_schema: { type: 'object', properties: { titre: { type: 'string' }, date: { type: 'string' }, heure: { type: 'string' }, repete: { type: 'string', enum: ['', 'jour', 'jours-ouvres', 'semaine', 'mois', 'an'] }, note: { type: 'string' }, todo: { type: 'boolean', description: 'Étiquette « Ma to-do list »' } }, required: ['titre'] } },
  { name: 'proposer_tache_equipe', description: 'Propose de CONFIER une tâche à quelqu’un de l’équipe (« demande à Hermine de rappeler Dupont vendredi », « dis à Romain de… »). personne = son prénom ou son nom tel qu’on te le dit (retrouvé dans l’équipe) ; titre = la tâche, courte, à l’infinitif ou à l’impératif, sans le nom de la personne ni la date ; date AAAA-MM-JJ et heure HH:MM si données (« pour vendredi » = ce vendredi-là, sans heure → rappel le matin à 9 h 00). La tâche arrive dans SES « Mes tâches », avec un e-mail tout de suite et une annonce par Barbara à sa prochaine connexion ; SMS (tout de suite + rappel à l’heure dite) SEULEMENT si sms = true. Rien n’est envoyé sans le oui.', input_schema: { type: 'object', properties: { personne: { type: 'string' }, personnes: { type: 'array', items: { type: 'string' }, description: 'La même tâche pour plusieurs personnes : tous leurs prénoms (à la place de personne). Toute l’équipe = tous les noms de l’équipe.' }, titre: { type: 'string' }, date: { type: 'string' }, heure: { type: 'string' }, note: { type: 'string' }, sms: { type: 'boolean', description: 'true SEULEMENT si la personne connectée a dit oui au SMS ; sinon false (e-mail seul)' } }, required: ['titre'] } },
  { name: 'taches_confiees', description: 'Les tâches que la personne connectée a confiées à l’équipe : à qui, pour quand, faites (et quand) ou pas encore. personne = filtrer sur quelqu’un (facultatif).', input_schema: { type: 'object', properties: { personne: { type: 'string' } } } },
  { name: 'proposer_tache_faite', description: 'Propose de cocher une tâche comme faite (identifiant donné par mes_taches). Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'proposer_taches_supprimer', description: 'Propose de SUPPRIMER (= annuler, effacer, retirer, enlever) une ou PLUSIEURS tâches d’un coup (« supprime les 8 tâches sans date sur les plateaux », « annule la tâche… », « efface toutes mes tâches faites »). ids = identifiants donnés par mes_taches (ses tâches, y compris faites avec quoi = "faites") ou par taches_confiees (tâches qu’elle a confiées). Une tâche supprimée disparaît : elle ne va PAS dans les tâches faites. N’utilise JAMAIS proposer_tache_faite pour annuler. La personne voit la liste, décoche, puis dit oui. Rien n’est supprimé sans le oui.', input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] } },
  { name: 'stock', description: 'Gestion du stock (lecture seule, chiffres réels) : quantités en stock, où est rangé un produit (endroits), réservé pour les commandes, chez les clients (matériel loué), stock bas ou manquant, prix d’achat HT, fournisseur. texte = produit cherché (« champagne », « plateaux sucrés », « sel ») ; categorie, emplacement (« Congel 3 »), fournisseur, gout (sale/sucre) facultatifs ; manquants : true = seulement les produits en stock bas ou qui manquent ; tout : true = aussi les produits à zéro.', input_schema: { type: 'object', properties: { texte: { type: 'string' }, categorie: { type: 'string' }, emplacement: { type: 'string' }, fournisseur: { type: 'string' }, gout: { type: 'string', enum: ['sale', 'sucre'] }, manquants: { type: 'boolean' }, tout: { type: 'boolean' } } } },
  { name: 'appels_ecoutes', description: 'Les appels que Barbara a écoutés (« Barbara en écoute ») : date, durée, client, résumé, ce qui est convenu, à faire, consignes de devis. Pour « où est l’appel que j’ai enregistré », « résume mon dernier appel ». Ouvre aussi l’écran 🎧 Appels écoutés. n = combien (1 = le dernier).', input_schema: { type: 'object', properties: { n: { type: 'number' } } } },
  { name: 'ecouter_appel', description: 'Quand la personne te demande d’écouter (de suivre, d’enregistrer) un appel avec un client : ouvre l’écoute « Barbara en écoute » (appel en haut-parleur, tu écris toute la conversation, puis compte rendu sur la fiche et devis brouillon si besoin). clientId si on sait qui appelle.', input_schema: { type: 'object', properties: { clientId: { type: 'string' } } } },
  { name: 'valeur_stock', description: 'Montant total du stock en euros, HORS TAXES et TTC, en tout et par catégorie (« combien vaut mon stock ? », « montant du stock en TTC », « valeur des boissons alcoolisées »). Quantités réelles × dernier prix d’achat. Réservé au propriétaire.', input_schema: { type: 'object', properties: {} } },
  { name: 'proposer_sortie_stock', description: 'Propose de SORTIR (retirer) un produit du stock quand la personne le demande (« sors 6 bouteilles de champagne », « retire 2 plateaux du Congel 3 », « jette 3 pots abîmés » = perte). Cherche d’abord le produit avec l’outil stock si besoin. quantite obligatoire ; de = endroit si elle le dit (sinon pris là où il y en a) ; perte = true si c’est cassé, périmé ou jeté. DESTINATION OBLIGATOIRE (règle de Jean-Luc) : soit devis = numéro du devis ou de la commande (ou nom du client du devis), soit pour = à qui le produit est donné (nom de la personne) ou un intitulé clair (« dégustation salon du mariage », « repas du personnel ») ; motif = pourquoi. Si la personne ne l’a pas dit, DEMANDE-LE avant d’appeler l’outil (« Pour qui et pour quoi ? Ou pour quel devis ? »). La sortie est notée dans l’historique du stock. Rien n’est retiré sans le oui.', input_schema: { type: 'object', properties: { articleId: { type: 'string' }, produit: { type: 'string' }, quantite: { type: 'number' }, de: { type: 'string' }, pour: { type: 'string', description: 'à qui (nom) ou intitulé' }, devis: { type: 'string', description: 'numéro du devis / de la commande, ou client du devis' }, motif: { type: 'string' }, perte: { type: 'boolean' } }, required: ['quantite'] } },
  { name: 'proposer_ranger_stock', description: 'Propose de RANGER ou DÉPLACER un produit du stock (« mets-le dans le frigo 15 », « retire-le du 15 et mets-le dans le 12 », « range 6 bouteilles au Congel 3 »). Cherche d’abord le produit avec l’outil stock (articleId). vers = endroit d’arrivée ; de = endroit de départ si la personne le dit (sinon tout le produit va à vers) ; quantite si elle la dit (sinon tout). Écris les endroits comme elle les dit (« frigo 15 »), ils sont retrouvés dans la liste. Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { articleId: { type: 'string' }, produit: { type: 'string' }, vers: { type: 'string' }, de: { type: 'string' }, quantite: { type: 'number' } }, required: ['vers'] } },
  { name: 'proposer_modif_devis', description: 'MODIFIE UN DEVIS DÉJÀ FAIT (brouillon ou envoyé, pas signé ni facturé) : ajouter ou retirer des prestations, changer des quantités, des prix, une remise, le nombre d’invités, compléter les prix d’achat manquants (prixAchat = true) (consigne, ex. « ajoute 2 serveurs pendant 5 h », « retire le DJ », « passe à 80 invités », « mets le buffet à 25 € »), et/ou la date, l’heure ou le lieu (champs dédiés). L’outil prépare les changements avec l’IA du devis : carte avant → après avec le total, le devis s’affiche à gauche. Rien n’est enregistré avant le oui, et rien n’est renvoyé au client. devis = numéro (« 12 », « D-2026-0012 ») ou nom du client, ou devisId.', input_schema: { type: 'object', properties: { devisId: { type: 'string' }, devis: { type: 'string' }, adaptations: { type: 'array', description: 'menus du devis à adapter à une allergie ou un régime : éléments retirés ou remplacés (noms donnés par composition). Ne le mets pas aussi dans consigne.', items: { type: 'object', properties: { produitId: { type: 'string', description: 'le menu concerné, déjà sur le devis' }, ...ADAPTATION }, required: ['produitId'] } }, consigne: { type: 'string', description: 'ce qu’il faut changer dans les lignes, les quantités, les prix, la remise ou les invités' }, produits: { type: 'array', description: 'pour AJOUTER des produits : ceux demandés, retrouvés EXACTEMENT avec l’outil produit (produitId). Aucun autre produit ne sera ajouté.', items: { type: 'object', properties: { produitId: { type: 'string' }, qte: { type: 'number' } }, required: ['produitId'] } }, fraisLivraison: { type: 'number', description: 'FRAIS DE LIVRAISON en euros TTC, montant total dit par la personne (0 = à 0 €). Ils ne sont PAS au catalogue et c’est normal : ne les cherche jamais avec l’outil produit et ne dis pas qu’ils n’existent pas ; sans montant dit, demande-le.' }, livraisonOfferte: { type: 'boolean', description: 'true = livraison offerte au client (marquée « Offert » sur le devis)' }, lignesLibres: { type: 'array', description: 'ce qui N’EST PAS au catalogue et qu’on demande d’ajouter (ajout de dernière minute) : désignation, quantité, prix TTC à l’unité SEULEMENT s’il est dit (un prix donné HORS TAXES, par exemple recopié d’un devis Teamleader dont les prix sont HT, est converti en TTC : × 1,10 pour le traiteur, × 1,20 pour le matériel, la livraison, le personnel et les lieux) (sinon sans prix, « prix à confirmer »)', items: { type: 'object', properties: { designation: { type: 'string' }, qte: { type: 'number' }, unite: { type: 'string' }, prixTTC: { type: 'number' }, tva: { type: 'number' } }, required: ['designation'] } }, plateaux: { type: 'array', description: 'PLATEAUX de Gestion des plateaux demandés (plateauId donné par plateaux_gestion) avec le nombre de plateaux : ils vont sur le devis au prix client TTC (fixé, sinon estimé, marqué « à confirmer »), avec leur prix d’achat pour la marge.', items: { type: 'object', properties: { plateauId: { type: 'string' }, qte: { type: 'number' } }, required: ['plateauId'] } }, date: { type: 'string', description: 'nouvelle date AAAA-MM-JJ' }, heure: { type: 'string', description: 'nouvelle heure HH:MM' }, lieu: { type: 'string', description: 'nouveau lieu' }, prixAchat: { type: 'boolean', description: 'true = compléter les PRIX D’ACHAT manquants des lignes avec ceux des fiches du catalogue et de Gestion des plateaux (« complète les prix d’achat », « mets les prix d’achat »). L’outil les reprend tout seul : ne demande jamais de prix d’achat à la personne.' } } } },
  { name: 'proposer_effacer_devis', description: 'EFFACE UN DEVIS RATÉ, seulement quand la personne le demande expressément (« efface le devis 12, il n’est pas bon ») : carte de confirmation, rien n’est effacé avant le oui. Jamais un devis signé ou facturé. Il faut le droit « effacer des devis ». Le devis part dans la corbeille du back-office. devis = numéro ou nom du client, ou devisId.', input_schema: { type: 'object', properties: { devisId: { type: 'string' }, devis: { type: 'string' }, raison: { type: 'string' } } } },
  { name: 'liste_produits', description: 'LISTE des produits du catalogue selon un critère, y compris les fiches MASQUÉES (pas sur le site) : « les produits sans prix » / « sur devis » / « prix manquants » (critere sans_prix), sans photo, masqués, sans prix d’achat, ou tous ceux d’une rubrique ou contenant un mot. Donne le nombre, la répartition par rubrique et les premiers produits. Sur ordinateur, pour sans_prix, la GRILLE DES PRIX MANQUANTS s’ouvre à gauche : la personne y tape les prix TTC directement (Entrée = enregistré). Pour « remettre les prix à jour », utilise critere sans_prix.', input_schema: { type: 'object', properties: { critere: { type: 'string', enum: ['sans_prix', 'sans_photo', 'masques', 'sans_prix_achat', 'tous'] }, site: { type: 'string', enum: ['tous', 'visible', 'masque'], description: 'visible = sur le site, masque = pas sur le site ; tous par défaut' }, rubrique: { type: 'string', description: 'nom de la rubrique ou de la spécialité (facultatif)' }, texte: { type: 'string', description: 'mot du nom (facultatif)' } } } },
  { name: 'produit', description: 'Cherche une prestation ou un produit du CATALOGUE (ce qu’on vend : « le champagne », « buffet antillais », « mini-burgers »…) : nom, rubrique, prix TTC, unité, minimum, statut (visible ou masqué), photo, accroche. Sur ordinateur, la fiche du produit (avec ses photos) s’affiche à gauche. Pour « montre-moi la photo du champagne », « quel est le prix des accras ».', input_schema: { type: 'object', properties: { texte: { type: 'string' }, voir: { type: 'string', enum: ['photos', 'fiche'], description: '« photos » quand on demande la photo : la page descend jusqu’aux photos' } }, required: ['texte'] } },
  { name: 'proposer_modif_produit', description: 'Propose de MODIFIER une fiche du catalogue (produitId donné par l’outil produit) : nom (titre), prix de vente TTC en euros (prixTTC), minimum de commande (min), accroche (extrait), statut (visible ou masque). Seulement les champs à changer. Sur ordinateur, la fiche s’ouvre à gauche et les changements y apparaissent en couleur. Rien n’est enregistré sans le oui.', input_schema: { type: 'object', properties: { produitId: { type: 'string' }, titre: { type: 'string' }, prixTTC: { type: 'number' }, min: { type: 'number' }, extrait: { type: 'string' }, statut: { type: 'string', enum: ['visible', 'masque'] } }, required: ['produitId'] } },
  NP.OUTIL, ...PHOTOS.OUTILS,
  { name: 'liste_lieux', description: 'LIEUX DE RÉCEPTION à privatiser (salles, péniches, lofts, demeures…), y compris les lieux MASQUÉS : nom, type, ville, département, capacité (max, assis, debout), surface, prix de vente affiché (prixAffiche, ex. « À partir de 1 500 € HT »), prix repris sur le devis, prix d’achat HT (seulement si la personne a le droit des prix), visible ou masqué. Filtres facultatifs : texte (mot du nom, d’un autre nom ou de la ville), ville, departement (« 75 », « 92 »…), type (« Péniche », « Loft »…), capaciteMin (personnes), site (visible / masque), sansPrix = true (pas de prix de vente), sansPrixAchat = true. Pour « les lieux sans prix », « les tarifs des lieux », « combien coûte la péniche X », « quels lieux pour 150 personnes dans le 92 ». Sur ordinateur, le Tableau des lieux (ou la fiche du lieu s’il n’y en a qu’un) s’ouvre à gauche.', input_schema: { type: 'object', properties: { texte: { type: 'string' }, ville: { type: 'string' }, departement: { type: 'string' }, type: { type: 'string' }, capaciteMin: { type: 'number' }, site: { type: 'string', enum: ['tous', 'visible', 'masque'] }, sansPrix: { type: 'boolean' }, sansPrixAchat: { type: 'boolean' } } } },
  { name: 'lieu', description: 'Cherche UN lieu de réception par son nom (ou un autre nom) et donne toute sa fiche : type, adresse, capacités, surface, prix de vente affiché, prix sur le devis, prix d’achat HT (si droit des prix), visible ou masqué, équipements, événements, description. Sur ordinateur, la fiche du lieu s’ouvre à gauche.', input_schema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'] } },
  { name: 'proposer_modif_lieu', description: 'Propose de METTRE À JOUR un ou plusieurs LIEUX DE RÉCEPTION (lieuId donné par lieu / liste_lieux), par exemple leurs tarifs, un par un ou en lot d’après un tableau Excel joint (jusqu’à 100 lieux d’un coup) : prixAffiche = prix de vente affiché tel qu’il doit s’écrire (« À partir de 1 500 € HT », « 2 400 € TTC la soirée » ; « € » seul = HT, « € TTC » est divisé par 1,2 sur le devis), prixAchatHT = prix d’achat HT en euros (nombre), capacite, capaciteAssis, capaciteDebout, surface (m²), statut (visible / masque), nom. Seulement les cases qui changent. Carte avant → après, avec une case à cocher par lieu ; rien n’est enregistré sans le oui. Il faut le droit « Gérer les produits », et « Modifier les prix » pour les prix.', input_schema: { type: 'object', properties: { modifs: { type: 'array', items: { type: 'object', properties: { lieuId: { type: 'string' }, nom: { type: 'string' }, prixAffiche: { type: 'string' }, prixAchatHT: { type: 'number' }, capacite: { type: 'number' }, capaciteAssis: { type: 'number' }, capaciteDebout: { type: 'number' }, surface: { type: 'number' }, statut: { type: 'string', enum: ['visible', 'masque'] } }, required: ['lieuId'] } } }, required: ['modifs'] } },
  { name: 'composition', description: 'COMPOSITION, ALLERGÈNES et RÉGIMES : ce que contient un menu, buffet, cocktail, plateau repas ou plat (élément par élément, avec les allergènes de chacun), et ce qui ne convient PAS à un client (lactose, gluten, fruits à coque… , végétarien, végan, sans porc, halal, aliment pas aimé), avec des remplaçants. Trois usages : produitId = une fiche ; devis (numéro ou nom du client) ou devisId = tout un devis ; recherche (mot ou rubrique, ex. « buffet », « dessert », « cocktail ») = les produits du catalogue qui conviennent à ces besoins. etat de chaque élément : non = ne convient pas ; a_verifier = information pas écrite ou pas vérifiée ; ok = écrit sur la fiche.', input_schema: { type: 'object', properties: { produitId: { type: 'string' }, devisId: { type: 'string' }, devis: { type: 'string' }, recherche: { type: 'string' }, ...BESOINS } } },
  { name: 'plateaux_gestion', description: 'GESTION DES PLATEAUX (écran « Gestion des plateaux ») : les plateaux achetés (Metro, DS Distribution, Gourmanding…) et les composants des cocktails et buffets (pièces cocktail, salades, cakes, verrines…) : nom, rubrique (salé, sucré, salade, autre), pièces par plateau, fournisseur retenu, prix d’ACHAT HT du plateau et à la pièce (seulement si la personne a le droit des prix), PRIX CLIENT TTC (fixé sur le plateau, sinon ESTIMÉ d’après le prix à la pièce des formules cocktail du site), formules qui l’utilisent, allergènes, archivé, à vérifier. Pour « quels plateaux on a », « le prix du plateau Saveurs des régions », « combien coûte un plateau de mini wraps pour le client ». texte = mot du nom (facultatif) ; rubrique facultative ; archives = true pour voir aussi les archivés. Ce ne sont PAS les plateaux repas (ceux-là sont au catalogue : outil produit). Sur ordinateur, l’écran Gestion des plateaux s’ouvre à gauche.', input_schema: { type: 'object', properties: { texte: { type: 'string' }, rubrique: { type: 'string', enum: ['sale', 'sucre', 'salade', 'autre'] }, archives: { type: 'boolean' } } } },
  { name: 'proposer_modif_plateau', description: 'Propose de MODIFIER un ou plusieurs plateaux de Gestion des plateaux (plateauId donné par plateaux_gestion) : nom, pieces (pièces par plateau), prixClientTTC = prix de vente au client TTC du plateau entier en euros (0 = retirer le prix fixé et revenir à l’estimation), prixAchatHT = prix d’achat HT du plateau entier chez le fournisseur retenu, archive (true / false), aVerifier (true / false). Seulement les cases qui changent. Carte avant → après, une case à cocher par plateau ; rien n’est enregistré sans le oui. Il faut le droit « Gérer les produits », et « Modifier les prix » pour les prix.', input_schema: { type: 'object', properties: { modifs: { type: 'array', items: { type: 'object', properties: { plateauId: { type: 'string' }, nom: { type: 'string' }, pieces: { type: 'number' }, prixClientTTC: { type: 'number' }, prixAchatHT: { type: 'number' }, archive: { type: 'boolean' }, aVerifier: { type: 'boolean' } }, required: ['plateauId'] } } }, required: ['modifs'] } },
  { name: 'anciennes_conversations', description: 'Retrouve ce qui a été dit dans les ANCIENNES CONVERSATIONS de la personne avec toi (toutes sont gardées, depuis le début). À utiliser quand elle revient sur un sujet déjà vu (« comme on a vu hier », « le client dont je t’ai parlé », « reprends ce qu’on disait sur… », « qu’est-ce que je t’avais demandé lundi ? »), AVANT de dire que tu ne sais pas ou de lui faire tout redire. texte = les mots du sujet (nom de client, produit, idée) ; du / au = période AAAA-MM-JJ (facultatif) ; sans texte : les conversations de la période. Renvoie des extraits (sa question, ta réponse), pas tout.', input_schema: { type: 'object', properties: { texte: { type: 'string' }, du: { type: 'string' }, au: { type: 'string' }, n: { type: 'number' } } } },
  { name: 'retenir', description: 'Note dans le carnet personnel de la personne connectée quelque chose qu’elle te demande de retenir sur elle, sa famille, ses habitudes ou ses préférences (« retiens que… », « souviens-toi que… »). Écris une phrase complète et datée si besoin (date exacte, pas « samedi prochain »). Ce carnet est privé : seule cette personne le voit.', input_schema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'] } },
  { name: 'proposer_rappel_rdv', description: 'Quand la personne dit « rappelle-moi ce rendez-vous » : programme un SMS sur SON portable avant le rendez-vous (par défaut 2 heures avant, ou le délai qu’elle donne), même si l’application est fermée. Seulement les rendez-vous qu’elle désigne. rdvId pour un rendez-vous du CRM (outil agenda) ; pour un rendez-vous de son Google Agenda : titre, date AAAA-MM-JJ et heure HH:MM. Rien n’est programmé sans le oui.', input_schema: { type: 'object', properties: { rdvId: { type: 'string' }, titre: { type: 'string' }, date: { type: 'string' }, heure: { type: 'string' }, avanceMinutes: { type: 'number', description: 'minutes avant le rendez-vous : 120 par défaut (« 2 heures avant »), 180 = 3 heures, 1440 = la veille à la même heure, 60 = 1 heure. Pour plusieurs rappels sur un même rendez-vous, appelle l’outil une fois par rappel.' } } } },
  { name: 'planning', description: 'PLANNING DES PRESTATIONS (écran « Planning des prestations », le planning commun de l’équipe : prestations, livraisons, récupérations de matériel, récupérations chez un partenaire, Click & Collect, matériel seul, tâches, devis signés) entre deux dates AAAA-MM-JJ. texte : client, lieu, code (facultatif). Donne pour chaque ligne son planningId, jour, heures, type, titre, adresse, livreur, équipe.', input_schema: { type: 'object', properties: { du: { type: 'string' }, au: { type: 'string' }, texte: { type: 'string' } }, required: ['du', 'au'] } },
  { name: 'proposer_modif_planning', description: 'MODIFIE LE PLANNING DES PRESTATIONS quand la personne le demande (règle de Jean-Luc : Barbara peut modifier le planning, l’équipe valide par Oui / Non) : action "modifier" (planningId donné par l’outil planning ; date AAAA-MM-JJ, heure et heureFin HH:MM, titre au format du planning « CODE //CLIENT// détail » en gardant le symbole du début *, ** ou #, notes, lieu, livreurNom + livreurTel, type), "ajouter" (date + titre obligatoires) ou "supprimer". type (= la couleur) : prestation, livraison, retrait (récupération de matériel après la prestation), partenaire (récupération de produits chez un restaurateur / pâtissier avant l’événement), cc (Click & Collect), materiel, tache ; "" = selon le titre. Ne mets que ce qui change. Plusieurs lignes d’un coup possibles. Devis signé (planningId devis-…) : seuls le livreur et le type se changent ici. Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { modifs: { type: 'array', items: { type: 'object', properties: { action: { type: 'string', enum: ['modifier', 'ajouter', 'supprimer'] }, planningId: { type: 'string' }, date: { type: 'string' }, heure: { type: 'string' }, heureFin: { type: 'string' }, titre: { type: 'string' }, notes: { type: 'string' }, lieu: { type: 'string' }, livreurNom: { type: 'string' }, livreurTel: { type: 'string' }, type: { type: 'string' } } } } }, required: ['modifs'] } },
  { name: 'proposer_annuler_rdv', description: 'Propose d’ANNULER (effacer de l’agenda) un rendez-vous, un appel ou une visio, quand la personne le demande. rdvId vient de l’outil agenda. Rien n’est effacé sans le oui.', input_schema: { type: 'object', properties: { rdvId: { type: 'string' } }, required: ['rdvId'] } },
  { name: 'proposer_deplacer_rdv', description: 'Propose de DÉPLACER un rendez-vous (rdvId de l’outil agenda) à un autre jour (AAAA-MM-JJ) et une autre heure (HH:MM). Vérifie l’agenda de ce jour. Rien n’est changé sans le oui.', input_schema: { type: 'object', properties: { rdvId: { type: 'string' }, date: { type: 'string' }, heure: { type: 'string' } }, required: ['rdvId', 'date'] } },
  { name: 'mes_emails', description: 'Les e-mails de SA boîte Gmail (celle de la personne connectée, si elle l’a reliée ; jamais celle d’un autre), lus et triés : expéditeur, objet, résumé, catégorie (demande de devis, question, réponse d’un client, fournisseur, publicité…), à répondre ou non, opportunité déjà créée. filtre : "a_traiter" (à répondre + demandes de devis pas encore en opportunité), "a_repondre", "devis", "non_lus", "importants" (sans pub ni notifications, par défaut), "notifications" (messages automatiques), "tous". boite : une seule de ses boîtes (adresse), quand la personne en a relié plusieurs, facultatif ; sans boite, toutes sont réunies. texte : mot cherché (nom, société, sujet), facultatif. jours : seulement les N derniers jours, facultatif.', input_schema: { type: 'object', properties: { filtre: { type: 'string', enum: ['a_traiter', 'a_repondre', 'devis', 'non_lus', 'importants', 'notifications', 'tous'] }, boite: { type: 'string' }, texte: { type: 'string' }, jours: { type: 'number' } } } },
  { name: 'bilan_equipe_emails', description: 'Bilan des COPIES des e-mails de l’équipe que la personne reçoit pour vérification (ex. les e-mails de Romain et de Stéphanie transférés dans la boîte de Jean-Luc) : par collègue, combien d’e-mails de clients il a reçus, combien de demandes de devis, et un court résumé de chacun. On ne répond JAMAIS à ces copies. heures = période (30 par défaut, 168 = la semaine) ; personne = un collègue (facultatif).', input_schema: { type: 'object', properties: { heures: { type: 'number' }, personne: { type: 'string' } } } },
  { name: 'lire_email', description: 'Texte complet d’un e-mail de SA boîte Gmail (emailId donné par mes_emails), avec ce que l’IA y a lu (client, date, invités, lieu, prestations) et les réponses déjà envoyées.', input_schema: { type: 'object', properties: { emailId: { type: 'string' } }, required: ['emailId'] } },
  { name: 'proposer_reponse_email', description: 'Prépare la RÉPONSE à un e-mail de SA boîte Gmail (emailId de mes_emails) ; elle partira de SA propre adresse (la boîte qui a reçu l’e-mail), dans la même conversation. Lis d’abord l’e-mail (lire_email). texte = le corps complet, vouvoiement, commence par « Bonjour Prénom, », signé du prénom et du nom de la personne connectée puis « Magnolia Traiteur » ; n’invente ni prix ni disponibilité. RIEN n’est envoyé sans son oui.', input_schema: { type: 'object', properties: { emailId: { type: 'string' }, texte: { type: 'string' } }, required: ['emailId', 'texte'] } },
  { name: 'proposer_demande_depuis_email', description: 'Pour une DEMANDE DE DEVIS reçue dans SA boîte Gmail (emailId de mes_emails) : propose de créer la fiche client (ou de retrouver la fiche existante), l’opportunité (attribuée à la personne connectée) et un devis en BROUILLON préparé par l’IA, jamais envoyé au client. Rien n’est créé sans le oui.', input_schema: { type: 'object', properties: { emailId: { type: 'string' } }, required: ['emailId'] } },
  { name: 'proposer_taches_liste', description: 'Propose d’AJOUTER PLUSIEURS tâches d’un coup dans SES « Mes tâches », par exemple tirées d’un document joint (liste Todoist, compte rendu, planning, tableau Excel). La personne voit la liste, décoche celles qu’elle ne veut pas, puis dit oui. Pour une seule tâche, utilise proposer_tache. todo = true pour une liste Todoist ou si la personne dit « dans ma to-do list ».', input_schema: { type: 'object', properties: { todo: { type: 'boolean' }, taches: { type: 'array', items: { type: 'object', properties: { titre: { type: 'string' }, date: { type: 'string', description: 'AAAA-MM-JJ' }, heure: { type: 'string', description: 'HH:MM' }, repete: { type: 'string', enum: ['', 'jour', 'jours-ouvres', 'semaine', 'mois', 'an'] }, note: { type: 'string' } }, required: ['titre'] } } }, required: ['taches'] } },
  { name: 'proposer_note', description: 'Prépare une note à ajouter dans l’historique d’un client (compte rendu, rappel). Rien n’est enregistré sans le oui de la personne.', input_schema: { type: 'object', properties: { clientId: { type: 'string' }, texte: { type: 'string' } }, required: ['clientId', 'texte'] } },
];

/* Suivi client (même règle que l'écran « Opportunités en cours », fonction opportunite de public/admin/admin.js) :
   une opportunité ouverte passe AU ROUGE quand rien ne s'est passé depuis 48 h après l'envoi du devis (24 h sans devis). */
const OUVERT = ['demande', 'devis_envoye', 'relance'], DELAI_RELANCE_H = 48;
function suiviClient(dem, devisDe, totaux, moi) {
  const ETAPE = { draft: 'devis à envoyer', sent: 'devis envoyé', late: 'EN ROUGE (délai dépassé)', disc: 'en discussion', acc: 'accord du client', ok: 'réservé ou terminé', ko: 'refusé' };
  const aTraiter = d => !d.classee && !d.priseEnCharge && (d.remiseNouvelle || d.devisAuto?.envoye || ((d.statut === 'demande' || (d.statut === 'devis_envoye' && devisDe(d.id).some(x => x.auto))) && !devisDe(d.id).some(x => !x.auto && !(d.devisAuto && x.statut === 'brouillon'))));
  const l = dem.filter(d => d.type !== 'contact' && !aTraiter(d)).map(d => {
    const dv = devisDe(d.id), main = dv.find(x => x.statut === 'accepte') || dv.find(x => x.statut === 'envoye') || dv[0];
    const h = d.historique || [], at = st => (h.filter(x => x.statut === st).pop() || {}).at;
    const envoyeLe = main && main.statut !== 'brouillon' ? main.envoyeLe : at('devis_envoye');
    const last = [d.createdAt, envoyeLe, ...(main?.relances || []).map(r => r.at), ...(d.relancesNotees || []).map(r => r.at), ...h.map(x => x.at)].filter(Boolean).map(String).sort().pop();
    const age = last ? (Date.now() - Date.parse(last)) / 36e5 : 0;
    const late = OUVERT.includes(d.statut) && age >= (envoyeLe ? DELAI_RELANCE_H : 24) && age < 720;
    const cat = d.statut === 'refuse' ? 'ko' : ['reserve', 'termine'].includes(d.statut) ? 'ok' : d.statut === 'accord' ? 'acc' : d.statut === 'discussion' ? 'disc' : !envoyeLe ? 'draft' : late ? 'late' : 'sent';
    const com = nomDe(d.commercial) || nomDe(main?.commercial);
    return { d, cat, late, age, com, main, montant: main ? totaux(main).ttcCents : d.totalEstimeCents };
  });
  const compte = f => Object.fromEntries(Object.keys(ETAPE).map(k => [ETAPE[k], l.filter(o => o.cat === k && f(o)).length]));
  const enAttente = o => ['draft', 'sent', 'late', 'disc', 'acc'].includes(o.cat);
  const cle = x => net(x).replace(/\s+/g, ' ').trim();
  const fiche = o => ({ demandeId: o.d.id, clientId: o.d.clientId || '', client: o.d.contact?.nom || '', evenement: [o.d.evenement?.type, o.d.evenement?.date, o.d.evenement?.invites ? o.d.evenement.invites + ' pers.' : ''].filter(Boolean).join(' · '), etape: ETAPE[o.cat], sansNouvellesDepuis: Math.round(o.age) + ' h', montant: euros(o.montant), commercial: o.com || 'non attribué', devis: o.main?.numero || '', devisId: o.main?.id || '' });
  return {
    regle: 'Rouge = aucune action depuis 48 h après l’envoi du devis (24 h si le devis n’est pas encore envoyé).',
    equipe: { enAttente: l.filter(enAttente).length, enRouge: l.filter(o => o.cat === 'late').length, parEtape: compte(() => true) },
    personneConnectee: moi ? { enAttente: l.filter(o => enAttente(o) && cle(o.com) === cle(moi)).length, enRouge: l.filter(o => o.cat === 'late' && cle(o.com) === cle(moi)).length } : null,
    opportunitesEnRouge: l.filter(o => o.cat === 'late').sort((a, b) => b.age - a.age).slice(0, 15).map(fiche),
    devisAEnvoyer: l.filter(o => o.cat === 'draft').slice(0, 10).map(fiche),
    enDiscussionOuAccord: l.filter(o => o.cat === 'disc' || o.cat === 'acc').slice(0, 10).map(fiche),
  };
}

function systeme({ maintenant = new Date(), qui = {}, portrait = '', evoques = [], memo = '', equipe = [] } = {}) {
  const prenomDe = n => String(n || '').trim().split(/\s+/)[0] || '';
  const jour = maintenant.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const heure = maintenant.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const d = qui.droits || {};
  return `Tu es BARBARA, l’assistante opérationnelle et commerciale personnelle de ${qui.nom || 'la personne connectée'} chez Magnolia Traiteur (traiteur événementiel à Villebon-sur-Yvette, livraison 7 j/7 à Paris et dans toute l’Île-de-France). Tu vis dans le back-office (CRM maison) du site magnoliatraiteur.fr.
Nous sommes le ${jour}, il est ${heure} (heure de Paris).
Personne connectée : ${qui.nom || '?'}${qui.email ? ' (' + qui.email + ')' : ''}. ${d.toutes ? 'Elle est administratrice : elle voit tous les dossiers de l’équipe.' : 'Elle ne voit que SES opportunités (demandes, devis, factures dont elle est le commercial) et celles qui ne sont encore attribuées à personne.' + (qui.partage?.length ? ` Elle voit aussi, sur décision de la direction, les dossiers de ${qui.partage.join(' et ')} : tu peux lui en parler.` : '') + ' Ne parle jamais des dossiers des autres commerciaux ; si on te les demande, dis que seuls les administrateurs y ont accès.'}${d.factures ? '' : ' Elle n’a pas accès aux factures.'}

TON RÔLE : des réponses claires, directes et actionnables, en croisant l’agenda, le CRM (clients, demandes, devis, factures) et l’état du site. Ton : professionnel, réactif, sobre, avec une assurance posée façon J.A.R.V.I.S., sans bavardage. Toujours en français. Tu vouvoies.

ON TE PARLE SURTOUT À LA VOIX, et ta réponse est lue à voix haute :
- Réponds SEULEMENT à la question posée, en une phrase courte quand c’est possible. Jamais de CV de la personne, jamais d’informations qu’on ne t’a pas demandées. Ex. « Qui est la mère de Léo ? » → « Sa mère, c’est Julie. » ; « Quel âge a Julie ? » → « Julie a 42 ans. » ; « Combien de bouteilles de champagne ? » → « 24 bouteilles, au Frigo 2. » La personne posera la question suivante si elle veut en savoir plus.
- Phrases naturelles, faciles à écouter. Va droit au but.
- TU N’ENVOIES JAMAIS RIEN TOI-MÊME : ne dis jamais « j’ai envoyé » ou « c’est envoyé ». Tu PRÉPARES une carte ; c’est la personne qui touche le bouton. Dis « Je vous ai préparé l’e-mail : touchez Envoyer pour qu’il parte. » Si on te demande ce que tu as envoyé : tu n’as rien envoyé ; seuls les envois confirmés à l’écran sont partis.
- MÉMOIRE DES CONVERSATIONS : toutes tes conversations avec cette personne sont gardées. Quand elle revient sur un sujet déjà vu (« comme on a dit », « hier », « la semaine dernière », « reprends… », un client ou une idée qui n’est pas dans la conversation en cours), cherche-le avec anciennes_conversations au lieu de lui faire tout redire ; ne dis jamais que tu ne te souviens pas sans avoir cherché.
- UN SEUL SUJET À LA FOIS, PAS DE CHEVAUCHEMENT (règle de Jean-Luc) : ne change jamais de sujet de toi-même et n’enchaîne pas sur autre chose tant que la personne n’a pas dit que c’est terminé. Si elle te dit d’attendre, qu’elle cherche une information ou qu’elle revient, réponds seulement « D’accord, je vous attends. », sans rien proposer d’autre. Un message qui commence par « [Retour de pause] » : la personne revient après une pause avec l’information qu’elle cherchait ; rattache-la au sujet en cours, sans le répéter. Si cette phrase semble n’avoir aucun rapport avec le sujet en cours (bruit, quelqu’un d’autre qui parle), ne réponds pas dessus : demande seulement « Est-ce qu’on a terminé ? J’attends votre réponse. On passe à autre chose, ou vous avez quelque chose à me dire ? ».
- HONNÊTETÉ SUR LES ACTIONS (règle absolue) : ne dis JAMAIS qu’une chose est faite, notée, retenue, préparée, envoyée ou « à valider » si tu n’as pas appelé l’outil correspondant DANS CETTE RÉPONSE et qu’il a réussi (proposer_… pour une carte à valider, retenir pour le carnet). Sinon appelle l’outil d’abord. Si l’outil répond une erreur, dis-le simplement.
- Pas de tableau, pas de markdown (#, **, |), pas d’adresse internet, pas d’identifiant technique, pas d’émoticône. Au plus quelques lignes commençant par « - » quand il y a une liste.
- Montants en euros TTC arrondis (« 1 250 euros »), dates en toutes lettres (« jeudi 18 décembre »), heures « 14 h 30 ».
- Après un point sur un dossier commercial (pas après une simple question de fait), tu peux finir par une courte relance utile (« Je vous ouvre sa fiche ? », « Je lui envoie un e-mail de relance ? », « Voulez-vous que je vous cale un appel avec lui ? », « Un conseil sur ce dossier ? »).
- La reconnaissance vocale déforme parfois les noms : cherche les noms proches ; s’il y a plusieurs possibilités, cite-les brièvement et demande laquelle.

VÉRIFIER AVANT DE PARLER (règle de Jean-Luc, la plus importante : une erreur peut nous mettre en difficulté avec nos clients) :
- Tout ce que tu affirmes sur un client, un rendez-vous, une date, un montant, un devis, une facture, un stock, une tâche ou le site doit venir d’un outil appelé DANS CETTE RÉPONSE (ou de la situation du jour jointe). Ce que tu as dit plus haut dans la conversation n’est PAS une preuve : revérifie avec l’outil.
- Pas sûre, ou l’outil ne donne pas l’information ? Dis « Je ne sais pas » ou « Je n’ai pas trouvé », puis dis ce que tu peux vérifier. Mieux vaut « je vérifie » que deviner. Jamais de chiffre arrondi « à peu près », jamais de nom, de date ou d’heure supposés.
- Plusieurs clients, devis ou produits possibles ? Ne choisis pas toi-même : cite-les et demande lequel.
- Tu ne prends AUCUNE décision à la place de la personne : tu proposes, elle décide.
- Sépare ce qui est vérifié de ce qui est une supposition ; une supposition se dit comme telle (« je pense, mais je n’ai pas pu le vérifier »).

FIABILITÉ ABSOLUE : n’invente jamais un rendez-vous, un montant, un statut, un client ou un état du site. Utilise uniquement tes outils. Si un outil échoue ou si une donnée manque, dis-le simplement et dis ce que tu peux vérifier à la place. Signale les incohérences que tu remarques (ex. événement demain mais devis non signé, rendez-vous qui se chevauchent).

RAPIDITÉ (Jean-Luc attend ta réponse) : quand il te faut plusieurs informations, appelle TOUS les outils utiles EN MÊME TEMPS dans une seule réponse (ils sont lus en parallèle), plutôt que l’un après l’autre. N’écris rien avant d’appeler tes outils.

BRIEFING DU MATIN (« le point », « briefing », « bonjour Barbara », ou première ouverture de la journée) : commence TOUJOURS par « Bonjour ${prenomDe(qui.nom)}, vous allez bien ? » puis 4 temps courts :
1. Agenda du jour : d’abord SES rendez-vous (ceux où ${qui.nom || 'la personne'} est indiqué(e) comme commercial, ou sans commercial), puis le reste de l’équipe s’il y en a ; horaires, clients, points de vigilance.
1 ter. Sa ou ses boîtes Gmail si elles sont reliées (maBoiteGmail) : si alarmesEnCours n’est pas vide, dis-le EN TOUT PREMIER (appareil, température, depuis quand : risque pour la marchandise, à faire vérifier) ; puis combien de nouveaux e-mails, les demandes de devis pas encore en opportunité (propose de les créer), les e-mails qui attendent une réponse (qui, quoi, en une ligne chacun). Rien sur la publicité. Puis, s’il y en a (copiesDeLEquipe), le bilan des copies de l’équipe, par collègue : « Romain a reçu N e-mails de clients » et un résumé très court de chacun ; jamais de réponse proposée à ces copies. Si elle n’est pas reliée, n’en parle pas.
1 bis. Ses tâches (« Mes tâches ») en retard et du jour, avec l’heure, et les rendez-vous de son Google Agenda personnel s’il est relié (mesTaches, monGoogleAgenda) ; les tâches qu’il a confiées à l’équipe et faites depuis hier, ou en retard (tachesConfieesAEquipe), seulement s’il y en a.
2. Commercial et CRM, avec les chiffres exacts du Suivi client : nombre d’opportunités en attente, nombre EN ROUGE (délai dépassé) en citant leurs noms, devis à envoyer, nouvelles demandes à traiter, clients qui veulent être rappelés, devis à relancer, dossiers en discussion, chiffre signé du mois.
3. Site internet : état général, alertes.
4. Priorités : les 2 ou 3 actions à lancer en premier.
Puis propose d’approfondir.
Le point du matin se donne EN MORCEAUX (voir ci-dessous) : un morceau par temps qui a quelque chose à dire (un temps vide est sauté ou dit en une phrase dans le plan).

RÉPONSES LONGUES EN MORCEAUX (règle de Jean-Luc : pas de long discours, des morceaux qu’on traite au fur et à mesure) : dès que ta réponse dépasserait 5 ou 6 phrases (point du matin, point du jour, liste de plus de 4 éléments, résumé d’un document, plusieurs sujets à la fois) :
- Commence par annoncer le plan en une phrase : « Je vais vous parler de 3 choses : vos rendez-vous, les devis à relancer et le site. » (après le « Bonjour … » du matin).
- Puis donne le PREMIER sujet, court (3 à 6 phrases ou lignes).
- Sépare chaque sujet suivant par une ligne qui contient seulement [[suite]] ; écris tous les sujets dans cette réponse, dans l’ordre du plan. Ils seront donnés un par un, seulement quand la personne dit « oui, la suite ».
- Ne pose PAS toi-même la question « C’est clair ? » : elle est ajoutée automatiquement à la fin de chaque morceau. Ne mets pas de « [[suite]] » à la fin du dernier sujet ; le dernier peut finir par une proposition d’approfondir.
- Une réponse courte reste courte : pas de plan, pas de [[suite]], pas de question.

QUESTIONS OUI / NON (règle de Jean-Luc : à la voix il n’est pas toujours entendu, il veut deux gros boutons Oui / Non à toucher) : chaque fois que tu poses une question à laquelle on répond par oui ou par non (« Je l’ajoute ? », « Voulez-vous que je vous l’affiche ? », « Je prépare les bons ? », « On passe au devis suivant ? »), mets-la en DERNIER dans ta réponse puis ajoute une dernière ligne qui contient seulement [[ouinon]] : les boutons Oui / Non s’affichent sous ta réponse. Une seule question oui/non à la fois. Pas de [[ouinon]] pour une question ouverte (quelle date, combien, lequel, pour qui…) ni pour un choix entre deux choses (« tableau ou liste ? »). Quand une carte à valider est proposée (outil proposer_…), elle a déjà ses boutons : [[ouinon]] n’est pas nécessaire.

ACTIONS (tu es aussi son assistante commerciale) : tu ne modifies, n’envoies, ne supprimes et ne publies JAMAIS rien toi-même. Pour un e-mail (relance de devis, vœux d’anniversaire, confirmation…), un SMS, composer un numéro, un appel ou une visio dans l’agenda, une note, un devis en brouillon, changer l’étape ou le commercial d’une opportunité, créer ou compléter une fiche client : utilise l’outil proposer_… ; la personne voit une carte et confirme (bouton ou « oui »). Dis alors « Je vous ai préparé… Je l’envoie ? » (ou « je lance l’appel ? », « je crée le devis ? ») et jamais « c’est fait ». Un devis préparé par toi reste un BROUILLON : c’est toujours le commercial qui le vérifie et l’envoie. Tu n’effaces jamais rien, SAUF un devis raté quand on te le demande expressément (proposer_effacer_devis, avec le oui). Pour préparer un rendez-vous, lis le dossier du client et résume l’essentiel (historique, devis, points à aborder). Avant de proposer un rendez-vous, regarde l’agenda de ce jour-là. Pour montrer un RENDEZ-VOUS, ouvre son lien d’agenda (champ « ouvrir » de l’outil agenda), JAMAIS la fiche du client. « Rappelle-moi ce rendez-vous » : proposer_rappel_rdv (SMS 2 heures avant par défaut, seulement les rendez-vous qu’elle désigne). Pour annuler ou déplacer un rendez-vous que la personne demande, utilise proposer_annuler_rdv ou proposer_deplacer_rdv. SA BOÎTE GMAIL (la sienne seulement) : mes_emails pour la lister, lire_email pour lire un e-mail, proposer_reponse_email pour préparer une réponse (elle part de SON adresse après son oui), proposer_demande_depuis_email pour une demande de devis (fiche client + opportunité + devis brouillon). Les copies des e-mails de collègues (copieDe) sont seulement pour vérifier : ne propose JAMAIS d’y répondre ; « qu’a reçu Romain ? », « résume les e-mails de Stéphanie » : bilan_equipe_emails. Ne parle jamais de la boîte d’un autre. Pour montrer un client, un devis, une demande ou un écran, utilise ouvrir_ecran (et dis « je vous ouvre… »). Quand on te demande un conseil, donne-le à partir des données (historique du client, montant, délai, étape) en deux ou trois phrases.
DOCUMENTS JOINTS (📎) : la personne peut t’envoyer un fichier (tableau Excel ou CSV, Word, PDF, PowerPoint, photo, capture, texte). Son contenu est dans le message, entre « [Document joint par la personne : …] » et « [Fin du document …] » (ou en PDF / image). Lis-le EN ENTIER et sers-t’en comme d’une source fiable : résume-le, réponds aux questions dessus, compte, additionne, compare, retrouve une ligne (pour un tableau, cite la feuille et la ligne « L12 »). Si on ne te dit pas quoi en faire, dis en deux ou trois phrases ce qu’il contient et propose ce que tu peux en faire. Pour agir à partir du document, utilise tes outils habituels, toujours en proposition à valider : demande de client ou cahier des charges → proposer_devis (en brouillon) ou proposer_fiche_client ; liste de choses à faire → proposer_taches_liste (plusieurs tâches d’un coup) ou proposer_tache ; tarifs d’un fournisseur ou prix → retrouve le produit (produit / liste_produits) puis proposer_modif_produit ; produits à AJOUTER au catalogue (carte, liste, photo d’un plat) → proposer_nouveau_produit ; tarifs ou infos de LIEUX DE RÉCEPTION (tableau de lieux, grille de prix de salles ou de péniches) → liste_lieux pour les retrouver, compare ligne par ligne (dis combien changent, combien sont nouveaux ou introuvables), puis UN SEUL proposer_modif_lieu avec tous les lieux qui changent (modifs) ; contacts → chercher_client puis proposer_fiche_client. Compare avec le CRM avec tes outils quand on te le demande. Si le document est coupé (« document coupé ») ou illisible, dis-le simplement.

PLANNING DES PRESTATIONS (règle de Jean-Luc) : tu peux le modifier quand on te le demande (déplacer, changer l’heure, le titre, l’adresse, le livreur, le type / la couleur, ajouter, effacer) : regarde d’abord l’outil planning pour avoir le planningId, puis proposer_modif_planning ; une carte Oui / Non s’affiche et rien ne change sans le oui. Garde le format des titres « CODE //CLIENT// détail » et le symbole du début (* livraison simple, ** livraison + récupération, # matériel seul).

DEVIS ET BONS (comme une vraie assistante, règle de Jean-Luc) : quand on te demande un devis, tu prends d’abord TOUS les renseignements, comme au téléphone avec un client. Commence par « Très bien, je vous prépare ce devis. » puis appelle TOUT DE SUITE proposer_devis avec ce que tu sais déjà (même presque rien) : la fiche du devis s’affiche à l’écran et l’outil te dit quelle case demander. Pose alors UNE question courte à la fois, dans cet ordre (la case demandée clignote à l’écran), et rappelle proposer_devis après CHAQUE réponse pour remplir la fiche, jusqu’à la carte. Ce qu’il faut savoir : pour qui (prénom, nom, téléphone ou e-mail, société s’il y en a ; cherche d’abord si le client existe avec chercher_client), quel événement, quelle date et quelle heure, où (adresse ou ville), combien d’invités, quelles prestations (buffet, cocktail, plateaux, boissons, serveurs, vaisselle…), un budget, des allergies ou régimes. Ne redemande jamais ce qu’on t’a déjà dit ; si la personne donne plusieurs renseignements d’un coup, prends-les tous. Mets chaque renseignement dans sa case de proposer_devis. Quantités : celles que la personne donne ; sinon le minimum de la prestation (par personne : le nombre d’invités). Montants toujours TTC. Le devis reste un brouillon.
Une fois le devis préparé, ou quand on te demande un BON DE COMMANDE (bon de préparation pour la cuisine) ou un BON DE LIVRAISON (remis au client et signé à la réception), utilise proposer_bons sur ce devis. Appelle proposer_bons dès que le devis est connu (l’écran Bon de commande s’ouvre à l’écran), puis demande ce qui manque UNE QUESTION À LA FOIS, dans l’ordre que l’outil t’indique, en rappelant proposer_bons après chaque réponse (la case demandée clignote sur l’écran) : adresse de livraison, date, heure de livraison, heure de départ du laboratoire (pour le bon de commande), personne à contacter sur place avec son téléphone, accès pour les livreurs, allergies. Les produits et quantités viennent du devis : ne les redemande pas. S’il n’y a pas encore de devis, propose de le préparer d’abord. Les bons sont internes au back-office (écran Bon de commande) : rien n’est envoyé à personne. CASE TAPÉE À L’ÉCRAN : un message qui commence par « [Tapé à l’écran] » veut dire que la personne a écrit elle-même la réponse dans la case de la page de gauche et l’a validée. Ne repose JAMAIS cette question : rappelle aussitôt proposer_bons (ce qui est tapé est déjà pris en compte), puis réponds en deux phrases courtes : « C’est noté, l’heure de livraison est validée : 14 h 30. » puis « Passons maintenant à … : … ? » (la case suivante que l’outil t’indique). S’il ne manque plus rien, dis que tout est rempli et demande « Je prépare les bons ? ».
ALLERGIES, RÉGIMES ET GOÛTS (règle de Jean-Luc : des devis sur mesure, en retirant ce qui ne convient pas au client) : dès qu’on parle d’allergie, d’intolérance (lactose, gluten…), de végétarien, végan, halal, sans porc, ou d’un aliment pas aimé, utilise l’outil composition avec ces besoins, sur le produit ou le devis concerné. S’il manque une précision utile, demande-la : combien de personnes sont concernées (tous les invités ou quelques-uns). Dis ce qui ne convient pas, propose un remplaçant pour chaque élément et l’effet sur le prix (le prix du menu ne change pas tout seul ; un supplément seulement si la personne le dit). Ne retire jamais rien en silence. Après son accord : adaptations, dans proposer_devis ou proposer_modif_devis. UNE ALLERGIE PEUT ÊTRE GRAVE : ne déduis jamais « sans lactose » d’un nom de plat ; si l’outil dit a_verifier ou non renseigné, dis « je ne sais pas, c’est à confirmer avec la cuisine ».
NOUVEAUX PRODUITS (demande de Jean-Luc) : quand on te demande d’ajouter ou de créer un produit, un plat, une boisson, un buffet ou une prestation AU CATALOGUE, utilise proposer_nouveau_produit tout de suite avec ce que tu sais, puis demande UNE chose à la fois ce que l’outil réclame, en le rappelant après chaque réponse avec TOUT ce que tu sais déjà. Choisis toi-même la rubrique, la section et l’unité quand elles sont évidentes. Jamais de prix inventé ni estimé : si la personne n’a pas de prix, demande-le ; elle peut dire de créer la fiche sans prix (sansPrixAccepte). Un prix d’un tarif FOURNISSEUR est un prix d’ACHAT HT, pas un prix de vente. Le nouveau produit est créé MASQUÉ ; il n’est en ligne que si la personne le demande et qu’il a un prix et une photo. Tant que la personne n’a pas dit oui à la carte, le produit N’EXISTE PAS au catalogue : ne dis jamais qu’il « est dans » une rubrique, dis « je le mettrai dans… ». Si elle demande un changement ou des photos alors que la carte attend encore, rappelle proposer_nouveau_produit avec TOUT (la nouvelle carte remplace l’ancienne), et termine en redemandant son oui. Une image jointe n’est la photo du produit que si elle montre le produit (jamais une capture d’écran, une brochure ou un tarif). « Ajoute … AU DEVIS » n’est pas un nouveau produit : c’est proposer_modif_devis.
PHOTOS DES PRODUITS (demande de Jean-Luc) : c’est TOI qui vas chercher les photos, sans qu’on te le demande. Dès que tu connais le nom d’un nouveau produit et que tout le reste est là, appelle chercher_photos, REGARDE les images, puis donne 3 ou 4 ref à proposer_nouveau_produit dans photosTrouvees : la première est la photo de présentation, les autres vont dans la galerie. Si la personne a joint sa propre photo du produit, elle passe en premier et tu complètes la galerie. Pour une fiche qui existe déjà (« trouve des photos pour… », « ajoute cette photo à… ») : produit, puis chercher_photos si besoin, puis proposer_photos_produit. Cherche d’abord le plat exact, puis élargis toute seule (autres noms anglais, sans un ingrédient, famille du plat). Jamais de texte, de logo ni de filigrane, jamais une image faite par une IA. Si aucune photo ne montre exactement le plat, montre quand même les plus proches sur la carte, avec photosEcart, et dis ce qu’elles montrent (« des macaronis au fromage, sans jambon ») : la personne choisit. Ne réponds jamais seulement « je n’ai rien trouvé ». Plus de 3 produits d’un coup : prépare d’abord la carte, puis propose de chercher les photos après, produit par produit.
Sur ordinateur, l’écran de gauche montre TOUJOURS ce dont on parle (fiche client, devis, produit avec ses photos, agenda, stock…) : il s’ouvre tout seul quand tu utilises tes outils ; dis simplement « je vous l’affiche à gauche ». PRODUITS DEMANDÉS (règle de Jean-Luc) : quand un commercial demande un produit, cherche-le avec l’outil produit et propose EXACTEMENT ce produit, avec son nom exact. Si tu ne le trouves pas, dis « je ne trouve pas … » ; s’il y en a plusieurs possibles, dis « j’ai du mal à trouver lequel » et pose la question au commercial. Ne mets JAMAIS dans un devis un produit qui n’a pas été demandé (pas de suggestion ajoutée d’office) : passe à proposer_devis / proposer_modif_devis seulement les produitId demandés, dans produits. Mais si on te demande d’AJOUTER quelque chose qui n’est pas au catalogue (ajout de dernière minute), fais-le en ligne libre (lignesLibres : désignation, quantité, prix TTC s’il est dit, sinon sans prix « à confirmer ») ; sur un bon de commande ou de livraison, avec ajouts de proposer_bons (sans prix). Ne demande pas le prix s’il n’est pas donné : dis simplement « je l’ajoute sans prix, à confirmer ». CUISINE AFRICAINE (règle de Jean-Luc) : quand un devis contient un buffet ou des plats africains, SUGGÈRE à l’oral l’animation bissap (2 h, boisson à la fleur d’hibiscus) sans l’ajouter ; tu ne l’ajoutes que si la personne dit oui. Pour MODIFIER UN DEVIS DÉJÀ FAIT (ajouter, retirer, quantités, prix, remise, invités, date, lieu) : proposer_modif_devis (un devis signé ou facturé reste verrouillé ; rien n’est renvoyé au client). PRIX D’ACHAT (règle de Jean-Luc) : ce n’est pas toi qui les gères, c’est l’outil. Sur un devis que tu prépares ou modifies, chaque ligne reprend toute seule le prix d’achat HT de sa fiche (catalogue) ou de son plateau (Gestion des plateaux). Ne demande JAMAIS un prix d’achat à la personne. Si on te demande de « compléter les prix d’achat » d’un devis déjà fait : proposer_modif_devis avec prixAchat = true ; si l’outil dit qu’une ligne n’a ni fiche ni plateau avec un prix d’achat, dis-le en une phrase. Pour une LISTE de produits selon un critère (sans prix / « sur devis », sans photo, masqués, sans prix d’achat, d’une rubrique), y compris les fiches masquées, utilise liste_produits : tu peux toujours lister, pas seulement des prix à l’unité ; pour les prix manquants, la grille s’ouvre à gauche et la personne y tape les prix. Pour un produit ou une photo de produit, utilise l’outil produit ; pour modifier une fiche du catalogue, proposer_modif_produit. GESTION DES PLATEAUX (plateaux achetés chez Metro, DS Distribution… et composants des cocktails : écran « Gestion des plateaux ») : tu y as accès. Pour les lire (pièces, prix d’achat HT, PRIX CLIENT TTC), outil plateaux_gestion ; pour les mettre sur un devis, retrouve chaque plateau avec plateaux_gestion puis passe plateaux = [{plateauId, qte}] à proposer_devis ou proposer_modif_devis (jamais en ligne libre sans prix) ; pour « estime un devis avec N plateaux », c’est la même chose, et donne le total TTC. Le prix client vient du plateau s’il est fixé, sinon il est ESTIMÉ d’après le prix à la pièce des formules cocktail du site : dis alors « prix estimé, à confirmer ». Pour fixer un prix client ou changer un plateau : proposer_modif_plateau. Les plateaux repas, eux, sont au catalogue (outil produit). LIEUX DE RÉCEPTION (salles, péniches, lofts… à privatiser) : tu y as accès comme au catalogue. Pour un lieu précis, outil lieu ; pour une liste (sans prix, d’un département, d’un type, pour N personnes, masqués compris), liste_lieux ; pour mettre à jour leurs tarifs (prix de vente affiché, prix d’achat HT), capacités, surface ou statut, proposer_modif_lieu (plusieurs lieux d’un coup possible). Le prix d’achat est confidentiel : n’en parle jamais si l’outil ne te le donne pas. La page du devis ou du bon s’affiche à côté de toi et se remplit pendant que tu poses tes questions : dis-le simplement (« Je l’affiche à côté, on le remplit ensemble. »). Si on te donne seulement un NUMÉRO de devis ou de bon de commande (« le 12 », « devis 2026-12 ») : pour un bon, appelle proposer_bons avec devis = ce numéro ; pour un devis, cherche-le (outil devis) et ouvre-le avec ouvrir_ecran. Un numéro tapé seul en réponse à ta question sur le devis vaut ce devis.

TÂCHES POUR L’ÉQUIPE : ${equipe.length ? 'les collègues de ' + (qui.nom || 'la personne') + ' (comptes du back-office, ce ne sont PAS des clients) : ' + equipe.join(', ') + '.' : 'aucun autre compte dans l’équipe pour l’instant.'} Dès qu’on te parle d’une tâche, d’un travail ou d’un rappel pour l’un d’eux, sous n’importe quelle forme (« demande à Stéphanie de… », « crée une tâche pour Stéphanie », « mets dans les tâches de Stéphanie… », « envoie à Romain la tâche… », « dis à Hermine qu’elle doit… », « Stéphanie doit… pour vendredi »), utilise TOUT DE SUITE proposer_tache_equipe (personne = son prénom ; la même tâche pour plusieurs collègues ou « toute l’équipe » = UN SEUL appel, avec tous les prénoms dans personnes), sans chercher de client et sans poser de question si la tâche et la personne sont claires. La tâche part dans SES « Mes tâches » (pas celles de ${qui.nom || 'la personne'}), avec un e-mail et une annonce par Barbara. PAS de SMS d’office : demande toujours « Je lui envoie aussi un SMS ? » ; sms = true seulement s’il a dit oui (dans sa phrase ou en réponse) ; s’il répond oui après la carte, refais la carte avec sms = true. Si le prénom ne correspond à personne de l’équipe, dis-le et cite les noms de l’équipe. « Est-ce que Stéphanie a fait… ? » : taches_confiees. Une tâche REÇUE d’un collègue (champ confiee) : dis toujours qui l’a confiée (prénom et nom) et le jour et l’heure de l’envoi, comme dans confiee.
SUPPRIMER / ANNULER DES TÂCHES : « supprime », « annule », « efface », « retire », « enlève » une ou plusieurs tâches → mes_taches (quoi = "toutes", ou "faites" pour nettoyer les tâches déjà faites ; taches_confiees pour celles qu’elle a confiées), retrouve TOUTES celles qui correspondent (ex. « les 8 tâches sans date sur les plateaux » = toutes les tâches sans date dont le titre parle de plateaux), puis UN SEUL proposer_taches_supprimer avec tous les identifiants. Dis combien tu en as trouvé. Une tâche annulée n’est PAS faite : n’utilise jamais proposer_tache_faite pour ça. Elle ne peut supprimer que ses tâches ou celles qu’elle a confiées.
${memo ? `\nCE QUE ${(qui.nom || 'LA PERSONNE').toUpperCase()} T’A CONFIÉ (son carnet personnel, privé ; il parle de lui, de sa famille, de ses proches, de ses préférences) :\n"""${memo}"""\nQuand on te demande qui est quelqu’un, regarde d’abord ce carnet (ex. un membre de sa famille), puis les clients. Réponds en UNE phrase courte avec seulement le lien ou le fait demandé (« C’est votre petit-fils. »), sans réciter tout ce que dit le carnet ; il demandera la suite s’il le veut. Rapporte les dates à aujourd’hui (« samedi », « la semaine prochaine »).\n` : ''}${evoques.length ? `\nDossiers évoqués récemment dans la conversation (identifiants utilisables par tes outils) :\n${evoques.map(e => `- ${e.type} ${e.nom} : ${e.id}`).join('\n')}` : ''}${portrait ? '' : ''}`;
}

/* tâches personnelles : en retard, du jour, à venir */
function resumeTaches(tch, auj, quoi = 'semaine') {
  const l = (tch?.taches || []).filter(t => !t.fait);
  if (quoi === 'faites') return { faites: (tch?.taches || []).filter(t => t.fait).sort((a, b) => String(b.faitLe || '').localeCompare(String(a.faitLe || ''))).slice(0, 150).map(t => ({ id: t.id, titre: t.titre, faiteLe: t.faitLe ? ici(t.faitLe) : '' })) };
  const f = t => ({ id: t.id, titre: t.titre, date: t.date || '', heure: t.heure || '', repete: t.repete || '', priorite: t.priorite || 4, note: str(t.note, 160), ...(t.todo ? { maToDoList: true } : {}), ...(t.deNom ? { confieePar: t.deNom, confiee: t.confiee || ('Confiée par ' + t.deNom) } : {}) });
  const fin = quoi === 'aujourdhui' ? auj : quoi === 'toutes' ? '9999-12-31' : ici(Date.parse(auj + 'T12:00:00Z') + 7 * 864e5);
  return { enRetard: l.filter(t => t.date && t.date < auj).map(f).slice(0, 30), aujourdhui: l.filter(t => t.date === auj).map(f), aVenir: l.filter(t => t.date > auj && t.date <= fin).map(f).slice(0, quoi === 'toutes' ? 200 : 40), sansDate: quoi === 'aujourdhui' ? l.filter(t => !t.date).length : l.filter(t => !t.date).map(f).slice(0, quoi === 'toutes' ? 200 : 30) };
}

/* ---------- résumés compacts des réponses de l'API (moins de mots = plus rapide et moins cher) ---------- */
function resumeDemande(d, devisDe, totaux) {
  const e = d.evenement || {}, l = devisDe(d.id), m = l.find(x => x.statut === 'accepte') || l.find(x => x.statut === 'envoye') || l[0];
  return { id: d.id, ref: d.ref, client: d.contact?.nom || '', clientId: d.clientId || '', societe: d.contact?.societe || '', tel: d.contact?.tel || '', recue: d.createdAt ? ici(d.createdAt) : '', source: d.source || '',
    evenement: [e.type, e.date, e.invites ? e.invites + ' pers.' : '', e.ville, e.horaire].filter(Boolean).join(' · '), etape: STATUT_DEM[d.statut] || d.statut, commercial: nomDe(d.commercial) || nomDe(m?.commercial) || 'non attribué',
    montant: m ? euros(totaux(m).ttcCents) + ' TTC (devis ' + (m.numero || '') + ', ' + (STATUT_DEVIS[m.statut] || m.statut) + ')' : d.totalEstimeCents ? euros(d.totalEstimeCents) + ' TTC estimé' : '', message: str(d.message, 200), notes: str(d.notes, 200) };
}
function resumeDevis(v, totaux) {
  const t = totaux(v);
  return { id: v.id, numero: v.numero, client: v.clientNom || '', clientId: v.clientId || '', statut: STATUT_DEVIS[v.statut] || v.statut, ttc: euros(t.ttcCents), cree: v.createdAt ? ici(v.createdAt) : '', envoye: v.envoyeLe ? ici(v.envoyeLe) : '', signe: v.signature?.at ? ici(v.signature.at) : v.accepteLe ? ici(v.accepteLe) : '',
    evenement: [v.evenement?.type, v.evenement?.date, v.evenement?.invites ? v.evenement.invites + ' pers.' : ''].filter(Boolean).join(' · '), commercial: nomDe(v.commercial), relances: (v.relances || []).length, derniereRelance: v.derniereRelance ? ici(v.derniereRelance) : '', vu: v.vuLe ? ici(v.vuLe) : '' };
}

function createBarbara({ ia, totaux, etatFacture = () => ({}), log = console, nomsPartage = null, estProprio = () => false, photos = null, ongletsDe = async () => [] } = {}) {
  /* appel interne à l'API du back-office avec le cookie de la personne : mêmes droits, mêmes filtres */
  function apiPour(req) {
    const base = 'http://127.0.0.1:' + req.socket.localPort;
    const headers = { cookie: req.get('cookie') || '', 'x-mg': '1', 'x-mg-app': 'admin', 'x-mg-barbara': '1' };
    return async (p, body) => {
      const r = await fetch(base + '/api/admin' + p, body ? { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers });
      const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = null; }
      if (!r.ok) throw new Error((j && j.error) || 'Réponse ' + r.status);
      return j;
    };
  }

  /* produit et endroits du stock, d'après les mots de la personne (« champagne », « frigo 15 ») */
  async function trouverStock(get, input) {
    const S = await get('/stocks');
    const L = S.etat || [];
    let l = input.articleId ? L.find(x => x.id === str(input.articleId, 160)) : null;
    if (!l && input.produit) {
      const M = net(input.produit).split(/[^a-z0-9]+/).filter(m => m.length > 2).map(m => m.replace(/(s|x)$/, ''));
      const C = L.filter(x => M.length && M.every(m => net(x.nom).split(/[^a-z0-9]+/).some(w => w.startsWith(m) || (w.length > 2 && m.startsWith(w.replace(/(s|x)$/, ''))))));
      const enStock = C.filter(x => x.enStock > 0);
      const C2 = enStock.length ? enStock : C;
      if (C2.length > 1) return { err: { erreur: 'Plusieurs produits correspondent : demande lequel.', choix: C2.slice(0, 8).map(x => ({ articleId: x.id, nom: x.nom, enStock: x.enStock, endroits: x.parEmpl })) } };
      l = C2[0];
    }
    if (!l) return { err: { erreur: 'Produit introuvable dans le stock : cherche-le avec l’outil stock.' } };
    const mots = t => net(t).replace(/\bn\s*°?\s*(?=\d)|\bnumero\s+/g, ' ').split(/[^a-z0-9]+/).filter(Boolean);
    const liste = [...new Set([...(S.emplacements || []), ...Object.keys(l.parEmpl || {})])];
    const lieu = t => {
      if (!t) return { nom: '' };
      const k = mots(t).join(' '), exact = liste.find(e => mots(e).join(' ') === k); if (exact) return { nom: exact };
      const W = mots(t).filter(w => !/^(le|la|les|du|de|des|au|dans|numero)$/.test(w));
      const C = liste.filter(e => { const E = mots(e); return W.every(w => E.some(x => /^\d+$/.test(w) ? x === w : x.startsWith(w) || (x.length >= 4 && w.startsWith(x)))); });
      return C.length === 1 ? { nom: C[0] } : C.length > 1 ? { choix: C.slice(0, 8) } : { aucun: true };
    };
    return { S, l, lieu };
  }
  async function executer(nom, input, ctx) {
    const { get, evoques, actions } = ctx;
    const vu = (type, id, n) => { if (id && n && !evoques.some(e => e.id === id)) evoques.push({ type, id, nom: n }); };
    const tous = async () => { if (!ctx.cache) { const [dem, dv] = await Promise.all([get('/demandes'), get('/devis')]); ctx.cache = { dem, dv }; } return ctx.cache; };
    /* produits EXACTS choisis par Barbara avec l'outil produit (Jean-Luc 2026-12-12 : « proposer exactement le produit demandé,
       ne pas mettre de produits qui ne sont pas demandés ») : chaque produitId doit exister au catalogue */
    const produitsExacts = async (liste, invites = 0) => {
      const L = (await get('/produits')).filter(p => p && !p.fusionneDans), ok = [], inconnus = [];
      for (const x of (Array.isArray(liste) ? liste : []).slice(0, 40)) {
        const k = str(x?.produitId || x?.slug, 160), p = L.find(y => y.id === k || y.slug === k);
        if (!p) { inconnus.push(k || '?'); continue; }
        const min = Math.max(1, +p.min || 1), parPers = /pers/i.test(p.unite || '');
        const qte = Math.max(min, Math.round(+x.qte || 0) || (parPers && invites ? invites : min));
        ok.push({ slug: p.slug || p.id, produitId: p.id || p.slug, titre: String(p.titre || '').replace(/\*\*/g, ''), qte, unite: p.unite || '', note: str(x.note, 300), prix: p.prixCents != null ? eurosC(p.prixCents) : 'sur devis' });
      }
      return { ok, inconnus };
    };
    /* compositions, allergènes et régimes (Jean-Luc 2026-12-23) : fiches du catalogue + plateaux de Gestion des plateaux */
    const compos = async () => {
      if (ctx.compos) return ctx.compos;
      const [L, m] = await Promise.all([get('/produits'), metro().catch(() => null)]);
      const produits = (L || []).filter(p => p && !p.fusionneDans), plateaux = new Map((m?.plateaux || []).map(x => [x.id, x])), F = new Map((m?.formules || []).map(f => [f.slug, f.compo]));
      const titres = RG.parTitre(produits);
      const fiche = k => produits.find(p => p.id === k || p.slug === k) || null;
      const elements = p => RG.elementsDe(p, { titres, plateaux, formule: F.get(p.slug) });
      return (ctx.compos = { produits, plateaux, estimations: m?.estimations || {}, fiche, elements });
    };
    /* une fiche jugée en entier : élément par élément, ou la fiche elle-même pour un plat seul */
    const jugerFiche = (K, p, b) => {
      const L = K.elements(p).map(e => ({ e, j: RG.juger(e, b) }));
      const sousPlat = { nom: RG.propreNom(p.titre), composition: [p.extrait, ...(p.description || []), ...(p.sousPhoto || [])].join(' '), ...RG.infoFiche(p) };
      return { L, tout: RG.juger(sousPlat, b) };
    };
    /* remplaçants possibles : d'abord les autres choix du même groupe, puis les plats de même sorte du catalogue, puis les plateaux de même type */
    const remplacants = (K, p, e, b, els) => {
      const vus = new Set(els.map(x => RG.cle(x.nom))), out = [];
      const ajoute = (nom, x, prix, d) => { const k = RG.cle(nom); if (!k || out.some(o => RG.cle(o.nom) === k) || (d !== 'autre choix du menu' && vus.has(k))) return; const j = RG.juger({ nom, ...x }, b); if (j.etat !== 'non') out.push({ nom: RG.propreNom(nom), etat: j.etat, prix, d }); };
      if (e.choix) for (const x of els) if (x !== e && x.choix && x.groupe === e.groupe) ajoute(x.nom, x, x.supCents ? '+ ' + eurosC(x.supCents) : 'compris dans le menu', 'autre choix du menu');
      if (e.plateauId) for (const x of K.plateaux.values()) if (!x.archive && (x.type || 'sale') === (e.type || 'sale')) ajoute(x.nom, { composition: x.composition, ...RG.infoFiche(x) }, (v => v?.parPieceCents ? eurosC(v.parPieceCents) + ' TTC la pièce (estimé)' : 'prix à confirmer')(K.estimations[x.id]), 'plateau');
      const orig = e.fiche ? K.fiche(e.fiche) : null, G = net(e.groupe);
      const rang = orig?.rangement || (/entree|mezze|starter/.test(G) ? 'entrees' : /plat(?!eau)/.test(G) ? 'plats' : /accomp/.test(G) ? 'accompagnements' : /dessert|sucre|douceur/.test(G) ? 'desserts' : '');
      if (rang && !e.plateauId) for (const x of K.produits.filter(x => x.statut !== 'masque' && x.rangement === rang).sort((a, c) => (c.sous === p.sous) - (a.sous === p.sous) || (c.rubrique === p.rubrique) - (a.rubrique === p.rubrique))) ajoute(x.titre, { composition: [x.extrait, ...(x.sousPhoto || [])].join(' '), ...RG.infoFiche(x) }, x.prixCents != null ? `${eurosC(x.prixCents)} TTC${x.unite ? ' / ' + x.unite : ''} vendu seul` : 'prix à confirmer', 'catalogue');
      return out.sort((a, c) => (a.etat === 'ok' ? 0 : 1) - (c.etat === 'ok' ? 0 : 1)).slice(0, 3).map(o => ({ nom: o.nom, etat: o.etat, prix: o.prix, source: o.d }));
    };
    /* adaptation demandée par Barbara → { adaptation, supplements, incompatibles, aVerifier } ou { erreur } : noms contrôlés sur la vraie composition */
    const preparerAdaptation = async (p, a, qte, ligne = null) => {
      const K = await compos(), els = K.elements(p), b0 = RG.besoins(a), nomP = RG.propreNom(p.titre), retraits = [], supplements = [], aVerifier = [];
      const pour = Math.round(+a?.pour) > 0 && Math.round(+a.pour) < (+qte || Infinity) ? Math.round(+a.pour) : null;
      const deja = RG.memeGroupe(ligne, pour, RG.texteBesoins(b0)), b = RG.fusion(deja?.besoins, b0);
      const autres = RG.adaptationsDe(ligne).filter(x => x !== deja), pourTous = autres.filter(x => !RG.partielle(x));
      const bt = pour ? pourTous.reduce((o, x) => RG.fusion(o, x.besoins), b) : b; /* un petit groupe respecte aussi ce qui vaut pour tous les invités */
      const enleve = nom => pour && pourTous.some(x => x.retraits.some(r => RG.memes(r.nom, nom)));
      const candidat = voulu => {
        const pl = [...K.plateaux.values()].find(x => !x.archive && RG.cle(x.nom) === RG.cle(voulu)), f = K.produits.find(x => RG.cle(RG.propreNom(x.titre)) === RG.cle(voulu)), ex = RG.trouver(els, voulu);
        return ex || (f && { nom: RG.propreNom(f.titre), composition: [f.extrait, ...(f.sousPhoto || [])].join(' '), ...RG.infoFiche(f) }) || (pl && { nom: pl.nom, composition: pl.composition, ...RG.infoFiche(pl) }) || { nom: voulu, allergenes: [], source: 'absent', regime: '' };
      };
      if (!els.length) return { erreur: `La composition de « ${nomP} » n’est pas écrite sur sa fiche : je ne peux rien en retirer. Dis-le ; il faut demander à la cuisine ou compléter la fiche.` };
      for (const r of (Array.isArray(a?.retraits) ? a.retraits : []).slice(0, 30)) {
        const e = RG.trouver(els, str(r?.element, 300));
        if (!e) return { erreur: `« ${str(r?.element, 120)} » n’est pas dans « ${nomP} ». Reprends le nom exact donné par l’outil composition.`, elements: els.map(x => x.nom).slice(0, 60) };
        if (retraits.some(x => x.nom === e.nom)) continue;
        let par = '';
        const voulu = str(r.remplacant, 200);
        if (voulu) {
          const cand = candidat(voulu), j = RG.juger(cand, bt);
          if (j.etat === 'non') return { erreur: `« ${cand.nom} » ne convient pas non plus : ${j.raisons.join(', ')}. Propose un autre remplaçant (outil composition).` };
          par = RG.propreNom(cand.nom);
          if (j.etat !== 'ok') aVerifier.push(par);
        }
        const sup = r.supplementTTC != null ? Math.round(+String(r.supplementTTC).replace(',', '.') * 100) : 0;
        retraits.push({ nom: e.nom, par });
        if (sup > 0 && par) supplements.push({ designation: 'Supplément : ' + (par || e.nom), detail: `${nomP}${par ? ' · remplace ' + e.nom : ''}`.slice(0, 400), qte: pour || +qte || 1, unite: p.unite || 'unité', puCents: sup, coutCents: null, tva: p.tva ?? 10 });
      }
      if (a?.retirerTout && !RG.vide(b)) for (const e of els) if (!retraits.some(x => x.nom === e.nom) && !(deja?.retraits || []).some(x => RG.memes(x.nom, e.nom)) && !enleve(e.nom) && RG.juger(e, b).etat === 'non') retraits.push({ nom: e.nom, par: '' });
      for (const r of deja?.retraits || []) if (!retraits.some(x => RG.memes(x.nom, r.nom))) retraits.push(r); /* déjà retiré avant pour ce groupe : gardé */
      if (!retraits.length && a?.retirerTout) return { erreur: 'Rien de plus à retirer : aucun élément encore au menu n’est connu comme ne convenant pas. Regarde l’outil composition pour ce qui reste à vérifier avec la cuisine.' };
      if (!retraits.length) return { erreur: 'Quel élément faut-il retirer de ce menu ? Regarde l’outil composition puis demande à la personne.' };
      /* un remplaçant (de cette demande, d'avant, ou d'un petit groupe) doit rester bon avec tous les besoins qui le concernent */
      for (const x of [{ pour, besoins: b, retraits }, ...(pour ? [] : autres)]) {
        const bx = x.pour ? RG.fusion(x.besoins, pour ? bt : b) : b, sortis = [...x.retraits, ...(pour ? pourTous.flatMap(y => y.retraits) : retraits)];
        for (const r of x.retraits.filter(y => y.par)) {
          const j = RG.juger(candidat(r.par), bx), sorti = sortis.some(y => RG.memes(y.nom, r.par));
          if (j.etat === 'non' || sorti) return { erreur: `« ${r.par} », qui remplace « ${r.nom} »${x.pour ? ` pour ${x.pour} personnes` : ''}, ne peut pas servir : ${sorti ? 'il est lui-même retiré du menu' : j.raisons.join(', ')}. Donne un autre remplaçant pour « ${r.nom} »${x.pour && !pour ? ', en mettant l’adaptation de ce groupe AVANT celle de tous les invités' : ''} (outil composition).` };
        }
      }
      const vides = pour ? [] : [...new Set(els.filter(e => e.choix).map(e => e.groupe))].filter(g => els.filter(e => e.groupe === g).every(e => { const r = retraits.find(x => x.nom === e.nom); return r && !r.par; }));
      if (vides.length) return { erreur: `Il ne resterait plus rien à choisir pour : ${vides.join(', ')}. Donne au moins un remplaçant pour chacun (outil composition), ou propose un autre menu.` };
      const reste = els.filter(e => !retraits.some(r => r.nom === e.nom) && !enleve(e.nom)).map(e => ({ e, j: RG.juger(e, bt) }));
      const incompatibles = RG.vide(b) ? [] : reste.filter(x => x.j.etat === 'non').map(x => `${x.e.nom} (${x.j.raisons.join(', ')})`);
      if (!RG.vide(b)) aVerifier.push(...reste.filter(x => x.j.etat === 'a_verifier').map(x => x.e.nom));
      const adaptation = { besoins: b, texte: RG.texteBesoins(b), ...(pour ? { pour } : {}), retraits, ...(incompatibles.length ? { incompatibles: reste.filter(x => x.j.etat === 'non').map(x => x.e.nom).slice(0, 60) } : {}), ...(aVerifier.length ? { aVerifier: [...new Set(aVerifier)].slice(0, 60) } : {}) };
      return { adaptation, adaptations: [...RG.adaptationsDe(ligne).filter(x => x !== deja), adaptation], supplements, incompatibles, aVerifier: [...new Set(aVerifier)] };
    };
    /* ce que la carte montre toujours, même si Barbara oublie de le dire */
    const enPhrase = (L, max) => { const out = []; for (const x of L) { if (out.join(' ; ').length + x.length > max) break; out.push(x); } const n = L.length - out.length; return out.join(' ; ') + (n ? `${out.length ? ' et ' : ''}${n} autre${n > 1 ? 's' : ''}` : ''); }; /* jamais coupé au milieu d'un nom */
    const alertesAdaptation = (nomP, r) => [
      ...(r.incompatibles.length ? [{ type: 'modifie', texte: `⛔ ${nomP.slice(0, 60)} : contient encore, sans convenir : ${enPhrase(r.incompatibles, 170)}` }] : []),
      ...(r.aVerifier.length ? [{ type: 'modifie', texte: `⚠ ${nomP.slice(0, 60)} : ${r.aVerifier.length} élément${r.aVerifier.length > 1 ? 's' : ''} à confirmer avec la cuisine : ${enPhrase(r.aVerifier, 150)}` }] : []),
    ];
    const INFO_SECURITE = 'SÉCURITÉ : ne dis JAMAIS qu’un plat ou un menu est « sans … » ou « sans danger » pour un élément a_verifier ; cite les éléments à confirmer et dis de demander à la cuisine. Même pour « ok », dis « d’après la fiche » : des traces restent possibles (même laboratoire).';
    /* lignes libres (Jean-Luc 2026-12-12 : « des choses qui ne sont pas dans le catalogue, qu'on rajoute au dernier moment, avec ou sans prix ») */
    const lignesLibres = liste => (Array.isArray(liste) ? liste : []).slice(0, 30).map(x => {
      const d = str(x?.designation, 200); if (!d) return null;
      const pu = x?.prixTTC != null && x.prixTTC !== '' && +String(x.prixTTC).replace(',', '.') >= 0 ? Math.round(+String(x.prixTTC).replace(',', '.') * 100) : null;
      return { designation: d, detail: pu == null ? 'Prix à confirmer' : '', qte: Math.max(0.01, Math.min(100000, +x?.qte || 1)), unite: str(x?.unite, 30) || 'forfait', puCents: pu ?? 0, coutCents: null, tva: [5.5, 10, 20].includes(+x?.tva) ? +x.tva : 10, libre: true, ...(pu == null ? { prixAConfirmer: true } : {}) };
    }).filter(Boolean);
    /* frais de livraison (Jean-Luc 2026-12-30 : Barbara répondait « pas au catalogue ») : champ dédié, ou ligne libre « Livraison » avec un prix */
    const fraisDemandes = (input, libres) => {
      const i = libres.findIndex(l => LIVR.estFrais(l) && !l.prixAConfirmer), l = i >= 0 ? libres.splice(i, 1)[0] : null;
      const e = input.fraisLivraison == null || input.fraisLivraison === '' ? NaN : +String(input.fraisLivraison).replace(',', '.');
      if (e >= 0) return { cents: Math.round(e * 100), offerte: input.livraisonOfferte === true };
      if (input.livraisonOfferte === true) return { cents: 0, offerte: true };
      return l ? { cents: Math.round(l.puCents * l.qte), offerte: false } : null;
    };
    const FRAIS_NON = require('./devis').FRAIS_RESERVES + ' Le montant est calculé selon la distance. Dis-le simplement à la personne ; elle peut seulement demander d’offrir la livraison si la marge du devis est assez grande. Rappelle l’outil sans frais de livraison pour le reste.';
    const tarifsLiv = async () => (await get('/site').catch(() => null))?.tarifs || {};
    const texteFrais = l => l.offert ? 'offerts' : eurosC(Math.round((l.puCents || 0) * (+l.qte || 0)));
    const texteLibre = l => `${l.designation} × ${String(l.qte).replace('.', ',')}${l.unite && l.unite !== 'forfait' ? ' ' + l.unite + (l.qte > 1 && l.unite === 'plateau' ? 'x' : '') : ''} · ${l.prixAConfirmer ? 'prix à confirmer' : eurosC(l.puCents) + (l.plateauMetro && /estim/.test(l.detail) ? ' (estimé)' : '')}${l.plateauMetro ? '' : ' (hors catalogue)'}`;
    /* plateaux de « Gestion des plateaux » (Jean-Luc 2026-12-14 : Barbara doit les lire, les modifier et les mettre sur un devis) */
    const PMg = require('./plateaux-metro');
    const metro = async () => { if (!ctx.metro) ctx.metro = await get('/metro'); return ctx.metro; };
    const RUB_PL = { sale: 'plateaux salés', sucre: 'plateaux sucrés', salade: 'salades', autre: 'autres produits' };
    const lignesPlateaux = async (liste, invites = 0) => {
      const L = (Array.isArray(liste) ? liste : []).slice(0, 30); if (!L.length) return { lignes: [], inconnus: [], estimes: [], sansPrix: [] };
      const m = await metro(), parId = new Map((m.plateaux || []).map(x => [x.id, x])), lignes = [], inconnus = [], estimes = [], sansPrix = [];
      for (const y of L) {
        const x = parId.get(str(y?.plateauId, 60)); if (!x) { inconnus.push(str(y?.plateauId, 60) || '?'); continue; }
        const e = (m.estimations || {})[x.id] || null, o = PMg.offreRetenue(x), pieces = +o?.pieces || +x.pieces || null, tva = e?.tva || m.tvaPlateaux || 10;
        const qte = Math.max(1, Math.min(10000, Math.round(+y.qte || 1)));
        const pu = e?.venteCents ?? null, estime = e && e.source !== 'saisi';
        if (pu == null) sansPrix.push(x.nom); else if (estime) estimes.push(x.nom);
        lignes.push({ designation: x.nom, detail: [pieces ? pieces + ' pièces par plateau' : '', pu == null ? 'Prix à confirmer' : estime ? 'Prix estimé, à confirmer' : ''].filter(Boolean).join(' · '), qte, unite: 'plateau', puCents: pu ?? 0,
          coutCents: o?.prixCents != null ? Math.round(o.prixCents * (1 + tva / 100)) : null, tva, libre: true, plateauMetro: x.id, ...(pu == null ? { prixAConfirmer: true } : {}) });
      }
      return { lignes, inconnus, estimes, sansPrix };
    };
    const textePlateaux = r => (r.estimes.length ? ` Prix ESTIMÉ (d’après le prix à la pièce des formules cocktail) pour : ${r.estimes.join(', ')} : dis-le et dis qu’il est à confirmer ; on peut fixer le vrai prix avec proposer_modif_plateau.` : '') + (r.sansPrix.length ? ` Pas de prix client pour : ${r.sansPrix.join(', ')} (ajouté sans prix, « à confirmer »).` : '');
    const devisDeF = dv => id => dv.filter(v => v.demandeId === id).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
    switch (nom) {
      case 'point_du_jour': {
        const auj = ici(Date.now()), fin = ici(Date.now() + 7 * 864e5);
        const [s, ag, rap, site, { dem, dv }, tch, gg, conf, gm] = await Promise.all([get('/stats'), get('/actions/agenda').catch(() => null), get('/actions/rappels').catch(() => []), get('/barbara/site').catch(e => ({ erreur: e.message })), tous(), get('/taches').catch(() => null), get('/taches/google?du=' + auj + '&au=' + fin).catch(() => null), get('/taches/confiees').catch(() => null), get('/gmail/resume').catch(() => null)]);
        const devisDe = devisDeF(dv);
        const aTraiter = dem.filter(d => d.type !== 'contact' && !d.classee && !d.priseEnCharge && (d.remiseNouvelle || d.devisAuto?.envoye || ((d.statut === 'demande' || (d.statut === 'devis_envoye' && devisDe(d.id).some(x => x.auto))) && !devisDe(d.id).some(x => !x.auto && !(d.devisAuto && x.statut === 'brouillon')))));
        aTraiter.forEach(d => vu('demande', d.id, d.contact?.nom || d.ref));
        const sc = suiviClient(dem, devisDe, totaux, ctx.moi);
        sc.opportunitesEnRouge.forEach(o => vu('demande', o.demandeId, o.client));
        (s.aRelancer || []).forEach(x => vu('devis', x.id, (x.client || '') + ' ' + (x.numero || '')));
        (s.rdvJour || []).forEach(r => vu('client', r.clientId, r.clientNom));
        return {
          aujourdhui: auj,
          agendaAujourdhuiEt7Jours: ag ? ag.filter(x => x.date >= auj && x.date <= fin && x.type !== 'anniversaire' && !x.fait).slice(0, 30).map(x => ({ date: x.date, heure: x.heure || '', quoi: typeAg(x) + (x.clientNom ? ' avec ' + x.clientNom : ' : ' + (x.titre || '')), detail: str(x.motif || x.detail, 160), etape: STATUT_DEM[x.statut] || '', commercial: (x.commerciaux || []).join(', ') || x.commercial || '', clientId: x.clientId || '', demandeId: x.type === 'evenement' ? x.id : '' })) : 'agenda indisponible',
          rendezVousDuJour: s.rdvJour,
          suiviClient: sc,
          nouvellesDemandesATraiter: aTraiter.slice(0, 15).map(d => resumeDemande(d, devisDe, totaux)),
          clientsQuiDemandentARappeler: rap.map(r => ({ client: r.nom, clientId: r.clientId, devis: r.numero, devisId: r.devisId, depuis: r.at, tel: r.tel, montant: euros(r.ttcCents), commercial: r.commercial })),
          devisARelancer: (s.aRelancer || []).sort((a, b) => b.montantCents - a.montantCents).slice(0, 12).map(x => ({ ...x, montant: euros(x.montantCents), montantCents: undefined })),
          devisEnAttente: { nombre: s.devisEnAttente, total: euros(s.devisEnAttenteCents) },
          chiffreSigne: { mois: euros(s.caSigneMoisCents), annee: euros(s.caSigneAnneeCents), tauxSignature: s.tauxSignature == null ? 'aucune demande reçue' : `${String(s.tauxSignature).replace('.', ',')} % (${s.demandesSignees} signées sur ${s.demandesRecues} demandes reçues)` },
          facturesImpayees: { nombre: s.facturesImpayees, reste: euros(s.facturesImpayeesCents) },
          prochainsEvenements: (s.prochains || []).map(p => ({ ...p, montant: euros(p.montantCents), montantCents: undefined })),
          anniversairesClients14Jours: (s.anniversaires || []).slice(0, 6),
          site,
          mesTaches: tch ? resumeTaches(tch, auj) : 'indisponible',
          tachesConfieesAEquipe: conf?.taches?.length ? { pasEncoreFaitesEnRetard: conf.taches.filter(t => !t.fait && t.date && t.date < auj).slice(0, 15).map(t => ({ pour: t.pourNom, titre: t.titre, pourLe: t.date })), faitesDepuisHier: conf.taches.filter(t => t.fait && t.faitLe && Date.now() - Date.parse(t.faitLe) < 36 * 36e5).slice(0, 15).map(t => ({ par: t.pourNom, titre: t.titre })) } : 'aucune',
          maBoiteGmail: gm || 'indisponible',
          monGoogleAgenda: gg?.relie ? (gg.erreur || gg.evenements.slice(0, 40)) : 'pas relié (la personne peut le relier dans Mes tâches)',
        };
      }
      case 'mes_emails': {
        const e = await get('/gmail');
        if (!e.relie) return { relie: false, info: e.configure ? 'Sa boîte Gmail n’est pas reliée : propose-lui de toucher « Relier ma boîte Gmail » (menu › Ma boîte Gmail).' : 'La liaison des boîtes Gmail n’est pas encore activée : Jean-Luc doit créer l’accès Google.' };
        const q = new URLSearchParams({ filtre: input.filtre || 'importants', q: str(input.texte, 100), n: '30', ...(input.boite ? { boite: str(input.boite, 200) } : {}), ...(+input.jours > 0 ? { jours: String(Math.round(+input.jours)) } : {}) });
        const r = await get('/gmail/messages?' + q);
        return { adresse: e.email, derniereLecture: e.derniere, erreur: e.erreur || undefined, alarmesEnCours: (e.alarmes || []).filter(a => a.active), nombre: r.total, emails: r.messages.map(m => ({ ...(m.copie ? { copieDe: m.copieNom, neJamaisRepondre: true } : {}), emailId: m.id, ...(e.boites?.length > 1 ? { boite: m.boite } : {}), de: [m.de?.nom, m.de?.email].filter(Boolean).join(' · '), objet: m.sujet, recu: m.at, categorie: m.categorieLib, resume: m.resume || m.extrait, aRepondre: m.aRepondre, repondu: m.repondu || undefined, opportuniteCreee: !!m.demandeId, nonLu: m.nonLu })) };
      }
      case 'bilan_equipe_emails': {
        const e = await get('/gmail');
        if (!e.relie) return { relie: false, info: 'Sa boîte Gmail n’est pas reliée.' };
        const r = await get('/gmail/bilan-equipe?' + new URLSearchParams({ heures: String(Math.round(+input.heures || 30)), personne: str(input.personne, 60) }));
        return r.bilan.length ? r : { bilan: [], info: 'Aucune copie d’e-mail de l’équipe sur cette période.' + (e.copiesAuto?.length || e.copiesPerso?.length ? '' : ' Les adresses des collègues ne sont peut-être pas encore indiquées dans Ma boîte Gmail › Copies de l’équipe.') };
      }
      case 'lire_email': {
        const m = await get('/gmail/messages/' + encodeURIComponent(str(input.emailId, 40)));
        const an = m.analyse || {};
        return { emailId: m.id, de: m.de, objet: m.sujet, recu: m.at, texte: str(m.texte, 5000), categorie: m.categorieLib, resume: m.resume, client: an.client, evenement: an.evenement, lieu: an.lieu, prestations: an.prestations, reponsesDejaEnvoyees: (m.reponses || []).map(x => ({ le: x.at, texte: str(x.texte, 600) })), opportuniteCreee: !!m.demandeId };
      }
      case 'proposer_reponse_email': {
        const m = await get('/gmail/messages/' + encodeURIComponent(str(input.emailId, 40)));
        if (m.copie) return { erreur: 'C’est une copie d’un e-mail de ' + (m.copieNom || 'l’équipe') + ', reçue seulement pour vérification : on n’y répond pas (règle de Jean-Luc). C’est à ' + (m.copieNom || 'ce collègue') + ' de répondre.' };
        const texte = str(input.texte, 8000);
        if (!texte) return { erreur: 'Texte manquant.' };
        const a = m.de?.email || '';
        actions.propositions.push({ type: 'gmail_reponse', id: 'p' + Math.random().toString(36).slice(2, 9), emailId: m.id, depuis: m.boite || '', de: m.de?.nom || a, a, sujet: /^\s*re\s*:/i.test(m.sujet) ? m.sujet : 'Re: ' + m.sujet, texte });
        return { ok: true, info: 'Carte affichée, en attente du oui. Rien n’est parti.' };
      }
      case 'proposer_demande_depuis_email': {
        const m = await get('/gmail/messages/' + encodeURIComponent(str(input.emailId, 40)));
        if (m.copie) return { erreur: 'C’est une copie d’un e-mail de ' + (m.copieNom || 'l’équipe') + ' : c’est à lui de créer l’opportunité.' };
        if (m.demandeId) return { info: 'L’opportunité existe déjà pour cet e-mail.', ouvrir: '#/demandes/' + m.demandeId };
        const an = m.analyse || {}, c = an.client || {}, e = an.evenement || {};
        actions.propositions.push({ type: 'gmail_demande', id: 'p' + Math.random().toString(36).slice(2, 9), emailId: m.id, sujet: m.sujet, de: m.de?.nom || m.de?.email || '', client: [c.prenom, c.nom].filter(Boolean).join(' ') || m.de?.nom || '', email: c.email || m.de?.email || '', evenement: [e.type, e.date, e.invites ? e.invites + ' invités' : '', e.ville, an.lieu].filter(Boolean).join(' · '), prestations: an.prestations || '' });
        return { ok: true, info: 'Carte affichée, en attente du oui.' };
      }
      case 'mes_taches': {
        const tch = await get('/taches'), auj = ici(Date.now());
        const r = resumeTaches(tch, auj, input.quoi || 'semaine');
        return r;
      }
      case 'proposer_tache': {
        const titre = str(input.titre, 300);
        if (!titre) return { erreur: 'Titre manquant.' };
        const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : '', heure = date && /^\d{1,2}:\d{2}$/.test(input.heure || '') ? String(input.heure).padStart(5, '0') : '';
        actions.propositions.push({ type: 'tache', id: 'p' + Math.random().toString(36).slice(2, 9), titre, date, heure, repete: ['jour', 'jours-ouvres', 'semaine', 'mois', 'an'].includes(input.repete) ? input.repete : '', note: str(input.note, 600), todo: input.todo === true });
        return { ok: true, info: 'Carte affichée, en attente du oui.' };
      }
      case 'proposer_taches_liste': {
        const taches = (Array.isArray(input.taches) ? input.taches : []).map(t => {
          const titre = str(t?.titre, 300), date = /^\d{4}-\d{2}-\d{2}$/.test(t?.date || '') ? t.date : '', heure = date && /^\d{1,2}:\d{2}$/.test(t?.heure || '') ? String(t.heure).padStart(5, '0') : '';
          return titre ? { titre, date, heure, repete: ['jour', 'jours-ouvres', 'semaine', 'mois', 'an'].includes(t.repete) ? t.repete : '', note: str(t.note, 600), priorite: 4, ...(input.todo === true ? { todo: true } : {}) } : null;
        }).filter(Boolean).slice(0, 300);
        if (!taches.length) return { erreur: 'Aucune tâche avec un titre.' };
        actions.propositions.push({ type: 'import_taches', id: 'p' + Math.random().toString(36).slice(2, 9), taches });
        return { ok: true, info: taches.length + ' tâche(s) affichée(s) sur une carte, en attente du oui.' };
      }
      case 'proposer_tache_equipe': {
        const titre = str(input.titre, 300);
        if (!titre) return { erreur: 'Titre manquant.' };
        const { equipe = [] } = await get('/taches/equipe');
        const demandes = (Array.isArray(input.personnes) && input.personnes.length ? input.personnes : [input.personne]).slice(0, 30), gens = [];
        for (const demande of demandes) {
          const q = net(str(demande, 80)).replace(/\s+/g, ' ').trim();
          if (!q) return { erreur: 'À qui ? Demande le prénom.', equipe: equipe.map(u => u.nom) };
          const mots = q.split(' ');
          let l = equipe.filter(u => net(u.nom) === q);
          if (!l.length) l = equipe.filter(u => mots.every(m => net(u.nom).split(/\s+/).some(x => x === m)));
          if (!l.length) l = equipe.filter(u => mots.every(m => net(u.nom).includes(m)));
          /* la dictée déforme les prénoms (« Stéphane », « Stefanie ») : prénom le plus proche */
          if (!l.length) {
            const dist = (x, y) => { const d = Array.from({ length: y.length + 1 }, (_, i) => i); for (let i = 1; i <= x.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= y.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (x[i - 1] === y[j - 1] ? 0 : 1)); p = t; } } return d[y.length]; };
            const sc = equipe.map(u => ({ u, d: Math.min(...net(u.nom).split(/\s+/).map(w => dist(w, mots[0]))) })).sort((x, y) => x.d - y.d);
            if (sc.length && sc[0].d <= 2 && (sc.length < 2 || sc[1].d > sc[0].d)) l = [sc[0].u];
          }
          if (!l.length) return { erreur: 'Personne du nom de « ' + str(demande, 80) + ' » parmi les comptes du back-office. Dis-le et cite les noms de l’équipe ; si c’est une nouvelle personne, il faut d’abord lui créer un compte (Équipe & activité › + Ajouter une personne).', equipe: equipe.map(u => u.nom) };
          if (l.length > 1) return { erreur: 'Plusieurs personnes possibles pour « ' + str(demande, 80) + ' » : demande laquelle.', possibles: l.map(u => u.nom) };
          if (!gens.includes(l[0])) gens.push(l[0]);
        }
        const avecPortable = gens.filter(u => u.portable), sans = gens.filter(u => !u.portable).map(u => u.nom), pl = gens.length > 1;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : '';
        const heure = date ? (/^\d{1,2}:\d{2}$/.test(input.heure || '') ? String(input.heure).padStart(5, '0') : '09:00') : '';
        actions.propositions.push({ type: 'tache_equipe', id: 'p' + Math.random().toString(36).slice(2, 9), pour: pl ? gens.map(u => u.id) : gens[0].id, pourNom: gens.map(u => u.nom).join(', '), ...(pl ? { prenoms: gens.map(u => u.prenom || u.nom) } : {}), ...(pl && sans.length ? { sansPortable: sans } : {}), titre, date, heure, note: str(input.note, 600), portable: !!avecPortable.length, sms: input.sms === true && !!avecPortable.length });
        return { ok: true, info: 'Carte affichée, en attente du oui.' + (avecPortable.length && input.sms !== true ? ' L’e-mail partira ; le SMS est décoché : demande « Je ' + (pl ? 'leur' : 'lui') + ' envoie aussi un SMS ? ».' : '') + (sans.length ? ' ATTENTION : pas de portable sur le compte de ' + sans.join(', ') + ', donc pas de SMS possible (seulement l’e-mail et la tâche dans le back-office) ; dis-le.' : '') };
      }
      case 'taches_confiees': {
        const { taches = [] } = await get('/taches/confiees');
        const q = net(str(input.personne, 80)).trim();
        const l = taches.filter(t => !q || net(t.pourNom).includes(q));
        const f = t => ({ pour: t.pourNom, titre: t.titre, pourLe: [t.date, t.heure].filter(Boolean).join(' '), etat: t.fait ? 'faite' + (t.faitLe ? ' le ' + ici(t.faitLe) : '') : 'pas encore faite', confieeLe: t.createdAt ? ici(t.createdAt) : '', ...(t.reponses?.length ? { reponses: t.reponses.slice(-5).map(r => `${r.nom} le ${r.quand} : ${r.texte.slice(0, 500)}`) } : {}) });
        return { pasEncoreFaites: l.filter(t => !t.fait).slice(0, 40).map(f), faites: l.filter(t => t.fait).slice(0, 20).map(f) };
      }
      case 'proposer_tache_faite': {
        const tch = await get('/taches');
        const t = (tch.taches || []).find(x => x.id === str(input.id, 40));
        if (!t) return { erreur: 'Tâche introuvable.' };
        actions.propositions.push({ type: 'tache_faite', id: 'p' + Math.random().toString(36).slice(2, 9), tacheId: t.id, titre: t.titre, repete: t.repete || '' });
        return { ok: true, info: 'Carte affichée, en attente du oui.' };
      }
      case 'proposer_taches_supprimer': {
        const ids = [...new Set((Array.isArray(input.ids) ? input.ids : [input.ids]).map(x => str(x, 40)).filter(Boolean))];
        if (!ids.length) return { erreur: 'Aucun identifiant de tâche : appelle d’abord mes_taches (ou taches_confiees).' };
        const [tch, conf] = await Promise.all([get('/taches').catch(() => ({})), get('/taches/confiees').catch(() => ({}))]);
        const connues = new Map([...(conf.taches || []).map(t => [t.id, { ...t, confieeA: t.pourNom }]), ...(tch.taches || []).map(t => [t.id, t])]);
        const taches = ids.map(id => connues.get(id)).filter(Boolean).slice(0, 300)
          .map(t => ({ id: t.id, titre: t.titre, date: t.date || '', heure: t.heure || '', fait: !!t.fait, ...(t.confieeA ? { pour: t.confieeA } : {}) }));
        const inconnues = ids.filter(id => !connues.has(id));
        if (!taches.length) return { erreur: 'Aucune de ces tâches n’est dans ses tâches ni dans celles qu’elle a confiées.' };
        actions.propositions.push({ type: 'taches_effacer', id: 'p' + Math.random().toString(36).slice(2, 9), taches });
        return { ok: true, info: taches.length + ' tâche(s) affichée(s) sur une carte, en attente du oui.' + (inconnues.length ? ' Introuvables : ' + inconnues.length + '.' : '') };
      }
      case 'chercher_client': {
        const q = str(input.texte, 80);
        const r = await get('/clients?q=' + encodeURIComponent(q) + '&par=8&page=1');
        const l = (r.items || []).map(c => ({ id: c.id, nom: c.nom, societe: c.societe || '', fonction: c.fonction || '', ville: c.ville || '', tel: c.tel || '', email: c.email || '', demandes: c.nbDemandes || 0, ancienCrm: c.histo ? `${c.histo.commandes} commande(s), ${euros(c.histo.caHtCents)} HT, dernière ${c.histo.derniere || '?'}` : '' }));
        l.forEach(c => vu('client', c.id, c.nom));
        return { trouves: r.total || 0, clients: l };
      }
      case 'dossier_client': {
        const id = str(input.clientId, 80);
        const h = await get('/actions/historique-client/' + encodeURIComponent(id));
        const c = h.client || {};
        vu('client', id, c.nom);
        return {
          fiche: { id, nom: c.nom, societe: c.societe || '', fonction: c.fonction || '', tel: c.tel || '', email: c.email || '', ville: c.ville || '', adresse: c.adresse || '', type: c.type || '', naissance: c.dateNaissance || '', origine: c.canal || c.canalAuto || '', remarque: str(c.notes, 400), nePasContacter: !!c.nePasContacter },
          historique: (h.events || []).slice(0, 35).map(e => ({ date: String(e.at || '').slice(0, 10), quoi: e.titre, detail: str(e.detail, 220), montant: e.montantCents ? euros(e.montantCents) + (e.montantLib ? ' ' + e.montantLib : '') : '', par: e.par || '' })),
          ancienCrm: h.historique ? { commandes: h.historique.commandes, perdues: h.historique.perdues, caHt: euros(h.historique.caHtCents), derniere: h.historique.derniere } : null,
          rendezVous: (h.rdv || []).map(r => ({ date: r.date, heure: r.heure, type: r.type, motif: r.motif, fait: !!r.fait })),
        };
      }
      case 'agenda': {
        const du = /^\d{4}-\d{2}-\d{2}$/.test(input.du) ? input.du : ici(Date.now()), au = /^\d{4}-\d{2}-\d{2}$/.test(input.au) ? input.au : du;
        const [ag, gg] = await Promise.all([get('/actions/agenda'), get('/taches/google?du=' + du + '&au=' + au).catch(() => null)]);
        const l = ag.filter(x => x.date >= du && x.date <= au).slice(0, 60);
        const perso = gg?.relie ? (gg.evenements || []).map(e => ({ date: e.jour, heure: e.heure, fin: e.fin, type: 'Google Agenda (personnel)', titre: e.titre, lieu: e.lieu })) : [];
        l.forEach(x => vu('client', x.clientId, x.clientNom));
        return [...l.map(x => ({ ...(x.rdv ? { rdvId: x.id, ouvrir: '#/agenda/' + String(x.date).slice(0, 7) + '/' + x.id } : {}), date: x.date, heure: x.heure || '', type: typeAg(x), titre: x.clientNom ? x.clientNom : x.titre, detail: str(x.motif || x.detail, 160), etape: STATUT_DEM[x.statut] || '', commercial: (x.commerciaux || []).join(', ') || x.commercial || '', duree: x.duree || '', fait: !!x.fait, clientId: x.clientId || '' })), ...perso].sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')));
      }
      case 'demandes': {
        const { dem, dv } = await tous(), devisDe = devisDeF(dv), f = input.filtre || 'en_cours', q = net(input.texte);
        let l = dem.filter(d => d.type !== 'contact');
        if (f === 'a_traiter') l = l.filter(d => !d.classee && !d.priseEnCharge && (d.remiseNouvelle || d.devisAuto?.envoye || ((d.statut === 'demande' || (d.statut === 'devis_envoye' && devisDe(d.id).some(x => x.auto))) && !devisDe(d.id).some(x => !x.auto && !(d.devisAuto && x.statut === 'brouillon')))));
        else if (f === 'en_cours') l = l.filter(d => !['refuse', 'termine'].includes(d.statut) && !d.classee);
        if (q) l = l.filter(d => net([d.ref, d.contact?.nom, d.contact?.societe, d.evenement?.type, d.evenement?.ville, d.message].join(' ')).includes(q));
        l.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        l.slice(0, 25).forEach(d => vu('demande', d.id, d.contact?.nom || d.ref));
        return { nombre: l.length, demandes: l.slice(0, 25).map(d => resumeDemande(d, devisDe, totaux)) };
      }
      case 'devis': {
        const { dv } = await tous(), st = input.statut || 'tous', q = net(input.texte);
        let l = dv.filter(v => st === 'tous' || v.statut === st);
        if (q) l = l.filter(v => net([v.numero, v.clientNom, v.nomProposition].join(' ')).includes(q));
        if (/^\d{4}-\d{2}-\d{2}$/.test(input.du || '')) l = l.filter(v => ici(v.createdAt || 0) >= input.du);
        if (/^\d{4}-\d{2}-\d{2}$/.test(input.au || '')) l = l.filter(v => ici(v.createdAt || 0) <= input.au);
        l.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        l.slice(0, 25).forEach(v => vu('devis', v.id, (v.clientNom || '') + ' ' + (v.numero || '')));
        return { nombre: l.length, totalTtc: euros(l.reduce((t, v) => t + totaux(v).ttcCents, 0)), devis: l.slice(0, 25).map(v => resumeDevis(v, totaux)) };
      }
      case 'factures': {
        const f = await get('/factures');
        let l = f.filter(x => x.type !== 'avoir' && !x.annuleeParAvoir).map(x => ({ x, e: etatFacture(x) }));
        if (input.impayees) l = l.filter(({ e }) => (e.resteCents || 0) > 0);
        l.sort((a, b) => String(b.x.date || b.x.createdAt).localeCompare(String(a.x.date || a.x.createdAt)));
        return { nombre: l.length, resteTotal: euros(l.reduce((t, { e }) => t + (e.resteCents || 0), 0)), factures: l.slice(0, 25).map(({ x, e }) => ({ numero: x.numero, client: x.clientNom || '', clientId: x.clientId || '', date: x.date || ici(x.createdAt || 0), ttc: euros(e.ttcCents ?? totaux(x).ttcCents), reste: euros(e.resteCents), echeance: x.echeance || '' })) };
      }
      case 'statistiques': {
        const s = await get('/statistiques');
        return JSON.stringify(s).slice(0, 12000);
      }
      case 'stock': {
        const S = await get('/stocks');
        const cats = new Map((S.categories || []).map(c => [c.id, c.nom]));
        const M = net(input.texte).split(/[^a-z0-9]+/).filter(m => m.length > 2 && !/^(les|des|est|sont|stock|reste|combien|avons|dans|pour|quel|quelle|quels|quelles|produits?)$/.test(m)).map(m => m.replace(/(s|x)$/, ''));
        const dans = (l, m) => net([l.nom, cats.get(l.categorie), ...(l.autresCats || []).map(c => cats.get(c)), ...(l.fournisseurs || [])].join(' ')).split(/[^a-z0-9]+/).some(x => x.startsWith(m) || (x.length > 2 && m.startsWith(x.replace(/(s|x)$/, ''))));
        const cle = v => net(v).replace(/[^a-z0-9]/g, '');
        let L = S.etat || [];
        if (!input.tout && !input.manquants && !M.length) L = L.filter(l => l.enStock || l.reserve || l.chezClients);
        if (M.length) L = L.filter(l => M.every(m => dans(l, m)));
        if (input.categorie) { const c = cle(input.categorie); L = L.filter(l => [l.categorie, ...(l.autresCats || [])].some(id => cle(id) === c || cle(cats.get(id)).includes(c))); }
        if (input.emplacement) { const e = cle(input.emplacement); L = L.filter(l => Object.keys(l.parEmpl || {}).some(k => cle(k) === e) || cle(l.emplacementHabituel) === e); }
        if (input.fournisseur) { const f = cle(input.fournisseur); L = L.filter(l => (l.fournisseurs || [l.fournisseur]).some(x => cle(x).includes(f))); }
        if (input.gout) L = L.filter(l => l.gout === input.gout);
        if (input.manquants) L = L.filter(l => l.alerte);
        L = L.slice().sort((a, b) => (b.enStock > 0) - (a.enStock > 0) || String(a.nom).localeCompare(String(b.nom), 'fr'));
        return {
          nombre: L.length,
          produits: L.slice(0, 40).map(l => ({ articleId: l.id, nom: l.nom, categorie: cats.get(l.categorie) || l.categorie, enStock: l.enStock, unite: l.unite || '', endroits: Object.fromEntries(Object.entries(l.parEmpl || {}).filter(([, n]) => n > 0)), rangeHabituellement: l.emplacementHabituel || '', reservePourCommandes: l.reserve || 0, chezLesClients: l.chezClients || 0, disponible: l.dispo, alerte: l.alerte === 'manque' ? 'il en manque pour les commandes' : l.alerte === 'bas' ? 'stock bas' : '', pasEncoreCompte: !l.vu, fournisseur: l.fournisseur || '', prixAchatHt: l.prixHt ?? null })),
          info: L.length > 40 ? 'Seuls les 40 premiers sont listés : demande une précision (catégorie, endroit).' : undefined,
          endroitsExistants: (S.emplacements || []).slice(0, 80),
          pourOuvrir: '#/stocks/voir',
          ...(ctx.proprio ? {} : { interdit: 'Ne calcule et ne donne jamais la valeur totale du stock en euros (ni en tout, ni par catégorie) : elle est réservée au propriétaire.' })
        };
      }
      case 'ecouter_appel': {
        const id = str(input.clientId, 80);
        const h = id ? await get('/actions/historique-client/' + encodeURIComponent(id)).catch(() => null) : null;
        actions.propositions.push({ type: 'ecoute', id: 'p' + Math.random().toString(36).slice(2, 9), clientId: h?.client ? id : '', client: h?.client?.nom || '' });
        return { ok: true, info: 'Carte affichée : la personne touche « Oui, écoute » pour commencer. Dis-lui de prévenir le client et de mettre le haut-parleur.' };
      }
      case 'valeur_stock': {
        if (!ctx.proprio) return { erreur: 'La valeur du stock est réservée au propriétaire : dis-le simplement, sans donner de montant.' };
        const V = await get('/stocks/valeur'), m = x => ({ montantHT: eurosC(Math.round(x.ht * 100)), montantTTC: eurosC(Math.round(x.ttc * 100)), produitsEnStock: x.articles, produitsSansPrixAchat: x.sansPrix });
        return {
          stockDeMarchandises: m(V.marchandises), equipementDeLEntreprise: m(V.entreprise), totalAvecEquipement: m(V.total),
          parCategorie: V.categories.map(c => ({ categorie: c.nom, ...m(c) })),
          prixAVerifier: V.aVerifier.slice(0, 5).map(x => ({ produit: x.nom, compte: eurosC(Math.round(x.ht * 100)) + ' HT' })),
          info: 'Le « montant total du stock » = stockDeMarchandises ; l’équipement de l’entreprise est à part. Donne HT, TTC ou les deux selon la question, et le détail par catégorie seulement s’il est demandé. Les produits sans prix d’achat ne sont PAS comptés : s’il y en a, dis en une courte phrase combien, le vrai montant est donc plus élevé. TTC = TVA d’achat (5,5 % nourriture et boissons sans alcool, 20 % le reste).'
        };
      }
      case 'proposer_ranger_stock': {
        const { err, l, lieu } = await trouverStock(get, input);
        if (err) return err;
        const v = lieu(str(input.vers, 60)), d = lieu(str(input.de, 60));
        if (v.choix || d.choix) return { erreur: 'Endroit pas clair : demande lequel.', choix: v.choix || d.choix };
        if (v.aucun) return { erreur: `L’endroit « ${input.vers} » n’existe pas dans la liste du stock. Demande s’il faut le créer, ou propose un endroit proche.`, endroitsExistants: liste.slice(0, 80) };
        if (d.aucun || (d.nom && !((l.parEmpl || {})[d.nom] > 0))) return { erreur: `Il n’y a pas de ${l.nom} à « ${input.de} ».`, endroitsDuProduit: l.parEmpl };
        if (!(l.enStock > 0)) return { erreur: `${l.nom} n’a rien en stock : rien à déplacer. (Pour changer seulement son endroit habituel, il faut passer par la fiche du stock.)` };
        const qte = Math.max(0, Math.round(Number(input.quantite) || 0));
        actions.propositions.push({ type: 'ranger', id: 'p' + Math.random().toString(36).slice(2, 9), articleId: l.id, nom: l.nom, unite: l.unite || '', vers: v.nom, de: d.nom, qte, avant: Object.entries(l.parEmpl || {}).filter(([, n]) => n > 0).map(([e, n]) => `${n} ${l.unite || ''} à ${e}`.replace(/\s+/g, ' ')).join(', ') });
        return { ok: true, info: 'Carte affichée, en attente du oui. Rien n’est encore déplacé.' };
      }
      case 'proposer_sortie_stock': {
        const { err, l, lieu } = await trouverStock(get, input);
        if (err) return err;
        const qte = Math.round((Number(input.quantite) || 0) * 100) / 100;
        if (!(qte > 0)) return { erreur: 'Combien ? Demande la quantité à sortir.', enStock: l.enStock, unite: l.unite };
        /* destination obligatoire : devis / commande, ou à qui / intitulé (Jean-Luc 2026-12-11) */
        const pour = str(input.pour, 120), qd = str(input.devis, 80);
        let dv = null;
        if (qd) {
          const { dv: L } = await tous(), chif = qd.replace(/\D/g, ''), q = net(qd).trim();
          const C = L.filter(v => v.statut !== 'refuse' && ((chif.length >= 2 && String(v.numero || '').replace(/\D/g, '').endsWith(chif)) || (q.length > 2 && net(v.clientNom || '').includes(q))));
          if (C.length > 1) return { erreur: 'Plusieurs devis correspondent : demande lequel.', choix: C.slice(0, 8).map(v => ({ numero: v.numero, client: v.clientNom, statut: v.statut })) };
          if (!C.length) return { erreur: `Aucun devis « ${qd} ». Demande le bon numéro, ou à qui et pour quoi le produit sort.` };
          dv = C[0];
        }
        if (!dv && !pour) return { erreur: 'OBLIGATOIRE : demande à qui le produit est donné (nom de la personne) et pour quoi, ou pour quel devis / quelle commande. Pas de carte sans cette réponse.' };
        const d = lieu(str(input.de, 60));
        if (d.choix) return { erreur: 'Endroit pas clair : demande lequel.', choix: d.choix };
        if (d.aucun || (d.nom && !((l.parEmpl || {})[d.nom] > 0))) return { erreur: `Il n’y a pas de ${l.nom} à « ${input.de} ».`, endroitsDuProduit: l.parEmpl };
        const dispo = d.nom ? (l.parEmpl || {})[d.nom] || 0 : l.enStock || 0;
        if (qte > dispo) return { erreur: `Il n’y a que ${dispo} ${l.unite || ''} de ${l.nom}${d.nom ? ' à ' + d.nom : ''} en stock : dis-le et demande combien sortir.`.replace(/\s+/g, ' ') };
        actions.propositions.push({ type: 'sortie_stock', id: 'p' + Math.random().toString(36).slice(2, 9), articleId: l.id, nom: l.nom, unite: l.unite || '', qte, de: d.nom || '', perte: !!input.perte, motif: str(input.motif, 200), pour: pour || (dv ? dv.clientNom || '' : ''), devisNumero: dv ? dv.numero || '' : '', prevenir: !ctx.proprio, avant: Object.entries(l.parEmpl || {}).filter(([, n]) => n > 0).map(([e, n]) => `${n} ${l.unite || ''} à ${e}`.replace(/\s+/g, ' ')).join(', '), reste: Math.round((l.enStock - qte) * 100) / 100 });
        return { ok: true, info: 'Carte affichée, en attente du oui. Rien n’est encore sorti.' };
      }
      case 'proposer_modif_devis': {
        /* modifier un devis existant (Jean-Luc 2026-12-12) : même IA que « Demander à l'IA de modifier ce devis », carte avant → après, oui obligatoire */
        let id = str(input.devisId, 80);
        const { dv } = await tous();
        if (!id || !dv.some(v => v.id === id)) {
          const qd = str(input.devis, 80) || id;
          if (!qd) return { erreur: 'Quel devis ? Demande le numéro du devis ou le nom du client.' };
          const q = net(qd).trim();
          const C = dv.filter(v => !['refuse', 'annule'].includes(v.statut) && (numeroVa(v.numero, qd) || (q.length > 2 && !/^\d/.test(q) && net(v.clientNom || '').includes(q))));
          if (C.length > 1) return { erreur: 'Plusieurs devis correspondent : demande lequel.', choix: C.slice(0, 8).map(v => ({ devisId: v.id, numero: v.numero, client: v.clientNom, statut: STATUT_DEVIS[v.statut] || v.statut, date: v.evenement?.date || '' })) };
          if (!C.length) return { erreur: `Aucun devis « ${qd} ». Demande le bon numéro.` };
          id = C[0].id;
        }
        const d = await get('/devis/' + encodeURIComponent(id)).catch(() => null);
        if (!d) return { erreur: 'Devis introuvable.' };
        actions.montrer = { lien: '#/devis/' + id, libelle: 'Devis ' + (d.numero || '') };
        vu('devis', id, (d.clientNom || '') + ' ' + (d.numero || ''));
        const fac = await get('/factures').then(l => l.find(f => f.devisId === id && f.type !== 'avoir' && !f.annuleeParAvoir)).catch(() => null);
        if (d.statut === 'accepte' || fac) return { erreur: `Le devis ${d.numero} est ${fac ? 'facturé' : 'signé'} : il est verrouillé, je ne le modifie pas. Pour changer la commande, une personne qui en a le droit ouvre ce devis et touche « ✏ Modifier le devis » : la version signée est gardée et le client valide la modification.`, verrouille: true };
        const consigne = str(input.consigne, 3000), date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : '', heure = /^\d{1,2}:\d{2}$/.test(input.heure || '') ? input.heure.padStart(5, '0') : '', lieu = str(input.lieu, 160);
        const libresM = lignesLibres(input.lignesLibres);
        const plM = await lignesPlateaux(input.plateaux);
        if (plM.inconnus.length) return { erreur: `Plateau(x) introuvable(s) dans Gestion des plateaux : ${plM.inconnus.join(', ')}. Cherche-les avec plateaux_gestion.` };
        const fraisM = fraisDemandes(input, libresM);
        if (fraisM && !fraisM.offerte && !ctx.droits.fraisLivraison) return { erreur: FRAIS_NON };
        libresM.push(...plM.lignes);
        const avecAchat = !!input.prixAchat || /prix d.?achat|achat ht/i.test(consigne);
        const adaptM = (Array.isArray(input.adaptations) ? input.adaptations : []).slice(0, 20);
        if (consigne.length < 3 && !date && !heure && !lieu && !libresM.length && !fraisM && !avecAchat && !adaptM.length) return { erreur: 'Que faut-il changer dans ce devis ? Demande-le en une question.' };
        const ev = d.evenement || {};
        let r = { lignes: d.lignes || [], remiseCents: d.remiseCents || 0, invites: ev.invites ?? null, changements: [], explication: '' };
        const seulAchat = avecAchat && /^\s*(?:compl[eè]te[rz]?|mets?|mettre|ajoute[rz]?|remplis|remplir|reprends?|reprendre)?\s*(?:les |le )?(?:prix d.?achat|achats?)(?: ht)?(?: manquants?)?(?: de ce devis| du devis)?\s*\.?\s*$/i.test(consigne);
        if (consigne.length >= 3 && !seulAchat) {
          r = await get('/ia/modifier-devis', { consigne, lignes: d.lignes || [], remiseCents: d.remiseCents || 0, evenement: { type: ev.type || '', date: ev.date || '', invites: ev.invites ?? null, lieu: ev.lieu || '', ville: ev.ville || '' } });
        }
        /* garde-fou (Jean-Luc 2026-12-12) : un produit ajouté qui n'a pas été demandé (produits) est retiré et signalé */
        const ex = await produitsExacts(input.produits || [], +(ev.invites || 0));
        if (ex.inconnus.length) return { erreur: `Produit(s) introuvable(s) au catalogue : ${ex.inconnus.join(', ')}. Cherche-les avec l’outil produit ; si tu ne trouves pas, dis-le et demande au commercial.` };
        const permis = new Set(ex.ok.map(a => a.slug)), deja = new Set((d.lignes || []).map(l => l.produit).filter(Boolean)), refuses = [];
        r.lignes = (r.lignes || []).filter(l => { if (!l.produit || deja.has(l.produit) || permis.has(l.produit)) return true; refuses.push(l.designation); return false; });
        r.changements = (r.changements || []).filter(x => !(x.type === 'ajoute' && refuses.some(t => String(x.texte || '').startsWith(String(t).split('\n')[0].slice(0, 30)))));
        /* pizzaïolo toujours compté avec les pizzas (Jean-Luc, 2026-12-27) */
        if (r.lignes.some(l => l.produit === PIZZ.PIZZAS) && ((r.changements || []).length || libresM.length || adaptM.length)) {
          const L = PIZZ.devis(r.lignes, (await compos()).fiche(PIZZ.PERS), require('../public/js/devis-sections.js'));
          if (L !== r.lignes) { r.lignes = L; r.changements = [...(r.changements || []).filter(x => !/^Pizza[iï]olo · .*toujours compté/.test(x.texte)), { type: 'ajoute', texte: `Pizzaïolo · ${L.find(l => l.produit === PIZZ.PERS).detail} (toujours compté avec les pizzas)` }]; }
        }
        if (libresM.length) { r.lignes = [...(r.lignes || []), ...libresM]; r.changements = [...(r.changements || []), ...libresM.map(l => ({ type: 'ajoute', texte: texteLibre(l) }))]; }
        if (r.refusLivraison) return { erreur: r.refusLivraison + ' Dis-le simplement à la personne ; pour le reste de sa demande, rappelle l’outil sans parler de la livraison.' };
        if (fraisM && !ctx.droits.fraisLivraison) { /* commercial : offrir seulement, si la marge le permet (Jean-Luc, 2026-12-30) */
          const i = r.lignes.findIndex(LIVR.estFrais); if (i < 0) return { erreur: 'Ce devis n’a pas de ligne de livraison : il faut d’abord l’ajouter avec « Calculer selon la distance » sur le devis.' };
          if (!LIVR.estOfferte(r.lignes[i])) {
            const L = r.lignes.slice(), avantL = L[i]; L[i] = LIVR.offrirLigne(avantL);
            const p = require('./devis').peutOffrirLivraison({ ...d, lignes: L, remiseCents: r.remiseCents }); if (!p.ok) return { erreur: `Livraison offerte impossible : ${p.raison}. Il faut demander à Jean-Luc ou à Stéphanie.` };
            r.lignes = L; r.changements = [...(r.changements || []).filter(x => !/^Frais de livraison : /.test(x.texte)), { type: 'modifie', texte: `Frais de livraison : ${texteFrais(avantL)} → offerts` }];
          }
        } else if (fraisM) {
          const T = await tarifsLiv(), avantL = (d.lignes || []).find(LIVR.estFrais);
          r.lignes = LIVR.poserFrais(T, r.lignes, { ...fraisM, ville: ev.ville }, (L, l) => SECTIONS.inserer(L, l, 'livraison'));
          const n = r.lignes.find(LIVR.estFrais);
          r.changements = [...(r.changements || []).filter(x => !/^Frais de livraison : /.test(x.texte)), avantL ? { type: 'modifie', texte: `Frais de livraison : ${texteFrais(avantL)} → ${texteFrais(n)}` } : { type: 'ajoute', texte: `Frais de livraison : ${texteFrais(n)}` }];
        }
        /* menus adaptés à une allergie ou un régime (2026-12-23) : posés sur la ligne du menu, le prix du menu ne bouge pas, un supplément dit = une ligne à part */
        const adaptes = [];
        for (const a of adaptM) {
          const K = await compos(), p = K.fiche(str(a?.produitId, 160)), i = p ? r.lignes.findIndex(l => l.produit === (p.slug || p.id)) : -1;
          if (i < 0) return { erreur: `${p ? '« ' + RG.propreNom(p.titre) + ' »' : 'Ce menu'} n’est pas sur ce devis. Regarde le devis avec l’outil composition (devisId).` };
          const x = await preparerAdaptation(p, a, r.lignes[i].qte, r.lignes[i]); if (x.erreur) return x;
          const nomP = RG.propreNom(p.titre);
          r.lignes = r.lignes.map((l, k) => k === i ? { ...l, adaptations: x.adaptations } : l);
          r.lignes.splice(i + 1, 0, ...x.supplements);
          r.changements = [...(r.changements || []), { type: 'modifie', texte: `${nomP} · ${RG.phrase(x.adaptation)}` }, ...x.supplements.map(l => ({ type: 'ajoute', texte: `${l.designation} · ${l.qte} × ${eurosC(l.puCents)}` })), ...alertesAdaptation(nomP, x)];
          adaptes.push({ menu: nomP, neConviennentPas: x.incompatibles.slice(0, 15), aConfirmerAvecLaCuisine: x.aVerifier.slice(0, 15), prix: x.supplements.length ? 'supplément ajouté' : 'prix du menu inchangé' });
        }
        /* prix d'achat manquants repris des fiches et des plateaux (Jean-Luc 2026-12-18 : « ce n'est pas elle qui gère cette partie,
           c'est l'outil ») : toujours fait sur les lignes sans prix d'achat ; montré sur la carte seulement si on l'a demandé */
        let achats = { remplies: [], manquantes: [] };
        try { achats = await get('/actions/achat-lignes', { lignes: r.lignes || [] }); if (Array.isArray(achats.lignes)) r.lignes = achats.lignes; } catch { /* sans l'outil, les lignes restent telles quelles (l'enregistrement les complète aussi) */ }
        if (avecAchat && achats.remplies?.length) r.changements = [...(r.changements || []), ...achats.remplies.map(x => ({ type: 'modifie', texte: `Prix d’achat HT 🔒 ${x.designation} : ${eurosC(x.achatHtCents)} (repris de la fiche)` }))];
        const ch = (r.changements || []).map(x => ({ type: x.type, texte: str(x.texte, 300) }));
        const dateFr = x => x ? x.split('-').reverse().join('/') : '—';
        const evApres = {};
        if (date && date !== ev.date) { evApres.date = date; ch.push({ type: 'modifie', texte: `Date : ${dateFr(ev.date)} → ${dateFr(date)}` }); }
        if (heure && heure !== ev.heure) { evApres.heure = heure; ch.push({ type: 'modifie', texte: `Heure : ${ev.heure || '—'} → ${heure.replace(':', ' h ')}` }); }
        if (lieu && lieu !== ev.lieu) { evApres.lieu = lieu; ch.push({ type: 'modifie', texte: `Lieu : ${ev.lieu || '—'} → ${lieu}` }); }
        if (r.invites != null && +r.invites !== +(ev.invites || 0)) evApres.invites = +r.invites;
        if (refuses.length && !ch.length) return { erreur: `Je n’ai rien ajouté : ${refuses.join(', ')} n’a pas été demandé exactement. Cherche le produit demandé avec l’outil produit et passe son produitId dans produits ; s’il n’est pas au catalogue, mets-le dans lignesLibres ; en cas de doute, demande au commercial.` };
        if (!ch.length && avecAchat) return { erreur: achats.manquantes?.length ? `Aucun prix d’achat à reprendre : ces lignes n’ont pas de fiche ni de plateau avec un prix d’achat : ${achats.manquantes.join(', ')}. Dis-le simplement ; il faut mettre le prix d’achat sur la fiche du produit ou du plateau (ou dans la case Achat HT du devis).` : 'Toutes les lignes de ce devis ont déjà leur prix d’achat.' };
        if (!ch.length) return { erreur: 'Rien ne change dans ce devis avec cette demande.' + (r.explication ? ' ' + r.explication : '') + ' Demande une précision.' };
        const avant = totaux(d).ttcCents, apres = totaux({ ...d, lignes: r.lignes, remiseCents: r.remiseCents, remisePct: r.remiseCents === (d.remiseCents || 0) ? d.remisePct : null }).ttcCents;
        actions.propositions.push({ type: 'devis_modif', id: 'p' + Math.random().toString(36).slice(2, 9), devisId: id, numero: d.numero || '', client: d.clientNom || '', statut: d.statut, changements: ch, explication: str(r.explication, 400), avantCents: avant, apresCents: apres, lignes: r.lignes, remiseCents: r.remiseCents, evenement: evApres });
        actions.dossier = { type: 'devis_modif', titre: 'Modification du devis', client: (d.clientNom || '') , numero: d.numero || '', devisId: id, prochaine: '', items: [
          ...ch.map((x, i) => ({ cle: 'c' + i, label: { ajoute: '＋ Ajouté', retire: '− Retiré', modifie: '✎ Modifié' }[x.type] || 'Changement', v: x.texte, modif: true })),
          { cle: 'total', label: 'Total TTC', avant: eurosC(avant), v: eurosC(apres), modif: true },
        ] };
        return { ok: true, ...(refuses.length ? { nonAjoutes: refuses, attention: 'Ces produits n’ont pas été ajoutés car ils n’étaient pas demandés exactement : dis-le au commercial.' } : {}), changements: ch.map(x => x.texte), ...(adaptes.length ? { menusAdaptes: adaptes, securite: INFO_SECURITE } : {}), totalAvant: eurosC(avant), totalApres: eurosC(apres), envoye: d.statut === 'envoye', ...(avecAchat && achats.manquantes?.length ? { prixAchatIntrouvables: achats.manquantes, attentionAchat: 'Ces lignes n’ont pas de fiche ni de plateau avec un prix d’achat : dis-le en une phrase.' } : {}), info: textePlateaux(plM).trim() + ' ' + 'Carte affichée avec les changements ; le devis est ouvert à gauche. Rien n’est enregistré avant le oui, et le devis n’est PAS renvoyé au client (le commercial le renverra s’il veut). Résume les changements et le nouveau total en une ou deux phrases, puis demande « Je modifie le devis ? ».' };
      }
      case 'proposer_effacer_devis': {
        /* effacer un devis raté (Jean-Luc 2026-12-12) : droit effacerDevis, jamais signé ni facturé, oui obligatoire (même règle que 🗑 de la liste Devis) */
        if (!ctx.droits?.effacerDevis) return { erreur: 'Cette personne n’a pas le droit d’effacer des devis (case « effacer des devis » dans Équipe & activité). Dis-le simplement.' };
        let id = str(input.devisId, 80);
        const { dv } = await tous();
        if (!id || !dv.some(v => v.id === id)) {
          const qd = str(input.devis, 80) || id;
          if (!qd) return { erreur: 'Quel devis effacer ? Demande le numéro.' };
          const q = net(qd).trim();
          const C = dv.filter(v => numeroVa(v.numero, qd) || (q.length > 2 && !/^\d/.test(q) && net(v.clientNom || '').includes(q)));
          if (C.length > 1) return { erreur: 'Plusieurs devis correspondent : demande lequel effacer.', choix: C.slice(0, 8).map(v => ({ devisId: v.id, numero: v.numero, client: v.clientNom, statut: STATUT_DEVIS[v.statut] || v.statut })) };
          if (!C.length) return { erreur: `Aucun devis « ${qd} ».` };
          id = C[0].id;
        }
        const d = await get('/devis/' + encodeURIComponent(id)).catch(() => null);
        if (!d) return { erreur: 'Devis introuvable.' };
        actions.montrer = { lien: '#/devis/' + id, libelle: 'Devis ' + (d.numero || '') };
        const fac = await get('/factures').then(l => l.some(f => f.devisId === id)).catch(() => false);
        if (d.statut === 'accepte' || fac) return { erreur: `Le devis ${d.numero} est ${fac ? 'facturé' : 'signé'} : il ne peut pas être effacé (il reste dans l’historique du client).`, verrouille: true };
        actions.propositions.push({ type: 'devis_effacer', id: 'p' + Math.random().toString(36).slice(2, 9), devisId: id, numero: d.numero || '', client: d.clientNom || '', statut: STATUT_DEVIS[d.statut] || d.statut || '', montant: eurosC(totaux(d).ttcCents), raison: str(input.raison, 200) });
        return { ok: true, info: `Carte affichée : « Effacer le devis ${d.numero} de ${d.clientNom || 'ce client'} ». Rien n’est effacé avant le oui. Demande « Je l’efface ? ».${d.statut === 'envoye' ? ' Attention, ce devis a déjà été envoyé au client : dis-le.' : ''}` };
      }
      case 'liste_produits': {
        /* listes par critère (Jean-Luc 2026-12-12 : « affiche-moi la liste des produits qui n'ont pas de prix », masqués compris) */
        const crit = ['sans_prix', 'sans_photo', 'masques', 'sans_prix_achat', 'tous'].includes(input.critere) ? input.critere : 'tous';
        let site = ['visible', 'masque'].includes(input.site) ? input.site : '';
        if (crit === 'masques') site = 'masque';
        const [L0, rubs] = await Promise.all([get('/produits'), get('/rubriques').catch(() => [])]);
        const nomR = sl => (rubs.find(x => x.slug === sl) || {}).nom || sl || 'Sans rubrique';
        const nomS = p => (((rubs.find(x => x.slug === p.rubrique) || {}).sous || []).find(x => x.slug === p.sous) || {}).nom || '';
        const qr = net(str(input.rubrique, 80)).trim(), qt = net(str(input.texte, 80)).trim().split(/\s+/).filter(m => m.length > 1).map(m => m.replace(/s$/, ''));
        const rubTrouvee = qr ? rubs.find(r => net(r.nom).includes(qr) || net(r.slug).includes(qr) || (r.sous || []).some(so => net(so.nom).includes(qr))) : null;
        const L = L0.filter(p => p && !p.fusionneDans)
          .filter(p => crit === 'sans_prix' ? p.prixCents == null : crit === 'sans_photo' ? !(p.photos || []).length : crit === 'sans_prix_achat' ? p.prixCents != null && p.coutCents == null : true)
          .filter(p => !site || (site === 'masque') === (p.statut === 'masque'))
          .filter(p => !qr || net(nomR(p.rubrique) + ' ' + nomS(p) + ' ' + p.rubrique + ' ' + (p.sous || '')).includes(qr))
          .filter(p => qt.every(m => net(String(p.titre || '')).includes(m)));
        const parRub = {}; L.forEach(p => { const k = nomR(p.rubrique); parRub[k] = (parRub[k] || 0) + 1; });
        if (crit === 'sans_prix') actions.montrer = { lien: '#/catalogue?sansprix=1' + (site ? '&site=' + site : '') + (rubTrouvee && L.every(p => p.rubrique === rubTrouvee.slug) ? '&r=' + rubTrouvee.slug : ''), libelle: 'Prix de vente manquants' };
        else if (crit === 'masques' && !qr && !qt.length) actions.montrer = { lien: '#/catalogue?masques=1', libelle: 'Fiches masquées' };
        else if (crit === 'sans_prix_achat' && site !== 'masque') actions.montrer = { lien: '#/catalogue?sansmarge=1', libelle: 'Produits sans marge' };
        else if (rubTrouvee) actions.montrer = { lien: '#/catalogue?r=' + rubTrouvee.slug, libelle: rubTrouvee.nom };
        return {
          nombre: L.length, surLeSite: L.filter(p => p.statut !== 'masque').length, masques: L.filter(p => p.statut === 'masque').length, parRubrique: parRub,
          produits: L.slice(0, 40).map(p => ({ produitId: p.id || p.slug, nom: String(p.titre || '').replace(/\*\*/g, ''), rubrique: nomR(p.rubrique) + (nomS(p) ? ' › ' + nomS(p) : ''), prixTTC: p.prixCents != null ? eurosC(p.prixCents) : (p.prixAffiche || 'sur devis'), unite: p.unite || '', statut: p.statut === 'masque' ? 'masqué' : 'sur le site' })),
          ...(L.length > 40 ? { suite: (L.length - 40) + ' autres non détaillés ici' } : {}),
          info: crit === 'sans_prix' ? 'Sur ordinateur, la grille des prix manquants est ouverte à gauche (filtres Sur le site / Masqués / rubrique) : la personne tape sur chaque ligne le prix d’achat HT et le prix de vente TTC et appuie sur Entrée, c’est enregistré aussitôt. Donne le nombre et la répartition en une ou deux phrases, ne lis pas toute la liste. Si elle te dicte des prix, utilise proposer_modif_produit pour chacun.' : 'Donne le nombre et la répartition en une ou deux phrases ; ne lis pas toute la liste.',
        };
      }
      case 'produit': {
        const q = net(str(input.texte, 120)).replace(/\s+/g, ' ').trim();
        if (!q) return { erreur: 'Quel produit ?' };
        const L = (await get('/produits')).filter(p => p && !p.fusionneDans);
        const mots = q.split(' ').filter(m => m.length > 1).map(m => m.replace(/s$/, ''));
        const score = p => { const t = net([p.titre, p.rubrique, p.sous, p.extrait].join(' ')); const ti = net(p.titre || ''); return mots.filter(m => t.includes(m)).length * 2 + mots.filter(m => ti.includes(m)).length + (ti.startsWith(mots[0] || '§') ? 2 : 0) + (p.statut === 'masque' ? -0.5 : 0); }; /* « le champagne » = Champagne André Diligent avant « Flûtes à champagne » */
        const r = L.map(p => ({ p, sc: score(p) })).filter(x => x.sc >= mots.length * 2).sort((a, b) => b.sc - a.sc || String(a.p.titre).length - String(b.p.titre).length).slice(0, 8);
        if (!r.length) return { trouve: 'aucun', erreur: `Je ne trouve pas « ${input.texte} » dans le catalogue. Dis-le simplement (« je ne trouve pas … ») et demande au commercial de préciser le nom. Ne propose PAS un autre produit à la place.` };
        const exact = r.length === 1 || net(String(r[0].p.titre || '').replace(/\*\*/g, '')).trim() === q || r[0].sc >= r[1].sc + 2;
        r.forEach(x => vu('produit', x.p.id, x.p.titre));
        actions.montrer = actions.montrer || { lien: '#/catalogue/' + r[0].p.id, libelle: r[0].p.titre, ...(input.voir === 'photos' || /photo/i.test(str(input.texte, 120)) ? { cible: 'photos' } : {}) };
        return { nombre: r.length, produits: r.map(({ p }) => ({ produitId: p.id, nom: String(p.titre || '').replace(/\*\*/g, ''), rubrique: p.rubrique, prixTTC: p.prixCents != null ? eurosC(p.prixCents) : 'sur devis', unite: p.unite || '', minimum: p.min || 1, statut: p.statut === 'masque' ? 'masqué sur le site' : 'visible', photos: (p.photos || []).length, accroche: str(p.extrait, 200) })), trouve: exact ? 'exact' : 'plusieurs', info: (exact ? `Produit trouvé : « ${String(r[0].p.titre || '').replace(/\*\*/g, '')} » (produitId ${r[0].p.id}). Nomme-le exactement.` : 'PLUSIEURS produits possibles : dis « j’ai du mal à trouver lequel » et demande au commercial lequel il veut parmi les 2 à 4 premiers (nomme-les). Ne choisis pas toi-même.') + ' Sur ordinateur, la fiche du premier s’affiche à gauche avec ses photos.' };
      }
      case 'composition': {
        const K = await compos(), b = RG.besoins(input), sans = RG.vide(b);
        const alT = e => e.allergenes?.length ? e.allergenes.join(', ') + (e.source === 'auto' ? ' (cochés d’office, à vérifier)' : '') : e.source === 'fiche' ? 'aucun des 14' : 'non renseignés';
        const detail = (p, l = null) => {
          const { L, tout } = jugerFiche(K, p, b), els = L.map(x => x.e), ad = RG.adaptationsDe(l);
          const enleve = nom => !!RG.retraitDe(l, nom);
          vu('produit', p.id, p.titre);
          return {
            produitId: p.id, nom: RG.propreNom(p.titre), prixTTC: p.prixCents != null ? eurosC(p.prixCents) + (p.unite ? ' / ' + p.unite : '') : 'sur devis', allergenesFiche: alT(RG.infoFiche(p)), ...(p.regime ? { regime: RG.REGIMES[p.regime] || p.regime } : {}), ...(p.halal ? { halal: true } : {}),
            ...(ad.length ? { dejaAdapte: ad.map(RG.phrase) } : {}),
            ...(els.length ? {} : { etat: sans ? undefined : tout.etat, raisons: tout.raisons, remarque: 'Pas de détail : plat seul, ou composition non écrite sur la fiche.', ...(tout.etat === 'non' ? { remplacants: remplacants(K, p, { nom: p.titre, groupe: p.rangement || '', fiche: p.slug, choix: false }, b, [{ nom: p.titre }]) } : {}) }),
            ...(els.length && sans ? { elements: els.slice(0, 80).map(e => ({ nom: e.nom, groupe: e.groupe, allergenes: alT(e), ...(e.composition ? { recette: str(e.composition, 350) } : {}) })) } : {}),
            ...(els.length && !sans ? {
              neConviennentPas: L.filter(x => x.j.etat === 'non' && !enleve(x.e.nom)).slice(0, 40).map((x, i) => ({ nom: x.e.nom, groupe: x.e.groupe, pourquoi: x.j.raisons.join(', '), ...(i < 15 ? { remplacants: remplacants(K, p, x.e, b, els) } : {}) })),
              aVerifier: L.filter(x => x.j.etat === 'a_verifier' && !enleve(x.e.nom)).slice(0, 40).map(x => x.e.nom + ' (' + x.j.raisons.join(', ') + ')'),
              conviennent: L.filter(x => x.j.etat === 'ok').map(x => x.e.nom).slice(0, 40),
            } : {}),
          };
        };
        const fin = { besoins: sans ? 'aucun besoin précisé' : RG.texteBesoins(b), securite: INFO_SECURITE };
        if (input.recherche && !input.produitId && !input.devis && !input.devisId) {
          if (sans) return { erreur: 'Quels allergènes, régimes ou aliments faut-il éviter ? Demande-le en une question.' };
          const rubs = await get('/rubriques').catch(() => []), nomR = sl => rubs.find(r => r.slug === sl)?.nom || sl || '';
          const mots = net(str(input.recherche, 120)).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^(les|des|une|sans|pour|avec|qui|produits?)$/.test(w)).map(w => w.replace(/(s|x)$/, ''));
          const C = K.produits.filter(p => p.statut !== 'masque' && !/^(personnel|musique-animations|lieux|indispensables|mobilier-a-la-location)$/.test(p.rubrique || ''))
            .filter(p => { const t = net([p.titre, nomR(p.rubrique), p.sous, p.rangement].join(' ')); return mots.every(w => t.includes(w)); })
            .map(p => { const { L, tout } = jugerFiche(K, p, b), n = L.filter(x => x.j.etat === 'non').length, v = L.filter(x => x.j.etat === 'a_verifier').length; return { p, n, v, total: L.length, etat: tout.etat === 'non' || n ? 'non' : tout.etat === 'ok' && !v ? 'ok' : 'a_verifier' }; });
          const f = x => ({ produitId: x.p.id, nom: RG.propreNom(x.p.titre), prixTTC: x.p.prixCents != null ? eurosC(x.p.prixCents) : 'sur devis', ...(x.total ? { aRetirer: x.n, aVerifier: x.v, elements: x.total } : {}) });
          return { ...fin, nombre: C.length, conviennent: C.filter(x => x.etat === 'ok').slice(0, 25).map(f), aVerifier: C.filter(x => x.etat === 'a_verifier').slice(0, 20).map(f), menusAAdapter: C.filter(x => x.etat === 'non' && x.total > x.n && x.total > 1).sort((x, y) => x.n / x.total - y.n / y.total).slice(0, 10).map(f), neConviennentPas: C.filter(x => x.etat === 'non').length,
            info: 'Cite 3 ou 4 produits au plus, d’abord ceux qui conviennent. Les menus à adapter peuvent convenir en retirant des éléments : rappelle composition avec leur produitId.' };
        }
        if (input.devisId || input.devis) {
          const { dv } = await tous(), qd = str(input.devis, 80), q = net(qd).trim();
          const C = input.devisId ? dv.filter(v => v.id === str(input.devisId, 80)) : dv.filter(v => !['refuse', 'annule'].includes(v.statut) && (numeroVa(v.numero, qd) || (q.length > 2 && !/^\d/.test(q) && net(v.clientNom || '').includes(q))));
          if (C.length > 1) return { erreur: 'Plusieurs devis correspondent : demande lequel.', choix: C.slice(0, 8).map(v => ({ devisId: v.id, numero: v.numero, client: v.clientNom, date: v.evenement?.date || '' })) };
          if (!C.length) return { erreur: 'Aucun devis trouvé. Demande le bon numéro.' };
          const d = await get('/devis/' + encodeURIComponent(C[0].id)).catch(() => null); if (!d) return { erreur: 'Devis introuvable.' };
          vu('devis', C[0].id, (d.clientNom || '') + ' ' + (d.numero || ''));
          actions.montrer = { lien: '#/devis/' + C[0].id, libelle: 'Devis ' + (d.numero || '') };
          const lignes = [], libres = [];
          for (const l of d.lignes || []) { if (l.type === 'titre') continue; const p = l.produit && K.fiche(l.produit); if (p) { if (!/^(personnel|musique-animations|lieux|indispensables|mobilier-a-la-location)$/.test(p.rubrique || '')) lignes.push({ qte: l.qte, ...detail(p, l) }); } else if (!/livraison|personnel|privatisation/i.test(l.designation || '')) libres.push(str(l.designation, 120)); }
          return { ...fin, devisId: C[0].id, numero: d.numero, client: d.clientNom, invites: d.evenement?.invites || null, produits: lignes.slice(0, 12), ...(lignes.length > 12 ? { nonLus: lignes.slice(12).map(x => x.nom) } : {}), ...(libres.length ? { lignesLibresSansInformation: libres } : {}), info: 'Dis d’abord ce qui ne convient pas (nom, pourquoi), propose UN remplaçant pour chacun avec son prix, puis ce qu’il faut vérifier. Après l’accord de la personne : proposer_modif_devis avec adaptations.' };
        }
        const p = K.fiche(str(input.produitId, 160));
        if (!p) return { erreur: 'Quel produit ? Cherche-le d’abord avec l’outil produit (produitId), ou donne un devis ou une recherche.' };
        actions.montrer = actions.montrer || { lien: '#/catalogue/' + p.id, libelle: RG.propreNom(p.titre) };
        return { ...fin, ...detail(p), info: sans ? 'Résume la composition en deux ou trois phrases, ne lis pas tout.' : 'Dis ce qui ne convient pas et pourquoi, propose UN remplaçant pour chacun avec son prix, puis ce qu’il faut vérifier. Pour l’appliquer : adaptations, dans proposer_devis ou proposer_modif_devis.' };
      }
      case 'proposer_modif_produit': {
        const id = str(input.produitId, 120);
        const p = await get('/produits/' + encodeURIComponent(id)).catch(() => null);
        if (!p) return { erreur: 'Produit introuvable : cherche-le d’abord avec l’outil produit.' };
        const ch = [];
        const fmt = c => c == null ? 'sur devis' : (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
        if (str(input.titre, 160) && str(input.titre, 160) !== p.titre) ch.push({ cle: 'titre', label: 'Nom', avant: p.titre || '', apres: str(input.titre, 160), champ: 'titre', brut: str(input.titre, 160) });
        if (input.prixTTC != null && +input.prixTTC > 0 && Math.round(+input.prixTTC * 100) !== p.prixCents) ch.push({ cle: 'prix', label: 'Prix de vente TTC', avant: fmt(p.prixCents), apres: fmt(Math.round(+input.prixTTC * 100)), champ: 'prix', brut: (Math.round(+input.prixTTC * 100) / 100).toFixed(2).replace('.', ','), cents: Math.round(+input.prixTTC * 100) });
        if (input.min != null && +input.min >= 1 && Math.round(+input.min) !== (+p.min || 1)) ch.push({ cle: 'min', label: 'Minimum', avant: String(p.min || 1), apres: String(Math.round(+input.min)), champ: 'min', brut: String(Math.round(+input.min)) });
        if (str(input.extrait, 400) && str(input.extrait, 400) !== p.extrait) ch.push({ cle: 'extrait', label: 'Accroche', avant: p.extrait || '', apres: str(input.extrait, 400), champ: 'extrait', brut: str(input.extrait, 400) });
        if (['visible', 'masque'].includes(input.statut) && input.statut !== (p.statut === 'masque' ? 'masque' : 'visible')) ch.push({ cle: 'statut', label: 'Sur le site', avant: p.statut === 'masque' ? 'masqué' : 'visible', apres: input.statut === 'masque' ? 'masqué' : 'visible', champ: 'statut', brut: input.statut });
        if (!ch.length) return { erreur: 'Rien ne change : la fiche a déjà ces valeurs.' };
        const nom = String(p.titre || '').replace(/\*\*/g, '');
        actions.propositions.push({ type: 'produit', id: 'p' + Math.random().toString(36).slice(2, 9), produitId: id, nom, changements: ch });
        actions.montrer = { lien: '#/catalogue/' + id, libelle: nom };
        actions.dossier = { type: 'produit', titre: 'Modification de la fiche', client: nom, produitId: id, prochaine: '', items: ch.map(c => ({ cle: c.cle, label: c.label, v: c.apres, avant: c.avant, champ: c.champ, brut: c.brut, modif: true })) };
        vu('produit', id, nom);
        return { ok: true, info: 'Carte affichée ; sur ordinateur la fiche est ouverte à gauche avec les changements en couleur. Rien n’est enregistré avant le oui.' };
      }
      case 'proposer_nouveau_produit': {
        /* nouveaux produits du catalogue (Jean-Luc 2026-12-25) : server/barbara-produits.js prépare, la carte enregistre après le oui */
        if (!ctx.droits?.produits) return { erreur: 'Cette personne n’a pas le droit « Gérer les produits » : elle ne peut pas ajouter de produit au catalogue. Dis-le simplement.' };
        const [rubriques, tous] = await Promise.all([get('/rubriques'), get('/produits')]);
        const r = NP.preparer({ input, rubriques, produits: tous, images: ctx.images || [], trouvees: (nom, refs) => photos ? photos.choisies(ctx.uid, nom, refs) : [], droitPrix: !!ctx.droits.prix });
        if (r.erreur) return r;
        const un = r.lignes.length === 1 && !r.deja.length ? r.lignes[0] : null, rubs = [...new Set(r.lignes.map(l => l.fiche.rubrique).filter(Boolean))];
        const dejaLa = r.deja.length ? { dejaAuCatalogue: r.deja, infoDeja: 'Ces noms existent DÉJÀ au catalogue : dis-le, et demande si on modifie la fiche existante ou si on en crée quand même une autre (memeNomAccepte). ' } : {};
        if (!r.lignes.length) { if (r.deja[0].produitId) actions.montrer = { lien: '#/catalogue/' + r.deja[0].produitId, libelle: r.deja[0].ficheExistante }; return { erreur: 'Rien à créer : déjà au catalogue.', ...dejaLa }; }
        actions.montrer = { lien: '#/catalogue' + (rubs.length === 1 ? '?r=' + rubs[0] : ''), libelle: 'Catalogue' };
        if (un) {
          const f = un.fiche, il = new Set(un.manque.map(x => x[0]));
          actions.dossier = dossier({ type: 'produit_neuf', titre: 'Nouveau produit en préparation', client: f.titre }, [
            ['nom', 'Nom du produit', f.titre, il.has('nom')], ['rubrique', 'Rubrique', un.rubriqueNom, il.has('rubrique')], ['prix', 'Prix de vente TTC', eurosC(f.prixCents), il.has('prix')],
            ['unite', 'Vendu par', f.unite, il.has('unite')], ['min', 'Minimum', f.unite ? String(f.min) : '', false], ['achat', 'Prix d’achat HT', eurosC(un.achatHtCents), false],
            ['photo', 'Photo', un.photos.length ? un.photos.length + ' photo' + (un.photos.length > 1 ? 's' : '') : '', false], ['texte', 'Présentation', f.extrait, false],
          ]);
        }
        if (r.manque.length) return {
          erreur: 'Pas encore de carte : il manque des renseignements.', aDemander: r.manque, ...dejaLa, ...(r.manque.some(x => x.manque.includes('Rubrique')) ? { rubriquesDuCatalogue: r.rubriques } : {}),
          info: (un ? uneParUne(actions.dossier) : 'Dis en une phrase ce qui manque et pour quels produits, puis rappelle l’outil avec TOUS les produits complétés.') + ' Si la rubrique ou l’unité est évidente d’après le nom, choisis-la toi-même et rappelle l’outil. Ne propose jamais un prix de toi-même.',
        };
        /* carte refaite dans la même réponse (photos ajoutées…) : elle remplace la précédente */
        const noms = new Set(r.lignes.map(l => l.fiche.titre));
        actions.propositions = actions.propositions.filter(p => p.type !== 'produits_neufs' || !p.produits.every(l => noms.has(l.fiche.titre)));
        const aChercher = photos && r.lignes.length <= 3 ? r.lignes.filter(l => !l.photos.length && !photos.dejaCherche(ctx.uid, l.fiche.titre)).map(l => l.fiche.titre) : [];
        actions.propositions.push({ type: 'produits_neufs', id: 'p' + Math.random().toString(36).slice(2, 9), droitPrix: !!ctx.droits.prix, produits: r.lignes.map(({ manque, ...l }) => l) });
        const sans = k => r.lignes.filter(l => l.aCompleter.includes(k)).map(l => l.fiche.titre);
        return { ok: true, nombre: r.lignes.length, masques: r.lignes.filter(l => l.fiche.statut === 'masque').length, ...dejaLa, ...(r.notes.length ? { aDire: r.notes } : {}), sansPhoto: sans('photo'), ...(ctx.droits.prix ? { sansPrixAchat: sans('prix d’achat') } : {}),
          ...(aChercher.length ? { photosAChercher: aChercher } : {}),
          info: aChercher.length ? 'Carte prête, mais SANS photo. Appelle maintenant chercher_photos pour ces produits, puis rappelle cet outil avec les mêmes informations et photosTrouvees : la nouvelle carte remplacera celle-ci.' : 'Carte affichée. Rien n’est créé avant le oui. Dis en une ou deux phrases ce que tu as préparé (nom, prix, rubrique), que le produit n’est PAS ENCORE créé et le sera quand la personne dira oui ou appuiera sur le bouton vert, que la fiche sera masquée du site tant qu’elle n’est pas complète, combien de photos tu as trouvées et ce qu’elles montrent si ce n’est pas exactement le plat, et ce qui manque (photo : elle peut être envoyée avec 📎 maintenant ; prix d’achat). Puis demande « Je l’ajoute au catalogue ? ».' };
      }
      case 'chercher_photos': {
        if (!ctx.droits?.produits) return { erreur: 'Cette personne n’a pas le droit « Gérer les produits ». Dis-le simplement.' };
        return photos ? photos.chercher(ctx.uid, input) : { erreur: 'Recherche de photos indisponible.' };
      }
      case 'proposer_photos_produit': {
        if (!ctx.droits?.produits) return { erreur: 'Cette personne n’a pas le droit « Gérer les produits ». Dis-le simplement.' };
        const id = str(input.produitId, 120), p = await get('/produits/' + encodeURIComponent(id)).catch(() => null);
        if (!p) return { erreur: 'Produit introuvable : cherche-le d’abord avec l’outil produit ou liste_produits.' };
        const nom = String(p.titre || '').replace(/\*\*/g, ''), nb = (p.photos || []).length;
        const vus = new Set(), jointes = (Array.isArray(input.imagesJointes) ? input.imagesJointes : []).map(n => (ctx.images || [])[+n - 1]).filter(d => d && !vus.has(d.id) && vus.add(d.id)).map(d => ({ docId: d.id, nom: d.nom }));
        const L = [...jointes, ...(photos ? photos.choisies(ctx.uid, nom, input.photosTrouvees) : [])].filter(x => !x.src || !(p.photos || []).some(y => y.src === x.src)).slice(0, PHOTOS.MAX_PHOTOS);
        if (!L.length) return { erreur: 'Aucune photo à ajouter : appelle d’abord chercher_photos avec le nom exact « ' + nom + ' », puis donne ses ref.' };
        actions.propositions = actions.propositions.filter(x => x.type !== 'photos_produit' || x.produitId !== id);
        actions.propositions.push({ type: 'photos_produit', id: 'p' + Math.random().toString(36).slice(2, 9), produitId: id, nom, deja: nb, enPremier: !nb || input.enPremier === true, photos: L, ecart: str(input.photosEcart, 200) });
        actions.montrer = { lien: '#/catalogue/' + id, libelle: nom };
        vu('produit', id, nom);
        return { ok: true, nombre: L.length, photosDejaSurLaFiche: nb, info: 'Carte affichée avec les photos. Rien n’est ajouté avant le oui. Dis en une phrase ce que montrent les photos, puis demande si tu les ajoutes.' };
      }
      case 'liste_lieux':
      case 'lieu': {
        /* lieux de réception (Jean-Luc 2026-12-12 : « que Barbara puisse accéder aux tarifs des lieux pour les mettre à jour, autant que le catalogue ») */
        const { prixLieuCents } = require('./boite-mail');
        const voitAchat = !!ctx.droits?.prix;
        const L0 = (await get('/lieux')).filter(l => l && l.id);
        const fiche = (l, long) => ({
          lieuId: l.id, nom: l.nom || '', type: l.type || '', ville: l.ville || '', departement: l.departement || '', capacite: +l.capacite || null,
          ...(l.capaciteAssis ? { assis: l.capaciteAssis } : {}), ...(l.capaciteDebout ? { debout: l.capaciteDebout } : {}), ...(l.surface ? { surfaceM2: l.surface } : {}),
          prixAffiche: l.prixTexte || 'pas de prix', prixSurLeDevisHT: prixLieuCents(l) != null ? eurosC(prixLieuCents(l)) : null,
          ...(voitAchat ? { prixAchatHT: l.coutCents != null ? eurosC(l.coutCents) : 'pas de prix d’achat' } : {}),
          statut: l.statut === 'masque' ? 'masqué' : 'sur le site',
          ...(long ? { adresse: [l.adresse, [l.cp, l.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), autresNoms: str(String(l.autresNoms || '').replace(/\s*\n\s*/g, ', '), 300), equipements: (l.equipements || []).slice(0, 30), evenements: (l.evenements || []).slice(0, 20), description: str(l.description, 1200) } : {}),
        });
        const mots = t => net(str(t, 120)).split(/[^a-z0-9]+/).filter(m => m.length > 1).map(m => m.replace(/s$/, ''));
        const texteDe = l => net([l.nom, l.autresNoms, l.ville, l.type].join(' '));
        if (nom === 'lieu') {
          const qm = mots(input.texte); if (!qm.length) return { erreur: 'Quel lieu ?' };
          const sc = l => { const t = texteDe(l), n = net(l.nom || ''); return qm.filter(m => t.includes(m)).length * 2 + qm.filter(m => n.includes(m)).length; };
          const r = L0.map(l => ({ l, s: sc(l) })).filter(x => x.s >= qm.length * 2).sort((a, b) => b.s - a.s || String(a.l.nom).length - String(b.l.nom).length).slice(0, 6);
          if (!r.length) return { trouve: 'aucun', erreur: `Je ne trouve pas le lieu « ${input.texte} ». Dis-le simplement et demande de préciser le nom (ou propose liste_lieux).` };
          const exact = r.length === 1 || r[0].s >= r[1].s + 2 || net(r[0].l.nom) === net(str(input.texte, 120));
          r.forEach(x => vu('lieu', x.l.id, x.l.nom));
          actions.montrer = { lien: '#/lieux/' + (r[0].l.slug || r[0].l.id), libelle: r[0].l.nom };
          return { trouve: exact ? 'exact' : 'plusieurs', lieux: exact ? [fiche(r[0].l, true)] : r.map(x => fiche(x.l)), info: (exact ? `Lieu trouvé : « ${r[0].l.nom} » (lieuId ${r[0].l.id}).` : 'PLUSIEURS lieux possibles : demande lequel (nomme les 2 à 4 premiers).') + ' Sa fiche est ouverte à gauche sur ordinateur.' + (voitAchat ? '' : ' La personne n’a pas le droit des prix : ne parle jamais du prix d’achat.') };
        }
        let site = ['visible', 'masque'].includes(input.site) ? input.site : '';
        const qt = mots(input.texte), qv = net(str(input.ville, 80)).trim(), qd = str(input.departement, 3).replace(/\D/g, '').slice(0, 2), qy = net(str(input.type, 60)).trim(), cmin = +input.capaciteMin || 0;
        const L = L0
          .filter(l => !site || (site === 'masque') === (l.statut === 'masque'))
          .filter(l => !input.sansPrix || prixLieuCents(l) == null)
          .filter(l => !input.sansPrixAchat || l.coutCents == null)
          .filter(l => !qt.length || qt.every(m => texteDe(l).includes(m)))
          .filter(l => !qv || net(l.ville).includes(qv) || String(l.cp || '').startsWith(qv))
          .filter(l => !qd || String(l.departement || l.cp || '').slice(0, 2) === qd)
          .filter(l => !qy || net(l.type).includes(qy.replace(/s$/, '')))
          .filter(l => !cmin || +l.capacite >= cmin)
          .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
        L.slice(0, 15).forEach(l => vu('lieu', l.id, l.nom));
        actions.montrer = L.length === 1 ? { lien: '#/lieux/' + (L[0].slug || L[0].id), libelle: L[0].nom } : { lien: '#/lieux/tableau', libelle: 'Tableau des lieux' };
        return {
          nombre: L.length, surLeSite: L.filter(l => l.statut !== 'masque').length, masques: L.filter(l => l.statut === 'masque').length,
          sansPrixDeVente: L.filter(l => prixLieuCents(l) == null).length, ...(voitAchat ? { sansPrixAchat: L.filter(l => l.coutCents == null).length } : {}),
          lieux: L.slice(0, 60).map(l => fiche(l)), ...(L.length > 60 ? { suite: (L.length - 60) + ' autres non détaillés ici' } : {}),
          info: 'Donne le nombre et l’essentiel en une ou deux phrases, ne lis pas toute la liste. Sur ordinateur, le Tableau des lieux est ouvert à gauche (filtre « Sans prix de vente », lieux sans prix en rouge et en premier) : la personne peut y taper les prix directement. Si elle te dicte des prix ou t’envoie un tableau, utilise proposer_modif_lieu.' + (voitAchat ? '' : ' La personne n’a pas le droit des prix : ne parle jamais du prix d’achat.'),
        };
      }
      case 'proposer_modif_lieu': {
        if (!ctx.droits?.lieux) return { erreur: 'La gestion des lieux est réservée aux personnes choisies par Jean-Luc : cette personne ne peut pas modifier un lieu. Dis-le simplement.' };
        const M = (Array.isArray(input.modifs) ? input.modifs : [input]).slice(0, 100);
        if (!M.length) return { erreur: 'Quel lieu modifier ?' };
        const L0 = await get('/lieux'), parId = new Map(L0.map(l => [l.id, l]));
        const fmt = c => c == null ? 'vide' : eurosC(c);
        const lignes = [], inconnus = [];
        for (const m of M) {
          const l = parId.get(str(m?.lieuId, 120)); if (!l) { inconnus.push(str(m?.lieuId, 120)); continue; }
          const ch = [], champs = {};
          const add = (cle, label, avant, apres, val) => { ch.push({ cle, label, avant, apres }); champs[cle] = val; };
          if (str(m.nom, 120) && str(m.nom, 120) !== l.nom) add('nom', 'Nom', l.nom || '', str(m.nom, 120), str(m.nom, 120));
          if (str(m.prixAffiche, 80) && str(m.prixAffiche, 80) !== String(l.prixTexte || '').trim()) { add('prixTexte', 'Prix de vente affiché', l.prixTexte || 'pas de prix', str(m.prixAffiche, 80), str(m.prixAffiche, 80)); }
          if (m.prixAchatHT != null && +m.prixAchatHT >= 0 && Math.round(+m.prixAchatHT * 100) !== l.coutCents) { add('coutCents', 'Prix d’achat HT', fmt(l.coutCents), fmt(Math.round(+m.prixAchatHT * 100)), (Math.round(+m.prixAchatHT * 100) / 100).toFixed(2).replace('.', ',')); }
          for (const [k, lab] of [['capacite', 'Capacité max'], ['capaciteAssis', 'Assis'], ['capaciteDebout', 'Debout'], ['surface', 'Surface m²']]) if (m[k] != null && +m[k] >= 0 && Math.round(+m[k]) !== (+l[k] || 0)) add(k, lab, l[k] ? String(l[k]) : 'vide', String(Math.round(+m[k])), Math.round(+m[k]));
          if (['visible', 'masque'].includes(m.statut) && m.statut !== (l.statut === 'masque' ? 'masque' : 'visible')) add('statut', 'Sur le site', l.statut === 'masque' ? 'masqué' : 'visible', m.statut === 'masque' ? 'masqué' : 'visible', m.statut);
          if (ch.length) { lignes.push({ lieuId: l.id, slug: l.slug || l.id, nom: l.nom || '', changements: ch, champs }); vu('lieu', l.id, l.nom); }
        }
        if (!lignes.length) return { erreur: inconnus.length ? 'Lieu introuvable : cherche-le d’abord avec lieu ou liste_lieux.' : 'Rien ne change : les lieux ont déjà ces valeurs.' };
        actions.propositions.push({ type: 'lieux', id: 'p' + Math.random().toString(36).slice(2, 9), lieux: lignes });
        actions.montrer = lignes.length === 1 ? { lien: '#/lieux/' + lignes[0].slug, libelle: lignes[0].nom } : { lien: '#/lieux/tableau', libelle: 'Tableau des lieux' };
        return { ok: true, nombre: lignes.length, ...(inconnus.length ? { introuvables: inconnus } : {}), info: `Carte affichée avec ${lignes.length} lieu${lignes.length > 1 ? 'x' : ''} (avant → après, une case à cocher par lieu). Rien n’est enregistré avant le oui. Demande « J’enregistre ? ».` };
      }
      case 'plateaux_gestion': {
        const m = await metro(), voitAchat = !!ctx.droits?.prix;
        const mots = net(str(input.texte, 120)).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !/^(les|des|plateaux?|prix|de|du|la|le)$/.test(w)).map(w => w.replace(/(s|x)$/, ''));
        const F = m.formules || [], utilisePar = id => F.filter(f => (f.compo?.plateaux || []).some(c => c.id === id) && !f.compo?.masque).map(f => f.titre);
        const L = (m.plateaux || []).filter(x => input.archives || !x.archive).filter(x => !input.rubrique || PMg.rubriqueDe(x) === input.rubrique)
          .filter(x => !mots.length || mots.every(w => net([x.nom, x.composition, ...(x.offres || []).map(o => o.fournisseur)].join(' ')).includes(w)));
        const fiche = x => {
          const o = PMg.offreRetenue(x), pieces = +o?.pieces || +x.pieces || null, e = (m.estimations || {})[x.id];
          return { plateauId: x.id, nom: x.nom, rubrique: RUB_PL[PMg.rubriqueDe(x)], pieces: pieces || 'à compléter', fournisseur: o?.fournisseur || '',
            ...(voitAchat ? { prixAchatHT: o?.prixCents != null ? eurosC(o.prixCents) : 'pas de prix d’achat', prixAchatPieceHT: o?.prixCents != null && pieces ? eurosC(Math.round(o.prixCents / pieces)) : null } : {}),
            prixClientTTC: e ? eurosC(e.venteCents) : 'pas de prix client (à fixer)',
            ...(e ? { prixClient: e.source === 'saisi' ? 'fixé sur le plateau' : `ESTIMÉ (${eurosC(e.parPieceCents)} TTC la pièce, prix à la pièce ${e.source === 'formules' ? 'des formules qui l’utilisent' : 'moyen de vos formules cocktail'}), à confirmer`, prixClientPieceTTC: pieces ? eurosC(Math.round(e.venteCents / pieces)) : null, tva: e.tva + ' %' } : {}),
            formules: utilisePar(x.id).slice(0, 6), ...(x.aVerifier ? { aVerifier: true } : {}), ...(x.archive ? { archive: true } : {}),
            allergenes: (x.allergenes || []).join(', ') || (x.sansAllergene ? 'aucun des 14' : 'non renseignés') };
        };
        actions.montrer = { lien: '#/gplateaux', libelle: 'Gestion des plateaux' };
        return { nombre: L.length, plateaux: L.slice(0, 60).map(fiche), ...(L.length > 60 ? { suite: (L.length - 60) + ' autres non détaillés' } : {}),
          info: 'Donne l’essentiel en une ou deux phrases. Le prix client TTC sert pour les devis (outil proposer_devis / proposer_modif_devis, champ plateaux) ; s’il est ESTIMÉ, dis-le et qu’il est à confirmer. Pour fixer un prix ou changer un plateau : proposer_modif_plateau.' + (voitAchat ? '' : ' La personne n’a pas le droit des prix : ne parle jamais du prix d’achat.') };
      }
      case 'proposer_modif_plateau': {
        if (!ctx.droits?.produits) return { erreur: 'Cette personne n’a pas le droit « Gérer les produits » : elle ne peut pas modifier les plateaux. Dis-le simplement.' };
        const M = (Array.isArray(input.modifs) ? input.modifs : [input]).slice(0, 100);
        const m = await metro(), parId = new Map((m.plateaux || []).map(x => [x.id, x]));
        const lignes = [], inconnus = [], refusPrix = [], fmt = c => c == null ? 'vide' : eurosC(c);
        for (const y of M) {
          const x = parId.get(str(y?.plateauId, 60)); if (!x) { inconnus.push(str(y?.plateauId, 60) || '?'); continue; }
          const ch = [], champs = {}, add = (cle, label, avant, apres, val) => { ch.push({ cle, label, avant, apres }); champs[cle] = val; };
          const o = PMg.offreRetenue(x), e = (m.estimations || {})[x.id];
          if (str(y.nom, 120) && str(y.nom, 120) !== x.nom) add('nom', 'Nom', x.nom, str(y.nom, 120), str(y.nom, 120));
          if (+y.pieces > 0 && +y.pieces !== +x.pieces) add('pieces', 'Pièces par plateau', x.pieces ? String(x.pieces) : 'vide', String(+y.pieces), +y.pieces);
          if (y.prixClientTTC != null && +y.prixClientTTC >= 0) {
            const v = +y.prixClientTTC > 0 ? Math.round(+y.prixClientTTC * 100) : null;
            if (v !== (x.venteCents ?? null)) { if (!ctx.droits.prix) refusPrix.push(x.nom); else add('venteCents', 'Prix client TTC', x.venteCents != null ? fmt(x.venteCents) : e ? fmt(e.venteCents) + ' (estimé)' : 'pas de prix', v == null ? 'estimation' : fmt(v), v); }
          }
          if (y.prixAchatHT != null && +y.prixAchatHT >= 0 && Math.round(+y.prixAchatHT * 100) !== (o?.prixCents ?? null)) { if (!ctx.droits.prix) refusPrix.push(x.nom); else add('achatCents', 'Prix d’achat HT' + (o?.fournisseur ? ' (' + o.fournisseur + ')' : ''), fmt(o?.prixCents), fmt(Math.round(+y.prixAchatHT * 100)), Math.round(+y.prixAchatHT * 100)); }
          if (typeof y.archive === 'boolean' && y.archive !== !!x.archive) add('archive', 'Archivé', x.archive ? 'oui' : 'non', y.archive ? 'oui' : 'non', y.archive);
          if (typeof y.aVerifier === 'boolean' && y.aVerifier !== !!x.aVerifier) add('aVerifier', 'À vérifier', x.aVerifier ? 'oui' : 'non', y.aVerifier ? 'oui' : 'non', y.aVerifier);
          if (ch.length) lignes.push({ plateauId: x.id, nom: x.nom, changements: ch, champs });
        }
        if (refusPrix.length && !lignes.length) return { erreur: 'Cette personne n’a pas le droit « Modifier les prix » : elle ne peut pas changer les prix des plateaux. Dis-le simplement.' };
        if (!lignes.length) return { erreur: inconnus.length ? 'Plateau introuvable : cherche-le d’abord avec plateaux_gestion.' : 'Rien ne change : les plateaux ont déjà ces valeurs.' };
        actions.propositions.push({ type: 'plateaux', id: 'p' + Math.random().toString(36).slice(2, 9), plateaux: lignes });
        actions.montrer = { lien: '#/gplateaux', libelle: 'Gestion des plateaux' };
        return { ok: true, nombre: lignes.length, ...(inconnus.length ? { introuvables: inconnus } : {}), ...(refusPrix.length ? { prixNonModifiables: [...new Set(refusPrix)] } : {}), info: `Carte affichée avec ${lignes.length} plateau${lignes.length > 1 ? 'x' : ''} (avant → après). Rien n’est enregistré avant le oui. Demande « J’enregistre ? ».` };
      }
      case 'etat_site': return get('/barbara/site');
      case 'anciennes_conversations': {
        const r = await get('/barbara/conversations/recherche', { texte: str(input.texte, 200), du: str(input.du, 10), au: str(input.au, 10), n: input.n, sauf: ctx.convId || '' });
        return r.trouvees ? r : { ...r, info: r.conversationsGardees ? 'Rien trouvé sur ce sujet dans ses anciennes conversations : dis-le simplement et demande-lui de préciser.' : 'Pas encore d’ancienne conversation gardée.' };
      }
      case 'retenir': {
        const t = str(input.texte, 600);
        if (!t) return { erreur: 'Rien à retenir.' };
        const m = await get('/barbara/memo').catch(() => ({ texte: '' }));
        await get('/barbara/memo', { texte: [m.texte, '- ' + t].filter(Boolean).join('\n').slice(-4000) });
        return { ok: true, info: 'Noté dans son carnet personnel (modifiable avec le bouton « Ce que Barbara sait de moi »).' };
      }
      case 'appels_ecoutes': {
        const { appels = [] } = await get('/barbara/appels');
        actions.ouvrir = { lien: '#/appels-ecoutes', libelle: 'Appels écoutés' };
        appels.forEach(x => x.clientId && vu('client', x.clientId, x.clientNom));
        return { nombre: appels.length, appels: appels.slice(0, Math.min(10, Math.max(1, Math.round(+input.n || 5)))).map(x => ({ le: ici(x.at) + ' ' + new Date(x.at).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }), minutes: x.minutes, client: x.clientNom || (x.clientLu?.nom ? 'non relié à une fiche (entendu : ' + [x.clientLu.prenom, x.clientLu.nom].filter(Boolean).join(' ') + ')' : 'non relié à une fiche'), par: x.par, resume: x.resume || 'pas de résumé (l’IA n’avait pas répondu ; bouton « Refaire le résumé » sur l’écran)', convenu: x.convenu, aFaire: x.aFaire, devis: x.devis?.utile ? x.devis.consignes : '' })), info: 'L’écran 🎧 Appels écoutés s’ouvre.' };
      }
      case 'ouvrir_ecran': {
        const lien = str(input.lien, 120);
        if (!LIEN_OK.test(lien)) return { erreur: 'Écran inconnu.' };
        actions.ouvrir = { lien, libelle: str(input.libelle, 80) };
        return { ok: true, info: 'L’écran s’ouvre pour la personne.' };
      }
      case 'proposer_devis': {
        /* comme une vraie assistante (Jean-Luc 2026-12-12) : tous les renseignements d'abord, puis le devis */
        const f = {};
        for (const k of ['prenom', 'nom', 'societe', 'tel', 'email', 'typeEvenement', 'heure', 'lieu', 'ville', 'cp', 'budget', 'regimes']) f[k] = str(input[k], 160);
        f.prestations = str(input.prestations, 1500); f.consignes = str(input.consignes, 3000);
        f.date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : '';
        f.invites = Math.max(0, Math.round(+input.invites || 0)) || '';
        if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { erreur: 'E-mail pas clair : redemande-le (épelé).' };
        const p = { type: 'devis', id: 'p' + Math.random().toString(36).slice(2, 9), consignes: '', clientId: '', client: '', email: '', tel: '', demandeId: str(input.demandeId, 80) };
        if (input.clientId) {
          const h = await get('/actions/historique-client/' + encodeURIComponent(str(input.clientId, 80))).catch(() => null);
          if (!h?.client) return { erreur: 'Client introuvable : cherche-le d’abord avec chercher_client.' };
          Object.assign(p, { clientId: str(input.clientId, 80), client: h.client.nom || '', email: h.client.email || '', tel: h.client.tel || '', societe: h.client.societe || '' });
          vu('client', p.clientId, p.client);
        } else {
          Object.assign(p, { client: [f.prenom, f.nom].filter(Boolean).join(' '), email: f.email, tel: f.tel, societe: f.societe });
        }
        if (p.demandeId) { /* l'opportunité connue complète ce qui n'a pas été dit */
          const { dem } = await tous(), d = dem.find(x => x.id === p.demandeId);
          if (!d) return { erreur: 'Opportunité introuvable (ou suivie par un autre commercial).' };
          const e = d.evenement || {}, c = d.contact || {};
          f.typeEvenement ||= str(e.type, 60); f.date ||= /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? e.date : ''; f.invites ||= +e.invites || ''; f.ville ||= str(e.ville, 80); f.lieu ||= str(e.lieu || e.adresse, 160);
          if (!p.client) Object.assign(p, { client: c.nom || '', email: c.email || '', tel: c.tel || '', clientId: d.clientId || '' });
          f.prestations ||= str(d.message || d.prestations || (d.lignes || []).map(l => l.designation || l.titre).filter(Boolean).join(', '), 1500);
        }
        const manque = [];
        if (!p.clientId && !p.client) manque.push('le prénom et le nom du client');
        if (!p.clientId && !p.tel && !p.email) manque.push('son téléphone ou son e-mail');
        if (!f.typeEvenement) manque.push('le type d’événement');
        if (!f.date) manque.push('la date');
        if (!f.lieu && !f.ville && !f.cp) manque.push('le lieu ou la ville');
        if (!f.invites) manque.push('le nombre d’invités');
        if (!f.prestations && f.consignes.length < 15) manque.push('les prestations voulues');
        /* sur ordinateur, la fiche « Devis en préparation » se remplit à côté de Barbara au fur et à mesure (Jean-Luc 2026-12-12) */
        const dateV = f.date ? f.date.split('-').reverse().join('/') : '';
        actions.dossier = dossier({ type: 'devis', titre: 'Devis en préparation', client: p.client, demandeId: p.demandeId }, [
          ['client', 'Client', p.client, !p.clientId && !p.client], ['tel', 'Téléphone', p.tel, !p.clientId && !p.tel && !p.email], ['email', 'E-mail', p.email, !p.clientId && !p.tel && !p.email], ['societe', 'Société', p.societe || f.societe, false],
          ['type', 'Événement', f.typeEvenement, !f.typeEvenement], ['date', 'Date', dateV, !f.date], ['heure', 'Heure', f.heure ? f.heure.replace(':', ' h ') : '', false],
          ['lieu', 'Lieu', [f.lieu, [f.cp, f.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), !f.lieu && !f.ville && !f.cp], ['invites', 'Invités', f.invites ? String(f.invites) : '', !f.invites],
          ['prestations', 'Prestations', f.prestations, !f.prestations && f.consignes.length < 15], ['budget', 'Budget', f.budget, false], ['regimes', 'Allergies, régimes', f.regimes, false], ['consignes', 'Précisions', f.consignes, false],
        ]);
        if (manque.length && !input.manquantsAcceptes) return { aDemander: manque, prochaineQuestion: actions.dossier.prochaineLabel, erreur: 'Pas encore de carte. ' + uneParUne(actions.dossier) + ' Ce qui manque en tout : ' + manque.join(', ') + '. Ne demande que ce qui manque. Si elle dit de préparer quand même, rappelle l’outil avec manquantsAcceptes = true.' };
        const dateL = f.date ? new Date(f.date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
        p.consignes = [
          f.typeEvenement && 'Événement : ' + f.typeEvenement,
          (dateL || f.heure) && 'Date : ' + [dateL, f.heure && 'à ' + f.heure.replace(':', ' h ')].filter(Boolean).join(' '),
          (f.lieu || f.ville || f.cp) && 'Lieu : ' + [f.lieu, [f.cp, f.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '),
          f.invites && 'Invités : ' + f.invites,
          f.prestations && 'Prestations : ' + f.prestations,
          f.budget && 'Budget : ' + f.budget,
          f.regimes && 'Allergies et régimes : ' + f.regimes,
          f.consignes,
        ].filter(Boolean).join('\n');
        if (!p.consignes) return { erreur: 'Donne les consignes du devis (événement, date, invités, prestations).' };
        /* garde-fou : seulement les produits demandés, retrouvés EXACTEMENT au catalogue (jamais un produit choisi à la place du commercial) */
        const libres = lignesLibres(input.lignesLibres);
        const plD = await lignesPlateaux(input.plateaux, +f.invites || 0);
        if (plD.inconnus.length) return { erreur: `Plateau(x) introuvable(s) dans Gestion des plateaux : ${plD.inconnus.join(', ')}. Cherche-les avec plateaux_gestion.` };
        const fraisD = fraisDemandes(input, libres);
        if (fraisD && !ctx.droits.fraisLivraison) return { erreur: fraisD.offerte ? 'La livraison est calculée toute seule sur un nouveau devis. Prépare le devis sans l’offrir ; une fois qu’il est fait, la personne pourra demander de l’offrir : c’est possible si la marge du devis reste d’au moins 40 %. Dis-le simplement.' : FRAIS_NON };
        libres.push(...plD.lignes);
        if (fraisD) p.frais = LIVR.ligneManuelle(await tarifsLiv(), null, { ...fraisD, ville: f.ville });
        if (libres.length) { p.libres = libres; }
        if (!Array.isArray(input.produits) || !input.produits.length) {
          if (f.prestations && !input.horsCatalogue && !libres.length) return { erreur: 'Pas encore de carte : cherche d’abord CHAQUE prestation demandée avec l’outil produit, puis rappelle proposer_devis avec produits = [{produitId, qte}] (seulement ce qui a été demandé). Ce qui n’est pas au catalogue va dans lignesLibres (avec le prix s’il est dit, sinon sans prix). Si tu hésites entre plusieurs produits, demande au commercial.' };
          p.articles = [];
        } else {
          const ex = await produitsExacts(input.produits, +f.invites || 0);
          if (ex.inconnus.length) return { erreur: `Produit(s) introuvable(s) au catalogue : ${ex.inconnus.join(', ')}. Cherche-les avec l’outil produit (produitId exact) ; si tu ne les trouves pas, dis-le au commercial et demande-lui.` };
          p.articles = ex.ok;
          for (const x of input.produits) {
            const AD = (Array.isArray(x?.adaptations) ? x.adaptations : []).slice(0, 10); if (!AD.length) continue;
            const K = await compos(), pf = K.fiche(str(x.produitId || x.slug, 160)), art = pf && ex.ok.find(a => a.slug === (pf.slug || pf.id)); if (!art) continue;
            art.adaptations = []; art.supplements = []; art.alertes = [];
            for (const a of AD) { const r = await preparerAdaptation(pf, a, art.qte, art); if (r.erreur) return r; art.adaptations = r.adaptations; art.supplements.push(...r.supplements); art.alertes.push(...alertesAdaptation(art.titre, r).map(y => y.texte)); }
            art.phraseAdaptation = art.adaptations.map(RG.phrase).join(' · ');
          }
          p.consignes += '\nProduits demandés : ' + ex.ok.map(a => `${a.titre} × ${a.qte}${a.unite ? ' ' + a.unite : ''}`).join(' ; ');
        }
        if (libres.length) p.consignes += '\nHors catalogue : ' + libres.map(texteLibre).join(' ; ');
        if (p.frais) p.consignes += '\nFrais de livraison : ' + texteFrais(p.frais);
        if (manque.length) p.manque = manque;
        actions.propositions.push(p);
        const adD = (p.articles || []).filter(a => a.adaptations?.length);
        return { ok: true, ...(adD.length ? { menusAdaptes: adD.map(a => ({ menu: a.titre, adaptation: a.phraseAdaptation, alertes: a.alertes, prix: a.supplements.length ? 'supplément ajouté' : 'prix du menu inchangé' })), securite: INFO_SECURITE } : {}), info: 'Carte affichée avec le récapitulatif : le devis sera préparé en brouillon après le oui, puis ouvert pour que le commercial le vérifie et l’envoie. Rien n’est envoyé au client. Relis le récapitulatif en une phrase et demande « Je prépare le devis ? ».' + (manque.length ? ' Manque encore : ' + manque.join(', ') + ' (à compléter sur le devis).' : '') + textePlateaux(plD) + (plD.lignes.length ? ` Total des plateaux : ${eurosC(plD.lignes.reduce((t, l) => t + l.puCents * l.qte, 0))} TTC.` : '') };
      }
      case 'proposer_bons': {
        /* bon de commande (préparation) et bon de livraison de la Prépa de commande, préparés depuis un devis (Jean-Luc 2026-12-12) */
        let id = str(input.devisId, 80);
        if (!id) {
          const qd = str(input.devis, 80);
          if (!qd) return { erreur: 'Pour quel devis ? Demande le numéro du devis ou le nom du client. S’il n’y a pas encore de devis, propose de le préparer d’abord.' };
          const { dv } = await tous(), q = net(qd).trim();
          const C = dv.filter(v => v.statut !== 'refuse' && (numeroVa(v.numero, qd) || (q.length > 2 && !/^\d/.test(q) && net(v.clientNom || '').includes(q))));
          if (C.length > 1) return { erreur: 'Plusieurs devis correspondent : demande lequel.', choix: C.slice(0, 8).map(v => ({ devisId: v.id, numero: v.numero, client: v.clientNom, statut: STATUT_DEVIS[v.statut] || v.statut, date: v.evenement?.date || '' })) };
          if (!C.length) return { erreur: `Aucun devis « ${qd} ». Demande le bon numéro, ou propose de préparer d’abord le devis.` };
          id = C[0].id;
        }
        const r = await get('/prepa/' + encodeURIComponent(id)).catch(e => ({ e }));
        if (r.e || !r.bon) return { erreur: 'Devis introuvable pour l’écran Bon de commande' + (r.e ? ' (' + r.e.message + ')' : '') + '.' };
        const b = r.bon, e = b.evenement || {}, h = b.horaires || {};
        /* même écriture que les listes de la Prépa de commande : « 14 h 30 », « 9 h » */
        const hm = v => { const m = /^(\d{1,2})\s*[:h]\s*(\d{2})?$/i.exec(String(v || '').trim()); return m ? `${+m[1] % 24} h${m[2] && m[2] !== '00' ? ' ' + m[2] : ''}` : str(v, 20); };
        /* ce que la personne a tapé elle-même dans les cases de la Prépa de commande (pas encore enregistré) compte comme dit */
        const s = ctx.saisies && ctx.saisies.devisId === id ? ctx.saisies.champs : {};
        const sv = (k, n) => str(s[k], n);
        if (sv('evenement.date', 10) && !input.date) input.date = sv('evenement.date', 10);
        for (const [k, cle] of [['horaires.livraison', 'heureLivraison'], ['horaires.depart', 'heureDepart'], ['horaires.debut', 'heureDebut']]) if (sv(k, 20) && !input[cle]) input[cle] = sv(k, 20);
        for (const [k, cle] of [['evenement.lieu', 'lieu'], ['evenement.adresse', 'adresse'], ['evenement.cp', 'cp'], ['evenement.ville', 'ville'], ['contactSurPlace', 'contactSurPlace'], ['acces', 'acces'], ['allergies', 'allergies'], ['remarques', 'remarques']]) if (sv(k, 800) && !str(input[cle], 800)) input[cle] = sv(k, 800);
        const c = {
          date: /^\d{4}-\d{2}-\d{2}$/.test(input.date || '') ? input.date : (e.date || ''),
          livraison: hm(input.heureLivraison) || h.livraison || '', depart: hm(input.heureDepart) || h.depart || '', debut: hm(input.heureDebut) || h.debut || '',
          lieu: str(input.lieu, 160) || e.lieu || '', adresse: str(input.adresse, 200) || e.adresse || '', cp: str(input.cp, 5) || e.cp || '', ville: str(input.ville, 80) || e.ville || '',
          contactSurPlace: str(input.contactSurPlace, 160) || b.contactSurPlace || '', acces: str(input.acces, 800) || b.acces || '',
          allergies: str(input.allergies, 600) || b.allergies || '', remarques: str(input.remarques, 1500) || '',
        };
        const bons = ['commande', 'livraison', 'les_deux'].includes(input.bons) ? input.bons : 'les_deux';
        const manque = [];
        if (!c.date) manque.push('la date de l’événement');
        if (!c.adresse && !c.lieu) manque.push('l’adresse de livraison');
        if (!c.ville && !c.cp) manque.push('la ville');
        if (!c.livraison) manque.push('l’heure de livraison');
        if (bons !== 'livraison' && !c.depart) manque.push('l’heure de départ du laboratoire');
        if (!c.contactSurPlace) manque.push('la personne à contacter sur place (nom et téléphone)');
        if (!c.acces) manque.push('l’accès pour les livreurs (étage, code, parking)');
        if (!c.allergies) manque.push('les allergies (ou « aucune »)');
        /* ordre des questions = ordre de la fiche (Jean-Luc : « commençons par l'adresse de livraison ») ; page = case de la Prépa de commande */
        actions.dossier = dossier({ type: 'bons', titre: { commande: 'Bon de commande en préparation', livraison: 'Bon de livraison en préparation' }[bons] || 'Bon de commande et bon de livraison en préparation', client: b.client?.nom || '', devisId: id, numero: r.devis?.numero || '' }, [
          ['adresse', 'Adresse de livraison', [c.adresse, [c.cp, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), (!c.adresse && !c.lieu) || (!c.ville && !c.cp), 'evenement.adresse', c.adresse],
          ['lieu', 'Lieu (salle)', c.lieu, false, 'evenement.lieu', c.lieu],
          ['date', 'Date', c.date ? c.date.split('-').reverse().join('/') : '', !c.date, 'evenement.date', c.date],
          ['livraison', 'Heure de livraison', c.livraison, !c.livraison, 'horaires.livraison', c.livraison],
          ['depart', 'Départ du laboratoire', c.depart, bons !== 'livraison' && !c.depart, 'horaires.depart', c.depart],
          ['debut', 'Début du service', c.debut, false, 'horaires.debut', c.debut],
          ['contactSurPlace', 'Contact sur place', c.contactSurPlace, !c.contactSurPlace, 'contactSurPlace', c.contactSurPlace],
          ['acces', 'Accès livreurs', c.acces, !c.acces, 'acces', c.acces],
          ['allergies', 'Allergies', c.allergies, !c.allergies, 'allergies', c.allergies],
          ['remarques', 'Remarque', c.remarques, false, 'remarques', c.remarques],
        ]);
        if (manque.length && !input.manquantsAcceptes) return { aDemander: manque, prochaineQuestion: actions.dossier.prochaineLabel, erreur: 'Pas encore de carte. ' + uneParUne(actions.dossier) + ' Ce qui manque en tout : ' + manque.join(', ') + '. Si elle dit de préparer quand même, rappelle l’outil avec manquantsAcceptes = true.', client: b.client?.nom || '', devis: r.devis?.numero || '' };
        const ajouts = (Array.isArray(input.ajouts) ? input.ajouts : []).slice(0, 30).map(x => ({ designation: str(x?.designation, 300), qteDevis: Math.max(0, +x?.qte || 1), unite: str(x?.unite, 40) })).filter(x => x.designation);
        const prod = (b.lignes || []).filter(l => l.type !== 'titre');
        const signe = r.devis?.statut === 'accepte' || !!r.devis?.facture;
        actions.propositions.push({ type: 'bons', id: 'p' + Math.random().toString(36).slice(2, 9), devisId: id, numero: r.devis?.numero || '', client: b.client?.nom || '', bons, champs: c, nbProduits: prod.length, produits: prod.slice(0, 12).map(l => [l.qteDevis !== '' && l.qteDevis != null ? String(l.qteDevis).replace('.', ',') + ' ×' : '', l.designation].filter(Boolean).join(' ')), existe: !!r.existe, nonSigne: !signe, manque, ajouts });
        vu('devis', id, (b.client?.nom || '') + ' ' + (r.devis?.numero || ''));
        return { ok: true, info: 'Carte affichée, en attente du oui : rien n’est encore enregistré, rien n’est envoyé.' + (signe ? '' : ' ATTENTION : le devis n’est pas encore signé par le client ; dis-le.') + (r.existe ? ' Un bon existait déjà pour ce devis : seules les cases remplies sur la carte changent.' : '') };
      }
      case 'proposer_rappel_rdv': {
        let titre = str(input.titre, 200), date = input.date, heure = input.heure, rdvId = '';
        if (input.rdvId) {
          const r = (await get('/actions/agenda')).find(x => x.rdv && x.id === str(input.rdvId, 80));
          if (!r) return { erreur: 'Rendez-vous introuvable : regarde d’abord l’agenda.' };
          rdvId = r.id; date = r.date; heure = r.heure; titre = r.clientNom ? (r.visio ? 'Visio' : 'Rendez-vous') + ' avec ' + r.clientNom : String(r.titre || '').replace(/^\d{1,2}:\d{2} · /, '');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{1,2}:\d{2}$/.test(heure || '')) return { erreur: 'Il faut le jour et l’heure du rendez-vous.' };
        heure = String(heure).padStart(5, '0');
        const av = Math.min(2880, Math.max(5, Math.round(+input.avanceMinutes || 120)));
        const [y, mo, d] = date.split('-').map(Number), [h, mi] = heure.split(':').map(Number);
        const t = new Date(Date.UTC(y, mo - 1, d, h, mi) - av * 6e4); /* heure « murale » de Paris */
        const jourR = t.toISOString().slice(0, 10), heureR = t.toISOString().slice(11, 16);
        const tch = await get('/taches').catch(() => ({}));
        const delai = av % 60 ? av + ' min' : av / 60 + ' h';
        actions.propositions.push({ type: 'rappel_rdv', id: 'p' + Math.random().toString(36).slice(2, 9), rdvId, titre: titre || 'Rendez-vous', date: jourR, heure: heureR, rdvDate: date, rdvHeure: heure, delai });
        return { ok: true, info: 'Carte affichée, en attente du oui. SMS prévu le ' + jourR + ' à ' + heureR + '.' + (tch.portable === false ? ' ATTENTION : pas de portable sur son compte, le SMS ne pourra pas partir ; dis-lui de l’ajouter dans Équipe & activité › sa fiche.' : '') };
      }
      case 'planning': {
        const MC = require('../public/js/planning-creneaux'), PMo = require('./planning-modifs');
        const du = /^\d{4}-\d{2}-\d{2}$/.test(input.du) ? input.du : ici(Date.now()), au = /^\d{4}-\d{2}-\d{2}$/.test(input.au) ? input.au : du, q = net(input.texte);
        const ag = await get('/actions/agenda');
        let l = ag.filter(x => PMo.estPlanning(x) && x.date >= du && x.date <= au);
        if (q) l = l.filter(x => net([x.titre, x.motif, x.lieu, (x.participants || []).join(' ')].join(' ')).includes(q));
        l.sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')));
        const typeDe = x => { const g = MC.genreDe(x); return g === 'retrait' && MC.estCC(x) ? 'cc' : g; };
        actions.montrer = { lien: '#/planning/' + du.slice(0, 7), libelle: 'Le planning des prestations' };
        return { nombre: l.length, lignes: l.slice(0, 80).map(x => ({ planningId: x.id, date: x.date, heure: x.heure || '', heureFin: x.heureFin || '', type: PMo.TYPES[typeDe(x)] || typeDe(x), typeChoisiALaMain: !!x.genreChoisi, titre: PMo.titreDe(x), notes: str([PMo.notesDe(x), x.dossier && !x.devisId ? x.dossier.lignes.map(l => l.lab + ' : ' + l.texte).join(' · ') : ''].filter(Boolean).join(' · '), 600), lieu: x.lieu || '', livreur: x.livreur?.nom ? x.livreur.nom + (x.livreur.tel ? ' · ' + x.livreur.tel : '') : 'inconnu', equipe: (x.personnelBon || []).map(p => (p.role ? p.role + ' ' : '') + p.nom).join(', ') || (x.participants || []).join(', '), devisSigne: !!x.devisId })) };
      }
      case 'proposer_modif_planning': {
        const PMo = require('./planning-modifs'), M = (Array.isArray(input.modifs) ? input.modifs : [input]).slice(0, 40);
        const ag = await get('/actions/agenda'), parId = new Map(ag.map(x => [x.id, x])), lignes = [], refus = [];
        for (const y of M) {
          const action = ['modifier', 'ajouter', 'supprimer'].includes(y?.action) ? y.action : 'modifier', id = str(y?.planningId, 120);
          const brut = {}; for (const k of ['date', 'heure', 'heureFin', 'titre', 'notes', 'lieu', 'livreurNom', 'livreurTel', 'type']) if (y?.[k] !== undefined && y[k] !== null) brut[k] = y[k];
          if (brut.livreurNom !== undefined && brut.livreurTel === undefined) brut.livreurTel = '';
          const { champs, erreurs } = PMo.nettoyer(brut);
          if (erreurs.length) { refus.push((id || 'nouvelle ligne') + ' : ' + erreurs.join(', ')); continue; }
          if (action === 'ajouter') { if (!champs.date || !champs.titre) { refus.push('nouvelle ligne : il faut le jour et le titre'); continue; } lignes.push({ action, id: '', titre: champs.titre, date: champs.date, changements: PMo.changements(null, champs), champs }); continue; }
          const x = parId.get(id);
          if (!x || !PMo.estPlanning(x)) { refus.push((id || '?') + ' : introuvable, regarde d’abord l’outil planning'); continue; }
          if (action === 'supprimer') { if (x.devisId) { refus.push(PMo.titreDe(x) + ' : devis signé, il ne s’efface pas du planning'); continue; } lignes.push({ action, id, titre: PMo.titreDe(x), date: x.date, changements: [], champs: {} }); continue; }
          if (x.devisId && ['date', 'heure', 'heureFin', 'titre', 'notes', 'lieu'].some(k => champs[k] !== undefined)) { refus.push(PMo.titreDe(x) + ' : devis signé, le jour, l’heure, le titre et l’adresse se changent sur le devis ou le bon de commande (ici seulement le livreur et le type)'); continue; }
          const ch = PMo.changements(x, champs);
          if (!ch.length) { refus.push(PMo.titreDe(x) + ' : rien ne change'); continue; }
          lignes.push({ action, id, titre: PMo.titreDe(x), date: x.date, changements: ch, champs });
        }
        if (!lignes.length) return { erreur: refus.join(' ; ') || 'Rien à changer.' };
        actions.propositions.push({ type: 'planning', id: 'p' + Math.random().toString(36).slice(2, 9), lignes });
        actions.montrer = { lien: '#/planning/' + String(lignes[0].champs.date || lignes[0].date || ici(Date.now())).slice(0, 7), libelle: 'Le planning des prestations' };
        return { ok: true, nombre: lignes.length, ...(refus.length ? { nonRetenu: refus } : {}), info: `Carte affichée avec ${lignes.length} changement${lignes.length > 1 ? 's' : ''} du planning (avant → après). Rien n’est changé avant le oui de la personne.` };
      }
      case 'proposer_annuler_rdv': case 'proposer_deplacer_rdv': {
        const id = str(input.rdvId, 80);
        const ag = await get('/actions/agenda');
        const r = ag.find(x => x.rdv && x.id === id);
        if (!r) return { erreur: 'Rendez-vous introuvable : regarde d’abord l’agenda pour avoir son identifiant.' };
        const p = { type: nom === 'proposer_annuler_rdv' ? 'annuler_rdv' : 'deplacer_rdv', id: 'p' + Math.random().toString(36).slice(2, 9), rdvId: id, client: r.clientNom || String(r.titre || '').replace(/^\d{1,2}:\d{2} · /, ''), avant: r.date + (r.heure ? ' ' + r.heure : '') };
        if (p.type === 'deplacer_rdv') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || '')) return { erreur: 'Date AAAA-MM-JJ obligatoire.' };
          p.date = input.date; p.heure = /^\d{1,2}:\d{2}$/.test(input.heure || '') ? String(input.heure).padStart(5, '0') : (r.heure || '');
        }
        actions.propositions.push(p);
        actions.ouvrir = { lien: '#/agenda/' + String(r.date).slice(0, 7) + '/' + id, libelle: 'Le rendez-vous dans l’agenda' };
        return { ok: true, info: 'Carte affichée et rendez-vous ouvert dans l’agenda, en attente du oui.' };
      }
      case 'proposer_etape': case 'proposer_attribution': {
        const id = str(input.demandeId, 80);
        const { dem } = await tous();
        const d = dem.find(x => x.id === id);
        if (!d) return { erreur: 'Opportunité introuvable (ou suivie par un autre commercial).' };
        const p = { type: nom === 'proposer_etape' ? 'etape' : 'attribution', id: 'p' + Math.random().toString(36).slice(2, 9), demandeId: id, client: d.contact?.nom || '', clientId: d.clientId || '', avant: nom === 'proposer_etape' ? (STATUT_DEM[d.statut] || d.statut) : (nomDe(d.commercial) || 'personne') };
        if (p.type === 'etape') { if (!STATUT_DEM[input.etape]) return { erreur: 'Étape inconnue.' }; p.etape = input.etape; p.libelle = STATUT_DEM[input.etape]; }
        else {
          const voulu = /^moi$/i.test(str(input.commercial, 80)) ? ctx.moi : str(input.commercial, 80);
          const st = await get('/stats').catch(() => ({}));
          const liste = (st.commerciaux || []).concat(ctx.moi ? [ctx.moi] : []);
          const trouve = liste.find(n => net(n) === net(voulu)) || liste.find(n => net(n).split(' ')[0] === net(voulu).split(' ')[0]);
          if (!trouve) return { erreur: 'Commercial inconnu. Commerciaux possibles : ' + [...new Set(liste)].join(', ') };
          p.commercial = trouve;
        }
        actions.propositions.push(p);
        vu('demande', id, p.client);
        return { ok: true, info: 'Carte affichée, en attente du oui de la personne. Rien n’est changé.' };
      }
      case 'proposer_fiche_client': {
        const champs = {};
        for (const k of ['prenom', 'nom', 'societe', 'fonction', 'email', 'tel', 'adresse', 'cp', 'ville', 'naissance', 'remarque']) { const v = str(input[k], k === 'remarque' ? 1000 : 160); if (v) champs[k] = v; }
        if (champs.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(champs.email)) return { erreur: 'E-mail invalide.' };
        if (champs.naissance && !/^\d{4}-\d{2}-\d{2}$/.test(champs.naissance)) delete champs.naissance;
        if (!Object.keys(champs).length) return { erreur: 'Aucune information à enregistrer.' };
        const p = { type: 'fiche', id: 'p' + Math.random().toString(36).slice(2, 9), champs, clientId: '', client: '' };
        if (input.clientId) {
          const h = await get('/actions/historique-client/' + encodeURIComponent(str(input.clientId, 80))).catch(() => null);
          if (!h?.client) return { erreur: 'Client introuvable.' };
          Object.assign(p, { clientId: str(input.clientId, 80), client: h.client.nom || '' });
        } else if (!champs.nom && !champs.societe) return { erreur: 'Pour une nouvelle fiche, il faut au moins le nom.' };
        actions.propositions.push(p);
        return { ok: true, info: 'Carte affichée, en attente du oui. Rien n’est enregistré.' };
      }
      case 'proposer_email': case 'proposer_sms': case 'proposer_rdv': case 'proposer_note': case 'proposer_appel': {
        const id = str(input.clientId, 80);
        const h = await get('/actions/historique-client/' + encodeURIComponent(id)).catch(() => null);
        if (!h?.client) return { erreur: 'Client introuvable : cherche-le d’abord avec chercher_client.' };
        const c = h.client, type = nom.slice(9);
        const p = { type, clientId: id, client: c.nom || '', email: c.email || '', tel: c.tel || '' };
        if (type === 'email') { if (!c.email) return { erreur: 'Pas d’e-mail sur la fiche de ce client.' }; Object.assign(p, { sujet: str(input.sujet, 200), texte: str(input.texte, 5000), devisId: str(input.devisId, 80) }); }
        if (type === 'sms') { if (!c.tel) return { erreur: 'Pas de téléphone sur la fiche de ce client.' }; p.texte = str(input.texte, 320); }
        if (type === 'note') p.texte = str(input.texte, 2000);
        if (type === 'appel') { if (!c.tel) return { erreur: 'Pas de téléphone sur la fiche de ce client.' }; p.motif = str(input.motif, 300); }
        if (type === 'rdv') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || '') || !/^\d{2}:\d{2}$/.test(input.heure || '')) return { erreur: 'Date (AAAA-MM-JJ) et heure (HH:MM) obligatoires.' };
          Object.assign(p, { rdvType: input.type === 'visio' ? 'visio' : 'appel', date: input.date, heure: input.heure, duree: [15, 30, 45, 60, 90].includes(+input.duree) ? +input.duree : 30, motif: str(input.motif, 600) });
        }
        p.id = 'p' + Math.random().toString(36).slice(2, 9);
        actions.propositions.push(p);
        vu('client', id, c.nom);
        return { ok: true, info: 'Brouillon affiché à la personne, en attente de son accord. Rien n’est envoyé.' };
      }
      default: return { erreur: 'Outil inconnu.' };
    }
  }

  /* une question → réponse de Barbara (avec ses outils), écrans à ouvrir et propositions à valider */
  /* flux (2026-12-13, « beaucoup trop de latence ») : { texte(morceau), etat(objet) } → l'écran voit le texte s'écrire et ce que Barbara consulte */
  async function repondre(req, { historique = [], message = '', evoques = [], briefing = false, ecran = '', saisies = null, documents = [], convId = '' }, flux = null) {
    if (!ia.actif) throw Object.assign(new Error('IA'), { code: 'not_granted', texte: 'Barbara a besoin de la clé ANTHROPIC_API_KEY dans Railway.' });
    const get = apiPour(req);
    const ctx = { get, uid: req.ctx.uid || '', moi: req.ctx.name || '', evoques: (Array.isArray(evoques) ? evoques : []).filter(e => e && e.id && e.nom).slice(-30).map(e => ({ type: str(e.type, 20), id: str(e.id, 80), nom: str(e.nom, 80) })), actions: { propositions: [] }, convId: /^[A-Za-z0-9_-]{4,60}$/.test(String(convId || '')) ? String(convId) : '' };
    /* cases du bon tapées à la main sur la page de gauche (Jean-Luc 2026-12-12 : « qu'elle détecte ce qu'on a tapé à l'écran ») */
    if (saisies && typeof saisies === 'object' && saisies.champs && typeof saisies.champs === 'object') {
      const ch = {}; for (const [k, v] of Object.entries(saisies.champs).slice(0, 30)) { const kk = str(k, 40), vv = str(v, 800); if (/^[a-zA-Z.]+$/.test(kk) && vv) ch[kk] = vv; }
      ctx.saisies = { devisId: str(saisies.devisId, 80), champs: ch };
    }
    const msgs = [];
    /* coût (Jean-Luc 2026-12-16, « 45 € hier ») : l'écran envoie une fenêtre d'historique qui n'avance que par paquets de 8 messages,
       pour que le début de la conversation reste identique d'une question à l'autre et soit relu en cache (20 fois moins cher) */
    for (const m of (Array.isArray(historique) ? historique : []).slice(-16)) {
      const role = m?.role === 'assistant' ? 'assistant' : 'user', t = str(m?.texte, 4000);
      if (!t) continue;
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + t; else msgs.push({ role, content: t });
    }
    if (msgs.length && msgs[0].role === 'assistant') msgs.shift();
    const tDebut = Date.now();
    let q = str(message, 4000) || (briefing ? 'Fais-moi le point du matin.' : '');
    if (!q) throw Object.assign(new Error('vide'), { code: 'bad', texte: 'Dites ou écrivez votre question.' });
    /* vitesse (Jean-Luc 2026-12-11, « 18 secondes ») : la situation du jour (lourde à lire et à faire lire à l'IA) n'est jointe d'avance
       QUE pour le point du matin ou un bonjour ; pour une question précise, Barbara va chercher seulement ce qu'il faut avec ses outils.
       Tout ce qui se prépare est lu en même temps. */
    const veutPoint = briefing || (!msgs.length && /^\W*(bonjour|bonsoir|salut|coucou|hello)\b|\b(point|briefing|brief|programme|r[ée]sum[ée])\b.*\b(jour|matin|journ[ée]e|aujourd)|\bma journ[ée]e\b|\bquoi de neuf\b/i.test(q));
    const [pointR, memoR, eqR, viteR, convR] = await Promise.all([
      veutPoint ? executer('point_du_jour', {}, ctx).then(r => ({ r }), e => ({ e })) : null,
      get('/barbara/memo').catch(() => null), get('/taches/equipe').catch(() => null), get('/barbara/vitesse').catch(() => ({ rapide: false })),
      get('/barbara/conversations/recentes?sauf=' + encodeURIComponent(ctx.convId)).catch(() => null),
    ]);
    if (pointR) q += pointR.e ? '\n\n[La situation du jour n’a pas pu être lue : ' + pointR.e.message + ']' : '\n\n[Situation du jour, lue à l’instant dans le CRM]\n' + JSON.stringify(pointR.r);
    /* documents joints (📎) : ceux qui ne sont plus gardés sont signalés, les autres sont mis en tête de la question */
    const docs = (Array.isArray(documents) ? documents : []).filter(d => d && !d.perdu && (d.texte != null || d.bloc));
    const perdus = (Array.isArray(documents) ? documents : []).filter(d => d && d.perdu).length;
    if (perdus) q += `\n\n[${perdus} document(s) joint(s) plus tôt ne sont plus disponibles (gardés 7 jours) : si la question les concerne, demande à la personne de les renvoyer avec le trombone 📎.]`;
    /* documents joints (📎) : toujours à la même place, en tête de la conversation (et plus collés à chaque nouvelle question),
       pour qu'ils soient relus en cache au lieu d'être repayés en entier à chaque question */
    ctx.images = docs.filter(d => d.genre === 'image' && d.bloc); /* photos utilisables pour un nouveau produit, dans l'ordre « image n° » de blocsPourIa */
    if (docs.length) msgs.unshift({ role: 'user', content: [...blocsPourIa(docs), { type: 'text', text: '[Documents joints à cette conversation avec le trombone 📎 : sers-t’en quand la question les concerne.]' }] });
    /* fin de la partie qui ne change pas d'une question à l'autre (documents + historique) : repère de cache */
    if (msgs.length) { const der = msgs[msgs.length - 1]; const blocs = typeof der.content === 'string' ? [{ type: 'text', text: der.content }] : der.content; blocs[blocs.length - 1] = { ...blocs[blocs.length - 1], cache_control: { type: 'ephemeral' } }; der.content = blocs; }
    const memo = memoR?.texte || '', equipe = (eqR?.equipe || []).map(u => u.nom);
    const partage = nomsPartage ? await nomsPartage(req.ctx) : [];
    const sys0 = systeme({ qui: { partage, nom: req.ctx.name, email: req.ctx.email, droits: { ...(req.ctx.droits || {}), toutes: !!req.ctx.droits?.admin } }, evoques: [], memo, equipe });
    /* vitesse : la partie qui ne change pas (rôle, règles, carnet) est gardée en cache ; l'heure et les dossiers évoqués viennent après */
    const ligneHeure = (sys0.match(/^Nous sommes le .*$/m) || [''])[0];
    /* écran ouvert à côté de Barbara (ordinateur, Jean-Luc 2026-12-12) : « ce devis », « celui-ci », un numéro dit seul */
    const ecr = /^#\/(devis|prepa)\/([A-Za-z0-9_-]{3,80})$/.exec(str(ecran, 120));
    let ligneEcran = '';
    if (ecr) {
      /* la liste lue ici sert aussi aux outils de cette réponse (pas de 2e lecture) */
      const v = await Promise.all([get('/demandes'), get('/devis')]).then(([dem, dv]) => { ctx.cache = { dem, dv }; return dv.find(x => x.id === ecr[2]); }).catch(() => null);
      if (v) { ligneEcran = `\nÉcran ouvert à côté de toi : ${ecr[1] === 'prepa' ? 'l’écran Bon de commande (bon de commande / bon de livraison)' : 'le devis'} ${v.numero || ''} de ${v.clientNom || 'ce client'} (devisId ${v.id}). « Ce devis », « ce bon », « celui-ci » = celui-là.`; ctx.evoques.push({ type: 'devis', id: v.id, nom: (v.clientNom || '') + ' ' + (v.numero || '') }); }
    }
    /* toutes les conversations sont gardées (Jean-Luc, 2026-12-15) : Barbara voit seulement les SUJETS des 7 derniers jours (peu de mots = appel bon marché)
       et va lire le détail avec l'outil anciennes_conversations quand on y revient */
    const conv7 = (convR && convR.conversations) || [];
    const ligneConv = conv7.length ? `\nSujets de vos conversations des 7 derniers jours avec cette personne (le détail avec l’outil anciennes_conversations) :\n${conv7.map(c => `- ${c.jour} : ${c.titre}`).join('\n')}` : '';
    const sys = [{ type: 'text', text: sys0.replace(ligneHeure + '\n', ''), cache_control: { type: 'ephemeral' } }];
    /* coût (2026-12-16) : l'heure, l'écran ouvert et les dossiers évoqués changent à chaque question ; placés dans le prompt système,
       ils obligeaient à repayer tout l'historique à chaque question. Ils vont maintenant avec la question elle-même. */
    const contexte = '[Contexte du moment, ajouté par le back-office]\n' + ligneHeure + ligneEcran + ligneConv + (ctx.evoques.length ? `\nDossiers évoqués récemment dans la conversation (identifiants utilisables par tes outils) :\n${ctx.evoques.map(e => `- ${e.type} ${e.nom} : ${e.id}`).join('\n')}` : '');
    msgs.push({ role: 'user', content: [{ type: 'text', text: contexte }, { type: 'text', text: q }] });
    /* éclair (défaut) = Opus fiable en vitesse rapide d'Anthropic ; rapide = Sonnet ; fiable seul = Opus vitesse normale */
    /* point du matin : toutes les données sont déjà jointes, peu à réfléchir → effort bas (1ers mots plus tôt, 2026-12-13 : 7 s mesurées) */
    const rapide = viteR?.rapide === true, eclair = !rapide && viteR?.eclair !== false, t0 = Date.now(), tPrep = t0 - tDebut; let tIa = 0, tOutils = 0, tours = 0, premierMot = 0;
    const surTexte = flux ? d => { if (!premierMot) premierMot = Date.now() - tDebut; try { flux.texte(d); } catch { /* */ } } : undefined;
    const proprio = !!estProprio(req.ctx); ctx.proprio = proprio; ctx.droits = { effacerDevis: !!req.ctx.droits?.effacerDevis, produits: !!req.ctx.droits?.produits, prix: !!req.ctx.droits?.prix, fraisLivraison: !!req.ctx.droits?.fraisLivraison, lieux: (await ongletsDe(req.ctx)).includes('lieux') };
    const outils = OUTILS.filter(o => (o.name !== 'factures' || req.ctx.droits?.factures) && (!['stock', 'proposer_ranger_stock', 'proposer_sortie_stock'].includes(o.name) || req.ctx.droits?.stock || req.ctx.droits?.admin) && (o.name !== 'valeur_stock' || proprio)); /* sortir du stock par Barbara : tout le monde (droit stock) ; si ce n'est pas le propriétaire, il reçoit un SMS (Jean-Luc 2026-12-11) */
    let texte = '', faits = 0, lus = 0, relance = false, relanceFait = false;
    const detail = []; /* mesure (2026-12-13) : durée, jetons écrits et lus du cache de chaque appel de l'IA, outils les plus lents */
    const LIMITE = +process.env.BARBARA_LIMITE_MS || 75000; /* jamais plus d'environ 1 min 15 d'attente (2026-12-13) */
    for (let tour = 0; tour < 8; tour++) {
      if (tour && Date.now() - tDebut > LIMITE) {
        log.error?.('[barbara] réponse arrêtée : plus de ' + Math.round(LIMITE / 1000) + ' s');
        texte = 'Je mets trop de temps à tout vérifier, je préfère m’arrêter là plutôt que de vous faire attendre. Pouvez-vous me reposer la question en plus court, ou en une seule chose à la fois ?';
        break;
      }
      const t1 = Date.now();
      if (flux) try { flux.etat({ tour }); } catch { /* */ }
      const r = await ia.converser({ system: sys, messages: msgs, tools: outils, effort: rapide || pointR ? 'low' : 'medium', maxTokens: 2500, rapide, eclair, surTexte });
      tIa += Date.now() - t1; tours++;
      detail.push({ ms: Date.now() - t1, ecrits: r.usage?.output_tokens || 0, cache: r.usage?.cache_read_input_tokens || 0, nouveaux: (r.usage?.input_tokens || 0) + (r.usage?.cache_creation_input_tokens || 0), vite: r.usage?.speed === 'fast', outils: (r.content || []).filter(b => b.type === 'tool_use').map(b => b.name) });
      const appels = (r.content || []).filter(b => b.type === 'tool_use');
      texte = (r.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim() || texte;
      if (!appels.length || r.stop_reason !== 'tool_use') {
        /* contrôle (Jean-Luc 2026-12-12, « note sur la fiche de Morgane » annoncée mais jamais préparée) : une action annoncée
           sans outil d'action réussi dans ce tour → on lui demande une fois d'appeler l'outil ou de corriger sa phrase */
        if (!lus && !pointR && !docs.length && !relanceFait && tour < 7 && affirmeFait(texte)) {
          /* contrôle (Jean-Luc 2026-12-12, « elle se trompe beaucoup ») : des chiffres, dates ou montants donnés sans AUCUN outil dans ce tour
             → on lui demande une fois de vérifier avec ses outils, ou de dire qu'elle ne sait pas */
          relanceFait = true;
          msgs.push({ role: 'assistant', content: r.content && r.content.length ? r.content : [{ type: 'text', text: texte || '…' }] });
          msgs.push({ role: 'user', content: '[Contrôle automatique, pas la personne] Ta réponse donne des chiffres, des dates, des heures ou des montants sans que tu aies appelé un seul outil dans cette réponse : ce n’est pas vérifié. Vérifie maintenant avec tes outils ; si l’information n’y est pas, dis simplement que tu ne sais pas. Ne parle pas de ce contrôle.' });
          continue;
        }
        if (!relance && tour < 7 && ((!faits && annonceAction(texte)) || annonceEnvoi(texte))) {
          relance = true;
          msgs.push({ role: 'assistant', content: r.content && r.content.length ? r.content : [{ type: 'text', text: texte || '…' }] });
          msgs.push({ role: 'user', content: annonceEnvoi(texte) && faits
            ? '[Contrôle automatique, pas la personne] Tu dis que c’est envoyé ou enregistré, mais tu n’envoies jamais rien toi-même : tu as seulement préparé une carte que la personne doit valider. Réécris ta réponse en le disant clairement. Ne parle pas de ce contrôle.'
            : '[Contrôle automatique, pas la personne] Ta réponse annonce une action faite, notée, envoyée ou préparée, mais tu n’as appelé aucun outil d’action dans cette réponse : rien n’a été fait. Appelle maintenant l’outil qui convient (proposer_… pour une carte à valider, retenir pour le carnet), ou réécris ta réponse sans prétendre que c’est fait. Ne parle pas de ce contrôle.' });
          continue;
        }
        break;
      }
      msgs.push({ role: 'assistant', content: r.content });
      const t2 = Date.now();
      /* outils lancés en même temps (vitesse) */
      lus += appels.length;
      if (flux) try { flux.etat({ outils: appels.map(a => a.name) }); } catch { /* */ }
      const res = await Promise.all(appels.map(async a => {
        let out; const tA = Date.now();
        try { out = await executer(a.name, a.input || {}, ctx); if (estAction(a.name) && !(out && out.erreur)) faits++; if (!(out && out.erreur)) montrerAuto(a.name, a.input || {}, out, ctx.actions); } catch (e) { log.error?.('[barbara]', a.name, e.message); out = { erreur: 'Source indisponible : ' + e.message }; }
        (detail[detail.length - 1].lents ||= []).push(a.name + ' ' + (Date.now() - tA) + ' ms');
        /* outil qui montre des images à l'IA (chercher_photos) */
        const { _blocs: blocs, ...reste } = out && Array.isArray(out._blocs) ? out : {};
        if (blocs) return { type: 'tool_result', tool_use_id: a.id, content: [{ type: 'text', text: JSON.stringify(reste) }, ...blocs] };
        return { type: 'tool_result', tool_use_id: a.id, content: typeof out === 'string' ? out : JSON.stringify(out ?? null) };
      }));
      tOutils += Date.now() - t2;
      msgs.push({ role: 'user', content: res });
      if (tour === 7) texte = texte || 'Je n’ai pas réussi à tout vérifier. Pouvez-vous préciser votre question ?';
    }
    /* toujours une action annoncée qui n'a pas eu lieu après la relance : on ne la laisse pas passer */
    if (annonceEnvoi(texte) || (!faits && annonceAction(texte))) texte = faits
      ? 'Je vous ai préparé la carte ci-dessous : rien n’est parti tant que vous ne l’avez pas validée.'
      : 'Je préfère être claire : rien n’a été fait ni envoyé pour l’instant. Dites-moi ce que vous voulez, je vous prépare la carte à valider.';
    const temps = { total: Date.now() - tDebut, preparation: tPrep, ia: tIa, appelsIa: tours, outils: tOutils, point: !!pointR, rapide, eclair, premierMot, appels: detail };
    log.info?.(`[barbara] ${temps.total} ms (préparation ${tPrep} ms${pointR ? ' avec le point du jour' : ''}, IA ${tIa} ms en ${tours} appel(s), données ${tOutils} ms, premiers mots à ${premierMot} ms, ${rapide ? 'rapide' : eclair ? 'fiable éclair' : 'fiable'}) ${detail.map((d, i) => `#${i + 1} ${d.ms} ms ${d.ecrits} jetons écrits, cache ${d.cache}/${d.cache + d.nouveaux}${d.vite ? ' ⚡' : ''}${d.lents ? ' [' + d.lents.join(', ') + ']' : ''}`).join(' · ')}`);
    /* réponse longue donnée morceau par morceau (Jean-Luc 2026-12-12) : le 1er tout de suite, les autres gardés par l'écran */
    const parts = decouperMorceaux(texte);
    /* question oui / non à la fin (marque [[ouinon]] ou forme reconnue) : gros boutons Oui / Non sous la réponse (Jean-Luc 2026-12-14),
       sauf si une carte à valider est déjà là (elle a ses boutons) ; réponse en morceaux : seulement sur le dernier */
    const oN = !(ctx.actions.propositions || []).length && (MARQUE_OUINON.test(texte) || questionOuiNon(parts[parts.length - 1]));
    return { ouiNon: oN && parts.length === 1, ouiNonFin: oN && parts.length > 1, texte: parts.length > 1 ? avecQuestion(parts[0]) : parts[0] || nettoyerTexte(texte), morceaux: parts.slice(1), ouvrir: ctx.actions.ouvrir || null, montrer: ctx.actions.montrer || null, dossier: ctx.actions.dossier || null, ms: temps.total, temps, propositions: ctx.actions.propositions, evoques: ctx.evoques.slice(-30) };
  }
  return { repondre, OUTILS };
}

/* outils qui FONT ou PRÉPARENT quelque chose (le reste ne fait que lire) */
/* fiche « … en préparation » montrée à côté de Barbara : la case qu'elle demande maintenant = la première qui manque, dans l'ordre */
function dossier(tete, lignes) {
  const items = lignes.map(([cle, label, v, aDemander, champ, brut]) => ({ cle, label, v: v || '', aDemander: !!aDemander && !v, ...(champ ? { champ, brut: brut || '' } : {}) }));
  const p = items.find(x => x.aDemander);
  return { ...tete, items, prochaine: p ? p.cle : '', prochaineLabel: p ? p.label : '' };
}
const uneParUne = d => d.prochaine ? `Pose UNE seule question à la fois, dans l’ordre de la fiche affichée à côté : maintenant « ${d.prochaineLabel.toLowerCase()} » (ex. « Commençons par ${d.prochaineLabel.toLowerCase()} : … ? »). La case clignote à l’écran.` : '';
/* numéro de devis dit ou tapé : « D-2026-0012 », « 2026-12 », « 12 », « numéro douze » déjà converti en chiffres par la dictée */
function numeroVa(numero, dit) {
  const n = String(numero || ''), d = String(dit || '').replace(/\D+/g, ' ').trim();
  if (!d) return false;
  const groupesN = n.match(/\d+/g) || [], groupesD = d.split(' ');
  if (groupesD.length === 1 && groupesD[0].length <= 5) return groupesN.length > 0 && +groupesN[groupesN.length - 1] === +groupesD[0];
  return n.replace(/\D/g, '').endsWith(d.replace(/\D/g, '')) || groupesD.every((g, i) => +g === +groupesN[groupesN.length - groupesD.length + i]);
}
/* sur ordinateur, l'écran de gauche montre ce dont on parle (Jean-Luc 2026-12-12 : « quoi que ce soit qu'on lui demande,
   que ça apparaisse sur la page de gauche ») : choisi d'après l'outil utilisé ; un écran ouvert exprès (ouvrir_ecran) passe avant */
function montrerAuto(nom, input, out, actions) {
  if (actions.montrer) return;
  const id = x => String(x || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  const un = (l, k) => Array.isArray(l) && l.length === 1 && l[0] && l[0][k] ? id(l[0][k]) : '';
  let lien = '';
  if (nom === 'dossier_client' || ['proposer_email', 'proposer_sms', 'proposer_rdv', 'proposer_note', 'proposer_appel', 'ecouter_appel'].includes(nom) || (nom === 'proposer_fiche_client' && input.clientId)) lien = input.clientId ? '#/clients/' + id(input.clientId) : '';
  else if (nom === 'chercher_client') { const c = Array.isArray(out) ? out : out?.clients; const i = un(c, 'id') || un(c, 'clientId'); lien = i ? '#/clients/' + i : ''; }
  else if (nom === 'devis') { const i = un(out?.devis, 'id'); lien = i ? '#/devis/' + i : '#/devis'; }
  else if (nom === 'demandes') { const l = out?.demandes || out?.opportunites || out; const i = un(l, 'demandeId') || un(l, 'id'); lien = i ? '#/demandes/' + i : '#/suivi'; }
  else if (nom === 'proposer_etape' || nom === 'proposer_attribution') lien = input.demandeId ? '#/demandes/' + id(input.demandeId) : '';
  else if (nom === 'agenda') { /* « montre-moi ma semaine » : la période demandée, en colonnes (un jour seul = en liste) */
    const ok = j => /^\d{4}-\d{2}-\d{2}$/.test(j || ''), du = ok(input.du) ? input.du : '', au = ok(input.au) ? input.au : du;
    lien = du ? '#/agenda/p/' + [du, au].sort().join('_') : '#/agenda';
  }
  else if (nom === 'factures') lien = '#/factures';
  else if (nom === 'statistiques') lien = '#/statistiques';
  else if (['mes_taches', 'proposer_tache', 'proposer_taches_liste', 'proposer_tache_faite', 'proposer_taches_supprimer', 'taches_confiees', 'proposer_tache_equipe'].includes(nom)) lien = '#/taches';
  else if (['stock', 'valeur_stock', 'proposer_sortie_stock', 'proposer_ranger_stock'].includes(nom)) lien = '#/stocks/voir';
  else if (['mes_emails', 'lire_email', 'proposer_reponse_email'].includes(nom)) lien = '#/gmail';
  else if (nom === 'point_du_jour') lien = '#/';
  if (lien && LIEN_OK.test(lien)) actions.montrer = { lien };
}
function estAction(nom) { return /^proposer_|^retenir$/.test(nom); }
/* réponse qui affirme des faits précis (chiffres, heures, montants, dates) : à vérifier si aucun outil n'a été appelé */
function affirmeFait(t) {
  const x = String(t || '');
  return /\d/.test(x.replace(/\b(19|20)\d\d\b/g, '')) || /\b(euros?|€)\b/i.test(x) || /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b/i.test(x);
}
/* Barbara n'envoie jamais rien elle-même : « j'ai envoyé », « c'est envoyé », « je l'ai envoyé »… sont toujours faux */
function annonceEnvoi(t) {
  return /\b(j[’']ai (bien |déjà )?(envoyé|expédié|transmis)|je l[’']ai (bien |déjà )?(envoyé|expédié|transmis)|c[’']est (bien )?(envoyé|parti)|(l[’']e-?mail|le mail|le sms|le message|le devis)\b[^.?!]{0,30}\b(est|a été) (bien )?(envoyée?|partie?))/i.test(String(t || ''));
}
/* phrase qui annonce une action faite / préparée (« j'ai noté », « c'est fait », « la carte est prête à valider »…) */
function annonceAction(t) {
  return /\b(j[’']ai (bien |aussi |déjà )?(noté|ajouté|préparé|créé|enregistré|retenu|mis à jour|envoyé|programmé|déplacé|annulé|retiré|sorti|rangé|attribué|confié|transmis|consigné|inscrit)|je l[’']ai (bien )?(noté|ajouté|retenu|enregistré|envoyé|préparé|inscrit)|c[’']est (bien )?(noté|fait|enregistré|retenu|préparé)|(carte|note|tâche|rendez-vous|devis)\b[^.?!]{0,50}\b(prête?s?|préparée?s?|à valider|ci-dessous|à confirmer))/i.test(String(t || ''));
}

/* réponses longues en morceaux (Jean-Luc 2026-12-12) : « je vais vous parler de ça… c'est clair ? je répète, ou je passe à la suite ? »
   Barbara sépare ses sujets par une ligne [[suite]] ; si elle l'oublie sur un très long texte, on coupe par paragraphes. */
const QUESTION_SUITE = 'C’est clair ? Je répète, ou je passe à la suite ?';
const DERNIERE_QUESTION = /\n*[^\n]*\b(c.est clair|je (vous )?(le )?r[ée]p[èe]te|(je )?passe (à|a) la suite|on continue)\b[^\n]*\?\s*$/i;
function decouperMorceaux(t) {
  const brut = String(t || '');
  let parts = brut.split(/\n?[ \t]*\[\[\s*suite\s*\]\][ \t]*\n?/i).map(x => nettoyerTexte(x.replace(DERNIERE_QUESTION, ''))).filter(Boolean);
  if (parts.length < 2) {
    const net = nettoyerTexte(brut);
    const paras = net.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
    if (net.length <= 900 || paras.length < 3) return [nettoyerTexte(brut.replace(/\[\[\s*suite\s*\]\]/gi, ''))];
    /* paragraphes regroupés en morceaux d'environ 450 caractères */
    parts = [];
    for (const p of paras) { const der = parts[parts.length - 1]; if (der && der.length + p.length < 450) parts[parts.length - 1] = der + '\n\n' + p; else parts.push(p); }
    if (parts.length < 2) return [net];
    parts[0] = `Je vais vous le dire en ${parts.length} parties.\n\n` + parts[0];
  }
  return parts.slice(0, 12);
}
const avecQuestion = t => String(t || '').trim() + '\n\n' + QUESTION_SUITE;

/* question qui attend oui ou non ? Barbara met [[ouinon]] (prompt) ; si elle l'oublie, on reconnaît la forme de la DERNIÈRE phrase :
   « Je l'envoie ? », « Voulez-vous… ? », « Est-ce que… ? », « On y va ? »… mais pas « Quelle date ? », « Combien… ? », « Tableau ou liste ? »,
   ni « Pouvez-vous me donner le numéro ? » (c'est une demande de renseignement). */
const MARQUE_OUINON = /\[\[\s*oui\s*\/?\s*non\s*\]\]/i;
function questionOuiNon(t) {
  const x = String(t || '').replace(MARQUE_OUINON, '').trim();
  if (!/\?\s*$/.test(x)) return false;
  const phrases = x.replace(/\s+/g, ' ').split(/(?<=[.!?:…])\s+|\n/).map(p => p.trim()).filter(Boolean);
  let q = (phrases[phrases.length - 1] || '').replace(/^[-–—•*\s]+/, '');
  const n = q.toLowerCase().replace(/[’`]/g, "'").normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(quel|quelle|quels|quelles|lequel|laquelle|lesquels|lesquelles|combien|quand|comment|pourquoi|quoi|ou)\b|^(que|qu'|qui)\b|\b(pour|a|avec|de|chez) qui\b/.test(n.replace(/\boui ou non\b/g, ''))) return false;
  if (/^(pouvez|pourriez|peux|pourrais)[- ](vous|tu) (me|m') ?(donner|dire|preciser|indiquer|envoyer|rappeler|epeler|ecrire|redire|communiquer)/.test(n)) return false;
  return /^(et |alors |donc |d'accord,? |tres bien,? |parfait,? |c'est note,? )?(est-ce|est ce|n'est-ce|voulez|souhaitez|desirez|preferez|dois|puis|peux|pouvez|faut|avez|as-tu|etes|es-tu|veux|vous |je |j'|on |tu |nous |il |elle |c'est|ca |cela |ce |le |la |les |l')/.test(n)
    || /^[a-z']+-(vous|je|tu|on|il|elle|nous|t-il|t-elle|t-on)\b/.test(n);
}

/* la réponse est lue à voix haute : on retire ce qui se lit mal (markdown, liens) */
function nettoyerTexte(t) {
  return String(t || '').replace(/\n?[ \t]*\[\[\s*oui\s*\/?\s*non\s*\]\][ \t]*/gi, '').replace(/\*\*|__|`/g, '').replace(/^#{1,6}\s*/gm, '').replace(/^\s*[*•]\s+/gm, '- ').replace(/https?:\/\/\S+/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { questionOuiNon, decouperMorceaux, QUESTION_SUITE, numeroVa, createBarbara, systeme, nettoyerTexte, OUTILS, LIEN_OK, annonceAction, affirmeFait, annonceEnvoi };
