// Couche de traduction de l'interface, PARTAGÉE entre le navigateur et les
// tests Node (même mécanique que src/learn-core.js : chargé en <script src>
// classique dans index.html, et en require() côté test).
//
// Le français est la langue SOURCE, complète par construction (voir AGENTS.md :
// "Tout est en français"). Les autres langues sont des COUCHES PAR-DESSUS,
// partielles par nature : une clé absente d'une langue retombe sur le
// français plutôt que d'afficher un vide — ajouter une langue est donc
// incrémental, jamais bloquant.
//
// Ce que ce fichier NE traduit PAS, par choix documenté :
//   - le contenu des articles (RSS, Wikipédia) : ce n'est pas un texte
//     d'interface, et aucune traduction automatique n'est appelée (voir
//     AGENTS.md, "aucun appel à un tiers non choisi") ;
//   - relTime() (src/lib.js) : les dates relatives restent en français quelle
//     que soit LANG, pour ne pas faire diverger une fonction pure déjà testée
//     et utilisée partout (cartes, liste de blocage). À reprendre séparément
//     si une vraie i18n des dates est voulue.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SwiperI18n = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const LANGS = ["fr", "en"];

  const STRINGS = {
    fr: {
      "meta.title": "SwiperNews — apprendre & actus en swipe",

      "orient.title": "SwiperNews est fait pour le portrait.",
      "orient.body": "Remets ton téléphone à la verticale pour swiper.",

      "app.h1": "SwiperNews — apprendre et suivre l'actualité en swipe",

      "top.reload.title": "Rafraîchir les articles",
      "top.reload.aria": "Rafraîchir",
      "top.settings.title": "Sources, centres d'intérêt et réglages",
      "top.settings.aria": "Réglages",
      "top.feed.aria": "Fil d'articles",
      "top.history.title": "Les articles que le fil garde en mémoire",
      "top.history.aria": "Liste des articles",
      "top.saved.title": "Tes articles enregistrés",
      "top.saved.aria": "Enregistrés",
      "top.menu.title": "Menu",
      "top.menu.aria": "Menu",

      "menu.title": "Menu",
      "menu.stats": "Mon activité",
      "menu.changelog": "Nouveautés",
      "menu.github": "Code source sur GitHub ↗",
      "menu.d.settings": "Sources, Wikipédia, affichage…",
      "menu.d.hist": "Retrouver un article déjà passé",
      "menu.d.saved": "Les articles que tu as gardés",
      "menu.d.listen": "Ton fil lu à voix haute",
      "menu.d.stats": "Combien de cartes tu as parcourues",
      "menu.d.changelog": "Ce qui a changé dans l'app",
      "setgrp.sources.t": "📰 Mes sources",
      "setgrp.sources.d": "Sites, chaînes YouTube et comptes à suivre",
      "setgrp.wiki.t": "🎓 Wikipédia",
      "setgrp.wiki.d": "Combien d'articles, et sur quels thèmes",
      "setgrp.mute.t": "🚫 Mots masqués",
      "setgrp.mute.d": "Ne plus voir certains sujets",
      "setgrp.display.t": "🎨 Affichage",
      "setgrp.display.d": "Langue, couleurs, onglets, cartes, vidéos, pauses",
      "setgrp.reading.t": "📖 Lecture et écoute",
      "setgrp.reading.d": "Ouverture des articles, voix, notifications",
      "setgrp.backup.t": "💾 Sauvegarde",
      "setgrp.backup.d": "Exporter ou importer tous tes réglages",

      "changelog.title": "Nouveautés",
      "changelog.sub": "Ce qui a changé dans SwiperNews.",
      "changelog.version": "Version {v}",
      "changelog.v290.item1":
        "↔️ Trois positions en haut : Articles | Tout | Vidéos. Pousse le fil vers la droite pour n'avoir que des articles, vers la gauche pour n'avoir que des vidéos (depuis « Tout »).",
      "nature.articles": "📰 Articles",
      "nature.tout": "Tout",
      "nature.videos": "▶ Vidéos",
      "nature.prefs": "Onglets du fil",
      "changelog.v357.item1":
        "Sur Android, SwiperNews peut préparer les résumés IA des cinq prochains articles quand l’application passe en arrière-plan.",
      "changelog.v356.item1":
        "Dans Réglages → Affichage, choisissez quels onglets du fil afficher : Articles, Tout et Vidéos.",
      "empty.nature-articles.title": "Aucun article",
      "empty.nature-articles.msg":
        "Aucune actu à afficher pour l'instant. Repasse sur « Tout » ou actualise.",
      "empty.nature-videos.title": "Aucune vidéo",
      "empty.nature-videos.msg":
        "Aucune vidéo dans ton fil. Ajoute une chaîne YouTube dans les sources, ou repasse sur « Tout ».",
      "changelog.v289.item1":
        "🔖 Enregistrés : retirer un article demande maintenant un second appui sur ✕ pour confirmer, et un article reçu par « Partager » récupère son image.",
      "changelog.v288.item1":
        "🔗 Partager vers SwiperNews : depuis ton navigateur, le bouton Partager > SwiperNews met un article de côté dans « Enregistrés », à lire plus tard (app web installée ou APK).",
      "changelog.v286.item1":
        "➕ Sources : ajoute un sous-reddit (r/france), un compte ou mot-dièse Mastodon, un compte Bluesky ou une communauté Lemmy en tapant simplement son nom. Une aide « Que peut-on ajouter ? » liste toutes les façons d'ajouter une source, avec des exemples.",
      "changelog.v285.item1":
        "🔊 Écouter le fil lit maintenant le détail de chaque carte en entier, pas seulement son titre — et ne prononce plus les emoji.",
      "changelog.v284.item1":
        "🔊 Écouter le fil : depuis le menu, l'app lit à voix haute chaque carte puis passe toute seule à la suivante. Swipe pour sauter, touche « Arrêter l'écoute » pour couper.",
      "changelog.v284.item2":
        "🚫 Mots masqués : dans les réglages, ajoute les mots ou sujets que tu ne veux plus voir — les articles qui en parlent disparaissent du fil.",
      "changelog.v284.item3":
        "🧘 Pause douce (optionnelle) : tous les 25, 50 ou 100 cartes dans la journée, l'app te propose de faire une pause. À activer dans les réglages.",

      "listen.start": "Écouter le fil",
      "listen.stop": "Arrêter l'écoute",
      "listen.failed": "Lecture à voix haute impossible sur cet appareil",
      "listen.end": "Fin du fil — écoute terminée",

      "mute.title": "🚫 Mots masqués",
      "mute.sub":
        "Les articles qui contiennent un de ces mots disparaissent du fil. Ajoute * à la fin pour couvrir aussi les variantes (chat* → chats).",
      "mute.placeholder": "Un mot, ou plusieurs séparés par des virgules",
      "mute.add": "Masquer",
      "mute.remove": "Ne plus masquer « {w} »",

      "pause.label": "Pause douce",
      "pause.desc.off": "Jamais : le fil défile sans interruption.",
      "pause.desc.25": "Te propose une pause toutes les 25 cartes de la journée.",
      "pause.desc.50": "Te propose une pause toutes les 50 cartes de la journée.",
      "pause.desc.100": "Te propose une pause toutes les 100 cartes de la journée.",
      "pause.opt.off": "Non",
      "autoplay.label": "Lecture auto des vidéos",
      "autoplay.desc.off": "Tu lances chaque vidéo toi-même avec ▶.",
      "autoplay.desc.on":
        "Dans les modes Vidéos (filtre ou onglet Vidéos), la vidéo démarre après le swipe.",
      "autoplay.opt.off": "Non",
      "autoplay.opt.on": "Oui",
      "autoplay.delay.label": "Délai avant lecture",
      "autoplay.delay.desc":
        "Temps d'attente après le swipe avant le lancement de la vidéo.",
      "autoplay.delay.opt.0": "0 s",
      "autoplay.delay.opt.500": "0,5 s",
      "autoplay.delay.opt.1000": "1 s",
      "autoplay.delay.opt.2000": "2 s",
      "autoplay.delay.opt.3000": "3 s",
      "autoplay.delay.opt.5000": "5 s",
      "listen.rate.label": "Vitesse de la voix",
      "listen.rate.desc": "Pour « Écouter le fil » (application Android).",
      "listen.sleep.label": "Minuteur d'arrêt",
      "listen.sleep.desc.off": "Jamais : l'écoute va jusqu'à la fin de la file.",
      "listen.sleep.desc": "L'écoute s'arrête toute seule au bout de {m} minutes.",
      "listen.sleep.opt.off": "Non",
      "listen.slept": "Minuteur écoulé — écoute arrêtée",
      "listen.word.info": "info",
      "listen.word.infos": "infos",
      "listen.word.minute": "minute",
      "listen.word.minutes": "minutes",
      "listen.intro": "{n} {i}, environ {m} {u}.",
      "listen.opts.title": "Réglages de l'écoute",
      "listen.opts.todl": "à télécharger",
      "listen.opts.nomodel": "modèle absent",
      "listen.mode.feed.sub.ia":
        "Dans l'ordre, Wikipédia comprise. Les actus sont résumées par l'IA.",
      "listen.mode.flash.sub.ia":
        "Les actus récentes pas encore lues, résumées par l'IA, environ {m} min.",
      "listen.mode.title": "Écouter",
      "listen.mode.feed": "Écouter le fil entièrement",
      "listen.mode.feed.sub":
        "Les cartes de votre fil, dans l'ordre, Wikipédia comprise.",
      "listen.mode.flash": "Uniquement le flash info",
      "listen.mode.flash.sub": "Les actus récentes pas encore lues, environ {m} min.",
      "listen.mode.cancel": "Fermer",
      "listen.flash.none": "Rien de neuf à écouter pour l'instant",
      "listen.flashsrc.label": "Sources du flash info",
      "listen.flashsrc.desc.all":
        "Toutes les sources cochées. Touchez pour n'en garder que certaines.",
      "listen.flashsrc.desc.n": "{n} source(s) choisie(s) pour le flash info.",
      "listen.flashsrc.btn": "Choisir",
      "listen.flashsrc.sub":
        "Coche les sources à lire dans le flash info — plusieurs, si tu veux. Aucune cochée : elles y sont toutes. Le fil, lui, n'est pas touché.",
      "listen.flashsrc.done": "Valider",
      "listen.mode.flash.src": "Sur {n} source(s) choisie(s).",
      "listen.flash.intro": "Flash info : {n} {i}, environ {m} {u}.",
      "listen.flash.label": "Durée du flash info",
      "listen.flash.desc":
        "Les actus récentes pas encore lues, pendant environ {m} minutes — sans vidéos ni Wikipédia.",
      "listen.voice.label": "Voix de la lecture",
      "listen.voice.fallback":
        "Voix naturelle indisponible, voix du téléphone utilisée. {d}",
      "listen.voice.desc.system": "La voix du téléphone.",
      "listen.voice.desc.siwis": "Voix féminine claire, hors ligne (en français).",
      "listen.voice.desc.tom": "Voix masculine, hors ligne (en français).",
      "listen.voice.opt.system": "Système",
      "listen.voice.opt.siwis": "Siwis",
      "listen.voice.opt.tom": "Tom",
      "listen.voice.missing":
        "Cette voix n'est pas encore sur l'appareil : la voix du téléphone est utilisée en attendant.",
      "listen.voice.get": "Télécharger la voix ({m} Mo)",
      "listen.voice.getting": "Téléchargement… {p} %",
      "listen.voice.installing": "Installation…",
      "listen.voice.cancel": "Annuler",
      "listen.voice.ready": "Voix installée.",
      "listen.voice.remove": "Supprimer cette voix",
      "listen.voice.err.space": "Pas assez de place sur l'appareil pour cette voix.",
      "listen.voice.err.net": "Téléchargement interrompu — réessayez.",
      "listen.voice.err.invalid": "Fichier de voix invalide, il n'a pas été installé.",
      "listen.voice.credit":
        "Siwis : Piper, corpus SIWIS (CC BY 4.0, Université d'Édimbourg). Tom : Piper, licence AGPL-3.0 (Tjiho).",
      "listen.flashmode.label": "Lecture des actus",
      "listen.flashmode.opt.extrait": "Extraits",
      "listen.flashmode.opt.ia": "Résumé IA",
      "listen.flashmode.desc.extrait":
        "Le titre et le début de l'extrait de chaque article, pour le flash info comme pour le fil.",
      "listen.flashmode.desc.ia":
        "Chaque actu est résumée en deux phrases par l'IA, sur l'appareil, pour le flash info comme pour le fil. Les articles Wikipédia sont lus tels quels. Plus lent, et le téléphone chauffe un peu plus.",
      "listen.flashmode.desc.missing":
        "Il faut d'abord installer le modèle de résumé : ouvrez un article et touchez ✨. En attendant, les extraits sont lus.",
      "listen.flashmode.fallback":
        "Modèle de résumé absent : les extraits sont lus à la place.",
      "listen.flash.intro.ia": "Flash info en résumé : {n} {i}, environ {m} {u}.",
      "listen.pill.aria": "Contrôles de l'écoute",
      "listen.ctl.prev": "Article précédent",
      "listen.ctl.next": "Article suivant",
      "listen.ctl.pause": "Pause",
      "listen.ctl.play": "Reprendre",
      "listen.sysvoice.label": "Voix du téléphone",
      "listen.sysvoice.desc":
        "Plusieurs voix sont installées : touchez-en une pour l'entendre et la choisir.",
      "listen.sysvoice.desc.cur": "Voix choisie : {n}",
      "listen.sysvoice.default": "Défaut",
      "listen.sysvoice.n": "Voix {n}",
      "listen.sysvoice.sample": "Bonjour, voici cette voix.",
      "changelog.v335.item1":
        "Menu et réglages plus simples : chaque entrée du menu dit ce qu'elle ouvre, et les réglages sont rangés en six sections repliables.",
      "changelog.v334.item1":
        "Un sujet, une carte : quand plusieurs de tes sources couvrent le même événement, tu ne le vois plus qu'une fois, avec une pastille « N sources » pour lire les autres versions. Désactivable dans Sources.",
      "changelog.v332.item1":
        "Vidéos : en revenant dans l'app (après avoir répondu à un message, par exemple), la vidéo reprend là où elle en était.",
      "changelog.v327.item1":
        "Vidéos : nouveau délai « 0 s » pour la lecture auto (Réglages) — le swipe enchaîne directement la vidéo suivante.",
      "changelog.v327.item2":
        "Pendant une vidéo, touchez l'écran pour voir la chaîne, la date de publication et le bouton partager.",
      "changelog.v327.item3":
        "Corrigé : en rouvrant l'app après une longue absence, le fil ne montre plus uniquement des vidéos YouTube.",
      "changelog.v323.item1":
        "Flash info : vous pouvez maintenant choisir les sources lues (Écouter, Réglages de l'écoute, Sources du flash info).",
      "changelog.v322.item1":
        "Résumé IA d'un article : « Écouter le résumé » utilise maintenant la voix du téléphone choisie dans les réglages d'écoute.",
      "changelog.v321.item1":
        "Écoute : quand votre téléphone propose plusieurs voix (Samsung, Google…), vous pouvez choisir laquelle lit le fil — par exemple la voix masculine — dans les réglages d'écoute, avec un échantillon à chaque toucher.",
      "changelog.v320.item1":
        "Écoute : les chiffres, pourcentages, euros, heures, siècles et abréviations (M., Dr, St, etc.) sont maintenant lus en toutes lettres — « 3 000 » se dit « trois mille », « XIXe » « dix-neuvième ».",
      "changelog.v318.item1":
        "Écoute (Android) : les voix d'essai Kokoro, Supertonic et Tjiho sont retirées ; il reste Siwis et Tom.",
      "changelog.v317.item1":
        "Écoute (Android) : Kokoro est retirée. Nouvelle voix française à essayer dans les réglages, Supertonic (féminine ou masculine, 130 Mo), plus naturelle que Siwis et Tom.",
      "changelog.v316.item1":
        "Voix naturelles (Android) : Jessica et Pierre sont retirées. Deux nouvelles voix françaises à essayer dans les réglages : Tom et Kokoro (modèle plus récent, plus expressif mais plus lourd).",
      "changelog.v314.item1":
        "Le résumé IA vaut maintenant aussi pour « Écouter le fil » (les actus ; Wikipédia est lu tel quel).",
      "changelog.v314.item2":
        "Écoute (Android) : pause, article précédent et suivant directement dans l'app, en plus de la notification.",
      "changelog.v313.item1":
        "Flash info en résumé IA (Android) : chaque actu est résumée en deux phrases par le modèle installé sur l'appareil, à partir de la page de l'article. À choisir dans les réglages ou dans la feuille « Écouter ».",
      "changelog.v309.item1":
        "Écouter le fil (Android) : des voix naturelles qui fonctionnent hors ligne — Siwis, Jessica ou Pierre — à télécharger depuis les réglages (environ 70 à 80 Mo). La voix du téléphone reste le choix par défaut.",
      "changelog.v307.item1":
        "Nouveau « flash info » (Android), proposé quand on touche « Écouter le fil » : une revue de presse parlée de 5, 10 ou 20 minutes, avec les actus récentes que vous n'avez pas encore lues. Ce que vous avez entendu est marqué comme lu.",
      "changelog.v306.item1":
        "Écouter le fil (Android) : vitesse de la voix réglable, minuteur d'arrêt (15, 30 ou 60 min) et une courte annonce au début (nombre d'infos, durée).",
      "changelog.v305.item1":
        "Application Android : « Écouter le fil » continue téléphone posé, écran éteint. Une notification permet de mettre en pause, passer à l'article suivant ou précédent, ou arrêter — les boutons du casque aussi.",
      "changelog.v303.item1":
        "Le bouton ✨ résume aussi les vidéos YouTube, à partir de leurs sous-titres (s'il y en a).",
      "changelog.v301.item1":
        "Application Android : un bouton ✨ sur la carte résume l'article sur l'appareil, sans ouvrir la page (le modèle de résumé doit être installé).",
      "changelog.v300.item1":
        "Le filtre Tout / Vidéos / Articles de la feuille Sources est retiré : il faisait doublon avec le sélecteur en haut du fil (balayage horizontal).",
      "changelog.v299.item1":
        "Lecture auto : elle marche aussi avec l'onglet Vidéos (balayage horizontal), pas seulement avec le filtre.",
      "changelog.v298.item1":
        "Lecture auto : en mode Vidéos, la vidéo se lance 0,5 s après le swipe (réglage Lecture auto des vidéos, désactivé par défaut).",
      "pause.title": "🧘 Une pause ?",
      "pause.msg":
        "Tu as déjà parcouru {n} cartes aujourd'hui. Le fil sera encore là plus tard.",
      "pause.stop": "J'arrête là",
      "pause.continue": "Continuer encore un peu",
      "pause.bye": "Bonne pause ! Tu peux fermer cet onglet.",

      "changelog.v276.item1":
        "🔔 Toucher une notification « du neuf » ouvre maintenant le fil sur la carte de l'article annoncé, plutôt que le lecteur directement — à vous de swiper ou de la toucher.",
      "changelog.v272.item1":
        "🔄 Corrige aussi le cas où Wikipédia s'affichait en premier puis se faisait remplacer par une actu — même sur un fil tout neuf, sans lien avec une réouverture.",
      "changelog.v271.item1":
        "🔄 Réouvrir l'app après une longue pause ne fait plus disparaître d'un coup l'article en cours : un écran de chargement s'affiche le temps que le fil neuf soit prêt.",
      "changelog.v266.item1":
        "📱 Corrige une grande bande noire en bas des cartes sur iPhone installée en PWA (bug iOS entre la barre d'état colorée et la hauteur d'écran).",
      "changelog.v265.item1":
        "📱 Sur iPhone installée en PWA, la barre d'état reprend maintenant les couleurs de l'app au lieu de rester blanche, et l'écran d'accueil affiche le bon nom court.",
      "changelog.v263.item1":
        "📱 Correctif : sur un écran large déplié (pliant, tablette) en paysage, l'app pouvait à tort demander de repasser en portrait.",
      "changelog.v262.item1":
        "🔔 Notifications de nouveaux articles disponibles sur le web/PWA (Chrome/Edge, une fois l'app installée) — plus seulement dans l'app Android.",
      "changelog.v262.item2":
        "🔗 Un lien de source partagé s'ajoute maintenant automatiquement aussi dans le navigateur ou la PWA, pas seulement dans l'app Android.",
      "changelog.v256.item1":
        "📱 Écrans larges couchés (pliant déplié, tablette, ordinateur) : le fil garde sa colonne et la liste des articles s'installe à gauche, toujours visible — plus besoin d'ouvrir un panneau pour revenir en arrière. Le téléphone couché, lui, demande toujours de se remettre à la verticale.",
      "changelog.v252.item1":
        "🧠 Mémoire de lecture plus fiable : l'article sur lequel tu refermes l'app compte désormais comme lu, et le fil retient beaucoup plus longtemps ce que tu as déjà vu — moins de redites.",
      "changelog.v239.item1":
        "🔔 App Android : notifications de nouveaux articles (à activer dans les réglages) — une alerte quand une source suivie publie, même l'app fermée.",
      "changelog.v238.item1":
        "🔖 Enregistrer et partager marchent maintenant à plusieurs articles par carte — chaque ligne a ses propres icônes.",
      "changelog.v237.item1":
        "🫧 La barre du haut se floute derrière elle et s'efface toute seule au bout de 3 s — le temps de viser un bouton, pas plus.",
      "changelog.v233.item1":
        "🎚️ Le filtre vidéo des sources devient un choix à 3 : tout, vidéos seulement, ou articles (actus + Wikipédia, sans les vidéos).",
      "changelog.v224.item1":
        "🗂️ Choisis combien d'articles apparaissent par carte (1 à 5), dès l'accueil ou dans les réglages.",
      "changelog.v223.item1":
        "⬅️ Correctif (Android) : le retour sans panneau ouvert ne faisait plus rien. Il quitte maintenant l'app, avec un double appui pour confirmer.",
      "changelog.v222.item1":
        "📊 Mon activité distingue maintenant les cartes défilées des articles vraiment ouverts — un onglet pour choisir.",
      "changelog.v222.item2":
        "🎨 Réglages : le doublon « Thème » / « Couleurs » a disparu, un seul titre.",
      "changelog.v221.item1":
        "🔎 Plus besoin de connaître l'URL RSS d'un site : colle son adresse, l'app trouve le flux toute seule.",
      "changelog.v221.item2":
        "📚 Le catalogue de sources suggérées s'agrandit et se range par catégorie (tech, sciences, sport, économie, régional…).",
      "changelog.v220.item1":
        "⚙️ Les centres d'intérêt s'enregistrent maintenant dès que tu coches une case, sans devoir valider tout en bas du panneau.",
      "changelog.v220.item2":
        "🌐 Correctif : changer de langue dans les réglages pouvait bloquer le fil dans l'ancienne langue.",
      "changelog.v218.item1":
        "🆕 Cette page : à chaque mise à jour, un résumé de ce qui a changé.",
      "changelog.v218.item2":
        "🎨 Un troisième thème de couleurs, « Bleuté », entre Flamme et Sobre.",
      "changelog.v218.item3":
        "📤 Réglages : export et import de toute la configuration en un seul fichier.",
      "changelog.v218.item4":
        "↻ Le bouton Actualiser est sorti du menu, à un seul geste dans la barre du haut.",
      "changelog.v218.item5":
        "💾 L'export de tes sources ou réglages ouvre le vrai sélecteur d'enregistrement du système.",

      "stats.title": "Mon activité",
      "stats.sub": "Ton activité dans l'app, par période.",
      "stats.hour": "Cette heure",
      "stats.day": "Aujourd'hui",
      "stats.week": "Cette semaine",
      "stats.month": "Ce mois-ci",
      "stats.year": "Cette année",
      "stats.metricLabel": "Choisir l'activité",
      "stats.metric.cards": "Cartes défilées",
      "stats.metric.opens": "Articles ouverts",
      "stats.unit.cards": "cartes",
      "stats.unit.opens": "articles",
      "stats.periodLabel": "Choisir la période",
      "stats.tab.hour": "Heure",
      "stats.tab.day": "Jour",
      "stats.tab.week": "Semaine",
      "stats.tab.month": "Mois",
      "stats.tab.year": "Année",
      "stats.hourShort": "{h}h",
      "stats.wd.0": "Lun",
      "stats.wd.1": "Mar",
      "stats.wd.2": "Mer",
      "stats.wd.3": "Jeu",
      "stats.wd.4": "Ven",
      "stats.wd.5": "Sam",
      "stats.wd.6": "Dim",
      "stats.monthWeek": "S{n}",
      "stats.mo.0": "Jan",
      "stats.mo.1": "Fév",
      "stats.mo.2": "Mar",
      "stats.mo.3": "Avr",
      "stats.mo.4": "Mai",
      "stats.mo.5": "Juin",
      "stats.mo.6": "Juil",
      "stats.mo.7": "Août",
      "stats.mo.8": "Sep",
      "stats.mo.9": "Oct",
      "stats.mo.10": "Nov",
      "stats.mo.11": "Déc",
      "stats.barAria": "{label} : {n} {unit}",
      "stats.readout": "{label} : {n} {unit}",
      "stats.readoutHint": "Touche une barre pour voir le détail",
      "stats.chart.aria.hour": "{metric} par tranche de 15 minutes, heure en cours",
      "stats.chart.aria.day": "{metric} par heure, aujourd'hui",
      "stats.chart.aria.week": "{metric} par jour, cette semaine",
      "stats.chart.aria.month": "{metric} par semaine, ce mois-ci",
      "stats.chart.aria.year": "{metric} par mois, cette année",
      "stats.table.show": "Voir les données",
      "stats.table.hide": "Masquer les données",
      "stats.table.caption": "{metric} par période — {period}",
      "stats.table.period": "Période",
      "stats.cmp.ref.hour": "à l'heure précédente",
      "stats.cmp.ref.day": "à hier",
      "stats.cmp.ref.week": "à la semaine dernière",
      "stats.cmp.ref.month": "au mois dernier",
      "stats.cmp.ref.year": "à l'année dernière",
      "stats.cmp.flat": "Aucune évolution par rapport {ref}",
      "stats.cmp.upAbs": "+{n} par rapport {ref}",
      "stats.cmp.downAbs": "-{n} par rapport {ref}",
      "stats.cmp.upPct": "+{n} % par rapport {ref}",
      "stats.cmp.downPct": "-{n} % par rapport {ref}",
      "stats.reset": "Réinitialiser mes statistiques",
      "stats.reset.confirm": "Confirmer ? Tout sera perdu",

      "hist.title": "Liste des articles",
      "hist.sub": "{n} articles gardés sous la main. Touche-en un pour y revenir.",
      "hist.subEmpty": "Rien en mémoire pour l'instant.",
      "hist.empty": "Le fil n'a encore rien chargé.",
      "hist.gone": "Cet article n'est plus dans le fil",
      "hist.hideSeen": "Cacher les articles déjà lus du fil",
      "hist.seenBadge": "Lu",
      // Volet du paysage large : la même liste que « hist.* », mais dans une
      // colonne de ~300 px — d'où un sous-titre réduit au décompte, là où
      // "hist.sub" tient sur la largeur d'une feuille.
      "volet.count": "{n} articles",

      "saved.title": "Enregistrés",
      "sujet.title": "Le même sujet ailleurs",
      "sujet.sub": "{n} sources en parlent",
      "sujet.pill": "{n} sources",
      "sujet.pillAria": "Ce sujet est couvert par {n} sources : voir les autres versions",
      "saved.sub": "{n} articles enregistrés. Touche-en un pour l'ouvrir.",
      "saved.subEmpty": "Rien d'enregistré pour l'instant.",
      "saved.empty": "Enregistre une carte pour la retrouver ici.",
      "saved.removeAria": "Retirer des enregistrés",
      "saved.removeConfirmAria": "Confirmer le retrait des enregistrés ?",

      "about.version": "Version {v}",
      "about.contact.label": "Nous contacter",

      "rail.share.aria": "Partager cet article",
      "rail.share.title": "Partager",
      "rail.sum.aria": "Résumer cet article sur l'appareil",
      "rail.sum.title": "Résumer",
      "toast.summaryFail": "Impossible de lancer le résumé.",
      "rail.save.titleOn": "Retirer des enregistrés",
      "rail.save.titleOff": "Enregistrer cet article",

      "hint.swipe": "Swipe",

      "demobadge.text": "Wikipédia injoignable — articles de démo",

      "state.loading": "Chargement de ton fil…",
      "state.emptyDefault.title": "Aucun article",
      "state.retry": "↻ Réessayer",
      "state.openSettings": "Ouvrir les réglages",

      "feed.loadingMore": "Chargement de nouveaux articles…",

      "empty.noFeeds.title": "Aucune source active",
      "empty.noFeeds.msg":
        "Coche ou ajoute un flux RSS, importe tes sources (OPML / JSON), ou remets des articles Wikipédia dans le fil avec le bouton 🎓.",
      "empty.unavailable.title": "Fil indisponible",
      "empty.unavailable.msg":
        "Ni tes flux ni Wikipédia n'ont répondu (hors-ligne, ou proxy indisponible). Réessaie, ou vérifie tes sources.",

      "welcome.aria": "Bienvenue sur SwiperNews",
      "welcome.title": "Bienvenue sur SwiperNews",
      "welcome.pitch":
        "✨ Le swipe qui rend plus malin. Un seul fil : tes actus, et entre elles des articles Wikipédia qui t'apprennent un truc que tu ne connaissais pas.",
      "welcome.interests.sub":
        "Choisis les thèmes qui t'intéressent — ou aucun, pour un peu de tout. Modifiable à tout moment depuis les réglages ⚙.",
      "welcome.start": "C'est parti →",

      "age.label": "👤 Tu as",
      "age.desc.major":
        "Plus de 15 ans : les sources d'actu généralistes proposées par défaut.",
      "age.desc.minor":
        "Moins de 15 ans : des sources pensées pour les plus jeunes, à la place des sources par défaut.",
      "age.opt.major": "+ de 15 ans",
      "age.opt.minor": "- de 15 ans",

      "sheet.aria": "Réglages de ton fil",
      "sheet.title": "Ton fil",
      "sheet.subtitle":
        "Tes actus et des articles Wikipédia, en alternance dans un seul fil.",

      "appscheme.label": "🌓 Apparence",
      "appscheme.desc.auto": "Suit le réglage clair ou sombre de ton appareil.",
      "appscheme.desc.light": "Toujours clair, quel que soit l'appareil.",
      "appscheme.desc.dark": "Toujours sombre, quel que soit l'appareil.",
      "appscheme.opt.auto": "Auto",
      "appscheme.opt.light": "Clair",
      "appscheme.opt.dark": "Sombre",
      "changelog.v296.item1":
        "Mode clair : choisis Clair, Sombre ou Auto (suit ton appareil) dans les réglages, Apparence.",
      "apptheme.label": "🎨 Thème",
      "apptheme.desc.flamme":
        "L'habillage d'origine : braises sur fond noir, un accent corail vif.",
      "apptheme.desc.bleu": "Même vivacité que Flamme, en bleu plutôt qu'en corail.",
      "apptheme.desc.sobre":
        "Mêmes contrastes, en couleurs éteintes — sans l'accent vif.",
      "apptheme.desc.noel": "Vert sapin, rouge et touches dorées.",
      "apptheme.opt.flamme": "Flamme",
      "apptheme.opt.bleu": "Bleuté",
      "apptheme.opt.sobre": "Sobre",
      "apptheme.desc.sauge":
        "Vert sauge et bordeaux. Apparence claire par défaut, réglable séparément.",
      "apptheme.opt.sauge": "Sauge",
      "apptheme.opt.noel": "Noël",

      "sheet.mix.title": "🎚️ Dose d'apprentissage",
      "dose.title": "Dose d'apprentissage",
      "dose.sub": "Combien d'articles Wikipédia se glissent entre tes actus.",

      "mix.end.news": "Actus",
      "mix.end.learn": "Apprendre",
      "mix.level.0.label": "Actus seules",
      "mix.level.0.desc": "Que tes flux, sans rien d'autre.",
      "mix.level.1.label": "Une pincée",
      "mix.level.1.desc": "Un article toutes les six actus.",
      "mix.level.2.label": "Équilibré",
      "mix.level.2.desc": "Un article toutes les trois actus.",
      "mix.level.3.label": "Moitié-moitié",
      "mix.level.3.desc": "Une actu, un article, une actu…",
      "mix.level.4.label": "Surtout apprendre",
      "mix.level.4.desc": "Trois articles pour une actu.",
      "mix.level.5.label": "Wikipédia seul",
      "mix.level.5.desc": "Que des articles, sans tes flux.",

      "cards.label": "🗂️ Articles par écran",
      "cards.desc.1": "Une carte, un article — le fonctionnement d'origine.",
      "cards.desc.2": "1 article à la une et 1 brève.",
      "cards.desc.3": "1 article à la une et 2 brèves.",
      "cards.desc.4": "1 article à la une et 3 brèves.",
      "cards.desc.5": "1 article à la une et 4 brèves.",

      "sheet.interests.title": "🎓 Centres d'intérêt",
      "sheet.interests.sub": "Les thèmes des articles Wikipédia glissés entre tes actus.",

      "sheet.sources.title": "📰 Sources d'actualité",
      "sheet.sources.sub": "Coche les flux à afficher, ajoute ceux que tu veux.",
      "sheet.sources.filterSponsored": "Filtrer les articles sponsorisés et bons plans",
      "sheet.sources.groupTopics": "Regrouper les articles qui parlent du même sujet",
      "sheet.sources.groupRss": "Flux RSS",
      "sheet.sources.groupVideo": "Chaînes YouTube",
      "sheet.sources.placeholder": "Adresse, r/sous-reddit, @compte…",
      "sheet.sources.help.summary": "ℹ️ Que peut-on ajouter ?",
      "sheet.sources.help.intro":
        "Tape ou colle n'importe laquelle de ces formes dans le champ ci-dessus. Touche un exemple pour le mettre dans le champ.",
      "src.feed.title": "Un flux RSS / Atom",
      "src.feed.desc": "L'adresse exacte du flux, quand tu la connais.",
      "src.site.title": "Un site web",
      "src.site.desc": "L'adresse d'un site : l'app cherche son flux RSS toute seule.",
      "src.youtube.title": "Une chaîne YouTube",
      "src.youtube.desc":
        "Son adresse (@nom, /channel/…) : seuls ses Shorts sont servis.",
      "src.reddit.title": "Un sous-reddit",
      "src.reddit.desc":
        "r/nom, ou l'adresse de la page. Reddit limite parfois les accès : un sous-reddit peut ne pas répondre.",
      "src.reddituser.title": "Un compte Reddit",
      "src.reddituser.desc": "u/nom : ses derniers messages.",
      "src.mastodon.title": "Un compte Mastodon",
      "src.mastodon.desc":
        "@nom@instance, ou l'adresse de son profil. Fonctionne pour tout le fediverse qui publie un flux.",
      "src.mastotag.title": "Un mot-dièse Mastodon",
      "src.mastotag.desc":
        "#mot@instance : tout ce que l'instance voit passer sur ce mot-dièse.",
      "src.bluesky.title": "Un compte Bluesky",
      "src.bluesky.desc":
        "@nom.bsky.social, ou l'adresse de son profil. Seuls ses propres messages sont servis.",
      "src.lemmy.title": "Une communauté Lemmy",
      "src.lemmy.desc": "!communauté@instance, ou l'adresse de la communauté.",
      "src.peertube.title": "Une chaîne PeerTube",
      "src.peertube.desc":
        "Colle l'adresse du flux de la chaîne (l'icône RSS de sa page).",
      "src.opml.title": "Une liste de sources (OPML)",
      "src.opml.desc":
        "Plus bas, « Importer » reprend d'un coup toutes les sources d'un autre lecteur RSS.",
      "src.nosocial.title": "Pas possible : Instagram, TikTok, Facebook",
      "src.nosocial.desc":
        "Ces réseaux ne publient aucun flux, et passer par un service tiers non choisi irait contre le principe de l'app.",
      "toast.socialNotFound": "Impossible de trouver ce compte ou cette communauté.",
      "sheet.sources.add": "Ajouter",
      "sheet.sources.exportOpml": "↓ Exporter (OPML)",
      "sheet.sources.exportJson": "↓ Exporter (JSON)",
      "sheet.sources.importFile": "↑ Importer un fichier",
      "sheet.sources.suggestTitle": "Sources suggérées — un tap pour ajouter",
      "sheet.sources.deleteAria": "Supprimer {name}",
      "sheet.sources.deleteConfirmAria": "Confirmer la suppression de {name} ?",
      "sheet.sources.shareAria": "Partager {name}",
      "sheet.sources.unreachable": "injoignable",
      "sheet.sources.ytkey.summary": "🔑 Secours : clé API YouTube (avancé)",
      "sheet.sources.ytkey.desc":
        "Seulement si l'ajout d'une chaîne échoue. Optionnelle, et propre à toi : jamais partagée avec personne d'autre.",
      "sheet.sources.ytkey.placeholder": "Clé API YouTube Data v3",
      "sheet.sources.ytkey.verify": "Vérifier",
      "sheet.sources.ytkey.link": "Comment obtenir une clé gratuite ↗",

      "sheet.backup.title": "💾 Sauvegarde complète",
      "sheet.backup.sub":
        "Exporte ou importe TOUS tes réglages en un seul fichier (dose, centres d'intérêt, sources, clé API YouTube, réglages du lecteur) — pratique pour changer d'appareil.",
      "sheet.backup.export": "↓ Exporter tous les réglages",
      "sheet.backup.import": "↑ Importer tous les réglages",

      "autoexport.label": "Export automatique",
      "autoexport.desc":
        "Écrit tout seul la sauvegarde complète (réglages et sources) dans un seul fichier, dans un dossier de ton choix, même app fermée.",
      "autoexport.opt.off": "Non",
      "autoexport.opt.1": "Chaque jour",
      "autoexport.opt.7": "Chaque semaine",
      "autoexport.opt.30": "Chaque mois",
      "autoexport.folder": "Dossier : {name}",
      "autoexport.lastOk": "dernier export {date}",
      "autoexport.lastKo": "dernier export ÉCHOUÉ ({date}) — rechoisis le dossier",
      "autoexport.lost": "Le dossier n'est plus accessible — rechoisis-le.",
      "autoexport.change": "Changer de dossier",

      "sheet.apply": "Voir mon fil",

      "lang.title": "🌐 Langue",
      "lang.label": "Langue de l'app",
      "lang.desc": "La langue de l'interface. Wikipédia suit la même langue.",
      "lang.opt.fr": "Français",
      "lang.opt.en": "English",

      "filter.src.label": "Sources des actus",
      "filter.src.sub":
        "Coche les sources à garder dans le fil — plusieurs, si tu veux. Aucune cochée : elles y sont toutes. Pour en ajouter ou en retirer, c'est dans les réglages.",
      "filter.src.all": "Toutes",
      "filter.src.count": "{n} sources",
      "filter.cat.label": "Thème des articles",
      "filter.cat.sub": "Les articles Wikipédia seront tirés dans ce thème.",
      "filter.cat.allChip": "🎓 Tous",
      "filter.cat.allShort": "Tous",

      "read.label": "Ouvrir les articles",
      "read.desc.app":
        "Lecteur intégré : la page du site, en plein écran et sans barre d'URL.",
      "read.desc.read":
        "Mode lecture : rien que le titre, le texte et les images, comme une liseuse. Un bouton dans le lecteur permet de revenir à la page complète.",
      "read.desc.browser":
        "Dans ton navigateur habituel (Chrome, Firefox…), comme un lien normal.",
      "read.opt.app": "Dans l'app",
      "read.opt.read": "Lecture",
      "read.opt.browser": "Navigateur",

      "rsize.label": "Taille du texte",
      "rsize.desc.s": "Compact : plus de mots par ligne, moins de défilement.",
      "rsize.desc.m":
        "L'équilibre par défaut, pensé pour un téléphone tenu à bout de bras.",
      "rsize.desc.l": "Confortable : lignes plus courtes, lecture plus posée.",
      "rsize.desc.xl": "Très grand, pour lire sans lunettes ou de loin.",
      "rsize.aria.s": "Compact",
      "rsize.aria.m": "Normal",
      "rsize.aria.l": "Grand",
      "rsize.aria.xl": "Très grand",

      "rtheme.label": "Fond du lecteur",
      "rtheme.desc.dark": "Sombre, comme le fil. Reposant le soir et sur écran OLED.",
      "rtheme.desc.sepia":
        "Sépia, comme du papier : moins de bleu, moins d'éblouissement en journée.",
      "rtheme.desc.light": "Clair, pour lire en plein soleil.",
      "rtheme.opt.dark": "Sombre",
      "rtheme.opt.sepia": "Sépia",
      "rtheme.opt.light": "Clair",

      "cmp.label": "Bandeaux cookies",
      "cmp.desc.hide":
        "Masqués à l'ouverture. Masqués, jamais acceptés : aucun consentement n'est donné en ton nom.",
      "cmp.desc.show": "Affichés tels quels, comme dans un navigateur.",
      "cmp.opt.hide": "Masqués",
      "cmp.opt.show": "Affichés",

      "ads.label": "Publicités et traceurs",
      "ads.desc.block":
        "Bloqués avant même d'être chargés : page plus légère, pistage en moins. Certains sites le détectent et refusent de s'afficher.",
      "ads.desc.allow": "Chargés normalement, comme dans un navigateur.",
      "ads.opt.block": "Bloqués",
      "ads.opt.allow": "Affichés",

      "notif.label": "Nouveaux articles",
      "notif.desc.on":
        "Une notification t'avertit quand une source suivie publie du nouveau contenu, même l'app fermée.",
      "notif.desc.off": "Aucune vérification en arrière-plan.",
      "notif.opt.on": "Activées",
      "notif.opt.off": "Désactivées",
      "notif.nudge.title": "Notifications",
      "notif.nudge.txt":
        "Tu n'as pas activé les notifications de nouveaux articles — tu veux les allumer maintenant ?",
      "notif.nudge.enable": "Activer les notifications",
      "notif.nudge.later": "Plus tard",
      "notif.nudge.decline": "Non",
      "notif.battery.on":
        "SwiperNews est exclue de l'optimisation de batterie : les notifications ont toutes leurs chances d'arriver à l'heure.",
      "notif.battery.off":
        "Android retarde souvent les vérifications en arrière-plan pour économiser la batterie — exclus SwiperNews de cette optimisation pour des notifications plus fiables.",
      "notif.battery.btn": "Exclure de l'optimisation de batterie",
      "notif.web.hint":
        "Sur Chrome/Edge, une fois l'app installée : le navigateur choisit seul la fréquence des vérifications (souvent plusieurs heures), sans aucun serveur ni compte.",

      "bl.builtin":
        "Liste intégrée à l'app : 178 domaines. Une liste publique en bloque bien davantage, et se met à jour sans réinstaller l'app.",
      "bl.active": "{name} — {n} domaines{whenPart}, plus les 178 intégrés.",
      "bl.whenPart": ", mis à jour il y a {when}",
      "bl.credit": "Source : {credit}",
      "bl.update": "↻ Mettre à jour",
      "bl.remove": "Retirer",
      "bl.source.easylist.sub":
        "La référence d'uBlock Origin — ~52 000 domaines publicitaires",
      "bl.source.stevenblack.sub":
        "Fichier hosts unifié — ~106 000 entrées, pub et traceurs",

      "share.title": "Partager",
      "share.copy": "Copier",
      "share.feed.tapToAdd":
        "👉 Clique sur ce lien pour ajouter la source automatiquement dans l'application :",

      "toast.bl.downloading": "Téléchargement de la liste…",
      "toast.bl.unavailablePrefix": "Liste indisponible — ",
      "toast.bl.retryLater": "réessaie plus tard",
      "toast.bl.reverted": "Retour à la liste intégrée",
      "toast.network.stale": "Réseau indisponible — le fil n'a pas été actualisé",
      "toast.feeds.unreachableOne": "Injoignable : {list}",
      "toast.feeds.unreachableMany": "Injoignables : {list}",
      "toast.copied": "Copié",
      "toast.copyFailed": "Copie impossible",
      "toast.refreshing": "Actualisation…",
      "toast.statsReset": "Statistiques réinitialisées",
      "toast.backExit": "Appuie de nouveau sur retour pour quitter",
      "toast.notifDenied": "Permission refusée — notifications désactivées",
      "toast.notifWebNeedsInstall":
        "Installe SwiperNews (menu du navigateur) pour activer les notifications",
      "toast.batteryFailed": "Réglage batterie indisponible",
      "toast.invalidUrl": "URL invalide",
      "toast.youtubeResolving": "Recherche du flux YouTube…",
      "toast.youtubeChannelNotFound":
        "Impossible de déterminer le flux RSS de cette chaîne.",
      "toast.feedDiscovering": "Recherche du flux…",
      "toast.feedNotFound": "Impossible de trouver le flux RSS de ce site.",
      "toast.noFeedsExport": "Aucune source à exporter",
      "toast.exportFailed": "Export impossible",
      "toast.feedsExported": "Sources exportées",
      "toast.noFeedsInFile": "Aucune source trouvée dans le fichier",
      "toast.unreadableFile": "Fichier illisible",
      "toast.feedsImportedOne": "{n} source importée",
      "toast.feedsImportedMany": "{n} sources importées",
      "toast.feedsAlreadyPresent": "Sources déjà présentes",
      "toast.settingsExported": "Réglages exportés",
      "toast.settingsImported": "Réglages importés — rechargement…",
      "toast.noSettingsInFile": "Aucun réglage reconnu dans ce fichier",
      "toast.feedAdded": "{name} ajouté",
      "toast.shareSaved": "Article ajouté aux Enregistrés",
      "toast.shareAlready": "Déjà dans les Enregistrés",
      "toast.shareNoLink": "Aucun lien trouvé dans le partage",
      "toast.updateReady": "Nouvelle version prête",
      "toast.ytkey.empty": "Colle une clé avant de vérifier",
      "toast.ytkey.checking": "Vérification de la clé…",
      "toast.ytkey.valid": "Clé valide, enregistrée",
      "toast.ytkey.invalid": "Clé invalide, ou quota dépassé",

      "installbar.title": "Installe SwiperNews",
      "installbar.sub": "Plein écran, hors-ligne, lancement en un tap.",
      "installbar.install": "Installer",
      "installbar.iosSub": "Appuie sur Partager, puis « Sur l'écran d'accueil ».",
      "installbar.gotIt": "Compris",
      "installbar.close.aria": "Fermer",

      "card.discover": "Découvrir",
      "card.readArticle": "Lire l'article",
      // Cartes vidéo : « Lire la vidéo » sert au ▶ (aria-label) ET au titre de
      // l'iframe ; « Ouvrir sur YouTube » remplace « Lire l'article » sur la
      // pastille, qui reste le chemin vers les commentaires et la chaîne.
      "card.playVideo": "Lire la vidéo",
      "card.openYoutube": "Ouvrir sur YouTube",
      // Libellé de la pastille (card__open) d'une carte vidéo : distinct de
      // card.playVideo (aria-label du ▶, titre de l'iframe), qui reste tel
      // quel ailleurs — seul ce texte visible devait changer.
      "card.watch": "Regarder",
      "card.demo": "Article de démo",
      "cardai.label": "Résumé IA sur les cartes (essai)",
      "cardai.opt.off": "Non",
      "cardai.opt.wifi": "Wi-Fi et en charge",
      "cardai.opt.on": "Toujours",
      "cardai.mes.none":
        "Aucune mesure pour l'instant : restez quelques secondes sur une carte d'actu.",
      "cardai.mes":
        "Mesures : {ok} résumés réussis sur {n} · page {f} s · génération {g} s (médianes).",
      "cardai.desc.off": "Le bouton ✨ ouvre le résumé de l'article dans une feuille.",
      "cardai.desc.missing":
        "Aucun modèle de résumé installé : installez-le depuis le bouton ✨ du lecteur d'article.",
      "card.ai.label": "Résumé IA",
      "card.ai.echec":
        "Pas de résumé possible depuis la carte. ✨ l'ouvre dans le lecteur.",
      "rail.sum.busy": "Résumé en cours d'écriture",
      "changelog.v338.item1":
        "Essai : le bouton ✨ peut afficher le résumé IA directement dans la carte, préparé d'avance pendant que vous lisez (Réglages › Lecture, désactivé par défaut).",
      "card.ai.prep": "Résumé en préparation…",
      "cardai.diag": "Dernier ✨ : {m}.",
      "cardai.diag.nobridge": "pont natif absent, feuille du lecteur",
      "cardai.diag.nostate": "état du modèle pas encore connu, feuille du lecteur",
      "cardai.diag.nomodel": "modèle absent, feuille du lecteur",
      "cardai.diag.ecoute": "écoute en cours, feuille du lecteur",
      "cardai.diag.carte":
        "carte non concernée (Wikipédia, vidéo, payant…), feuille du lecteur",
      "cardai.diag.echec": "échec précédent sur cet article, feuille du lecteur",
      "cardai.diag.immediat": "résumé déjà prêt, affiché aussitôt",
      "cardai.diag.encours": "résumé en préparation",
      "cardai.diag.direct": "écrit en direct, premier mot après {p} s, fini après {d} s",
      "cardai.diag.delai": "aucune réponse en 60 s",
      "cardai.diag.erreur": "erreur du pont : {e}",
      "cardai.diag.vide": "rien à résumer (source : {s})",
      "cardai.desc.wifi":
        "Un appui sur ✨ passe le fil en mode résumé : chaque carte d'actu s'affiche alors sur son résumé, jusqu'au prochain ✨. En Wi-Fi et en charge, la carte suivante est résumée d'avance pendant que vous lisez, pour qu'il apparaisse tout de suite.",
      "cardai.desc.on":
        "Un appui sur ✨ passe le fil en mode résumé : chaque carte d'actu s'affiche alors sur son résumé, jusqu'au prochain ✨. La carte suivante est toujours résumée d'avance pendant que vous lisez. Consomme batterie et données : la page de l'article est téléchargée.",
      "cardai.taps":
        "Résumés affichés : {i} sur {t} immédiats, sinon premier mot en {p} s (médiane).",
      "cardai.taps.all": "Résumés affichés : {t} sur {t} immédiats.",
      "cardai.diag.modeon": "mode résumé activé",
      "cardai.diag.modeoff": "mode résumé désactivé, retour aux extraits",
      "card.ai.echecMode":
        "Pas de résumé possible pour cet article : son extrait reste affiché.",
      "rail.sum.card": "Passer le fil en mode résumé IA",
      "rail.sum.back": "Quitter le mode résumé (revenir aux extraits)",
      "changelog.v352.item1":
        "🎄 Le thème Noël est disponible dans les réglages, en clair et en sombre.",
      "changelog.v340.item1":
        "Essai du résumé IA : un appui sur ✨ passe tout le fil en mode résumé, gardé d'une ouverture à l'autre ; un nouvel appui revient aux extraits.",
      "cardai.diag.attente": "en attente de la préparation déjà lancée",
      "cardai.diag.prete": "préparation terminée, affichée après {d} s d'attente",
      "cardai.diag.interrompu": "écriture interrompue : {r}",
      "cardai.diag.reprise": "écriture reprise là où elle en était",
      "cardai.diag.liberation": "modèle libéré pendant une écriture : {r}",
      "cardai.raison.priorite": "une autre carte est passée devant",
      "cardai.raison.abandon": "carte quittée",
      "cardai.raison.liberation": "modèle libéré",
      "cardai.raison.inactivite": "modèle libéré faute de demandes",
      "cardai.raison.langue": "changement de langue",
      "cardai.raison.fin": "app fermée",
      "cardai.raison.ecoute": "écoute lancée",
      "cardai.raison.reglage": "réglage coupé",
      "cardai.raison.lecteur": "article ouvert dans le lecteur",
      "cardai.raison.arriereplan": "app passée en arrière-plan",
      "card.paywall.title": "Accès payant probable",
    },
    en: {
      "meta.title": "SwiperNews — learn & news in a swipe",

      "orient.title": "SwiperNews is designed for portrait mode.",
      "orient.body": "Turn your phone back to vertical to swipe.",

      "app.h1": "SwiperNews — learn and follow the news in a swipe",

      "top.reload.title": "Refresh articles",
      "top.reload.aria": "Refresh",
      "top.settings.title": "Sources, interests and settings",
      "top.settings.aria": "Settings",
      "top.feed.aria": "Article feed",
      "top.history.title": "The articles the feed keeps in memory",
      "top.history.aria": "Article list",
      "top.saved.title": "Your saved articles",
      "top.saved.aria": "Saved",
      "top.menu.title": "Menu",
      "top.menu.aria": "Menu",

      "menu.title": "Menu",
      "menu.stats": "My activity",
      "menu.changelog": "What's new",
      "menu.github": "Source code on GitHub ↗",
      "menu.d.settings": "Sources, Wikipedia, display…",
      "menu.d.hist": "Find an article you scrolled past",
      "menu.d.saved": "The articles you kept",
      "menu.d.listen": "Your feed read aloud",
      "menu.d.stats": "How many cards you went through",
      "menu.d.changelog": "What changed in the app",
      "setgrp.sources.t": "📰 My sources",
      "setgrp.sources.d": "Websites, YouTube channels and accounts to follow",
      "setgrp.wiki.t": "🎓 Wikipedia",
      "setgrp.wiki.d": "How many articles, and on which topics",
      "setgrp.mute.t": "🚫 Muted words",
      "setgrp.mute.d": "Stop seeing certain topics",
      "setgrp.display.t": "🎨 Display",
      "setgrp.display.d": "Language, colours, tabs, cards, videos, breaks",
      "setgrp.reading.t": "📖 Reading and listening",
      "setgrp.reading.d": "Opening articles, voice, notifications",
      "setgrp.backup.t": "💾 Backup",
      "setgrp.backup.d": "Export or import all your settings",

      "changelog.title": "What's new",
      "changelog.sub": "What changed in SwiperNews.",
      "listen.rate.label": "Voice speed",
      "listen.rate.desc": "For “Listen to the feed” (Android app).",
      "listen.sleep.label": "Sleep timer",
      "listen.sleep.desc.off": "Never: listening runs to the end of the queue.",
      "listen.sleep.desc": "Listening stops by itself after {m} minutes.",
      "listen.sleep.opt.off": "Off",
      "listen.slept": "Timer finished — listening stopped",
      "listen.word.info": "story",
      "listen.word.infos": "stories",
      "listen.word.minute": "minute",
      "listen.word.minutes": "minutes",
      "listen.intro": "{n} {i}, about {m} {u}.",
      "listen.opts.title": "Listening settings",
      "listen.opts.todl": "to download",
      "listen.opts.nomodel": "model missing",
      "listen.mode.feed.sub.ia":
        "In order, Wikipedia included. News stories are summarized by the AI.",
      "listen.mode.flash.sub.ia":
        "Recent news you haven't read yet, summarized by the AI, about {m} min.",
      "listen.mode.title": "Listen",
      "listen.mode.feed": "Listen to the whole feed",
      "listen.mode.feed.sub": "The cards of your feed, in order, Wikipedia included.",
      "listen.mode.flash": "News flash only",
      "listen.mode.flash.sub": "Recent news you haven't read yet, about {m} min.",
      "listen.mode.cancel": "Close",
      "listen.flash.none": "Nothing new to listen to right now",
      "listen.flashsrc.label": "News flash sources",
      "listen.flashsrc.desc.all": "All ticked sources. Tap to keep only some of them.",
      "listen.flashsrc.desc.n": "{n} source(s) picked for the news flash.",
      "listen.flashsrc.btn": "Choose",
      "listen.flashsrc.sub":
        "Tick the sources to read in the news flash — as many as you like. None ticked: all of them. Your feed is left untouched.",
      "listen.flashsrc.done": "Done",
      "listen.mode.flash.src": "From {n} picked source(s).",
      "listen.flash.intro": "News flash: {n} {i}, about {m} {u}.",
      "listen.flash.label": "News flash length",
      "listen.flash.desc":
        "Recent news you haven't read yet, for about {m} minutes — no videos or Wikipedia.",
      "listen.voice.label": "Reading voice",
      "listen.voice.fallback": "Natural voice unavailable, using the phone's voice. {d}",
      "listen.voice.desc.system": "The phone's voice.",
      "listen.voice.desc.siwis": "Clear female voice, offline (French only).",
      "listen.voice.desc.tom": "Male voice, offline (French only).",
      "listen.voice.opt.system": "System",
      "listen.voice.opt.siwis": "Siwis",
      "listen.voice.opt.tom": "Tom",
      "listen.voice.missing":
        "This voice isn't on the device yet: the phone's voice is used meanwhile.",
      "listen.voice.get": "Download the voice ({m} MB)",
      "listen.voice.getting": "Downloading… {p}%",
      "listen.voice.installing": "Installing…",
      "listen.voice.cancel": "Cancel",
      "listen.voice.ready": "Voice installed.",
      "listen.voice.remove": "Remove this voice",
      "listen.voice.err.space": "Not enough space on the device for this voice.",
      "listen.voice.err.net": "Download interrupted — try again.",
      "listen.voice.err.invalid": "Invalid voice file, it was not installed.",
      "listen.voice.credit":
        "Siwis: Piper, SIWIS corpus (CC BY 4.0, University of Edinburgh). Tom: Piper, AGPL-3.0 licence (Tjiho).",
      "listen.flashmode.label": "News reading",
      "listen.flashmode.opt.extrait": "Excerpts",
      "listen.flashmode.opt.ia": "AI summary",
      "listen.flashmode.desc.extrait":
        "The title and the start of each article's excerpt, for the news flash and for the feed.",
      "listen.flashmode.desc.ia":
        "Each news story is summarized in two sentences by the AI, on the device, for the news flash and for the feed. Wikipedia articles are read as they are. Slower, and the phone warms up a bit more.",
      "listen.flashmode.desc.missing":
        "Install the summary model first: open an article and tap ✨. Excerpts are read meanwhile.",
      "listen.flashmode.fallback": "Summary model missing: excerpts are read instead.",
      "listen.flash.intro.ia": "Summarized news flash: {n} {i}, about {m} {u}.",
      "listen.pill.aria": "Listening controls",
      "listen.ctl.prev": "Previous story",
      "listen.ctl.next": "Next story",
      "listen.ctl.pause": "Pause",
      "listen.ctl.play": "Resume",
      "listen.sysvoice.label": "Phone voice",
      "listen.sysvoice.desc":
        "Several voices are installed: tap one to hear it and pick it.",
      "listen.sysvoice.desc.cur": "Chosen voice: {n}",
      "listen.sysvoice.default": "Default",
      "listen.sysvoice.n": "Voice {n}",
      "listen.sysvoice.sample": "Hello, this is this voice.",
      "changelog.v335.item1":
        "Simpler menu and settings: each menu entry says what it opens, and settings are grouped into six collapsible sections.",
      "changelog.v334.item1":
        "Same story, one card: when several of your sources cover the same event, you see it once, with an “N sources” badge to read the other versions. Can be turned off in Sources.",
      "changelog.v332.item1":
        "Videos: when you come back to the app (after replying to a message, say), the video picks up where it left off.",
      "changelog.v327.item1":
        "Videos: new « 0 s » delay for autoplay (Settings) — swiping goes straight into the next video.",
      "changelog.v327.item2":
        "While a video plays, tap the screen to see the channel, publication date and share button.",
      "changelog.v327.item3":
        "Fixed: reopening the app after a long break no longer shows only YouTube videos.",
      "changelog.v323.item1":
        "News flash: you can now pick which sources are read (Listen, Listening settings, News flash sources).",
      "changelog.v322.item1":
        "AI article summary: « Listen to the summary » now uses the phone voice chosen in the listening settings.",
      "changelog.v321.item1":
        "Listening: when your phone offers several voices (Samsung, Google…), you can choose which one reads the feed — for instance the male voice — in the listening settings, with a sample on each tap.",
      "changelog.v320.item1":
        "Listening: numbers, percentages, euros, times, centuries and abbreviations (M., Dr, St, etc.) are now read out in full — in French, « 3 000 » is spoken as « trois mille ».",
      "changelog.v318.item1":
        "Listening (Android): the trial voices Kokoro, Supertonic and Tjiho are removed; Siwis and Tom remain.",
      "changelog.v317.item1":
        "Listening (Android): Kokoro is removed. A new French voice to try in the settings, Supertonic (female or male, 130 MB), more natural than Siwis and Tom.",
      "changelog.v316.item1":
        "Natural voices (Android): Jessica and Pierre are removed. Two new French voices to try in the settings: Tom and Kokoro (a newer, more expressive but heavier model).",
      "changelog.v314.item1":
        "AI summaries now also work for “Listen to the feed” (news stories; Wikipedia is read as is).",
      "changelog.v314.item2":
        "Listening (Android): pause, previous and next story right in the app, besides the notification.",
      "changelog.v313.item1":
        "AI-summarized news flash (Android): each story is summarized in two sentences by the model on your device, from the article page. Choose it in the settings or in the “Listen” sheet.",
      "changelog.v309.item1":
        "Listen to the feed (Android): natural-sounding voices that work offline — Siwis, Jessica or Pierre — downloadable from the settings (about 70 to 80 MB). The phone's voice stays the default.",
      "changelog.v307.item1":
        "New “news flash” (Android), offered when you tap “Listen to the feed”: a spoken press review of 5, 10 or 20 minutes with the recent news you haven't read yet. What you heard is marked as read.",
      "changelog.v306.item1":
        "Listen to the feed (Android): adjustable voice speed, a sleep timer (15, 30 or 60 min) and a short announcement at the start (number of stories, duration).",
      "changelog.v305.item1":
        "Android app: “Listen to the feed” keeps going with your phone down and the screen off. A notification lets you pause, skip to the next or previous article, or stop — headset buttons work too.",
      "changelog.v303.item1":
        "The ✨ button also summarizes YouTube videos from their subtitles (when there are any).",
      "changelog.v301.item1":
        "Android app: a ✨ button on the card summarizes the article on your device without opening the page (the summary model must be installed).",
      "changelog.v300.item1":
        "The All / Videos / Articles filter in the Sources sheet is gone: it duplicated the selector at the top of the feed (horizontal swipe).",
      "changelog.version": "Version {v}",
      "changelog.v290.item1":
        "↔️ Three positions at the top: Articles | All | Videos. Swipe the feed right for articles only, left for videos only (from “All”).",
      "nature.articles": "📰 Articles",
      "nature.tout": "All",
      "nature.videos": "▶ Videos",
      "nature.prefs": "Feed tabs",
      "changelog.v357.item1":
        "On Android, SwiperNews can prepare AI summaries for the next five articles while the app is in the background.",
      "changelog.v356.item1":
        "In Settings → Display, choose which feed tabs to show: Articles, All and Videos.",
      "empty.nature-articles.title": "No articles",
      "empty.nature-articles.msg":
        "No news to show right now. Go back to “All” or refresh.",
      "empty.nature-videos.title": "No videos",
      "empty.nature-videos.msg":
        "There are no videos in your feed. Add a YouTube channel in Sources, or go back to “All”.",
      "changelog.v289.item1":
        "🔖 Saved: removing an article now takes a second tap on ✕ to confirm, and an article received through “Share” gets its image.",
      "changelog.v288.item1":
        "🔗 Share to SwiperNews: from your browser, Share > SwiperNews puts an article aside in “Saved” to read later (installed web app or Android app).",
      "changelog.v286.item1":
        "➕ Sources: add a subreddit (r/france), a Mastodon account or hashtag, a Bluesky account or a Lemmy community just by typing its name. A “What can I add?” help lists every way to add a source, with examples.",
      "changelog.v285.item1":
        "🔊 Listen to the feed now reads each card's full details, not just its title — and no longer reads emoji aloud.",
      "changelog.v284.item1":
        '🔊 Listen to the feed: from the menu, the app reads each card aloud and moves on to the next by itself. Swipe to skip, tap "Stop listening" to stop.',
      "changelog.v284.item2":
        "🚫 Muted words: in settings, add the words or topics you no longer want to see — articles mentioning them disappear from the feed.",
      "changelog.v284.item3":
        "🧘 Gentle break (optional): every 25, 50 or 100 cards in a day, the app suggests taking a break. Turn it on in settings.",

      "listen.start": "Listen to the feed",
      "listen.stop": "Stop listening",
      "listen.failed": "Read-aloud isn't available on this device",
      "listen.end": "End of the feed — finished listening",

      "mute.title": "🚫 Muted words",
      "mute.sub":
        "Articles containing any of these words disappear from the feed. Add * at the end to also cover variants (cat* → cats).",
      "mute.placeholder": "A word, or several separated by commas",
      "mute.add": "Mute",
      "mute.remove": 'Unmute "{w}"',

      "pause.label": "Gentle break",
      "pause.desc.off": "Never: the feed scrolls without interruption.",
      "pause.desc.25": "Suggests a break every 25 cards in a day.",
      "pause.desc.50": "Suggests a break every 50 cards in a day.",
      "pause.desc.100": "Suggests a break every 100 cards in a day.",
      "pause.opt.off": "Off",
      "autoplay.label": "Autoplay videos",
      "autoplay.desc.off": "You start each video yourself with ▶.",
      "autoplay.desc.on":
        "In Videos modes (filter or Videos tab), the video starts after the swipe.",
      "autoplay.opt.off": "Off",
      "autoplay.opt.on": "On",
      "autoplay.delay.label": "Delay before playing",
      "autoplay.delay.desc": "How long to wait after the swipe before the video starts.",
      "autoplay.delay.opt.0": "0 s",
      "autoplay.delay.opt.500": "0.5 s",
      "autoplay.delay.opt.1000": "1 s",
      "autoplay.delay.opt.2000": "2 s",
      "autoplay.delay.opt.3000": "3 s",
      "autoplay.delay.opt.5000": "5 s",
      "changelog.v299.item1":
        "Autoplay: now also works with the Videos tab (horizontal swipe), not only the filter.",
      "changelog.v298.item1":
        "Autoplay: in Videos mode, the video starts 0.5 s after the swipe (Autoplay videos setting, off by default).",
      "pause.title": "🧘 Time for a break?",
      "pause.msg":
        "You've already gone through {n} cards today. The feed will still be here later.",
      "pause.stop": "I'll stop here",
      "pause.continue": "Keep going a bit",
      "pause.bye": "Enjoy your break! You can close this tab.",

      "changelog.v276.item1":
        '🔔 Tapping a "new articles" notification now opens the feed on the announced article\'s card, instead of the reader directly — swipe past it or tap it, your call.',
      "changelog.v272.item1":
        "🔄 Also fixed the case where Wikipedia showed first and then got swapped for a news article — even on a brand-new feed, unrelated to reopening.",
      "changelog.v271.item1":
        "🔄 Reopening the app after a long pause no longer swaps out the article you were on all at once: a loading screen shows while the fresh feed gets ready.",
      "changelog.v266.item1":
        "📱 Fixed a large black band at the bottom of cards on iPhone installed as a PWA (an iOS quirk between the colored status bar and screen height).",
      "changelog.v265.item1":
        "📱 On iPhone installed as a PWA, the status bar now takes on the app's colors instead of staying white, and the home screen shows the right short name.",
      "changelog.v263.item1":
        "📱 Fix: on a large unfolded screen (foldable, tablet) in landscape, the app could wrongly ask to switch back to portrait.",
      "changelog.v262.item1":
        "🔔 New-article notifications now available on web/PWA (Chrome/Edge, once installed) — not just in the Android app.",
      "changelog.v262.item2":
        "🔗 A shared source link now also adds itself automatically in the browser or PWA, not just the Android app.",
      "changelog.v256.item1":
        "📱 Wide screens in landscape (unfolded foldable, tablet, desktop): the feed keeps its column and the article list settles on the left, always visible — no need to open a panel to go back. A phone in landscape still asks to be turned upright.",
      "changelog.v252.item1":
        "🧠 More reliable reading memory: the article you close the app on now counts as read, and the feed remembers what you have already seen for far longer — fewer repeats.",
      "changelog.v239.item1":
        "🔔 Android app: new-article notifications (turn on in settings) — an alert when a followed source publishes, even with the app closed.",
      "changelog.v238.item1":
        "🔖 Save and share now work with multiple articles per card — each row has its own icons.",
      "changelog.v237.item1":
        "🫧 The top bar now blurs what sits behind it and slides away on its own after 3s — long enough to aim for a button, no longer.",
      "changelog.v233.item1":
        "🎚️ The video-only source filter is now a 3-way choice: everything, videos only, or articles (news + Wikipedia, no videos).",
      "changelog.v224.item1":
        "🗂️ Choose how many articles appear per card (1 to 5), from onboarding or settings.",
      "changelog.v223.item1":
        "⬅️ Fixed (Android): back with no panel open used to do nothing. It now exits the app, with a double-press to confirm.",
      "changelog.v222.item1":
        "📊 My activity now tells cards scrolled apart from articles actually opened — a tab to pick which.",
      "changelog.v222.item2":
        "🎨 Settings: the “Theme” / “Colors” duplicate heading is gone, down to one title.",
      "changelog.v221.item1":
        "🔎 No need to know a site's RSS URL anymore: paste its address, the app finds the feed on its own.",
      "changelog.v221.item2":
        "📚 The suggested-sources catalog grew and is now sorted by category (tech, science, sports, economy, regional…).",
      "changelog.v220.item1":
        "⚙️ Interests now save the moment you tap a topic, no more scrolling to the bottom to confirm.",
      "changelog.v220.item2":
        "🌐 Fixed: switching language in settings could leave the feed stuck in the old one.",
      "changelog.v218.item1": "🆕 This page: a recap of what changed with every update.",
      "changelog.v218.item2":
        "🎨 A third color theme, “Blue,” alongside Flame and Plain.",
      "changelog.v218.item3":
        "📤 Settings: export and import your whole configuration in one file.",
      "changelog.v218.item4":
        "↻ The Refresh button moved out of the menu, one tap away in the top bar.",
      "changelog.v218.item5":
        "💾 Exporting your sources or settings now opens the system's real save picker.",

      "stats.title": "My activity",
      "stats.sub": "Your activity in the app, by period.",
      "stats.hour": "This hour",
      "stats.day": "Today",
      "stats.week": "This week",
      "stats.month": "This month",
      "stats.year": "This year",
      "stats.metricLabel": "Choose the activity",
      "stats.metric.cards": "Cards scrolled",
      "stats.metric.opens": "Articles opened",
      "stats.unit.cards": "cards",
      "stats.unit.opens": "articles",
      "stats.periodLabel": "Choose the period",
      "stats.tab.hour": "Hour",
      "stats.tab.day": "Day",
      "stats.tab.week": "Week",
      "stats.tab.month": "Month",
      "stats.tab.year": "Year",
      "stats.hourShort": "{h}h",
      "stats.wd.0": "Mon",
      "stats.wd.1": "Tue",
      "stats.wd.2": "Wed",
      "stats.wd.3": "Thu",
      "stats.wd.4": "Fri",
      "stats.wd.5": "Sat",
      "stats.wd.6": "Sun",
      "stats.monthWeek": "W{n}",
      "stats.mo.0": "Jan",
      "stats.mo.1": "Feb",
      "stats.mo.2": "Mar",
      "stats.mo.3": "Apr",
      "stats.mo.4": "May",
      "stats.mo.5": "Jun",
      "stats.mo.6": "Jul",
      "stats.mo.7": "Aug",
      "stats.mo.8": "Sep",
      "stats.mo.9": "Oct",
      "stats.mo.10": "Nov",
      "stats.mo.11": "Dec",
      "stats.barAria": "{label}: {n} {unit}",
      "stats.readout": "{label}: {n} {unit}",
      "stats.readoutHint": "Tap a bar to see the detail",
      "stats.chart.aria.hour": "{metric} per 15-minute slice, current hour",
      "stats.chart.aria.day": "{metric} per hour, today",
      "stats.chart.aria.week": "{metric} per day, this week",
      "stats.chart.aria.month": "{metric} per week, this month",
      "stats.chart.aria.year": "{metric} per month, this year",
      "stats.table.show": "View data",
      "stats.table.hide": "Hide data",
      "stats.table.caption": "{metric} by period — {period}",
      "stats.table.period": "Period",
      "stats.cmp.ref.hour": "the previous hour",
      "stats.cmp.ref.day": "yesterday",
      "stats.cmp.ref.week": "last week",
      "stats.cmp.ref.month": "last month",
      "stats.cmp.ref.year": "last year",
      "stats.cmp.flat": "No change compared to {ref}",
      "stats.cmp.upAbs": "+{n} compared to {ref}",
      "stats.cmp.downAbs": "-{n} compared to {ref}",
      "stats.cmp.upPct": "+{n}% compared to {ref}",
      "stats.cmp.downPct": "-{n}% compared to {ref}",
      "stats.reset": "Reset my activity stats",
      "stats.reset.confirm": "Confirm? Everything will be lost",

      "hist.title": "Article list",
      "hist.sub": "{n} articles kept at hand. Tap one to go back to it.",
      "hist.subEmpty": "Nothing in memory yet.",
      "hist.empty": "The feed hasn't loaded anything yet.",
      "hist.gone": "This article is no longer in the feed",
      "hist.hideSeen": "Hide already-read articles from the feed",
      "hist.seenBadge": "Read",
      "volet.count": "{n} articles",

      "saved.title": "Saved",
      "sujet.title": "Same story elsewhere",
      "sujet.sub": "{n} sources cover it",
      "sujet.pill": "{n} sources",
      "sujet.pillAria": "This story is covered by {n} sources: see the other versions",
      "saved.sub": "{n} saved articles. Tap one to open it.",
      "saved.subEmpty": "Nothing saved yet.",
      "saved.empty": "Save a card to find it here.",
      "saved.removeAria": "Remove from saved",
      "saved.removeConfirmAria": "Confirm removing from saved?",

      "about.version": "Version {v}",
      "about.contact.label": "Contact us",

      "rail.share.aria": "Share this article",
      "rail.share.title": "Share",
      "rail.sum.aria": "Summarize this article on your device",
      "rail.sum.title": "Summarize",
      "toast.summaryFail": "Couldn't start the summary.",
      "rail.save.titleOn": "Remove from saved",
      "rail.save.titleOff": "Save this article",

      "hint.swipe": "Swipe",

      "demobadge.text": "Wikipedia unreachable — demo articles",

      "state.loading": "Loading your feed…",
      "state.emptyDefault.title": "No articles",
      "state.retry": "↻ Retry",
      "state.openSettings": "Open settings",

      "feed.loadingMore": "Loading new articles…",

      "empty.noFeeds.title": "No active source",
      "empty.noFeeds.msg":
        "Check or add an RSS feed, import your sources (OPML / JSON), or bring Wikipedia articles back into the feed with the 🎓 button.",
      "empty.unavailable.title": "Feed unavailable",
      "empty.unavailable.msg":
        "Neither your feeds nor Wikipedia responded (offline, or the proxy is unavailable). Try again, or check your sources.",

      "welcome.aria": "Welcome to SwiperNews",
      "welcome.title": "Welcome to SwiperNews",
      "welcome.pitch":
        "✨ The swipe that makes you smarter. One single feed: your news, with Wikipedia articles slipped in between that teach you something you didn't know.",
      "welcome.interests.sub":
        "Pick the topics you're into — or none, for a bit of everything. You can change this anytime from settings ⚙.",
      "welcome.start": "Let's go →",

      "age.label": "👤 You are",
      "age.desc.major": "Over 15: the general-news sources used by default.",
      "age.desc.minor":
        "Under 15: sources aimed at younger readers, instead of the default ones.",
      "age.opt.major": "15+",
      "age.opt.minor": "Under 15",

      "sheet.aria": "Your feed's settings",
      "sheet.title": "Your feed",
      "sheet.subtitle": "Your news and Wikipedia articles, alternating in a single feed.",

      "appscheme.label": "🌓 Appearance",
      "appscheme.desc.auto": "Follows your device's light or dark setting.",
      "appscheme.desc.light": "Always light, whatever the device.",
      "appscheme.desc.dark": "Always dark, whatever the device.",
      "appscheme.opt.auto": "Auto",
      "appscheme.opt.light": "Light",
      "appscheme.opt.dark": "Dark",
      "changelog.v296.item1":
        "Light mode: pick Light, Dark or Auto (follows your device) in settings, Appearance.",
      "apptheme.label": "🎨 Theme",
      "apptheme.desc.flamme": "The original look: embers on black, a vivid coral accent.",
      "apptheme.desc.bleu": "Same intensity as Flamme, in blue instead of coral.",
      "apptheme.desc.sobre": "Same contrast, muted colors — no vivid accent.",
      "apptheme.desc.noel": "Pine green, red and touches of gold.",
      "apptheme.opt.flamme": "Flamme",
      "apptheme.opt.bleu": "Blue",
      "apptheme.opt.sobre": "Plain",
      "apptheme.desc.sauge":
        "Sage and burgundy. Defaults to light mode with its own appearance setting.",
      "apptheme.opt.sauge": "Sage",
      "apptheme.opt.noel": "Christmas",

      "sheet.mix.title": "🎚️ Learning dose",
      "dose.title": "Learning dose",
      "dose.sub": "How many Wikipedia articles slip in between your news.",

      "mix.end.news": "News",
      "mix.end.learn": "Learn",
      "mix.level.0.label": "News only",
      "mix.level.0.desc": "Just your feeds, nothing else.",
      "mix.level.1.label": "A pinch",
      "mix.level.1.desc": "One article every six news items.",
      "mix.level.2.label": "Balanced",
      "mix.level.2.desc": "One article every three news items.",
      "mix.level.3.label": "Half and half",
      "mix.level.3.desc": "One news, one article, one news…",
      "mix.level.4.label": "Mostly learning",
      "mix.level.4.desc": "Three articles for one news item.",
      "mix.level.5.label": "Wikipedia only",
      "mix.level.5.desc": "Just articles, without your feeds.",

      "cards.label": "🗂️ Articles per screen",
      "cards.desc.1": "One card, one article — the original behaviour.",
      "cards.desc.2": "1 lead story and 1 brief.",
      "cards.desc.3": "1 lead story and 2 briefs.",
      "cards.desc.4": "1 lead story and 3 briefs.",
      "cards.desc.5": "1 lead story and 4 briefs.",

      "sheet.interests.title": "🎓 Interests",
      "sheet.interests.sub":
        "The topics of the Wikipedia articles slipped between your news.",

      "sheet.sources.title": "📰 News sources",
      "sheet.sources.sub": "Check the feeds to show, add whichever you like.",
      "sheet.sources.filterSponsored": "Filter out sponsored articles and deals",
      "sheet.sources.groupTopics": "Group articles about the same story",
      "sheet.sources.groupRss": "RSS feeds",
      "sheet.sources.groupVideo": "YouTube channels",
      "sheet.sources.placeholder": "Address, r/subreddit, @account…",
      "sheet.sources.help.summary": "ℹ️ What can I add?",
      "sheet.sources.help.intro":
        "Type or paste any of these forms in the field above. Tap an example to put it in the field.",
      "src.feed.title": "An RSS / Atom feed",
      "src.feed.desc": "The exact feed address, when you know it.",
      "src.site.title": "A website",
      "src.site.desc": "A site's address: the app finds its RSS feed by itself.",
      "src.youtube.title": "A YouTube channel",
      "src.youtube.desc": "Its address (@name, /channel/…): only its Shorts are served.",
      "src.reddit.title": "A subreddit",
      "src.reddit.desc":
        "r/name, or the page's address. Reddit sometimes limits access: a subreddit may not respond.",
      "src.reddituser.title": "A Reddit account",
      "src.reddituser.desc": "u/name: their latest posts.",
      "src.mastodon.title": "A Mastodon account",
      "src.mastodon.desc":
        "@name@instance, or its profile address. Works across the fediverse wherever a feed is published.",
      "src.mastotag.title": "A Mastodon hashtag",
      "src.mastotag.desc":
        "#word@instance: everything that instance sees on this hashtag.",
      "src.bluesky.title": "A Bluesky account",
      "src.bluesky.desc":
        "@name.bsky.social, or its profile address. Only its own posts are served.",
      "src.lemmy.title": "A Lemmy community",
      "src.lemmy.desc": "!community@instance, or the community's address.",
      "src.peertube.title": "A PeerTube channel",
      "src.peertube.desc": "Paste the channel's feed address (the RSS icon on its page).",
      "src.opml.title": "A list of sources (OPML)",
      "src.opml.desc":
        "Further down, “Import” brings in all the sources from another RSS reader at once.",
      "src.nosocial.title": "Not possible: Instagram, TikTok, Facebook",
      "src.nosocial.desc":
        "These networks publish no feed, and going through an unchosen third-party service would go against the app's principle.",
      "toast.socialNotFound": "Could not find this account or community.",
      "sheet.sources.add": "Add",
      "sheet.sources.exportOpml": "↓ Export (OPML)",
      "sheet.sources.exportJson": "↓ Export (JSON)",
      "sheet.sources.importFile": "↑ Import a file",
      "sheet.sources.suggestTitle": "Suggested sources — tap to add",
      "sheet.sources.deleteAria": "Delete {name}",
      "sheet.sources.deleteConfirmAria": "Confirm deleting {name}?",
      "sheet.sources.shareAria": "Share {name}",
      "sheet.sources.unreachable": "unreachable",
      "sheet.sources.ytkey.summary": "🔑 Fallback: YouTube API key (advanced)",
      "sheet.sources.ytkey.desc":
        "Only if adding a channel fails. Optional, and yours alone: never shared with anyone else.",
      "sheet.sources.ytkey.placeholder": "YouTube Data API v3 key",
      "sheet.sources.ytkey.verify": "Verify",
      "sheet.sources.ytkey.link": "How to get a free key ↗",

      "sheet.backup.title": "💾 Full backup",
      "sheet.backup.sub":
        "Export or import ALL your settings in one file (mix, interests, sources, YouTube API key, reader settings) — handy when switching devices.",
      "sheet.backup.export": "↓ Export all settings",
      "sheet.backup.import": "↑ Import all settings",

      "autoexport.label": "Automatic export",
      "autoexport.desc":
        "Writes the full backup (settings and sources) as a single file to a folder you choose, even when the app is closed.",
      "autoexport.opt.off": "Off",
      "autoexport.opt.1": "Daily",
      "autoexport.opt.7": "Weekly",
      "autoexport.opt.30": "Monthly",
      "autoexport.folder": "Folder: {name}",
      "autoexport.lastOk": "last export {date}",
      "autoexport.lastKo": "last export FAILED ({date}) — pick the folder again",
      "autoexport.lost": "The folder is no longer accessible — pick it again.",
      "autoexport.change": "Change folder",

      "sheet.apply": "See my feed",

      "lang.title": "🌐 Language",
      "lang.label": "App language",
      "lang.desc": "The interface language. Wikipedia follows the same language.",
      "lang.opt.fr": "Français",
      "lang.opt.en": "English",

      "filter.src.label": "News sources",
      "filter.src.sub":
        "Tick the sources to keep in the feed — as many as you like. None ticked: they are all in. To add or remove one, that's in settings.",
      "filter.src.all": "All",
      "filter.src.count": "{n} sources",
      "filter.cat.label": "Article topic",
      "filter.cat.sub": "Wikipedia articles will be drawn from this topic.",
      "filter.cat.allChip": "🎓 All",
      "filter.cat.allShort": "All",

      "read.label": "Open articles",
      "read.desc.app":
        "Built-in reader: the site's page, full screen and without an address bar.",
      "read.desc.read":
        "Reading mode: just the title, text and images, like an e-reader. A button in the reader lets you go back to the full page.",
      "read.desc.browser":
        "In your usual browser (Chrome, Firefox…), like a normal link.",
      "read.opt.app": "In the app",
      "read.opt.read": "Reading",
      "read.opt.browser": "Browser",

      "rsize.label": "Text size",
      "rsize.desc.s": "Compact: more words per line, less scrolling.",
      "rsize.desc.m": "The default balance, designed for a phone held at arm's length.",
      "rsize.desc.l": "Comfortable: shorter lines, calmer reading.",
      "rsize.desc.xl": "Extra large, to read without glasses or from a distance.",
      "rsize.aria.s": "Compact",
      "rsize.aria.m": "Normal",
      "rsize.aria.l": "Large",
      "rsize.aria.xl": "Extra large",

      "rtheme.label": "Reader background",
      "rtheme.desc.dark":
        "Dark, like the feed. Easy on the eyes at night and on OLED screens.",
      "rtheme.desc.sepia": "Sepia, like paper: less blue, less glare during the day.",
      "rtheme.desc.light": "Light, to read in bright sunlight.",
      "rtheme.opt.dark": "Dark",
      "rtheme.opt.sepia": "Sepia",
      "rtheme.opt.light": "Light",

      "cmp.label": "Cookie banners",
      "cmp.desc.hide":
        "Hidden on open. Hidden, never accepted: no consent is ever given on your behalf.",
      "cmp.desc.show": "Shown as-is, like in a browser.",
      "cmp.opt.hide": "Hidden",
      "cmp.opt.show": "Shown",

      "ads.label": "Ads and trackers",
      "ads.desc.block":
        "Blocked before they even load: lighter pages, less tracking. Some sites detect this and refuse to display.",
      "ads.desc.allow": "Loaded normally, like in a browser.",
      "ads.opt.block": "Blocked",
      "ads.opt.allow": "Shown",

      "notif.label": "New articles",
      "notif.desc.on":
        "A notification alerts you when a followed source publishes new content, even with the app closed.",
      "notif.desc.off": "No background check.",
      "notif.opt.on": "On",
      "notif.opt.off": "Off",
      "notif.nudge.title": "Notifications",
      "notif.nudge.txt":
        "You haven't turned on new-article notifications — want to enable them now?",
      "notif.nudge.enable": "Enable notifications",
      "notif.nudge.later": "Later",
      "notif.nudge.decline": "No",
      "notif.battery.on":
        "SwiperNews is excluded from battery optimization: notifications have the best chance of arriving on time.",
      "notif.battery.off":
        "Android often delays background checks to save battery — exclude SwiperNews from this optimization for more reliable notifications.",
      "notif.battery.btn": "Exclude from battery optimization",
      "notif.web.hint":
        "On Chrome/Edge, once the app is installed: the browser alone decides how often to check (often several hours) — no server, no account.",

      "bl.builtin":
        "Built into the app: 178 domains. A public list blocks far more, and updates without reinstalling the app.",
      "bl.active": "{name} — {n} domains{whenPart}, plus the 178 built in.",
      "bl.whenPart": ", updated {when}",
      "bl.credit": "Source: {credit}",
      "bl.update": "↻ Update",
      "bl.remove": "Remove",
      "bl.source.easylist.sub": "uBlock Origin's reference list — ~52,000 ad domains",
      "bl.source.stevenblack.sub":
        "Unified hosts file — ~106,000 entries, ads and trackers",

      "share.title": "Share",
      "share.copy": "Copy",
      "share.feed.tapToAdd":
        "👉 Tap this link to add the source automatically in the app:",

      "toast.bl.downloading": "Downloading the list…",
      "toast.bl.unavailablePrefix": "List unavailable — ",
      "toast.bl.retryLater": "try again later",
      "toast.bl.reverted": "Back to the built-in list",
      "toast.network.stale": "Network unavailable — the feed wasn't refreshed",
      "toast.feeds.unreachableOne": "Unreachable: {list}",
      "toast.feeds.unreachableMany": "Unreachable: {list}",
      "toast.copied": "Copied",
      "toast.copyFailed": "Copy failed",
      "toast.refreshing": "Refreshing…",
      "toast.statsReset": "Activity stats reset",
      "toast.backExit": "Press back again to exit",
      "toast.notifDenied": "Permission denied — notifications turned off",
      "toast.notifWebNeedsInstall":
        "Install SwiperNews (browser menu) to enable notifications",
      "toast.batteryFailed": "Battery setting unavailable",
      "toast.invalidUrl": "Invalid URL",
      "toast.youtubeResolving": "Looking up the YouTube feed…",
      "toast.youtubeChannelNotFound": "Could not determine this channel's RSS feed.",
      "toast.feedDiscovering": "Looking up the feed…",
      "toast.feedNotFound": "Could not find this site's RSS feed.",
      "toast.noFeedsExport": "No source to export",
      "toast.exportFailed": "Export failed",
      "toast.feedsExported": "Sources exported",
      "toast.noFeedsInFile": "No source found in the file",
      "toast.unreadableFile": "Unreadable file",
      "toast.feedsImportedOne": "{n} feed imported",
      "toast.feedsImportedMany": "{n} feeds imported",
      "toast.feedsAlreadyPresent": "Sources already present",
      "toast.settingsExported": "Settings exported",
      "toast.settingsImported": "Settings imported — reloading…",
      "toast.noSettingsInFile": "No usable setting found in this file",
      "toast.feedAdded": "{name} added",
      "toast.shareSaved": "Article added to Saved",
      "toast.shareAlready": "Already in Saved",
      "toast.shareNoLink": "No link found in the shared content",
      "toast.updateReady": "New version ready",
      "toast.ytkey.empty": "Paste a key before verifying",
      "toast.ytkey.checking": "Checking the key…",
      "toast.ytkey.valid": "Key valid, saved",
      "toast.ytkey.invalid": "Invalid key, or quota exceeded",

      "installbar.title": "Install SwiperNews",
      "installbar.sub": "Full screen, offline, launches in one tap.",
      "installbar.install": "Install",
      "installbar.iosSub": "Tap Share, then “Add to Home Screen”.",
      "installbar.gotIt": "Got it",
      "installbar.close.aria": "Close",

      "card.discover": "Discover",
      "card.readArticle": "Read article",
      "card.playVideo": "Play video",
      "card.openYoutube": "Open on YouTube",
      "card.watch": "Watch",
      "card.demo": "Demo article",
      "cardai.label": "AI summary on cards (trial)",
      "cardai.opt.off": "Off",
      "cardai.opt.wifi": "Wi-Fi and charging",
      "cardai.opt.on": "Always",
      "cardai.mes.none": "No measurement yet: stay a few seconds on a news card.",
      "cardai.mes":
        "Measurements: {ok} successful summaries out of {n} · page {f} s · generation {g} s (medians).",
      "cardai.desc.off": "The ✨ button opens the article summary in a sheet.",
      "cardai.desc.missing":
        "No summary model installed: install it from the ✨ button of the article reader.",
      "card.ai.label": "AI summary",
      "card.ai.echec": "No summary possible from the card. ✨ opens it in the reader.",
      "rail.sum.busy": "Summary being written",
      "changelog.v338.item1":
        "Trial: the ✨ button can show the AI summary right in the card, prepared ahead while you read (Settings › Reading, off by default).",
      "card.ai.prep": "Preparing summary…",
      "cardai.diag": "Last ✨: {m}.",
      "cardai.diag.nobridge": "no native bridge, reader sheet",
      "cardai.diag.nostate": "model state not known yet, reader sheet",
      "cardai.diag.nomodel": "no model, reader sheet",
      "cardai.diag.ecoute": "listening in progress, reader sheet",
      "cardai.diag.carte": "card not eligible (Wikipedia, video, paywall…), reader sheet",
      "cardai.diag.echec": "previous failure on this article, reader sheet",
      "cardai.diag.immediat": "summary already prepared, shown at once",
      "cardai.diag.encours": "preparing summary",
      "cardai.diag.direct": "written live, first word after {p} s, done after {d} s",
      "cardai.diag.delai": "no answer within 60 s",
      "cardai.diag.erreur": "bridge error: {e}",
      "cardai.diag.vide": "nothing to summarize (source: {s})",
      "cardai.desc.wifi":
        "Tap ✨ to switch the feed to summary mode: every news card then shows its summary, until the next ✨. On Wi-Fi and while charging, the next card is summarized ahead while you read, so it shows instantly.",
      "cardai.desc.on":
        "Tap ✨ to switch the feed to summary mode: every news card then shows its summary, until the next ✨. The next card is always summarized ahead while you read. Uses battery and data: the article page is downloaded.",
      "cardai.taps":
        "Summaries shown: {i} of {t} instantly, otherwise first word after {p} s (median).",
      "cardai.taps.all": "Summaries shown: {t} of {t} instantly.",
      "cardai.diag.modeon": "summary mode on",
      "cardai.diag.modeoff": "summary mode off, back to excerpts",
      "card.ai.echecMode": "No summary possible for this article: its excerpt stays.",
      "rail.sum.card": "Switch the feed to AI summary mode",
      "rail.sum.back": "Leave summary mode (back to excerpts)",
      "changelog.v352.item1":
        "🎄 The Christmas theme is available in Settings, in light and dark mode.",
      "changelog.v340.item1":
        "AI summary trial: one ✨ tap switches the whole feed to summary mode, kept between launches; tap again to go back to excerpts.",
      "cardai.diag.attente": "waiting for the preparation already running",
      "cardai.diag.prete": "preparation done, shown after waiting {d} s",
      "cardai.diag.interrompu": "writing interrupted: {r}",
      "cardai.diag.reprise": "writing resumed where it stopped",
      "cardai.diag.liberation": "model released during writing: {r}",
      "cardai.raison.priorite": "another card took priority",
      "cardai.raison.abandon": "card left",
      "cardai.raison.liberation": "model released",
      "cardai.raison.inactivite": "model released for lack of requests",
      "cardai.raison.langue": "language changed",
      "cardai.raison.fin": "app closed",
      "cardai.raison.ecoute": "listening started",
      "cardai.raison.reglage": "setting turned off",
      "cardai.raison.lecteur": "article opened in the reader",
      "cardai.raison.arriereplan": "app went to background",
      "card.paywall.title": "Likely paywalled",

      // Libellés des centres d'intérêt (clés définies dans src/learn-core.js) :
      // absents du français, qui lit directement CATEGORIES.label (voir
      // catLabelT dans index.html) — pas de duplication de la source de vérité.
      "cat.random": "🎲 Random",
      "cat.sciences": "🔬 Science",
      "cat.histoire": "📜 History",
      "cat.art": "🎨 Arts & Culture",
      "cat.artistes": "🎭 Artists",
      "cat.geo": "🌍 Geography",
      "cat.nature": "🐾 Species",
      "cat.espace": "🌌 Space",
      "cat.tech": "💻 Technology",
      "cat.sport": "⚽ Sports",
      "cat.films": "🎬 Films",
      "cat.series": "📺 TV series",
      "cat.musique": "🎵 Songs",
      "cat.jeuxvideo": "🎮 Video games",
      "cat.cuisine": "🍲 Dishes",
      "cat.philo": "🧠 Philosophy",
    },
  };

  /**
   * @param {string} lang  Langue demandée (repli sur "fr" si inconnue)
   * @param {string} key   Clé plate ("section.sous.clé")
   * @param {Object} [vars]  Substitutions "{nom}" → valeur
   * @returns {string}  Toujours une chaîne : repli sur le français, puis sur
   *   la clé elle-même (jamais un vide qui passerait inaperçu).
   */
  function t(lang, key, vars) {
    const dict = STRINGS[lang] || STRINGS.fr;
    let s = dict[key];
    if (s === undefined) s = STRINGS.fr[key];
    if (s === undefined) return key;
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  }

  return { LANGS, STRINGS, t };
});
