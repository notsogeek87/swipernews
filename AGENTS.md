# Guide pour tous les agents IA - SwiperNews

## ⚠️ RÈGLE FONDAMENTALE POUR TOUS LES AGENTS IA
**L'agent code SEUL, de A à Z.**
- Il **ne demande JAMAIS** à l'utilisateur de coder.
- Il **vérifie systématiquement** que :
  - Le code compile (`npm run build`, `npm run cap:sync`, etc.).
  - **TOUS les tests passent** (`npm test`) avant tout push.
- Si un choix d'architecture bloque, il pose **une seule question courte** pour trancher.

---

Ce fichier complète le README (qui, lui, explique le *pourquoi* de chaque choix
en détail). Ici : ce qu'il faut savoir avant de toucher au dépôt, et ce qui ne
se devine pas en lisant le code.

**Tout est en français** — commentaires, messages de commit, textes d'interface,
documentation. S'y tenir.

---

## Sommaire

1. [À quoi sert ce projet](#à-quoi-sert-ce-projet)
2. [Ce qu'est ce dépôt](#ce-quest-ce-dépôt)
3. [Sur quoi ça tourne](#sur-quoi-ça-tourne)
4. [Compiler et publier](#compiler-et-publier)
5. [Règle non négociable : la version](#règle-non-négociable--la-version)
6. [Skills du dépôt](#skills-du-dépôt)
7. [Commandes](#commandes)
8. [CI : ce qui se déclenche](#ci--ce-qui-se-déclenche)
9. [Environnement de développement](#environnement-de-développement)
10. [Carte du code](#carte-du-code)
11. [Décisions à ne pas défaire](#décisions-à-ne-pas-défaire)
12. [Ressources pour les agents](#ressources-pour-les-agents)

---

## À quoi sert ce projet

**SwiperNews** (`news.lielu.eu`) fait lire des articles au **swipe vertical
plein écran**, comme un fil de réseau social — une carte par article, un geste
pour passer à la suivante. **Un seul fil**, où deux natures d'articles alternent
à une cadence réglable (`MIX_LEVELS`, six crans de « Actus seules » à
« Wikipédia seul », défaut : trois actus pour un article) :

- **📰 les actus** — les flux RSS que l'utilisateur choisit lui-même. Pas
  d'algorithme, pas de recommandation, pas de compte : le fil est exactement la
  liste de sources cochées, et elle s'importe/s'exporte en OPML. Fini par nature
  (un RSS ne garde que ses N derniers items).
- **🎓 Wikipédia** — des articles tirés au hasard, filtrables par centres
  d'intérêt (sciences, histoire, espace…). Sans fin : c'est cette moitié qui
  rend le fil infini, y compris une fois les actus épuisées.

> Les deux **modes** (onglets Actus / Apprendre, bascule au balayage horizontal)
> ont été fusionnés en un fil unique. Il n'y a plus de variable `mode`, plus
> d'onglets, plus de jauge de progression (le fil n'a plus de fin) et plus de
> carte de fin. Les réglages des deux anciens modes vivent dans **un seul
> panneau** (⚙), et les deux filtres (source / centre d'intérêt) tiennent dans
> DEUX PASTILLES d'une seule rangée, qui ouvrent leur liste au toucher — les
> barres de puces défilantes coûtaient une rangée de plus et cachaient tout ce
> qui dépassait à droite. Les deux anciens modes restent atteignables comme les deux
> EXTRÉMITÉS de la dose — et chaque extrémité coupe vraiment l'autre moitié,
> réseau compris (`loadLearnPart` / `loadNewsPart` sortent aussitôt).

L'intention produit, qui explique beaucoup de décisions techniques : reprendre
le geste des réseaux sociaux **sans** ce qui va avec. D'où l'absence de compte
et de télémétrie, la reprise de lecture, le lecteur intégré sans barre d'URL, et
le refus de tout appel à un tiers non choisi.

## Ce qu'est ce dépôt

Une PWA **sans build ni dépendance à l'exécution** : `index.html` s'ouvre tel
quel dans un navigateur, y compris en `file://`. Autour, quatre choses
seulement :

| Dossier | Rôle |
| --- | --- |
| `index.html` | L'app entière : CSS et JS en ligne, ~2 100 lignes |
| `src/*.js` | Fonctions **pures** partagées avec les tests Node et `api/` |
| `api/*.js` | Fonctions serverless Vercel (proxy RSS, Wikipédia, image OG) |
| `android/` | Projet natif Capacitor (APK autonome, sans backend) |

L'outillage (lint, tests, CI) est optionnel et ne change rien au déploiement.

---

## Sur quoi ça tourne

Le **même** `index.html` sert les deux cibles. Ce qui change, c'est uniquement
la façon d'aller chercher les données — tout est branché sur `isNativeApp`.

### Web (PWA)

Hébergé sur **Vercel** : fichiers statiques + les fonctions de `api/`. Un
service worker (`sw.js`) sert l'app hors-ligne — `index.html` en **réseau
d'abord** (le cache ne sert que hors-ligne), les icônes et polices en cache
d'abord. `vercel.json` pose les en-têtes : CSP stricte, `Cache-Control`
immuable pour les polices et logos, `must-revalidate` pour `index.html` et
`sw.js`.

Un navigateur ne peut pas lire un flux RSS tiers (pas de CORS chez la plupart
des sources) : d'où `api/feed.js`, avec repli sur des proxys publics si le
backend est absent (GitHub Pages, `file://`). Wikipédia, elle, autorise le CORS
et se lit en direct.

### Natif (Android, Capacitor)

**Capacitor** empaquette `index.html`, `src/*.js`, le manifeste et les icônes
**dans l'APK** : l'app s'ouvre sans réseau. Elle tourne dans une WebView
système, avec un pont JS↔Java pour ce que le web ne peut pas faire.

Deux différences de fond avec le web :

- **aucun appel à `news.lielu.eu`** : l'APK ne dépend d'aucun backend. Les flux
  RSS passent par `nativeGet()`, qui appelle explicitement le plugin
  `CapacitorHttp` — le réseau natif Android, où le CORS (une politique de
  navigateur) ne s'applique pas ;
- **un navigateur intégré maison** pour lire les articles sans quitter l'app,
  avec ses modes et réglages (voir plus bas).

`webDir` pointe sur `www/`, un miroir **régénéré et non versionné** des
fichiers racine : `npm run cap:prepare` le recopie avant chaque `cap sync`. Ne
jamais éditer `www/`.

Cibles : `minSdk 24`, `compile/targetSdk 36` (`android/variables.gradle`).

---

## Compiler et publier

### Web

Rien à compiler. `python3 -m http.server 8000` suffit pour tester en local (le
service worker et l'installation PWA exigent HTTP, pas `file://`). Vercel
déploie `main` automatiquement.

### APK Android

`npm run cap:sync` d'abord — **toujours** : sans lui, le projet natif contient
encore la version précédente d'`index.html`, et on débogue un fichier qui n'est
pas celui qu'on vient de modifier.

```bash
npm ci
npm run cap:sync                # www/ régénéré puis recopié dans android/
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Version : `-PversionCode=N -PversionName=X` sont injectés par la CI ; en local,
`android/app/build.gradle` retombe sur `1` / `1.0`. Sans variables
d'environnement de signature (`ANDROID_KEYSTORE_FILE`, `…_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), Gradle utilise la clé debug :
installable pour tester, mais impossible à mettre à jour par-dessus.

**Rien de tout cela n'est faisable dans l'environnement de développement de ce
dépôt** (`dl.google.com` bloqué, donc pas de SDK) — voir la section suivante
pour ce qui reste vérifiable, et faire compiler par la CI.

### Ce que fait la CI (`.github/workflows/android.yml`)

`npm ci` → `npm run cap:sync` → `./gradlew assembleRelease` avec un
`versionCode` calculé (voir plus bas), APK signé depuis les secrets du dépôt,
puis publication en **release** : une par build sur `main`, une préversion
roulante sur `staging`.

> **Le `versionCode` d'un build CI se calcule depuis le littéral des sources**,
> il n'est pas le numéro de run : `versionCode(build.gradle) − 10000 + numéro
> de run`. Un APK de `main` est ainsi une **préversion** de la version que
> `build.gradle` prépare, rangée entre le tag précédent et celui à venir.
>
> Ne pas revenir au numéro de run nu, et ne pas l'*ajouter* au palier :
> - numéro nu → il vit sur une échelle sans rapport avec celle des tags (76
>   face à 10301), donc rétrogradation, donc APK ininstallable sans
>   désinstaller — c'est précisément le bug corrigé ;
> - ajout au lieu de soustraction → les builds CI passent au-dessus du tag de
>   leur propre version, qui devient à son tour ininstallable.

### Publier une version

> **Publier une version = bumper `versionCode` et `versionName` dans
> `android/app/build.gradle`, dans le commit qui précède le tag `vX.Y.Z`.**
>
> `versionCode` = majeur × 10⁸ + mineur × 10⁶ + correctif × 10⁴ (1.3.2 →
> 103020000). Les quatre chiffres de queue restent à **zéro** ici : ils sont le
> palier dans lequel `android.yml` loge le numéro de run (voir ci-dessus).
> L'ancien barème (majeur × 10000 + mineur × 100 + correctif, 1.3.0 → 10300)
> a été élargi en 1.3.2 ; l'inflation est irréversible, un `versionCode` ne
> redescend jamais.
> Les deux valeurs sont écrites **en clair** dans `defaultConfig` : `android.yml`
> relit le littéral avec `sed` pour en dériver le versionCode des préversions.
> Ne jamais les remplacer par une variable Groovy ni par un
> `project.findProperty(…) ?: …` — l'écrasement par la CI vit exprès *après* le
> bloc `android`, ne pas le remonter dedans.

Le tag déclenche `.github/workflows/release.yml`, qui compile avec un **Gradle
nu** (sans `-PversionCode`, donc la version lue dans les sources) et publie
`releases/download/vX.Y.Z/swipernews-X.Y.Z.apk`.

> L'app n'est plus proposée sur F-Droid (demande abandonnée). Le dossier
> `fdroid/` a été retiré ; ne pas y voir une contrainte restante.

---

## Règle non négociable : la version

> À **chaque** modification de `index.html` ou de `src/*.js`, incrémenter les
> **trois** en même temps :
>
> - `APP_VERSION` dans `index.html`
> - le `?v=` des balises `<script src="src/…">` dont le fichier a changé
> - `CACHE` dans `sw.js` (`flux-vN`)

`index.html` et `src/*.js` forment un ensemble indivisible : servir l'un sans
l'autre casse l'app entièrement. Le `?v=` fait partie de l'URL, donc un module
périmé en cache ne peut pas être servi à un `index.html` neuf.

**Une modification purement native (`android/`) ne demande aucun bump** — rien
ne change côté web.

---

## Skills du dépôt (`.claude/skills/`)

Les procédures répétitives vivent dans des skills ; ce fichier garde le *pourquoi*.

| Skill | Quand |
| --- | --- |
| `swipernews-bump` | toute modif de `index.html` / `src/*.js` : bump de version + `check.sh` |
| `swipernews-verifier` | avant de pousser du web : tests, lint, syntaxe du JS en ligne, banc de QA |
| `swipernews-natif-sans-sdk` | toute modif de `android/` sans SDK |
| `swipernews-release` | publier `vX.Y.Z` (versionCode, tag) |
| `swipernews-i18n-changelog` | nouveau texte d'interface ou « Nouveautés » |

---

## Commandes

```bash
npm test            # node --test sur test/ — 154 tests, aucune dépendance à installer
npm run lint        # eslint api src test eslint.config.js  (PAS index.html)
npm run format:check
npm run cap:sync    # régénère www/ puis cap sync android
```

`.prettierignore` exclut `index.html`, `README.md`, `AUDIT.md`, `android/` et
`www/` : le JS/CSS en ligne d'`index.html` est dense **à dessein**, ne pas le
reformater. Le style y est compact (peu d'espaces, accolades sur la même ligne)
— s'y conformer plutôt que d'y appliquer les habitudes de `src/`.

---

## CI : ce qui se déclenche, et ce qui ne se déclenche pas

`.github/workflows/ci.yml` (lint + format + tests) et `android.yml` (APK signé
+ release) ne tournent **que** sur un push vers `main` ou `staging`, ou sur une
*pull request*. `release.yml`, lui, ne se déclenche que sur un **tag** `vX.Y.Z`
(ou à la main, en donnant le tag) : c'est le build de publication.

> **Pousser une branche de travail seule ne déclenche RIEN.** Aucune
> compilation du code natif, aucun APK. Pour faire compiler du Java, il faut
> `staging`, `main`, ou ouvrir une PR. Ne pas annoncer un build en attente
> après un simple push de branche — il n'y en aura pas.

`main` et `staging` sont habituellement fast-forward depuis la branche de
travail (pas de commit de merge). Vercel déploie `main` pour le web.

---

## Environnement de développement : ce qu'on ne peut pas faire, et le contournement

**Il n'y a pas de SDK Android** (`dl.google.com` est bloqué par la politique
réseau). Impossible de lancer Gradle, donc impossible de compiler `android/`
ici : la CI s'en charge. Ce qui reste vérifiable (syntaxe Java, XML, scripts
injectés, JS en ligne d'`index.html`, banc de QA dans Chromium) est décrit dans
les skills, à lancer avant de pousser :

- `swipernews-natif-sans-sdk` — `javac` filtré, XML, `node --check` sur
  `reader_*.js` ;
- `swipernews-verifier` — tests, lint, JS en ligne, banc de QA ; le simulateur
  du pont Capacitor (pour exercer les chemins natifs depuis le navigateur) est
  dans `references/pont-capacitor.md`.

Deux règles qui valent partout : les scripts injectés se testent sur une page
piégée avec des **faux positifs** (un article qui *parle* de cookies, un
conteneur `ad-…` portant une vraie image) ; et `playwright-core` s'installe
hors du dépôt, jamais dans `package.json`.

---

## Carte du code

### Web (`index.html`)

- `isNativeApp` — vrai dans l'APK ; commande tout le comportement natif.
- `nativeGet()` — appelle **explicitement** `CapacitorHttp` pour les flux RSS
  seulement (pas de CORS côté natif). Ne **pas** réactiver `CapacitorHttp`
  globalement dans `capacitor.config.json` : mesuré nettement plus lent.
- `openArticle(url, title)` — point d'entrée unique du lecteur. Rend `false`
  quand le lien doit garder son comportement normal (`target="_blank"`).
- `renderReadPref()` / `PREFS` / `setPref()` — les réglages du lecteur, rendus
  dans le point de montage `[data-readmount]` du panneau unique.
- `majSectionsReglages()` — le panneau Réglages est rangé en SIX sections
  repliables (`details.setgrp` : sources, Wikipédia, mots masqués, affichage,
  lecture et écoute, sauvegarde), toutes refermées à chaque `openSettings()` ;
  `openSettings(replaceFrom,grp)` en ouvre une d'emblée (le fil vide ouvre
  « sources »). Une section `data-hideempty` sans rien de rendu est masquée.
  Les points de montage et les id n'ont pas bougé : un scénario du banc qui
  CLIQUE dedans doit d'abord ouvrir la section (`.setgrp[data-grp=…] > summary`).
  Le menu (`menuSheet`) montre une phrase d'explication sous chaque libellé
  (`menu.d.*`), en trois blocs séparés — retour « j'y comprends plus rien ».
- `appTheme` / `APP_THEMES` / `renderThemePref()` / `setAppTheme()` — l'habillage
  de couleurs (`[data-thememount]`), en réponse au retour « les couleurs sont
  flash ». Hors de `PREFS`/`setPref()` pour la même raison que `LANG` : un
  effet de bord propre (`applyAppTheme()` pose `data-apptheme` sur `<html>` et
  recalcule `<meta name="theme-color">` depuis `--bg` calculé, jamais dupliqué
  en JS). Toute la page étant déjà bâtie sur les variables de `:root` (voir le
  `<style>`), un thème alternatif n'est qu'un bloc `:root[data-apptheme="…"]`
  qui les redéclare — sauf pour les nombreux `rgba(…)` qui varient l'opacité
  d'un accent (survols, séparateurs `.secttl`/`.prefrow`/…) : une fonction CSS
  n'accepte pas une couleur entière en paramètre, d'où `--redline-rgb` et
  `--blush-rgb`, le triplet R,G,B seul, à côté de `--redline`/`--blush` et
  redéclaré avec eux dans chaque thème. `"flamme"` (l'habillage d'origine,
  toujours le défaut) n'a pas d'attribut : c'est déjà `:root` sans sélecteur
  additionnel.
- `newsItems` / `learnItems` / `remix()` — les DEUX réserves du fil et leur
  entrelacement. `items` n'est jamais construit à la main : il est toujours
  `mixLists(newsItems, learnItems, mixLevel())`, qui s'appuie sur `interleave`
  (fonction pure de `src/lib.js`, testée). Chaque moitié se charge et se rend de
  son côté (`loadLearnPart`, `loadNewsPart`), `remix()` recompose, `render()`
  réconcilie par lien — donc glisser un article entre deux cartes n'en recrée
  aucune.
- `MIX_LEVELS` / `mixScore` / `applyMix()` — la dose d'apprentissage. Le curseur
  vit dans le panneau de réglages (`[data-mixmount]`, plus de bouton dédié dans
  la barre du haut — la boussole a été retirée, le réglage vivait déjà en
  double dans les réglages), rempli par `renderMix()` ; il s'applique au
  `change`, jamais à l'`input` (sinon le fil se reconstruirait à chaque pixel
  du glissement). Elle ne déclenche AUCUN réseau : seule
  l'entrelacement change. `adoptItems()` remélange donc toujours ce qu'il reprend
  (cache, instantané), sinon une dose changée entre deux sessions servirait
  l'ancien mélange ; et `feedSnap` mémorise la dose, pour re-rendre quand
  l'instantané ne lui correspond plus.
- `renderFilters()` / `openPicker()` — les deux pastilles de filtre et leur
  feuille. `filterChips()` fabrique les puces une seule fois pour les deux, qui
  ne peuvent donc pas diverger. La barre du haut tient en DEUX rangées, un
  métier chacune : marque + bouton menu (`.topline`), puis les filtres seuls
  (`.toprow.filters`, une moitié de largeur par pastille). Ne pas remettre les
  pastilles avec le bouton menu : elles retombent à « T… » dès qu'elles
  partagent la rangée avec autre chose. `filtersEl` EST la rangée — la masquer
  ne doit pas laisser une rangée vide, donc l'écart de 11 px qui la précède.
- `menuBtn` / `menuSheet` / `replaceDialog()` — la barre du haut avait QUATRE
  boutons d'icône à plat (Articles en mémoire, Enregistrés, Actualiser,
  Réglages) : une rangée qui grossissait à chaque action ajoutée, et qui a
  justement dû grossir pour « Mon activité » (voir `bumpCardScroll` plus bas).
  Un seul bouton menu ouvre maintenant `menuSheet`, qui les liste toutes (id
  inchangés — `histBtn`/`savedBtn`/`reloadBtn`/`openSheet` — donc leurs
  handlers et `setIcons()` les retrouvent tels quels, seulement déplacés dans
  la feuille). Naviguer du menu vers un panneau plus précis ne peut PAS passer
  par un `openDialog()` ordinaire : « une seule couche à la fois »
  (`pushDialogState`, voir plus bas) interdirait d'empiler une 2e entrée
  d'historique par-dessus celle du menu, et le retour arrière fermerait le
  panneau du dessous au lieu de celui affiché. `replaceDialog(from,to)` bascule
  donc les classes `.open` SANS toucher à l'historique : le panneau visé
  reprend l'entrée déjà posée par le menu. `openHistory()`/`openSaved()`/
  `openSettings()` prennent donc un `replaceFrom` optionnel (absent : ouverture
  normale, comme au 1er lancement ou depuis le CTA du fil vide).
  `#menuSheet` est un tiroir LATÉRAL (glissé depuis la DROITE, où vit le
  bouton qui l'ouvre), pas une feuille qui monte du bas comme les autres :
  seule exception à `.sheet{align-items:flex-end}`, avec sa propre
  transition — `display:flex!important` en permanence (jamais le
  `display:none` de `.sheet`, qui interdirait toute transition), visibilité
  pilotée par `opacity`/`pointer-events`, glissement par `transform` sur
  `.sheet__panel`. Rien d'autre que ce panneau n'a cette forme : les feuilles
  de contenu (listes, réglages) se lisent mieux en plein écran depuis le bas.
- `bumpCardScroll()` (incrément) / `statsBuckets()` (`src/lib.js`, testée,
  calcul) — le compteur de cartes défilées derrière « Mon activité »
  (`statsSheet`). Incrémenté dans `onCardChange(userScroll)`, au même endroit
  et avec le MÊME garde que `markVisibleSeen` (`samePending`) — mais PAS au
  même déclencheur : `userScroll` (vrai UNIQUEMENT depuis `onScrollFrame`, le
  vrai gestionnaire de défilement) distingue un swipe RÉEL d'un simple
  recalage de suivi. `onCardChange()` est aussi appelé sans avoir bougé le
  doigt — après un rendu (nouveau lot, dose changée), après `adoptItems()`,
  depuis un saut « Articles en mémoire » — et l'index courant peut alors
  désigner un article DIFFÉRENT (tête remplacée par un lot neuf) sans que
  l'utilisateur ait swipé. Compter sur `samePending` seul (comme
  `markVisibleSeen`, qui lui doit continuer à tourner dans tous les cas)
  faisait grimper le compteur à l'ouverture, avant le premier swipe.
  Stockage à DEUX niveaux (`cardStats`) : `days` ({"YYYY-MM-DD":n}), un total
  par jour civil local conservé sur la durée (élagué à `STATS_DAYS_MAX`,
  ~400, pour ne jamais grossir sans fin) ; `today` ({day,slots}), les QUARTS
  D'HEURE du jour EN COURS seulement — jamais conservés au-delà, réinitialisés
  dès que `dayKey(now)` change — la seule fenêtre qui a besoin d'un détail
  plus fin que le jour. `statsBuckets(period,...)` recompose le détail d'UNE
  période (heure : 4 quarts : jour : 24 heures ; semaine : 7 jours ; mois :
  ≤6 semaines civiles tronquées au mois ; année : 12 mois), toutes CALENDAIRES
  (semaine lundi→dimanche), jamais glissantes, plus le total de la période
  civile PRÉCÉDENTE (pour la comparaison affichée) — une clé/quart absent vaut
  0, jamais un état « inconnu » à part.
  « Mon activité » (`STATS_HTML`/`renderStats()`) affiche UN chiffre vedette +
  sa comparaison pour la période choisie parmi 5 onglets (heure/jour/semaine/
  mois/année, motif ARIA « tablist » — `aria-selected`, tabindex flottant,
  flèches/Origine/Fin dans `statsTabsKeydown`), le détail en graphique de
  barres ET en tableau (« Voir les données », alternative accessible aux
  mêmes buckets). Remplace un premier essai qui juxtaposait les cinq fenêtres
  à plat : des échelles incomparables (une heure et une année) ne disent rien
  de la PROPORTION, ni si UNE période donnée est haute ou basse pour
  elle-même. Vue « jour » (24 barres) DENSE : ni nombre ni libellé sous
  chaque barre (illisibles à cette largeur — un « 00h » y tronquait en
  « 0. »), un axe SÉPARÉ à 4 graduations à la place (`.statsaxis`, indices
  espacés régulièrement, libre de la largeur d'une colonne) ; la valeur exacte
  reste accessible via `aria-label` (lecteur d'écran), `.statsreadout`
  (toucher/clavier, `focusin` délégué sur `document` puisque les barres sont
  reconstruites à chaque rendu) et le tableau. La comparaison choisit compte
  ou pourcentage selon la période (`statsCmpText`) : un pourcentage serait
  bruyant sur heure/jour (+1 carte → +100 %), plus lisible sur semaine/mois/
  année où les totaux sont plus gros ; retombe sur le compte si la période
  précédente est à 0 (pourcentage sans objet). Les références de comparaison
  (`stats.cmp.ref.*`, `src/i18n.js`) portent leur PRÉPOSITION complète
  (« au mois dernier », pas « le mois dernier ») : composer « par rapport à »
  + une référence choisie par période cassait l'accord (« à le mois
  dernier ») — seul le français a cette contrainte, l'anglais garde
  « compared to {ref} » sans article.
  `resetStats()` : bouton de réinitialisation en pied de feuille, même
  mécanique à DOUBLE appui que `delFeed` (`statsResetArmed`, un 2e appui dans
  les 3 s confirme, sinon désarmement automatique — jamais de `confirm()`
  natif, l'app n'en utilise nulle part ailleurs). Utile pour de vrai, mais
  aussi la sortie proposée pour le seul cas où `days`/`today` peuvent diverger
  du réel : une mise à jour EN COURS DE JOURNÉE change la forme du stockage
  (c'est arrivé une fois pendant la construction de cette fonctionnalité,
  passant de `hourKey`/`hourCount` à `today.slots`) — le total du jour
  (`days`, champ inchangé) reste bon, mais le détail par heure d'AVANT la
  mise à jour est perdu (jamais écrit dans le nouveau format), d'où un
  graphique à zéro partout alors que le total ne l'est pas. Se résorbe tout
  seul le lendemain (nouveau jour, nouveau `today` écrit dans le format
  courant) ; le bouton permet de repartir propre tout de suite si on préfère.
- `mutedWords` / `estMasque` / `setMutedWords()` (et `mutedMatcher`,
  `src/lib.js`, testée) — les mots masqués. Filtrés dans `remix()`, donc à
  l'ENTRELACEMENT, jamais à la récupération : `newsItems`/`learnItems` gardent
  tout, retirer un mot ramène ses articles sans réseau, et `feedKey()` n'en sait
  rien (un instantané compare seulement `muet`, comme `mix`). Comparaison sur
  texte replié, jamais `\b` (voir les pièges). La regex Unicode est construite à
  l'exécution avec un repli : en littéral, un vieux moteur refuserait d'analyser
  tout `src/lib.js`. Les notifications natives (`NewsCheckWorker`) ne les
  appliquent pas.
- `regrouperSujets` / `sujetsAutres` / `majPastillesSujets()` / `openSujet()`
  (et `regroupeSujets`/`memeSujet`, `src/lib.js`, testées) — le regroupement
  par sujet : plusieurs sources qui couvrent le même événement ne font qu'UNE
  carte, les autres versions derrière la pastille « N sources » (`sujetSheet`).
  Même place que les mots masqués : dans `remix()`, à l'ENTRELACEMENT, jamais
  à la récupération — `newsItems` garde tout, décocher la case (panneau
  Sources, `LS_SUJETS`, activée par défaut) ramène les versions sans réseau.
  Le critère est PRUDENT exprès (fusionner deux sujets fait perdre un article,
  en manquer un ne coûte qu'une carte) : ≥ 3 mots porteurs communs ET ≥ 60 %
  du titre le plus court, dates à moins de 36 h, jamais deux articles de la
  même source. Comparaison aux seuls REPRÉSENTANTS, jamais à tous les membres
  (sinon des titres voisins deux à deux s'enchaînent). Trois points à ne pas
  défaire : les cartes figées passent en tête de la comparaison (la carte sous
  le doigt reste représentante) ; `markOneSeen` marque TOUTES les versions du
  sujet (sinon, au ↻ suivant, une version jamais vue d'une autre source
  redevient représentante et le sujet revient en tête) ; un représentant qui
  sort par `MAX_ITEMS` emmène ses versions. La pastille est posée APRÈS la
  réconciliation de `render()`, pas dans `cardHTML` : une carte réutilisée
  n'est jamais réécrite, alors que son sujet gagne des versions à chaque lot.
  Le flash info saute les versions absorbées. Scénario `sujets`.
- `demarrerEcoute()` / `arreterEcoute()` / `lireEnBoucle()` — « Écouter le
  fil ». Une GÉNÉRATION (`ecouteGen`) comme `loadSeq` : toute promesse d'une
  lecture dépassée est ignorée. Le texte (titre PUIS détail) est lu PHRASE PAR
  PHRASE (`ttsChunks`, `src/lib.js`, morceaux ≤ 200 caractères) : d'un seul bloc,
  certains moteurs abandonnaient au bout de ~15 s sans le signaler, et on
  n'entendait que le titre. Les emoji sont retirés avant (`sansEmoji`) : un moteur
  les prononce (« visage qui pleure de rire »). La carte lue est suivie par son ARTICLE (`ecouteCle`,
  `seenKey`), jamais par son nœud. `ecouteCle` est posée AVANT le défilement
  automatique, pour qu'`onCardChange` ne prenne pas ce défilement pour un swipe ;
  un vrai swipe reprend la lecture sur la carte d'arrivée, et la boucle ne
  ramène JAMAIS en arrière quelqu'un qui a bougé pendant la respiration entre
  deux cartes. Arrêts : `openDialog` (sauf le menu, qui porte le bouton),
  `replaceDialog`, `startVideo`, `openArticle`, `visibilitychange`. Natif :
  `InAppBrowserPlugin.speak`/`stopSpeaking` (`TextToSpeech`, créé à la première
  demande ; `speak` se résout à la FIN de la phrase), et la déclaration
  `<queries>` `TTS_SERVICE` du manifeste — sans elle, Android 11+ cache le moteur.
- `parle()` / `parlable()` (`src/lib.js`, testée) — ce qu'on PRONONCE n'est pas ce qu'on AFFICHE. Chiffres (accords du français : « quatre-vingts », « deux cents », « soixante et onze »), pourcentages, euros et centimes (« 3,50 € » → « trois euros cinquante »), unités, heures (« 14h30 »), rangs et siècles (« XIXe », « 21e », « Napoléon Ier »), rois et papes (« Louis XIV » → « Louis quatorze »), dates `12/03/2024`, plages et scores (« 2-1 » → « deux à un »), signes (« -5 °C »), abréviations (M., Mme, Dr, St, n°, etc., av. J.-C.) et URL retirées. Appliqué dans `texteDeCarte`, `teteDActu` et sur les extraits (`desc`), donc AVANT `ttsChunks` : celui-ci coupe aux points, et « M. Dupont » y serait coupé en deux. **Jamais** sur `entree.source`/`entree.title` (affichés dans la notification) ni sur `excerpt` (donné tel quel au modèle de résumé). Français seulement (`LANG==="fr"`). Choix volontaires : pas de lookbehind (vieux moteurs), les nombres qui commencent par 0 (`06 12…`) et collés à une lettre (`5G`, `G7`, `A380`) sont laissés au moteur, genre toujours masculin (« un » même devant un nom féminin), et ce que le MODÈLE de résumé écrit côté natif n'est PAS normalisé (Java, non traité). Piège de test : les fixtures du banc (`Wiki 1`) sont désormais lues « Wiki un », d'où `parle()` dans les attendus de `ecoute`.
- `planifierResumes()` / `resumeDansCarte()` / `appliquerMode()` / `resumerEnDirect()` /
  `cardAiPref` / `cardAiMode` — **ESSAI** du résumé IA sur les cartes (APK, réglage
  désactivé par défaut, dans « lecture »). Le ✨ du RAIL (`sumBtn`) est l'interrupteur
  d'un MODE RÉSUMÉ qui vaut pour TOUT le fil et survit au relancement
  (`fluxswipe.cardai.mode.v1`) : mode actif, chaque carte d'actu s'affiche sur son
  résumé dès qu'on y arrive (`appliquerMode`, appelé par `planifierResumes` à chaque
  changement de carte) — tout de suite s'il a été préparé, sinon « Résumé en
  préparation… » puis écrit en direct (`stream:true` → `FlashSummarizer.requestNow`,
  événement `cardSummaryPiece`), lancé seulement après `CARD_AI_MODE_MS` sur la carte
  (une carte effleurée ne coûte rien). Une carte dont la préparation est DÉJÀ en cours
  l'attend (`attendrePrep`, `cardAiPrep`) au lieu de la jeter et de tout refaire — et la
  voit S'ÉCRIRE : les préparations aussi envoient leurs morceaux (`cardSummaryPiece`,
  retenus dans `cardAiEcrit`), donc la carte montre d'emblée le texte déjà écrit puis la
  suite, au lieu de « en préparation » puis tout d'un coup ; en mode,
  la préparation démarre après 400 ms et vise DEUX cartes d'avance. Le modèle dépasse
  souvent les deux phrases demandées et bute sur sa limite au milieu d'un mot : le texte
  est coupé après la dernière phrase complète, côté natif
  (`FlashSummarizer.completeSentences`, qui vaut aussi pour l'écoute) et côté page
  (`phrasesCompletes`, cache compris). FORMAT : une carte a sa PROPRE consigne
  (`Summarizer.cardSystemPrompt`, `summarizeCard`, 260 jetons au plus — un filet : à 190 le modèle butait au milieu de sa dernière phrase, que la coupe faisait ensuite disparaître sous les yeux ; l'arrêt après la 4e phrase garde la longueur) — trois ou quatre
  phrases, ~70 mots, l'essentiel puis le contexte, noms et chiffres gardés — distincte de
  celle du flash info parlé (deux phrases), jugée « un peu courte » à l'essai ; d'où le
  cache `fluxswipe.cardai.cache.v2` (les résumés v1 sont refaits). VITESSE : le modèle est
  ARRÊTÉ dès sa dernière phrase utile (2 pour le flash, 4 pour une carte,
  `FlashSummarizer.countSentences`, qui ignore « M. », « Mme. » et les initiales) au lieu
  d'écrire pour rien des phrases coupées ensuite ; les cartes lui donnent 3 000 caractères
  de la page (`CARD_AI_ARTICLE_CHARS`, l'écoute garde 3 500) ; en mode résumé le modèle est chargé
  d'avance (`cardSummaryWarm`, à l'activation, au démarrage, au retour au premier plan)
  et gardé 5 min au lieu de 90 s. Une écriture INTERROMPUE (le natif rend la raison :
  `priorite`, `abandon`, `liberation`, `inactivite`…) ne fait plus repasser la carte
  par « en préparation » : si elle est toujours sous les yeux, la reprise part aussitôt
  en gardant le texte déjà écrit à l'écran (`deja`/`prec`, jamais de recul, deux
  reprises au plus) ; sinon le texte est gardé dans `cardAiPartiel` pour le retour.
  Retour d'essai qui l'a montré : « ça apparaît, puis de nouveau en préparation, puis
  ça revient ». Sous le réglage, `cardAiHist` garde les six derniers événements avec
  leur cause. Quitter une carte en cours d'écriture : la
  suivante passe devant, l'ancienne retrouve son extrait et sera reprise au retour. Un
  nouvel ✨ sur une carte d'actu coupe le mode (extraits partout) ; ✨ enfoncé = mode
  actif. Le ✨ garde la feuille du lecteur sur Wikipédia, les vidéos, et quand le mode
  ne peut pas s'appliquer (réglage coupé, modèle absent, écoute en cours). Un article
  impossible à résumer garde son extrait, sans couper le mode. Le texte résumé porte un
  liseré et l'étiquette « Résumé IA » DANS LA LIGNE DE LA DATE (au-dessus du texte,
  elle faisait remonter le titre). Pendant l'écriture, la zone de texte RÉSERVE d'emblée
  la hauteur maximale d'un résumé (`reserverHauteur` : interligne × lignes de la coupe
  CSS — posée sur une CALE invisible après le paragraphe, `.card__aires`/`majReserve`, jamais en `min-height` sur le paragraphe, dont le liseré descendait alors dans le vide sous un résumé court), pas celle de l'extrait — la carte étant calée en bas, une zone qui grandit
  pousse le titre vers le haut à chaque ligne (même défaut que dans la feuille de
  résumé du lecteur, revenu avec les résumés de quatre phrases) ; la réserve est
  rendue aux cartes QUITTÉES (`libererHauteurs`) et, sur la carte sous les yeux, seulement une fois l'écriture FINIE, en un seul mouvement doux (`relacherReserve`, transition de la cale) : laissée en place, elle laissait un grand vide sous un résumé court, que l'utilisateur ne voyait disparaître qu'en revenant sur la carte. Et le texte
  affiché pendant l'écriture ne recule jamais (`cardAiVu`, tenu PAR ARTICLE et non par élément : une carte reconstruite ou une écriture relancée repart de ce qui était à l'écran) : retour « ça affiche un
  début, ça l'efface, ça remet ». Une carte qui arrive SANS geste (fil renouvelé, réouverture tardive, reprise de lecture : `planifierResumes(card,geste)`, `geste` = `userScroll` d'`onCardChange`) part DIRECTEMENT en préparation, sans le délai `CARD_AI_MODE_MS` ni l'extrait montré entre-temps : sur la 1re carte d'un fil neuf, regardée immobile pendant que le modèle (libéré en arrière-plan) se recharge, extrait → « en préparation » → résumé se lisait comme « ça affiche, ça retire, ça remet ». Une écriture interrompue garde son texte à l'écran. Android peut terminer le résumé de la carte et préparer les cinq suivantes, puis le fil importe les résultats avant de reprendre l'écriture (voir `docs/architecture/2026-12-03-resumes-arriere-plan.md`). Scénario `resumecartes`, cas « réouverture tardive » et « arrière-plan pendant l'écriture ». Un résumé a droit à 12 lignes (10 pour un extrait). La page envoie au natif la place de la zone en caractères (`placeResume`, `maxChars` → `FlashSummarizer.setBudget`) : le modèle s'arrête après une phrase complète quand une autre ne tiendrait plus. Ce qui déborde quand même est d'abord RÉTRÉCI dans la même hauteur (`tenirDansCoupe` : police jusqu'à 13,5 px, plus de lignes), et retiré par phrases entières seulement en dernier recours — retirer d'emblée faisait disparaître sous les yeux une phrase en cours de lecture (« la dernière phrase s'enlève »). La taille rétrécie ne remonte jamais tant que la carte garde son résumé (`p.dataset.fs`) ; l'étiquette « Résumé IA » n'est réécrite que si elle change (recréer son icône à chaque morceau clignotait) ; une fois quatre phrases finies, le début de la cinquième déjà reçu n'est pas affiché (`phrasesFinies`, même compte que le natif), puisque la coupe finale le retirerait. Versions écartées, dans l'ordre : remplacement automatique du
  texte des cartes hors écran sans geste (tantôt résumé, tantôt extrait selon le
  timing), pastille dans la carte (doublon du ✨ du rail), ✨ valable pour UNE carte
  (il fallait réappuyer à chaque swipe), et carte laissée sur son extrait pendant la
  préparation (« rien ne se passe » : d'où l'état « en préparation »). La PRÉPARATION
  d'avance reste invisible : après `CARD_AI_DWELL_MS`, la suivante puis la courante
  (en Wi-Fi et en charge, ou toujours). Annulation native GLOBALE : rien pendant
  l'écoute, modèle libéré à l'ouverture du lecteur, en arrière-plan et après 90 s sans
  demande. Sous le réglage : mesures (durées, part des résumés affichés tout de suite,
  délai du premier mot) et « Dernier ✨ » (`noterDiag`, la branche prise et pourquoi —
  pas de console sur téléphone). Scénario `resumecartes`.
- `pausePref` / `verifierPause()` — la pause douce. Lit le compteur de « Mon
  activité » (`cardCounter`, jamais un second), appelé au même endroit que
  `bumpCardScroll`. Jamais par-dessus un panneau, une vidéo ou l'écoute ; un
  palier manqué attend le suivant.
- `CHANGELOG` / `openChangelogIfNew()` / `renderChangelog()` — la feuille
  « Nouveautés » (`changelogSheet`), accessible en permanence depuis le menu
  (`changelogBtn`) et ouverte AUTOMATIQUEMENT dès qu'`APP_VERSION` a changé
  depuis la dernière ouverture. `CHANGELOG` est une liste manuelle
  `{v,date,items}` (plus récent en tête, `items` = clés i18n) — pas une entrée
  par bump d'`APP_VERSION` (la plupart ne changent rien de visible), une par
  mise à jour qui vaut la peine d'être annoncée. `changelogLastSeen()`
  (`fluxswipe.changelog.seen.v1`) distingue trois cas au démarrage : jamais de
  clé ET premier lancement (`firstRun`) → rien à montrer, `welcomeSheet` fait
  déjà l'accueil, on se contente d'enregistrer `APP_VERSION` en silence
  (sinon un utilisateur qui vient d'installer l'app verrait un historique
  qu'il n'a pas vécu) ; jamais de clé mais un fil déjà en place (utilisateur
  EXISTANT qui reçoit cette fonctionnalité pour la première fois) → on montre
  seulement `CHANGELOG[0]`, pas tout l'historique ; une clé plus ancienne que
  la version courante → toutes les entrées plus récentes qu'elle, au cas où
  l'app soit restée fermée pendant plusieurs mises à jour. Marqué vu au même
  sens que `markVisibleSeen`/`bumpCardScroll` (« affiché », pas « lu ») : dès
  l'ouverture, pas à la fermeture.
- `MQ_VOLET` / `majVolet()` / `sauterVersHk()` — le **volet de gauche du
  paysage LARGE** (pliant déplié, tablette, fenêtre desktop couchés). Il
  n'invente aucune vue : c'est la feuille « Articles en mémoire » posée à
  demeure, aux MÊMES rangées (`histRowHTML`) et avec le MÊME saut
  (`sauterVersHk`, extrait exprès pour être partagé par les deux — il ne peut
  donc pas y avoir deux façons de toucher une rangée).
  Deux paysages, séparés par la HAUTEUR et jamais par un nom d'appareil (même
  règle que « systop ») : un téléphone couché est large et PLAT (932×430) et
  garde son verrou d'orientation ; un pliant déplié est large et HAUT
  (~1224×924 points CSS pour 1848×2448 pixels) et gagne le volet. **560 px de
  hauteur** ne peut pas se tromper de catégorie — être HAUT de 560 couché,
  c'est être LARGE de 560 debout, et aucun téléphone ne l'est (plafond ~480).
  L'invariant qui rend tout cela sûr tient en une phrase : **la géométrie
  VERTICALE du fil ne bouge pas**. Les cartes font toujours 100dvh, seule la
  LARGEUR de `#feed` est réduite — d'où `currentIndex`, `scrollToCard`,
  `rememberPos`, `scrollFix` et la reprise de lecture inchangés, pas une ligne.
  Ne pas défaire : dès qu'une carte cesse de faire une hauteur d'écran, c'est
  tout le suivi de position qui est à reprendre.
  DEUX granularités de mise à jour, et pas une : la REFONTE (`voletSale`, posé
  par `render()`, le seul moment où `items` change) reconstruit les rangées ;
  le REPÈRE (`voletCle`) ne fait que déplacer les classes `--now`/`--past` et
  tourne, lui, à chaque frame de défilement via `onCardChange()`. Refaire
  l'`innerHTML` à chaque frame rechargerait les vignettes de tout le fil et
  casserait le défilement du volet à chaque swipe. Sur téléphone, `majVolet()`
  sort à sa première ligne (un `matchMedia`), et le CSS masque le volet en
  `display:none` — donc aussi pour les lecteurs d'écran. Détail complet :
  `docs/architecture/2026-09-01-paysage-large-volet.md`.
- `openHistory()` / `histRowHTML()` — la feuille « Articles en mémoire »
  (bouton liste de la barre du haut) : une VUE de `items`, refaite à chaque
  ouverture, qui ramène sur une carte dépassée d'un swipe de trop. Rien n'est
  stocké ni chargé — ce que le fil a jeté (tête au-delà de `MAX_ITEMS`,
  changement de filtre) n'y est pas, d'où le nom. Le retour se fait par
  `seenKey()`, JAMAIS par l'index de la rangée : un lot arrivé en arrière-plan
  entre l'ouverture et le toucher a pu réentrelacer le fil.
- `filterSponsored` / `isPromotionalItem()` (`src/lib.js`) — filtre sponsorisé
  ET bons plans, un seul réglage (case dans le panneau Sources, activée par
  défaut). Appliqué dans `fetchFeedRobust()`, donc identique web/natif sans
  aucun appel réseau. Détection par texte (titre/résumé/catégorie RSS) pour le
  sponsorisé ; par chemin d'URL (`/bons-plans/`) pour les bons plans — un titre
  de bon plan est en général purement descriptif (prix, produit), sans jamais
  dire « bon plan ».
- `videoIdOf()` / `startVideo()` / `stopVideo()` — les cartes vidéo. `youtubeId`
  (`src/lib.js`, testée) reconnaît le lien ; `videoIdOf` est le SEUL point de
  décision, parce que CINQ endroits en dépendent (la classe et les trois
  marqueurs de sonde dans `cardHTML`, l'image de secours dans `applyBg`) et que
  les laisser tester chacun de leur côté garantit qu'ils divergeront. UN lecteur
  au plus dans tout le fil, comme le rail de partage — et QUATRE points d'arrêt,
  aucun facultatif : `onCardChange` (on a quitté la carte), `unobserveCard` (elle
  quitte le fil), `render()` avant `insertBefore` (voir ci-dessous),
  `visibilitychange`/`openDialog` (sinon le son continue derrière). L'identifiant
  est concaténé dans l'`src` sans échappement, ce qui n'est légitime QUE parce
  que `youtubeId` ne rend rien d'autre que `[A-Za-z0-9_-]{11}` — même rôle que
  `oneOf()` côté natif. Scénario `video`.
- `autoVid0()` / `montrerPlaySiArrete()` / `stopVideo(relais)` /
  `apercuVideo()` / `rendreFocusPage()` — la lecture auto à **0 s** et le
  toucher pendant une vidéo. À 0 s (nature « Vidéos » seulement), le texte et
  le ▶ des cartes vidéo sont masqués D'AVANCE (`html.autovid0`, sans
  transition) pour qu'aucun article ne clignote pendant le swipe ; toute carte
  vidéo SOUS LES YEUX qui ne joue pas récupère son ▶ (`card--stopped`) — sinon
  la première carte, ou une lecture refusée, ne se regarderait plus du tout.
  D'une vidéo à la suivante, l'entrée d'historique est PASSÉE (`relais`,
  `entreeVideoLibre`), jamais rendue puis reprise : le `history.back()`
  asynchrone arrivait après le lancement de la suivante et son popstate
  l'arrêtait — une vidéo sur deux restait sur sa vignette (mesuré).
  L'iframe n'expose aucun clic : un toucher se voit seulement à la perte de
  focus de la page (`blur`, activeElement = l'iframe), qui ouvre l'aperçu
  (barre, chaîne, date, rail) et COMPTE COMME UN GESTE (`gesteDepuisArrivee`),
  de même qu'un défilement pendant une lecture (`onScrollFrame`) — sinon,
  après un retour au premier plan, la barre ne repartait plus jamais. Le
  focus est ensuite rendu à un élément de la PAGE (puits invisible), et un
  filet le reprend chaque seconde hors aperçu : `iframe.blur()`/
  `window.focus()` seuls ne suffisent pas dans la WebView, et sans focus côté
  page plus aucun toucher ne déclenche d'aperçu.
- `SOURCE_KINDS` / `socialFeedCandidates()` / `renderSourceHelp()` — les façons
  d'ajouter une source, et leur AIDE. `socialFeedCandidates` (`src/lib.js`, pure,
  testée) lit ce que l'utilisateur tape — `r/france`, `u/nom`, `@nom@instance`
  (Mastodon), `#tag@instance`, `@nom.bsky.social`, `!communauté@instance`
  (Lemmy), ou l'adresse de la page — et rend les flux RSS À ESSAYER. Aucune
  requête dans la lib : `addFeed` VÉRIFIE chaque candidat (`docFluxChaine`)
  avant de l'adopter, et une forme reconnue qui ne donne rien retombe sur la
  découverte ordinaire si c'est une adresse (un `/c/nom` PeerTube passe d'abord
  pour du Lemmy). Le nom enregistré est celui qu'on a tapé (`r/france`), pas le
  titre du flux. Instagram, TikTok et Facebook n'ont aucun flux : ils ne sont
  PAS pris en charge, et passer par RSSHub ou un équivalent tiers non choisi irait
  contre « aucun appel à un tiers non choisi » (l'aide le dit, entrée `nosocial`).
  **RÈGLE : toute nouvelle façon d'ajouter une source se déclare dans
  `SOURCE_KINDS` (type, exemple) ET reçoit ses textes `src.<type>.title` /
  `src.<type>.desc` en fr et en dans `src/i18n.js`** — c'est l'aide « Que peut-on
  ajouter ? » du panneau Sources (`renderSourceHelp`, exemples touchables qui
  remplissent le champ). `test/lib.test.js` échoue si un type n'est pas documenté
  dans les deux langues ou si son exemple n'est pas reconnu : l'aide ne peut pas
  rester en retard sur ce que l'app sait ajouter.
- `urlDuFlux()` / `fluxShorts()` — l'URL réellement INTERROGÉE pour une source.
  Elle ne diffère de l'URL enregistrée que pour une chaîne YouTube, dont on
  interroge la playlist « Shorts » (`youtubeShortsFeedUrl`, `src/lib.js`, testée).
  Point de substitution UNIQUE, au moment de la requête : `feed.url` reste ce que
  l'utilisateur a ajouté ou importé, donc rien à migrer et un OPML exporté reste
  celui qu'on a importé. `fluxShorts()` pose la question séparément, parce que
  DEUX endroits doivent tolérer un lot vide de la part d'une chaîne sans Short —
  `fetchFeedRobust` (ne pas payer le repli rss2json) et `pump` (ne pas l'annoncer
  « injoignable »). Scénarios `video` et `shortsvide`.
- `titreDuFlux()` / `nomDeSource()` / `adopteNomDeSource()` — le nom d'une chaîne
  YouTube. Son URL ne contient qu'un `channel_id` OPAQUE, donc `addFeed` ne
  savait la nommer que `hostOf()` — « youtube.com », pour toutes : trois lignes
  identiques dans le panneau Sources et trois puces identiques dans le filtre.
  Le vrai nom n'existe que DANS le flux, on l'apprend donc au premier
  chargement (`pump()`, seul endroit qui tient à la fois le flux et sa réponse)
  et, à l'ajout manuel, par une requête EN ARRIÈRE-PLAN (`nommerChaine`) pour ne
  pas laisser « youtube.com » à l'écran jusqu'au chargement suivant. Le
  sélecteur est `feed > title, channel > title` — ENFANT DIRECT, sinon on
  ramasse le titre du premier article (ou le `<media:title>` de son
  `<media:group>`). Depuis les Shorts seuls, ce n'est plus le flux d'une CHAÎNE
  qu'on interroge mais celui d'une PLAYLIST auto-générée, dont le `<title>` est
  celui de la playlist (« Shorts », le même pour toutes les chaînes) : d'où le
  second argument de `titreDuFlux`, qui prend alors `feed > entry > author >
  name` — le seul endroit du flux où vit le nom de la chaîne. Sans lui, toutes
  les chaînes s'appelleraient « YT · Shorts », soit exactement le défaut qu'on
  avait corrigé. Le tour de rôle des actus, lui, alterne article et vidéo
  1 pour 1 (voir plus bas, « tour de rôle PAR NATURE ») — sans quoi le nom
  distinct de chaque chaîne lui donnerait sa propre part, comme un site de
  presse entier.
- `persistFeeds()` vs `save()` — `save()` pose `feedsDirty` et re-rend les
  filtres ; RENOMMER une source ne change pas la liste de ce qu'on interroge, et
  passer par `save()` ferait recharger tout le fil au prochain « Voir mon fil »
  pour un simple libellé. D'où la persistance nue.
- `articleMetaFor()` / `checkPaywall()` / `checkMissingImage()` — deux filets
  asynchrones, tous deux gated par `IntersectionObserver` (jamais pour tout le
  fil) et partageant le MÊME cache par lien (`ogCache`), pour ne jamais
  interroger deux fois la page d'un même article. `checkPaywall` (candidats
  seulement, voir `isPaywallCandidateDomain`) pose la pastille `$` si
  `isPaywalledHtml` confirme sur la vraie page (pas le domaine, qui ne sert
  que de préfiltre). `checkMissingImage` comble une image totalement absente du
  flux (contrairement à `applyBg`, qui ne s'occupe que d'une image trop
  petite).
  **AUCUNE de ces sondes ne vaut pour une carte Wikipédia** : jamais payante,
  jamais sponsorisée, et son image vient de l'API, pas d'une page HTML tierce.
  `cardHTML` l'écarte des trois marqueurs (`data-pw`, `data-sponsor`,
  `data-noimg-link`) ; `applyBg`, longtemps la dernière à l'oublier, le fait
  maintenant aussi — et son test « rien à interroger » passe AVANT la mesure de
  largeur, qui ne servait qu'à décider de cet appel. Le motif vaut d'être
  retenu, il n'est pas évident : MediaWiki n'AGRANDIT jamais un raster, donc une
  vignette rendue sous `pithumbsize` dit que le fichier source est lui-même plus
  petit — l'`og:image` de l'article, plafonné à cette même source, ne peut pas
  faire mieux. Mesuré avant correction : 20 appels `/api/og` pour 20 cartes
  parcourues, soit une invocation serverless par carte en dose « Wikipédia
  seul ».
- `learnSpare` / `prefetchLearnSpare()` / `takeLearnSpare()` — le lot Wikipédia
  d'AVANCE, seul moyen de rendre le ↻ rapide sans toucher à la règle de cache
  ci-dessous (le lot reste réclamé au nonce, il est simplement demandé plus
  tôt). Réserve d'UN lot, ARMÉE seulement par un premier ↻ (qui n'utilise pas le
  bouton ne paie aucune requête de plus), à USAGE UNIQUE — `takeLearnSpare` la
  vide même quand elle ne convient pas, sinon elle reviendrait servir deux fois
  le même lot — et liée au fil qui l'a demandée (`key` = `feedKey()`), sinon un
  changement de langue ou de filtre se verrait servir le lot du fil précédent.
  Elle est REFILTRÉE au moment de l'usage, et pas seulement à sa constitution :
  `fetchLearn` applique bien `dropSeen`, mais AVANT que l'utilisateur ne lise,
  et entre les deux il a précisément passé son temps à lire. Le filet « tout est
  déjà vu » de `loadLearnPart` ne rattrapait pas ce cas — il ne se déclenche que
  si le lot est INTÉGRALEMENT vu, alors que le défaut ordinaire est partiel
  (mesuré : 5 cartes déjà lues sur 20 resservies au ↻ suivant). Sous
  `LEARN_SPARE_MIN` articles encore neufs (la moitié du lot), la réserve est
  jetée plutôt que servie maigre : autant payer le réseau et servir un lot
  entier. Scénario `avancewiki`.
- `hideSeen` — mode « Cacher les articles déjà lus du fil », une case posée
  dans la feuille « Articles en mémoire » (`openHistory`) mais qui ne
  commande QUE la RÉCUPÉRATION (`fetchLearn`, `loadLearnPart`,
  `takeLearnSpare`, le tri des files d'actus dans `rebuild`) — jamais la VUE
  de cette feuille elle-même. Défaut ACTIVÉ : c'est le comportement
  historique de l'app (voir `seenNews` ci-dessous), personne ne le voit
  changer tant qu'il ne touche pas la case.
  Une première version la faisait AUSSI filtrer la vue — cohérent en
  apparence (la case vit dans cette feuille), mais deux défauts opposés s'y
  sont succédé : d'abord la vue seule filtrait, donc la case décochée
  laissait quand même `dropSeen` écarter les articles déjà lus AVANT qu'ils
  n'atteignent la feuille (« je perds ceux que j'avais déjà vus au refresh ») ;
  corrigé en la faisant jouer sur les deux, retour explicite de l'utilisateur
  ensuite : la feuille « Articles en mémoire » doit rester un INVENTAIRE
  complet en toute circonstance, cochée ou non — c'est justement à ça qu'elle
  sert, retrouver un article même déjà lu. Elle distingue donc les articles
  déjà lus par un badge (`itemSeen`, dans `histRowHTML`), calculé sur l'état
  réel et totalement INDÉPENDANT de `hideSeen`.
- `ICON_*` / `setIcons()` — UNE famille de tracés pour toute l'app (2 px,
  boîte de 24, `currentColor`), posée aussi dans la barre du haut. Ne pas y
  remettre d'emoji ni de glyphe de police : ils ne s'alignent pas entre eux.
  Les emoji restent là où ils sont une valeur (badge de thème, puces de listes).
- `scrollToCard()` / `scrollFix` — le filet de repositionnement s'exécute une
  frame plus tard : sans son compteur de génération, celui d'un rendu dépassé
  revient défaire la décision du rendu suivant (une repeinture progressive
  ancrée sur l'article lu annulait le `forceTop` du rendu final).
- `cardsPerSwipe` / `groupItems` (`src/lib.js`, testée) / `cardItems()` /
  `itemIndexOfCard()` / `cardIndexOfLink()` — le réglage « Articles par carte »
  (1 à 5) et, surtout, **les DEUX granularités qu'il a séparées**.
  `feedEl.children` compte des CARTES, `items` compte des ARTICLES : à
  `cardsPerSwipe===1` (le défaut) les deux coïncident exactement, et
  `currentIndex()` a donc longtemps servi d'index dans `items` un peu partout
  sans que ce soit faux. Au-delà, une carte porte N articles et les deux
  échelles divergent d'un facteur N — c'est le piège de cette fonctionnalité,
  et il ne se voit PAS en lecture de code, chaque site pris isolément
  paraissant correct. Tout ce qui raisonne en ARTICLES passe par
  `itemIndexOfCard()`/`currentItemIndex()` (gel de `remix`, `survivingLink`,
  `learnCardsAhead`, l'`idx` mémorisé par `rememberPos` et relu par
  `resolveResume`, la ligne « en cours » d'`openHistory`) ; tout ce qui DÉFILE
  passe par `cardIndexOfLink()`, jamais par une arithmétique d'index —
  `scrollToCard` prend un index de CARTE, et un groupe peut « sauter »
  par-dessus les vidéos qui le séparaient dans `items` (voir `groupItems`,
  dont le prédicat `isSolo` sort les vidéos du regroupement : une vidéo se lit
  SUR sa carte). Mesuré avant correctif, à N=3 : « Articles en mémoire »
  atterrissait sur une tout autre carte (souvent hors du fil, donc sans rien
  faire ni rien dire), et le gel de `remix(true)` ne couvrait que les deux
  premiers articles du fil au lieu de la carte sous le doigt.
  Corollaire de registre : `cardGroups` (id de carte -> groupe) suit `cardReg`
  À LA TRACE, `snapshotFeed`/`restoreFeed` compris — `restoreFeed` écrase le
  DOM sans passer par la boucle de retrait de `render()` ET rembobine
  `cardSeq`, donc une entrée oubliée porte un id que `cardSeq` va
  redistribuer, et une carte héros neuve hérite du groupe fantôme d'un fil
  quitté. L'instantané mémorise aussi `cards:cardsPerSwipe`, pour la même
  raison que `mix` : le HTML retenu porte le regroupement d'alors.
- `showTop()` / `hideTop()` / `armerRetraitBarre()` — la barre du haut est un
  CALQUE au-dessus du fil, masqué au moindre défilement et rappelé d'un tap sur
  une carte. Elle repart aussi TOUTE SEULE après `TOP_AWAY_MS` (3 s) : revenue
  d'un tap, elle restait sinon posée là indéfiniment tant que le doigt ne
  bougeait plus — sur une carte à parts égales, exactement par-dessus la 1re
  ligne (mesuré : titre recouvert à 100 % dès `cardsPerSwipe` ≥ 4). Deux
  situations REPORTENT l'échéance sans jamais l'annuler : un panneau ouvert
  (`topEl.inert`, le signal déjà posé par `openDialog` — sans lui, l'accueil du
  1er lancement consommait les 3 s et le tout premier fil s'affichait sans
  barre) et une navigation au CLAVIER dans la barre. Ce second test est
  `:focus-visible`, **jamais** `contains(document.activeElement)` :
  `closeDialog` rend le focus au bouton qui a ouvert le panneau, donc souvent à
  un bouton de la barre, au doigt comme au clavier — avec `activeElement`, tout
  panneau refermé laissait la barre à l'écran pour toujours. Et `closeDialog`
  réarme explicitement, pour que la fermeture d'un panneau donne 3 s pleines et
  non le reliquat d'une échéance reportée. Le flou (`.top::before`) est la même
  recette que celle du bloc de texte d'une carte avec image — un seul flou dans
  l'app, et UNE surface fixe, jamais une par carte (voir le rail).
- `feedKey()` — identité du fil : LANG, les deux filtres (source d'actu, thème
  Wikipédia). Cache local, `feedSnap` et test « même fil » en dépendent.
  **`cardsPerSwipe` n'en fait PAS partie** : il ne change rien à ce qui est
  chargé, seulement au découpage en cartes (comme la dose), d'où un simple
  `render()` et aucun appel réseau.
- `feedSnap` — état du fil mémorisé par filtre ; revenir à un filtre déjà vu ne
  recharge rien.
- `LANG` / `T()` / `src/i18n.js` — la couche de traduction de l'interface.
  Le français (`STRINGS.fr`) est la langue COMPLÈTE, source de vérité ; les
  autres langues (aujourd'hui `en`) sont des couches par-dessus, `T()` y
  retombe sur le français si une clé manque — ajouter une langue est donc
  incrémental. Un seul réglage pilote deux choses : les textes de l'app ET la
  langue interrogée sur Wikipédia (`LEARN.wikiUrl(catKey, LANG)`, `qByLang`
  dans `src/learn-core.js`) — changer de langue change donc aussi `feedKey()`
  et relance un chargement. `applyI18n()` traduit le HTML statique via
  `data-i18n`/`data-i18n-attr` ; le contenu généré (toasts, panneaux
  reconstruits) appelle `T()` directement. `catLabelT()` fait le pont avec les
  centres d'intérêt : le français lit `CATEGORIES.label` (`src/learn-core.js`)
  directement, les autres langues passent par `T("cat.<clé>")`.
  **Non traduits, par choix documenté dans `src/i18n.js`** : le contenu des
  articles (RSS, Wikipédia — aucun appel de traduction n'est fait) et
  `relTime()` (dates relatives toujours en français, à reprendre séparément).

### Natif (`android/app/src/main/java/eu/lielu/news/`)

| Fichier | Rôle |
| --- | --- |
| `MainActivity` | `registerPlugin(InAppBrowserPlugin)` **avant** `super.onCreate` ; `onResume()` évalue `refreshIfStale()` dans la WebView — signal de reprise le plus fiable, sans passer par le pont `@capacitor/app`. **Jamais `loadFeeds()` en direct** : voir la garde ci-dessous |
| `InAppBrowserPlugin` | Pont JS→natif : `open`, `share`, `saveFile`, `syncBlocklist`, `clearBlocklist`, `systemInsets` |
| `InAppBrowserActivity` | Le lecteur : barre escamotable, insets, injections. `applyWebPadding()` pose une **marge de vue** (`topMargin`), jamais un padding, sur `reader_web` — un padding ne pousse jamais un élément `position:fixed`/`sticky` (l'en-tête de la plupart des sites de presse), qui resterait donc caché sous la barre |
| `ListenService` | **Mode radio** : « Écouter le fil » téléphone posé, écran éteint. Service au premier plan `mediaPlayback` (permissions `FOREGROUND_SERVICE*`, `WAKE_LOCK`), qui porte son PROPRE `TextToSpeech`, une `MediaSession` (notification : précédent / pause / suivant / arrêt, boutons du casque), le focus audio et un wake lock partiel. Le JS ne le pilote pas : il lui remet un INSTANTANÉ BORNÉ du fil (`fileEcoute()`, 40 cartes SANS les cartes vidéo, déjà découpées par `ttsChunks`) via `InAppBrowserPlugin.listenStart`, et le suit par l'événement `listen` / `listenStatus` (`surEtatEcoute`, `syncEcouteService`). Écran éteint la WebView est figée : c'est pourquoi la boucle JS ne peut pas servir. `visibilitychange` ne coupe donc plus l'écoute quand le service existe (`ecouteService()`) ; la notification est le moyen de l'arrêter. Sans service (web, ancien APK) : boucle `lireEnBoucle` d'origine. Réglages (APK seulement) : vitesse de voix, minuteur d'arrêt (`keepTimer` : une relance par swipe ne le remet pas à zéro) et annonce de début (`introEcoute`, au lancement explicite seulement). **Flash info** (`fileFlash`, choisi dans la feuille `listenSheet` que le bouton « Écouter le fil » ouvre quand le service existe : « le fil entièrement » ou « uniquement le flash info » — pas de seconde entrée de menu) : même service, autre file — les actus récentes NON LUES de `newsItems` (ni vidéos, ni Wikipédia, ni mots masqués), bornées par la DURÉE réglée (5/10/20 min, ~14 car./s) et lues en titre + deux phrases de l'extrait du flux (pas de résumé généré). Pendant un flash, un swipe ne remplace pas la file (`ecouteFlash`) et la page ne suit pas la carte lue dans les 8 s qui suivent un geste. Le service rend les clés lues JUSQU'AU BOUT (`heard`, dans l'événement et dans `listenStatus`) et la page les marque lues (`marquerEntendus`) : c'est ce qui fait « reprendre au dernier article entendu », y compris écran éteint. **Feuille « Écouter »** (`#listenSheet`, UX) : DEUX cartes de choix d'abord (le fil entier / le flash info seul — chacune dit ce qu'elle va faire AVEC les réglages du moment : durée, résumé IA), puis les réglages REPLIÉS sous une ligne de résumé (`#listenOptsSum` : « Siwis (à télécharger) · Résumé IA (modèle absent) · 1× »), qui signale aussi ce qui ne marchera pas encore ; chaque ouverture repart repliée. Les cinq réglages (`reglagesEcoute()`) sont les MÊMES boutons `data-pref` que dans le panneau Réglages, rendus aux deux endroits par `renderListenPref()`. **Contrôles dans l'app** : la pastille d'écoute (`#listenPill`) porte précédent / pause-reprise / suivant / arrêt quand le service existe (classe `listenpill--full`, icônes `ICON_CTL_*`), sinon l'unique bouton « Arrêter ». Mêmes actions que la notification (`InAppBrowserPlugin.listenControl` → intents du service) ; la page n'invente rien, elle suit l'état renvoyé (`paused` dans l'événement `listen` et dans `listenStatus`, miroir statique `ListenService.isPaused()`). **Résumé IA des actus** (réglage `flashMode`, « Extraits » par défaut, aussi dans la feuille « Écouter ») — il vaut pour le flash info ET pour « Écouter le fil » (cartes d'UNE actu seulement : ni Wikipédia, ni carte à parts égales ; leurs morceaux de repli se recomposent « tête puis extrait » pour que la tête soit un vrai préfixe) : `FlashSummarizer` fabrique, pendant la lecture du précédent (`AI_LOOKAHEAD` = 2 d'avance), un résumé de deux phrases par article avec le modèle LOCAL du lecteur (`Summarizer.summarizeFlash`, prompt `flashSystemPrompt`, 100 jetons au plus, écrit POUR ÊTRE LU : pas de liste ni de parenthèses). Le texte vient de la PAGE de l'article (`ArticleText.fetch` + `extract`, paragraphes seulement, 3500 caractères), car l'extrait du flux fait souvent deux phrases et ne se résume pas ; page illisible (script, mur, robot refusé — `NOISE` écarte les pages « trafic automatisé » que Le Monde sert) → on résume l'extrait s'il fait ≥ 200 caractères, sinon on le lit tel quel. Un résumé raté ne coûte JAMAIS un article : `Entry.playList` lit la tête (source, titre) pendant que le résumé se fait, attend au plus `AI_WAIT_MS` (25 s) puis lit l'extrait ; la décision est FIGÉE au premier morceau après la tête (les deux listes ont la même tête, changer en route décalerait les numéros de morceau). Sans modèle installé, le service lit les extraits et prévient la page (`aifallback`). Le modèle s'installe depuis le lecteur (✨), pas d'ici. Mesures sur de vraies pages : extraction OK sur franceinfo et 20 Minutes ; **vitesse du résumé sur téléphone non mesurée**. Scénario `ecouteradio`. Non compilable sans SDK : vérifié par la CI |
| `NeuralVoices` / `NeuralSpeaker` / `VoiceArchive` + `com/k2fsa/sherpa/onnx/` | **Voix neuronale hors ligne** (sherpa-onnx 1.12.40), choisie dans les réglages (Système par défaut ; Siwis et Tom = Piper, un téléchargement de 67 Mo chacun). Jessica et Pierre (UPMC) ont été retirées sur retour d'écoute (« vraiment mauvaise voix ») : `NeuralVoices.purgeLegacy()` libère leurs ~80 Mo, et une préférence enregistrée qui n'est plus au catalogue retombe sur « Système ». Le MOTEUR est dans l'APK, la VOIX ne l'est pas : `NeuralVoices` la télécharge sur demande explicite (archive `.tar.bz2` : 67 Mo pour Siwis et pour Tom, taille + SHA-256 épinglés, reprenable — même `ModelDownloader` que le modèle de résumé), `VoiceArchive` l'extrait (tar maison, chemins `../` refusés), `NeuralSpeaker` synthétise phrase par phrase et en prépare la suivante pendant que la première se joue (`AudioTrack` statique par phrase). `ListenService` l'utilise si la voix est installée ET la langue est le français, sinon — ou à la moindre erreur, `UnsatisfiedLinkError` compris — il retombe sur le `TextToSpeech` du système. Les bibliothèques natives (`libsherpa-onnx-jni.so`, `libonnxruntime.so`) ne sont PAS dans git : `android/app/sherpa.gradle` les télécharge au build et vérifie leur SHA-256 ; changer de version = changer ensemble `sherpaVersion`, `sherpaSha256` et le binding Java, que le code natif lit PAR NOMS DE CHAMPS (vérifié contre la bibliothèque, ne pas « nettoyer » ces classes). **Pourquoi la 1.12.40** : c'est une version 1.12.x (qui embarque encore espeak-ng, donc lit toujours les modèles Piper) ET qui connaît Supertonic 3 ; la 2.x ignore `dataDir`, donc casserait Siwis et Tom. Le binding Java (`com/k2fsa/sherpa/onnx/`) est la copie CONFORME de celui du tag amont, à une exception : `LibraryLoader` appelle `System.loadLibrary` (l'original extrait la bibliothèque d'un jar, inutile sur Android). Les classes sont à style « builder » : toute montée de version se refait en recopiant TOUTES les classes `OfflineTts*` du tag, jamais à la main — le code natif lit leurs champs par nom. **Supertonic 3** (essayé en 1.12.40, 10 styles, sans phonémiseur) a été RETIRÉ à l'écoute (« horrible »), comme Kokoro ; leurs dossiers sont libérés par `purgeLegacy`. Les trois modèles de Tjiho (`tjiho1` à `tjiho3`) ont été essayés puis RETIRÉS à leur tour. Il ne reste que Siwis et Tom. Gilles (`low`, 16 kHz) et Siwis `low` n'ont pas été ajoutés (qualité annoncée basse). Si TOUTES les voix Piper déplaisent, le problème n'est peut-être pas le modèle : vérifier la chaîne (découpage en phrases, normalisation du texte, vitesse) avant d'essayer un énième modèle. **Kokoro a été retiré** (voix jugée « horrible » à l'écoute) ; son dossier est libéré par `purgeLegacy`. Leçon gardée : pour Kokoro ≥ 1.0, sherpa-onnx exigeait `dict_dir` non vide et appelait `exit(-1)` sinon (aucun `catch` Java n'y peut rien). Garde anti-boucle de plantage : `NeuralVoices.poserRepere/leverRepere` (fichier `<voix>.crash`) posé avant le chargement, levé à la première phrase réussie ; le repère contient l'identifiant de l'installation (`lastUpdateTime`), celui d'une AUTRE version est ignoré ; s'il survit, la voix est refusée (repli système) jusqu'à son retrait. Qualité et vitesse NON écoutées ici. Décompression : `commons-compress:1.21` exprès (la 1.26+ demande Android 8). Licences à citer (fait dans les réglages) : Siwis CC BY 4.0 ; Tom AGPL-3.0 (le modèle est téléchargé par l'utilisateur chez k2-fsa, pas redistribué par l'app) ; espeak-ng GPL-3. Coût MESURÉ sur le build 705 : l'APK passe de 23 à 80 Mo (les bibliothèques natives y sont stockées NON compressées, 55 Mo pour trois architectures), et la voix occupe ~80 Mo une fois installée. Piège déjà vécu : `jniLibs.srcDir(<tâche>)` compilait sans rien empaqueter (APK 704 sans les `.so`, voix système en silence) — d'où le dossier explicite et le `dependsOn` sur `merge*NativeLibs` dans `build.gradle`. Les annonces sont LUES par la synthèse : jamais d'abréviation (« min » est épelé), d'où `motsAnnonce()`. **Jamais compilé ni écouté dans l'environnement de développement** : la CI compile, la qualité de voix et la vitesse de synthèse se jugent sur un téléphone. Scénario `ecouteradio` pour l'interface |
| `ReaderWebView` | Sous-classe minimale, seulement pour exposer `onScrollChanged` |
| `BlocklistStore` | Liste de blocage : parsing, téléchargement, cache, fusion |
| `Summarizer` + `src/main/cpp/` | Résumé par un modèle LOCAL (GGUF) : pont JNI (`summarizer_jni.cpp`) vers **llama.cpp**, sous-module épinglé sur un tag (`b11706`). Le texte traverse le pont en `byte[]` UTF-8, jamais en `jstring` (un emoji fait abandonner CheckJNI). Un seul moteur à la fois, annulation par un drapeau global. Le modèle se charge dès que le mode lecture a abouti (`warmUp`), pas à l'appui. Un article de plus de 4000 caractères est découpé en 2 à 4 parties (`splitParts`, entre deux paragraphes, 12 000 caractères au plus) résumées l'une après l'autre dans la MÊME tâche : la première se lit pendant que la suivante s'écrit, et `ReaderSummary` ne suit plus le bas du texte dans ce cas (`onPart`). Modèles proposés : **LFM2 700M** (recommandé) et **LFM2 350M** (ultra léger), choisis par essai comparatif sur un même article français — plus rapides ET plus fidèles que Qwen2.5 0.5B/1.5B ; Qwen3 raisonne à voix haute et Granite 4.0 350M boucle. Licence LFM Open License v1.0 (libre sauf usage commercial au-delà de 10 M$ de chiffre d'affaires), à rappeler si l'app devient commerciale. La bibliothèque arm64 est compilée en `armv8.2-a+dotprod+fp16` (le gros levier de vitesse) : `Summarizer.cpuCanRunBuild()` lit `/proc/cpuinfo` AVANT de la charger et masque la fonction sur un processeur plus ancien — les deux se modifient ensemble. `SummaryModelStore` (modèle installé, téléchargement à la demande, import d'un GGUF par le sélecteur) s'appuie sur `ModelDownloader` (pur Java, reprenable par `Range`, taille + SHA-256 vérifiées, fichier `.part` puis renommage) : les URL sont épinglées sur un COMMIT Hugging Face avec leur somme, à relire à la source si on change de modèle. `ReaderSummary` est le bouton EN BAS À DROITE du lecteur (là où tombe le pouce, même carré que le rail du fil) et la feuille qui monte du bas, **habillées de l'habillage ACTIF de l'app** (Flamme, Bleuté ou Sobre, sombre ou clair) : le web lit ses variables CSS calculées (`themePalette()`, sept `#rrggbb`) et les transmet à l'ouverture (paramètre `theme`), `SummaryTheme` les valide et fabrique tous les fonds en code — AUCUNE couleur en dur dans les ressources, et rien de recopié côté natif, donc un thème ajouté au web suffit. Repli sur Flamme sombre si rien de valide n'arrive. Ne pas remettre de couleur dans `activity_reader.xml` pour ces vues : le bouton n'existe que quand le mode lecture a abouti (`readerApplied`), car c'est lui qui isole le texte de l'article (`main.sn-read`) que lit le modèle. Si aucun modèle n'est installé, la feuille propose de le télécharger ou d'importer un GGUF ; le téléchargement continue feuille fermée, et le résumé démarre seul à l'arrivée. Natif uniquement, textes français dans `strings.xml` : aucun bump web. Le modèle est libéré à la fermeture du lecteur (`onDestroy`). La lecture à voix haute du résumé est FACULTATIVE (`SummarySpeaker`, bouton « Écouter le résumé » visible seulement une fois le résumé fini, `TextToSpeech` du système, phrase par phrase) : jamais lancée d'elle-même, coupée à la fermeture de la feuille. **Un clone sans `--recurse-submodules` ne compile pas** : la CI le récupère (`submodules: true`) |

Scripts injectés, dans `res/raw/` : `reader_cmp.js` (bandeaux de consentement),
`reader_ads.js` (emplacements publicitaires), `reader_read.js` (mode lecture),
`reader_blocklist.txt` (178 domaines intégrés).

**Les préférences vivent côté web** (localStorage) et sont transmises **à
chaque ouverture** (`hideCmp`, `blockAds`, `reader`, `readerSize`,
`readerTheme`, `theme` — la palette de l'habillage, pour la feuille de résumé). Le natif ne garde aucun état de préférence — seul le cache de
liste de blocage est persistant. Les deux dernières sont validées par `oneOf()`
puis posées telles quelles dans `window.__snRead` juste avant l'injection de
`reader_read.js` : c'est ce qui autorise à les concaténer sans les échapper.

---

## Décisions à ne pas défaire sans en parler

Elles ont toutes une raison, expliquée dans le README et dans les commentaires :

- **Les bandeaux de consentement sont MASQUÉS, jamais ACCEPTÉS.** Aucun bouton
  n'est cliqué. Ne pas répondre vaut refus ; un « Tout accepter » automatique
  donnerait un consentement que personne n'a voulu.
- **Le blocage des pubs est désactivé par défaut.** Il prive de revenu les
  éditeurs dont on lit les flux, et un mur anti-adblock donnerait une app qui
  « ne marche pas » à qui n'a rien demandé.
- **Les listes de blocage sont téléchargées, jamais embarquées.** Télécharger à
  l'exécution n'est pas redistribuer : c'est ce qui permet d'utiliser EasyList
  (CC BY-SA / GPL) sans changer la licence GPL-3.0 du dépôt — CC BY-SA reste
  incompatible avec la GPL, donc la distinction embarqué/téléchargé continue de
  compter même à licence de projet inchangée sur ce point. Rien n'est
  téléchargé tant que l'utilisateur n'a pas choisi une source.
- **Le mode lecture ne touche pas aux pages de connexion** (`input[type=
  password]` ou URL évocatrice) : sans ça, plus de champ à remplir et plus
  d'autoremplissage possible sur les sites sur abonnement.
- **Une WebView maison, pas un Custom Tab** : le Custom Tab impose l'habillage
  de Chrome et une dépendance `androidx.browser`.
- **L'APK n'appelle jamais `news.lielu.eu`** : il va chercher chaque source
  directement depuis l'appareil.
- **Aucune donnée locale ne doit pouvoir empêcher le fil de se charger.** Tout ce
  qui vient du `localStorage` est validé, pas seulement `JSON.parse`é
  (`sanitizeFeeds`, `usableItem`, `readObject`), et la peinture du cache dans
  `loadFeeds` est enveloppée d'un `try/catch` : le chargement réseau part
  **quoi qu'il arrive**. C'est la leçon des deux pannes critiques de
  `AUDIT-ROBUSTESSE-2026-08.md` — `feeds` et le cache disque étaient lus sans
  garde, et une valeur d'une autre forme laissait l'app noire ou en chargement
  perpétuel **à vie**, sans aucune sortie depuis l'interface.
- **La reprise de lecture ne vaut que DANS la fenêtre de fraîcheur.** Rouvrir
  avant `AUTO_RELOAD_MS` ne déclenche aucun appel réseau : le fil est celui qu'on
  a quitté, on y revient à sa place. Au-delà — réouverture, filet des 30 min, ↻ —
  le fil est neuf et l'article le plus récemment publié est la première carte
  sous les yeux. `resumePending` est donc désarmé dans `loadFeeds` dès que
  `perime` est vrai, AVANT la peinture du cache : le défaire après coup
  repositionnait sur l'ancien article pour le quitter d'un saut une seconde plus
  tard (voir §2.3 de `AUDIT-ROBUSTESSE-2026-08.md`).
  **Le fil PÉRIMÉ ne doit jamais rester à l'écran jusqu'au remplacement.**
  `loadFeeds` traitait déjà un cache disque périmé comme absent (repeint via
  l'écran de chargement plutôt que peint puis remplacé), mais seulement pour
  le cache — pas pour le fil déjà EN MÉMOIRE (`sameFeed` : l'app n'a jamais
  été tuée, juste mise en arrière-plan, ce qui est le cas ORDINAIRE d'une
  réouverture). Ce chemin-là laissait l'ancienne carte à l'écran jusqu'au
  remplacement brutal par le lot neuf — remonté par un utilisateur : « je lis
  un article, et op, il est remplacé par un autre ». `sameFeedStale` (même
  seuil `AUTO_RELOAD_MS`, même exception `force`) applique désormais le même
  traitement aux deux : vidé et montré via l'écran de chargement, jamais
  laissé en place à se faire remplacer sous le doigt. Contrepartie
  obligatoire côté `loadNewsPart` : `sameFeed` y devient faux dans ce cas
  (`sameFeed&&!sameFeedStale`), sinon un échec total après le vidage
  affichait un toast « resté ancien » sur un écran de chargement resté
  bloqué pour de bon, au lieu de `showEmpty()`. Vérifié par `autorefresh`
  (surveille un passage à zéro carte pendant la transition, pas seulement le
  nombre de requêtes) et par le reste du banc, qui ne bouge pas — c'est
  précisément le même chemin (écran de chargement) qu'un premier lancement
  sans cache, déjà emprunté partout ailleurs.
- **Les DEUX moitiés du fil partagent une seule décision de fraîcheur**
  (`perime`, calculé dans `loadFeeds`) : passé `AUTO_RELOAD_MS`, actus ET
  Wikipédia repartent ensemble. Wikipédia avait sa règle à part (« jamais
  remplacé tant que la réserve n'est pas vide ») ; conséquence, la moitié
  Wikipédia restait celle du premier chargement, rejouée depuis le cache disque à
  chaque ouverture, et ramenait des articles déjà lus. Le motif de l'exception
  (« remplacer ferait disparaître la carte en cours de lecture ») ne tient pas :
  passé le seuil, le fil est NEUF et remonte en tête de toute façon — la carte
  qu'on lisait n'a plus à être préservée (vérifié par `reprisewiki`).
- **Le GEL de la tête (`remix(true)`) est réservé aux APPOINTS**, jamais à un
  renouvellement. Il protège la carte sous le doigt et son aperçu d'un lot qui
  arrive en arrière-plan (dose montée, réserve qui se tarit, une source d'actu
  qui répond en retard). Appliqué à un renouvellement, il fait l'inverse de ce
  qu'on demande : il REPORTE dans le fil neuf les deux premières cartes de
  l'ancien. Les actus le savaient déjà (`rebuild(top)`/`flushRender` dans
  `loadNewsPart` : la repeinture finale ne gèle pas et remonte en tête) ; la
  moitié Wikipédia, elle, gelait TOUJOURS — donc à chaque ↻ les deux mêmes
  articles Wikipédia en tête, pendant que la suite se renouvelait. En dose
  « Wikipédia seul » rien ne rattrapait le défaut, les actus n'étant jamais
  chargées. D'où `renouv` dans `loadLearnPart`, distinct de `perime` (une
  retentative doit passer la garde de rechargement sans pour autant devenir un
  renouvellement) — scénario `tetewiki`.
- **« Le fil est lisible » et « le chargement est fini » sont DEUX moments
  distincts, et l'affichage ne doit attendre que le premier.** La repeinture qui
  montre les articles neufs quand un cache est déjà à l'écran — le cas de TOUTE
  réouverture au-delà des 30 min, `scheduleRender` se taisant tant qu'un cache
  est affiché — était celle de `finish()`, donc celle d'après la DERNIÈRE
  source. Une source morte tenant son emplacement jusqu'au bout de son budget,
  le fil affiché restait vieux de trente minutes pendant 24 s alors que 38
  sources sur 40 avaient répondu en moins de deux (mesuré, scénario `lentnews`).
  D'où `armerEcheance()` dans `loadNewsPart` : à `NEWS_DEADLINE_MS`, on peint ce
  qu'on a, en tête, et les retardataires s'insèrent ensuite par les repeintures
  progressives ordinaires. L'indicateur de chargement, lui, reste ALLUMÉ — le
  jeton et le `cacheSave` restent attachés à la repeinture finale (`cloture`),
  seule vraie fin. Ne pas les rattacher à l'échéance : elle peut être suivie de
  plusieurs autres lots.
  Corollaire indissociable : **on ne remonte en tête qu'UNE fois par
  chargement**. La règle produit « l'article le plus récent sous les yeux » est
  tenue par la première repeinture ; les suivantes gardent l'ancrage — les
  refaire arracherait à sa lecture quelqu'un qui a déjà commencé à glisser dans
  le fil neuf. Vérifié par `forcetop`, qui doit continuer à trouver l'index 0
  après ↻ ET après un rafraîchissement automatique.
- **La remontée en tête est un jeton PARTAGÉ par les deux moitiés**
  (`teteAPrendre(my)`), jamais un compteur par moitié. Chacune se rend de son
  côté sans consulter l'autre : `loadNewsPart` comptait ses propres repeintures
  et `loadLearnPart` remontait en tête à CHAQUE renouvellement, donc DEUX
  remontées par rafraîchissement dès que les deux moitiés ne répondaient pas
  ensemble — cas ordinaire, `/api/learn` étant souvent plus lent que les
  premières sources RSS. Vécu par l'utilisateur : le fil se rafraîchit, on
  remonte en tête, on glisse quelques cartes, puis le fil remonte tout seul une
  seconde fois sur la MÊME carte au moment où la barre de chargement s'éteint.
  Le jeton est ESTAMPILLÉ par la génération de chargement, jamais un booléen —
  un `my` neuf à chaque `loadFeeds` donne un jeton neuf sans rien à
  réinitialiser, et une génération abandonnée ne peut pas bloquer la suivante.
  Il se prend au moment du rendu RÉEL (après `whenFeedIdle`), pas à la
  programmation. Ce qui reste strictement local, c'est le GEL (`remix`) : un
  renouvellement ne gèle pas, qu'il ait obtenu la tête ou non — les deux notions
  se ressemblent mais ne se recouvrent pas. Troisième acte de `forcetop`, avec
  Wikipédia délibérément plus lent que l'échéance.
  **« Premier arrivé, premier servi » ne suffit PAS** : quand les actus vont se
  charger, la tête leur appartient, et `loadNewsPart` la RÉSERVE
  (`teteReservee=my`) dès qu'il sait qu'il va interroger ses sources, avant tout
  aller-retour. Wikipédia répond souvent avant elles (une requête contre
  quarante) et remontait alors en tête sur un fil dont les actus étaient encore
  celles du cache — donc rien de neuf en haut. Pire, cela DÉPOSSÉDAIT la
  repeinture des actus, la seule qui renouvelle vraiment le fil : privée du
  jeton, elle tentait de garder l'ancre — un article du cache qu'elle venait de
  retirer —, ne le trouvait pas (`i<0`), et retombait sur le `setScrollTopInstant(0)`
  de fin de `render()`. D'où DEUX remontées à l'ouverture, la seconde sans raison
  visible (mesuré : 1732 ms puis 2754 ms). Scénario `teteouverture`.
  Contrepartie ASSUMÉE de la réservation : si les actus se la réservent puis
  échouent toutes, personne ne remonte en tête pour ce chargement — ce qui est
  le bon comportement, rien de neuf n'étant arrivé côté actus.
  **La réservation du jeton NE SUFFIT PAS à empêcher la carte VISIBLE de
  changer.** Elle protège le SAUT de défilement (`top`), pas le CONTENU de
  `items[0]` — `remix()` interlace toujours `newsItems`/`learnItems` tels
  qu'ils sont AU MOMENT du rendu, réservation ou non. Sur un renouvellement où
  rien n'est encore affiché, Wikipédia (UNE requête) répond quasi toujours
  avant les actus (plusieurs flux RSS) : sa repeinture peint alors la
  première carte avec `newsItems` encore vide, donc un article Wikipédia en
  position 0 — et dès que les actus répondent, souvent moins d'une seconde
  après, `remix()` REFAIT le mélange avec des actus cette fois, qui prennent
  la position 0 par construction (voir le tri « tête par la date la plus
  récente » plus haut). Résultat, sous les yeux de l'utilisateur : un
  article, puis un autre à sa place en moins d'une seconde — remonté ainsi :
  « je vois un article, et même pas 1 s après, un autre arrive ». Rien à voir
  avec la fraîcheur du fil (l'entrée juste au-dessus) : ça arrivait aussi sur
  un chargement tout neuf, sans aucun cache en jeu. `loadLearnPart` retient
  donc sa PREMIÈRE révélation d'un renouvellement (rien affiché à l'écran)
  tant que les actus sont dans la course pour la tête (`teteReservee===my`)
  et n'ont pas encore PRIS DE DÉCISION sur cette tête (`teteDecidee!==my` —
  voir plus bas pour ce que « décision » veut dire précisément et pourquoi ce
  n'est ni `newsSettled` ni un simple minuteur). `HEAD_COORD_MS` n'est qu'un
  FILET DE SÉCURITÉ généreux au-delà de `teteDecidee`, pas le signal normal.
  Deux réglages plus courts ont été essayés et ont chacun laissé passer la
  reprise qu'ils devaient empêcher, remontée à chaque fois par un
  utilisateur : 900 ms d'abord (ne couvrait pas des actus simplement plus
  LENTES que ça — plusieurs flux RSS sur un réseau mobile ordinaire, PAS un
  cas dégénéré), puis `NEWS_DEADLINE_MS`+500 ms (ne couvrait pas le ou les
  tours de relecture de diversité qu'`armerEcheance` peut légitimement
  prendre au-delà de l'échéance initiale — mesuré : des actus à pile 3 s de
  latence se décidaient à ~3,3 s, juste après qu'un délai à 3 s ait déjà
  cédé). Une repeinture d'APPOINT, un ↻ explicite (rien n'est vidé, donc
  jamais « rien affiché ») ou un chargement où quelque chose est déjà
  visible ne patientent jamais. Scénario `coursetete` (actus lentes à 1,7 s
  — le délai précis qui a démasqué le premier réglage trop court —, mortes,
  absentes).
  **`HEAD_COORD_MS` ne couvre que Wikipédia contre les actus — pas les actus
  contre ELLES-MÊMES.** Une fois les actus dans la course, `revealLearn`
  s'efface et laisse `loadNewsPart` peindre — mais RIEN n'empêchait alors CE
  peintre-là de se reprendre lui-même : une source RAPIDE mais avec un
  article VIEUX peint la tête la première, puis une source plus LENTE mais
  plus FRAÎCHE la reprend dès qu'elle répond à son tour (`rebuild()` trie
  toujours les files par la date de leur tête, voir plus haut « un tour de
  rôle entre sources »). Même symptôme, remonté une TROISIÈME fois après les
  deux premiers correctifs — et en fait le PLUS ANCIEN des trois, documenté
  dès l'origine de `scheduleRender` mais jamais couvert hors du cas où un
  cache périmé est affiché : « Si un cache est déjà affiché, on ne repeint
  pas au fil de l'eau : la carte du haut se mettrait à changer d'article 2-3
  fois… ce qui se voit comme un scintillement ». Ce commentaire ajoutait,
  d'un cas qui n'avait simplement pas été éprouvé : « les retardataires se
  voient au fil de l'eau comme dans le cas SANS cache » — faux : le
  mécanisme du scintillement ne dépend en rien de la présence d'un cache,
  seulement de l'absence de contenu STABLE déjà affiché. `rienEncoreAffiche()`
  (partagée avec `revealLearn`) étend donc la même garde : tant que rien
  n'est affiché ET que l'échéance des actus n'est pas passée ET que la tête
  n'a pas déjà été prise, `scheduleRender` ne programme AUCUNE repeinture —
  la toute première ne se produit qu'à l'échéance (`armerEcheance`) ou
  quand la tête est établie, jamais au fil de l'eau. Conséquence assumée,
  vérifiée par `teteouverture` : zéro remontée en tête « subie » y est
  devenu le résultat COURANT (pas seulement UNE) — le tout premier contenu
  visible est déjà stable, il n'y a donc plus rien à reprendre après coup.
  **Attendre que les actus PEIGNENT ne suffit pas non plus : il faut
  attendre qu'elles se DÉCIDENT**, même sans rien à peindre. `armerEcheance`
  a deux issues à son échéance — peindre (`paint(true,false)`) ou constater
  qu'il n'y a rien à peindre pour l'instant (`!collected.size`, qui compte
  sur `scheduleRender` pour repeindre PLUS TARD si jamais quelque chose
  arrive) — et seule la première appelait `paint()`, le seul endroit qui
  posait `enTeteFait`. `revealLearn` attendait `!newsSettled`, un drapeau
  bien plus tardif que « les actus ont tranché » : `newsSettled` n'arrive
  qu'après RETRY_DELAYS_MS au complet (1,5 s + 3 s + 5 s), jusqu'à ~9,5 s,
  quand `collected.size` reste nul à chaque tentative alors que la vraie
  décision « rien à peindre pour l'instant » est prise dès NEWS_DEADLINE_MS
  côté `armerEcheance` — sauf que ce cas-là ne POSAIT rien de lisible depuis
  `loadLearnPart`, la forçant à deviner un délai indépendant du système
  qu'il devait couvrir : 900 ms d'abord, puis `NEWS_DEADLINE_MS`+marge —
  chacun pris en défaut par un cas que le suivant ne couvrait pas non plus
  (voir `HEAD_COORD_MS` plus haut pour l'historique complet des deux
  échecs). D'où `teteDecidee` (génération, comme `teteReservee`) : posé
  DANS `paint()` (n'importe quel appel, `top` ou non) ET dans la branche
  `!collected.size` d'`armerEcheance` — les deux moments où les actus ont
  RÉELLEMENT tranché, qu'elles aient quelque chose à montrer ou non.
  `revealLearn` attend `teteDecidee===my` plutôt que `newsSettled` :
  `HEAD_COORD_MS` redevient alors un pur FILET DE SÉCURITÉ (couvre
  `NEWS_DEADLINE_HARD_MS` avec marge), qui ne devrait normalement jamais se
  déclencher — sauf dégénérescence mesurée où même `armerEcheance` n'arrive
  jamais à son terme : des sources qui échouent plus vite que leur propre
  échéance de 2,5 s (refus de connexion immédiat et systématique) voient
  chaque `finish()` annuler le minuteur d'`armerEcheance` de la tentative
  AVANT qu'il ait pu se prononcer, puis relancer une tentative suivante qui
  répète le même sort — scénarios `coursetete` (« actus mortes ») et
  `badrss` (sources qui répondent mais sans rien d'exploitable, donc
  `collected` reste vide de la même façon). Wikipédia s'y révèle alors
  seulement au filet de sécurité, ~6,5 s — nettement mieux que les ~9,5 s
  qu'aurait pris `newsSettled`, et borné, contrairement à lui.
- **Le paysage se décide sur la HAUTEUR, et le fil n'y change que de LARGEUR.**
  Deux paysages, pas un : le téléphone couché (large et plat) garde son verrou
  d'orientation, l'écran large ET haut (pliant déplié, tablette, desktop) gagne
  le volet de gauche. Le seuil est 560 px de hauteur, et il est infaillible par
  construction — aucun téléphone n'est LARGE de 560 debout, donc aucun ne peut
  être HAUT de 560 couché. Ne pas le remplacer par un `display-mode`, par
  `hover`/`pointer` (rapportés de façon peu fiable sur mobile) ni par un nom
  d'appareil. Et surtout, ne pas toucher à la géométrie VERTICALE du fil pour
  gagner de la place : c'est parce que les cartes font toujours 100dvh que tout
  le suivi de position (`currentIndex`, `scrollToCard`, `rememberPos`,
  `scrollFix`, la reprise de lecture) a survécu sans une ligne de changement.
  **Le volet seul ne suffit pas** : une carte est dessinée pour le PORTRAIT
  (image plein cadre, texte ancré en bas, dégradé montant), et couchée cette
  composition laisse la moitié droite vide sous un dégradé qui noircit la
  moitié basse. Elle est donc recomposée en HERO PAYSAGE — texte en colonne
  bornée, ancrée EN BAS à gauche (comme en portrait, `justify-content:
  flex-end` — un centrage vertical a été essayé puis défait : sur l'écran
  intérieur d'un pliant, titre et bouton « Lire l'article » flottaient au
  milieu pendant que le rail partager/enregistrer, en `position:fixed`,
  restait ancré en bas — les deux blocs qui se répondent visuellement
  n'étaient plus à la même hauteur), dégradé HORIZONTAL, titre agrandi.
  L'image reste PLEIN CADRE : la confiner à droite a été essayé et rend PIRE
  (un cadre de 700×1000 rogne 60 % d'une photo 16:9, contre 29 % en plein
  cadre — moins que les 74 % du portrait d'un téléphone). Ce n'est jamais le
  cadrage qu'il faut corriger, c'est le dégradé qui cache le résultat. Trois
  effets de bord invisibles en lecture de code sont traités avec : le flou
  local du bloc de texte (retiré — borné, il devient un rectangle à arête
  nette), le ▶ d'une carte vidéo (poussé dans la moitié image, sinon il tombe
  sur le texte) et la carte à parts égales (pas de `.card__body`, donc rien ne
  l'atteignait : ses boutons de ligne finissaient à l'autre bout de l'écran).
- **`onResume()` natif appelle `refreshIfStale()`, JAMAIS `loadFeeds()`.**
  Le point de passage unique porte la garde « un chargement d'actus est déjà en
  vol » (`newsLoadingSeq`) ; en la contournant, le tout premier `onResume` — qui
  survient à l'OUVERTURE de l'app, pendant que le chargement de lancement dure
  encore — repartait de zéro. Une seconde génération, donc un second jeton de
  tête, donc une seconde remontée quelques secondes après la première, sur un
  fil que l'utilisateur avait déjà commencé à parcourir. Voir `MainActivity`.
- **Une source a UN budget, pas un délai d'expiration par étape**
  (`FEED_BUDGET_MS`, voir `fetchFeedRobust`). Les trois transports — backend
  same-origin, proxys publics en parallèle, rss2json — avaient chacun leur 7 s,
  et ils s'ADDITIONNAIENT : 21 s d'emplacement de parallélisme immobilisé par
  source morte. `fetchText` reçoit donc une fonction rendant le temps restant, et
  le repli rss2json n'est plus tenté quand il ne reste rien. Ce n'est pas une
  perte : rss2json vise les flux qu'on n'arrive pas à PARSER (échec rapide,
  budget quasi intact), pas ceux qu'aucun des six transports précédents n'a su
  joindre. `MAX_PARALLEL` est passé de 6 à 10 dans le même mouvement — le danger
  d'origine était de tout lancer d'un coup, or `MAX_FEEDS_PER_LOAD` borne déjà le
  lot à 40.
- **Les trois déclencheurs automatiques de fraîcheur passent par
  `refreshIfStale()`**, qui refuse d'en lancer un quand un chargement d'actus est
  déjà en vol : le filet tourne toutes les 60 s, un chargement de 40 sources dure
  souvent plus longtemps, et sans cette garde chaque tour relançait tout sans
  qu'aucun n'aboutisse. La garde est une ESTAMPILLE de génération
  (`newsLoadingSeq`), jamais un booléen — un drapeau posé par une génération
  abandonnée sur `my!==loadSeq` resterait vrai à vie et bloquerait alors tout
  rafraîchissement. Une action explicite (↻, réglages) préempte par
  `loadFeeds(true)`.
- **Tout texte venu d'un flux est borné** (`clampText`) : un `<description>` n'a
  aucune obligation d'être un résumé, et beaucoup de flux y publient l'article
  entier — mesuré à 400 Ko de cache pour cinq articles, contre ~5 Mo de quota.
- **L'ordre des actus est un TOUR DE RÔLE entre sources, jamais un tri par
  date.** C'est le même correctif, avec le même outil (`roundRobin`,
  `src/lib.js`), que pour les catégories Wikipédia juste en dessous — et contre
  le même symptôme. Un tri par date ENTERRE les sources lentes : une source à
  1 article/h a ses dix plus récents étalés sur dix heures, une à 50/h les a sur
  douze minutes ; classés ensemble par fraîcheur, les bavardes occupent tout le
  haut du fil, et on ne descend jamais jusqu'aux autres. Le plafond par source
  (`perFeed`) n'y changeait rien — le problème n'est pas COMBIEN une source
  livre, c'est OÙ ses articles atterrissent. Mesuré (scénario `equite`) : une
  source lente parmi quatorze bavardes obtenait UNE carte sur 120, en position
  94. Elle en obtient huit, la première en position 18.
  Deux détails à ne pas défaire :
  - à l'intérieur d'une file, le tri est « NON LU d'abord, puis la date » (voir
    l'entrée suivante), et les files sont classées par la date de leur TÊTE —
    c'est ce qui garde la carte 1 sur l'actu la plus récente, règle dont
    dépendent `forceTop`, la reprise de lecture, `forcetop` et `resume` ;
  - une file par NOM de source (`it.source`), pas par URL. Cocher cinq
    rubriques du même journal ne doit pas donner cinq parts : ce serait
    recréer à la main le déséquilibre qu'on corrige.
  Contrepartie assumée : le fil n'est plus « le plus récent d'abord » de bout en
  bout — la carte 2 peut avoir six heures pendant que la 25 en a dix.
  **Le tour de rôle « une file par nom » n'est PAS un tour de rôle unique
  entre toutes les sources : c'est un tour de rôle PAR NATURE.** `rebuild()`
  sépare d'abord articles (RSS) et vidéos (YouTube, identifiées à l'URL
  réellement interrogée — `isYoutubeFeedUrl`, jamais au nom affiché, rien
  n'obligeant un nom de source RSS à ne pas commencer par « YT · »). Chaque
  groupe applique `tourDeRoleSources` — la fabrique ci-dessus, INCHANGÉE —
  entre ses propres sources, puis les DEUX groupes s'alternent carte à carte
  (`roundRobin([vids,arts]` ou l'inverse selon quelle tête est la plus
  récente `,[],…)`) : un article, une vidéo, un article, une vidéo, quel que
  soit le nombre de sources ou de chaînes de chaque côté. Une fusion plate en
  une seule file par nom (chaque chaîne YouTube comptant comme une source
  parmi les sites de presse, ou même toutes les chaînes réunies en une seule
  part parmi les sites) donne encore une part de vidéo qui dépend du nombre
  de sites de presse cochés — jamais la stricte alternance 1 article / 1
  vidéo demandée en retour par un utilisateur qui suit beaucoup de petites
  chaînes YouTube à côté de peu de sites de presse. Sans chaîne suivie (ou
  sans site de presse), un des deux groupes est simplement vide et
  `roundRobin` sert l'autre en entier.
  `diversiteCollectee` (voir `NEWS_DIVERSITY_MIN`) ne compte plus, elle, que
  les sites de presse DISTINCTS parmi les sources déjà rapportées — les
  chaînes YouTube n'y comptent plus du tout, puisque leur part est déjà
  bornée par construction (l'alternance 1:1) : ce qui reste à éviter, c'est
  de figer le tout premier tour de rôle sur une poignée de sites de presse
  seulement (les plus rapides à répondre), pas sur un nombre de chaînes. Son
  plafond (`groupesActifs`, plus haut dans `loadNewsPart`) compte donc, lui
  aussi, uniquement les sites de presse actifs — sans ce plafond,
  `active.length` (qui compte aussi les chaînes) resterait au-dessus de ce
  que cette diversité peut jamais atteindre dès qu'il y a plus de chaînes
  YouTube que de sites de presse cochés, et la garde n'aboutirait alors plus
  jamais avant `NEWS_DEADLINE_HARD_MS`.
- **Les actus lues sont MÉMORISÉES, et repoussées en fin de file — jamais
  retirées.** La mémoire « déjà vu » ne valait que pour Wikipédia, au motif
  écrit dans `markVisibleSeen` qu'« une actu sort naturellement du fil quand
  elle vieillit ». C'était vrai du tri par date, où un flot d'articles neufs
  poussait les vieux hors de la fenêtre. Ça ne l'est plus du tour de rôle : la
  file d'une source, ce sont SES plus récents quel que soit leur âge, donc
  l'article de tête d'une source horaire y reste une heure entière et revenait
  à CHAQUE rafraîchissement, à la même place. Mesuré (scénario `redites`) :
  UN SEUL article distinct d'une source lente sur quatre lectures ; quatre
  après correctif, sans qu'elle ait rien publié de neuf.
  Trois choix à ne pas défaire :
  - **mémoire SÉPARÉE** (`seenNews`, `fluxswipe.seennews.v1`), pas les 2000
    places de `seen`. Les actus défilent bien plus vite et évinceraient la
    mémoire Wikipédia, celle qui garde le fil infini varié ;
  - **clé = `canonicalLink` seul**, sans le titre. Plus court (2000 entrées
    `lien|titre` pèseraient ~400 Ko sur ~5 Mo de quota) et surtout c'est la clé
    qui reconnaît le MÊME article servi par deux flux avec des paramètres de
    suivi différents ;
  - **repoussés, jamais supprimés**. Retirer les lus viderait la file d'une
    source lente entièrement lue, et lui ferait reperdre la part que le tour de
    rôle vient de lui rendre.
  Conséquence sur la règle de tête, assumée et choisie : la carte 1 est
  l'article le plus récent **qu'on n'a pas déjà eu sous les yeux**, et non le
  plus récent dans l'absolu — rouvrir l'app sur la carte qu'on vient de lire
  n'apprend rien. Au premier chargement d'une session neuve, les deux
  définitions coïncident.
  **`SEEN_NEWS_MAX` doit couvrir au moins `NEWS_SEEN_COOLDOWN_MS`.** Une entrée
  évincée avant la fin de son propre délai de garde redevient « jamais vue »,
  donc remonte en tête de la file de sa source et revient se poser en haut du
  fil — exactement le symptôme que cette mémoire supprime. 800 ne le couvrait
  pas : « Articles par carte » marque les N articles d'une carte à parts égales
  d'un seul swipe (`markVisibleSeen`), soit ~2,5× plus d'entrées par geste à
  N=5 (mesuré), et une lecture soutenue dépasse la centaine de cartes par jour
  — le plafond tombait en quelques jours, contre sept de garde. Porté à 3000
  (~90 Ko : une entrée pèse ~30 octets MESURÉS, pas les ~90 supposés). Éviction
  par dernière LECTURE, pas par première rencontre : `Map.set` sur une clé déjà
  présente ne la déplace pas en queue, d'où le `delete` avant le `set` dans
  `addSeenNews`.
  **« Vu » veut dire QUITTÉ, pas affiché** (`pendingSeenItem` / `onCardChange`) :
  une carte n'est marquée qu'en la quittant, sinon ouvrir l'app puis la refermer
  aussitôt, sans avoir lu le titre, suffisait à la marquer lue. Mais on ne quitte
  pas toujours une carte en SWIPANT — **on quitte aussi l'app dessus**, et cette
  carte-là n'était alors jamais marquée : chaque session laissait un article
  « jamais vu » derrière elle, précisément celui sur lequel on s'était arrêté,
  qui revenait en tête au lancement suivant (mesuré : 4 mémorisés sur 5 lus, le
  manquant toujours le dernier). D'où `flushPendingSeen()`, appelé par
  `persistAll()` — donc sur `visibilitychange`/`pagehide`, et AVANT les deux
  écritures, le marquage devant atteindre le disque et pas seulement la mémoire.
  Le seuil de séjour (`SEEN_DWELL_MS`, 4 s) est ce qui garde la protection
  d'origine : une carte à peine effleurée ne compte toujours pas. Scénario
  `quitte`, qui vérifie les DEUX moitiés.
  Corollaire de robustesse : `persistSeen`/`persistSeenNews` ne baissent leur
  drapeau `dirty` qu'une fois l'écriture RÉUSSIE. Le baisser avant l'appel
  faisait perdre définitivement le lot en attente dès que `setItem` levait
  (quota saturé) — le filet de `persistAll` trouvait un drapeau propre et
  n'écrivait rien.
- **« Vu » se marque de la MÊME façon pour les trois natures de carte.**
  Une vidéo croisée puis SWIPÉE compte « vue », exactement comme un article ou
  un article Wikipédia — une seule règle (`markOneSeen`), pas une par nature.
  Une première version marquait la vidéo au LANCEMENT (`startVideo`) plutôt
  qu'au swipe, au motif qu'une simple miniature croisée n'apprend rien —
  contrairement à un article, dont la carte porte déjà titre, résumé et image.
  Revenu dessus explicitement : ça donnait deux façons différentes d'être
  « vue » selon la nature de la carte, ce que rien n'imposait de garder
  distinct. Lancer une vidéo (ou l'ouvrir depuis « Enregistrés ») ne la marque
  donc plus « vue » en soi ; seul le swipe qui quitte sa carte le fait, comme
  pour tout le reste.
  Contrepartie assumée : une vidéo qu'on croise sans swiper dessus (lecture en
  cours, ou app quittée avant `SEEN_DWELL_MS`) garde sa place en tête de la
  file de sa chaîne et revient au rafraîchissement suivant — même règle qu'un
  article qu'on n'a pas eu le temps de lire. Scénario `video`.
- **D'une chaîne YouTube, on ne sert QUE les Shorts** — et le tri est fait par
  YouTube, jamais par nous. Rien dans l'Atom d'une chaîne ne distingue un Short
  d'une vidéo classique : pas de durée, pas de catégorie, et la même vignette
  `hqdefault.jpg` en 480×360 (la vidéo verticale posée au milieu). Trier après
  coup demanderait donc d'interroger la page de CHAQUE vidéo — une requête par
  carte croisée, ce que « aucun appel à un tiers non choisi » interdit. Toute
  chaîne a heureusement des playlists AUTO-GÉNÉRÉES, une par nature de vidéo,
  dont l'identifiant est celui de la chaîne privé de son `UC` : `UUSH…` les
  Shorts, `UULF…` les vidéos classiques, `UULV…` les directs. Elles s'interrogent
  sur le MÊME point d'entrée (`videos.xml?playlist_id=…`), donc sans requête de
  plus ni clé d'API. Trois points à ne pas défaire :
  - la substitution vit dans `urlDuFlux()`, au moment de la REQUÊTE — jamais
    dans le stockage. Réécrire `feed.url` demanderait une migration, changerait
    l'OPML exporté, et rendrait le choix irréversible ;
  - une playlist CHOISIE (`PL…`) est laissée telle quelle : il n'en existe
    aucune variante Shorts, et l'utilisateur a désigné celle-là ;
  - ces préfixes ne sont pas documentés par YouTube. S'ils disparaissaient, la
    source ne rendrait plus rien — jamais un fil rempli de vidéos classiques,
    ce qui est le bon côté pour tomber. Un flux VIDE est donc un résultat
    normal ici (chaîne sans Short) : ni repli rss2json, ni « injoignable »,
    voir `fluxShorts()`.
  Limite connue et assumée : si YouTube répond 404 au lieu d'un flux vide pour
  une chaîne sans aucun Short, elle retombe sur le chemin ordinaire et sera
  annoncée « injoignable ». Distinguer les deux demanderait de faire remonter
  le code HTTP à travers les six transports de `fetchText`, ce qui ne vaut pas
  ce cas — et ne coûte qu'un message inexact sur une source qui, de toute
  façon, ne servira aucune carte.
  Second angle mort, mesuré cette fois (pas seulement redouté) : la playlist
  `UUSH…` elle-même n'est pas toujours pure — une vidéo classique (documentaire
  ARTE de 14 min) s'y est trouvée mélangée pour une chaîne dont la source était
  pourtant déjà en `channel_id=` (donc rien à voir avec la migration `user=`
  ci-dessous). Le tri reste entièrement celui de YouTube : aucun champ du flux
  RSS ne porte la durée, donc aucune vérification locale n'est possible sans
  requête de plus. `filtreDureeShorts()` (index.html) est le secours,
  **optionnel** : seulement si l'utilisateur a renseigné sa propre clé API
  (`ytApiKey`), une seule requête `videos.list` par chargement (tous les
  identifiants du lot en une fois, jamais un par vidéo) écarte les vidéos dont
  la durée CONFIRMÉE dépasse `YT_SHORT_MAX_DURATION_S` (`src/lib.js`, 600 s).
  Seuil volontairement large : YouTube annonce 3 min depuis 2024, mais des
  Shorts plus longs s'observent en pratique — ce filtre n'a qu'à écarter une
  vidéo manifestement classique, jamais à trancher un cas limite, et une durée
  qu'on n'a pas pu vérifier (panne, pas de clé, quota) ne fait jamais sortir
  une vidéo, même règle que le filtre d'âge juste en dessous.
- **Une carte vidéo est une FAÇADE tant qu'on n'a pas appuyé sur ▶.** Miniature du
  flux + bouton ; l'iframe n'est créée qu'au toucher, et rien n'est demandé à
  Google pour une carte simplement croisée. Passer en lecture automatique (à la
  TikTok) ferait charger ~1 Mo de lecteur et contacter un tiers à CHAQUE carte
  du fil, pour une vidéo que personne ne regarde — ni la charge du fil ni
  « aucun appel à un tiers non choisi » ne le supportent. Le domaine est
  `youtube-nocookie.com`, jamais `youtube.com`.
- **Une carte vidéo est écartée des QUATRE sondes**, exactement comme Wikipédia et
  pour la même raison : la miniature vient du flux, et la page `watch?v=…` n'a
  rien de mieux. Ce qui la remplace est GRATUIT et vit dans `src/lib.js` :
  `YT_THUMB_W` apprend à `imageSizeFromUrl` et `upscaleImageUrl` que le NOM DU
  FICHIER (`hqdefault`, `maxresdefault`…) EST la taille. Renseigner
  `imageSizeFromUrl` n'est pas accessoire, c'est le garde-fou — YouTube répond
  **200 avec une image grise de 120 px** quand `maxresdefault` n'existe pas, et
  seule la largeur déclarée de l'originale (480) la fait rejeter par `applyBg`.
  Sans elle, `hintW` vaut 0 et l'image grise passe pour un agrandissement réussi.
- **Déplacer une carte qui joue RECHARGE son iframe.** Réinsérer un nœud qui en
  contient une détruit son contexte de navigation ; comme l'URL porte
  `autoplay=1`, la vidéo repartirait de zéro toute seule, au milieu d'une
  lecture, au moment où un lot d'actus arrive et décale la carte. D'où l'arrêt
  explicite dans `render()` AVANT `insertBefore`. À ne pas confondre avec une
  simple INSERTION devant la carte, qui ne touche pas à son nœud : là, la lecture
  doit continuer — c'est le cas courant, et l'interrompre serait un défaut à part
  entière. Le scénario `video` vérifie les deux.
- **Le nom d'une source n'est JAMAIS écrasé par ce que le flux annonce — sauf
  pour une chaîne YouTube.** Ailleurs, le nom enregistré est celui que
  l'utilisateur a choisi, importé d'un OPML ou laissé au nom d'hôte : le
  remplacer renommerait ses sources dans son dos. La chaîne YouTube est
  l'exception parce que son nom d'hôte ne distingue RIEN (voir `nomDeSource`).
  Le préfixe « YT · » est gardé exprès : il dit d'un coup d'œil de quoi il
  s'agit dans une liste de sites de presse, et il survit à la troncature d'une
  puce de filtre, qui coupe par la droite.
- **Le mode lecture n'est JAMAIS tenté sur une vidéo** (`openArticle(…,{noReader:true})`).
  `read` est le réglage par DÉFAUT, `reader_read.js` jette précisément
  `video,iframe,embed`, et une page YouTube n'atteint de toute façon jamais
  `MIN_SCORE` : « Ouvrir sur YouTube » livrait une page complète PLUS un toast
  d'échec du lecteur.
- **Dans un lot Wikipédia, la catégorie prime sur l'image.** `dedupAndRank`
  (`src/lib.js`) sert les catégories À TOUR DE RÔLE, une carte chacune ; le tri
  « avec image d'abord » ne joue plus qu'À L'INTÉRIEUR d'une catégorie. Le
  mélange global d'avant produisait des paquets, et le tri par image les rendait
  systématiques : la proportion d'articles illustrés varie énormément d'une
  catégorie à l'autre (un plat est presque toujours photographié, un jeu vidéo
  presque jamais sur fr.wikipedia, où la jaquette n'est pas libre), donc on
  lisait tous les plats PUIS tous les jeux vidéo. Remettre l'image en priorité
  globale relèguerait de nouveau en bloc toute catégorie peu illustrée. Le tri
  par image garde son effet là où il compte : la troncature à `count` prend les
  articles illustrés de CHAQUE catégorie avant ses articles nus.
- **Les catégories interrogées tournent d'un lot à l'autre** (`catKeysForBatch`,
  `catUsage`) : le tirage se fait parmi les MOINS RÉCEMMENT interrogées, pas au
  hasard. Un lot dure ~80 cartes à la dose par défaut ; avec un tirage
  indépendant, la même catégorie sortait deux ou trois lots de suite pendant que
  d'autres n'étaient jamais interrogées. Le vivier garde UNE catégorie de marge
  (`CATS_PAR_LOT + 1` au minimum) exprès : exiger des lots consécutifs disjoints
  figerait, à six intérêts cochés, deux trios qui ne se croiseraient jamais.

---

## Pièges rencontrés (ne pas les refaire)

- **`env(safe-area-inset-top)` ne suffit pas à éviter le poinçon de caméra** :
  sur WebView Android il ne décrit que la découpe d'écran, et plusieurs moteurs
  mobiles le rapportent à zéro. Or dès que la page occupe tout l'écran (APK —
  bord à bord imposé depuis `targetSdk 35` —, PWA installée, plein écran), son
  haut se dessine dans la bande de la barre d'état : un poinçon CENTRÉ tombe
  pile sur un bouton de la barre d'outils. Le CSS prend donc `max()` de TROIS
  sources, jamais d'une seule : l'inset CSS, la mesure native
  (`InAppBrowserPlugin.systemInsets` → `--systop`, voir `applySystemInsets`) et
  un plancher (`--systop-min`, 34 px) réservé aux écrans TACTILES et étroits
  dont RIEN n'occupe le haut de l'écran devant la page (`majPleinEcran()` →
  `html.plein`). Deux critères plausibles ont été essayés et sont FAUX : le
  `display-mode` (un navigateur mobile bord à bord dessine sous la barre d'état
  en se déclarant `browser`) et la comparaison `innerHeight`/`screen.height`
  (elle ne voit rien quand l'interface du navigateur est en bas — cas réel :
  384×736 sur un écran de 832, les 96 px manquants tous en bas). Le critère qui
  marche est `window.screenY` : au-delà de 0, une interface occupe déjà le haut.
  Les moteurs qui ne le renseignent pas rendent 0, donc on réserve — seul côté
  sûr, et presque gratuit : la barre du haut est un CALQUE, la bande ne pousse
  aucun contenu. La mesure native est un
  CHEVAUCHEMENT avec la WebView, jamais l'inset brut : si une couche quelconque
  a déjà décalé la WebView, elle rend 0 et rien n'est réservé deux fois.
  Le pied du panneau de réglages (`renderAbout`) a affiché un temps la marge
  réellement appliquée et la géométrie de la fenêtre, faute de barre d'URL où
  ajouter `?debug=1` dans l'APK ou une PWA installée. **Il ne dit plus que la
  version** : ces chiffres ne parlaient qu'à qui connaît `majPleinEcran`, et ils
  occupaient le pied de panneau pour tout le monde. Déboguer un « ça rogne
  encore » demande donc maintenant la console
  (`getComputedStyle(document.querySelector(".top")).paddingTop`,
  `window.screenY`) — c'est le coût assumé, ne pas remettre ces valeurs à
  l'écran sans en reparler.
- **Commentaires XML** : `--` y est interdit. Écrire `« accent »` plutôt que
  `--accent` en citant une variable CSS.
- **`setPadding()` écrase le padding du XML**, insets compris : ajouter la
  marge d'origine dans le code, pas seulement l'inset.
- **Insets et barre escamotable** : utiliser `getInsetsIgnoringVisibility`, pas
  `getInsets`. Masquer la barre d'état changerait sinon les marges, donc la
  zone de rendu, donc la mise en page du site — à chaque geste.
- **Ne jamais redimensionner la WebView pour animer la barre** : elle coulisse
  en `translationY` au-dessus, dans un `FrameLayout`.
- **Un `padding` ne déplace jamais un élément `position:fixed`/`sticky`**
  (modèle de boîte CSS, vrai pour tout moteur de rendu, pas une bizarrerie
  WebView). Une barre flottante posée par-dessus une WebView continue donc de
  recouvrir l'en-tête `position:fixed` d'un site, quel que soit le padding
  réservé — seule une vraie **marge de vue** (`topMargin`) réduit les bornes
  RÉELLES de la WebView, empêchant tout rendu (fixe ou non) sous la barre.
  Contrepartie : la marge ne peut pas suivre l'animation de la barre (voir le
  point précédent), donc la zone qu'elle occupe reste vide quand la barre
  s'efface, plutôt que de laisser le site en profiter.
- **Un lot Wikipédia RÉCLAMÉ ne doit passer par aucun cache HTTP.** Le chemin
  ordinaire de `/api/learn` porte un « seau » (`b=`) exprès cacheable et
  mutualisé — mais il y a DEUX caches dessus, et le bouton ↻ les traversait tous
  les deux : le CDN (`s-maxage=300`) repiochait dans les douze variantes déjà
  servies, et le navigateur, lui, resservait sa copie disque une heure durant
  (la réponse ne porte que `s-maxage`, ignoré d'un cache privé, plus
  `stale-while-revalidate=3600`) — donc ↻ pouvait ne rien envoyer sur le réseau.
  Symptôme : les actus se renouvelaient, la moitié Wikipédia restait la même,
  plusieurs ↻ de suite. Une demande explicite passe donc `frais` à `fetchLearn`,
  qui remplace le seau par un nonce ET pose `cache:"no-store"` ; `api/learn.js`
  répond alors `no-store`. Tous les autres appels de l'app le faisaient déjà
  (flux RSS, Wikipédia en direct) — celui-là seul l'oubliait. Scénario de QA :
  `forcewiki`.
  **Corollaire, et la seule bonne façon d'accélérer le ↻ :** puisqu'il paie le
  chemin complet par construction, on ne le rend pas rapide en lui rendant un
  cache, mais en ayant le lot DÉJÀ EN MAIN quand le doigt se pose — voir
  `learnSpare` dans la carte du code. Mesuré : 1 000 ms au premier appui (qui
  arme la réserve), ~80 ms aux suivants, sans aucune requête à l'appui.
  Ce qui a été envisagé puis ÉCARTÉ, pour ne pas y revenir : faire tirer au ↻
  un « seau » que la session n'a pas encore utilisé, au lieu du nonce. Le gain
  serait nul là où le besoin est — `catKeysForBatch` change le trio de
  catégories à CHAQUE appui, donc l'URL change avec lui, et la rotation sans
  remise évite justement les variantes que la session a déjà réchauffées. Il ne
  resterait que la mutualisation entre utilisateurs, invérifiable à ce trafic,
  et la garantie de fraîcheur serait perdue au passage.
- **`\b` juste après une lettre accentuée échoue TOUJOURS en JS**, y compris
  en fin de chaîne : sans indicateur Unicode, `\w` ne couvre que
  `[A-Za-z0-9_]`, donc `é`/`è`/… ne comptent jamais comme un caractère de mot
  pour `\b`. `/sponsoris[ée]\b/i` ne matche donc jamais « Sponsorisé » seul.
- **Parsing d'une liste de blocage** : `lemonde.fr##.banniere` est une règle
  *cosmétique*, pas une ligne hosts avec commentaire. La couper au `#` donne
  `lemonde.fr` et fait **bloquer le site**. Un `#` n'est un commentaire que
  détaché d'un mot. Et une IP n'est pas un domaine (`0.0.0.0 0.0.0.0` existe
  dans les vrais fichiers).
- **`getElementsByTagName("*")` ne rend pas la racine** : nettoyer aussi le
  nœud lui-même.
- **Toasts** : ne pas en poser un juste après un réglage — il se place devant
  le sélecteur qu'on vient de toucher. Faire parler l'interface à la place. Ni
  avant de savoir : l'export annonçait « Sources exportées » sans attendre, et
  mentait donc dans l'APK pendant des mois.
- **Un `<a download>` sur une URL `blob:` ne télécharge RIEN dans l'APK.** La
  WebView d'Android n'implémente pas l'attribut `download`, ne sait pas naviguer
  vers `blob:`, et Capacitor s'en désintéresse explicitement
  (`Bridge.launchIntent` rend `false` pour les schémas `data` et `blob`). Seule
  la WebView du lecteur a un `DownloadListener` ; celle du pont n'en a pas.
  Écrire un fichier depuis l'app passe donc par `InAppBrowserPlugin.saveFile`.
  Le chemin navigateur reste celui du web.
  **`saveFile` ouvre le sélecteur d'enregistrement du système
  (`ACTION_CREATE_DOCUMENT`, Storage Access Framework), pas une feuille de
  partage `ACTION_SEND`.** Une première version écrivait dans le cache de
  l'app, l'exposait via le `FileProvider` du manifeste et ouvrait `ACTION_SEND` —
  ça propose des applications à qui ENVOYER le fichier, pas un emplacement où
  l'ENREGISTRER ; symptôme remonté par un utilisateur : « impossible de
  vraiment l'enregistrer », le choix dépendant des apps installées et aucune
  n'étant un simple dossier. `ACTION_CREATE_DOCUMENT` est le vrai dialogue
  « Enregistrer » du système (Téléchargements, stockage de l'appareil,
  Drive…) ; le résultat (l'URI choisie, ou rien si annulé) revient par
  `startActivityForResult`/`@ActivityCallback` de Capacitor, et l'écriture se
  fait par flux directement dedans — plus rien n'est laissé sur le disque de
  l'app, donc plus de `FileProvider` ni de `file_paths.xml` pour ce chemin.
  Annuler le sélecteur rejette l'appel avec `"annulé"` : `exportFeeds`/
  `exportSettings` le distinguent d'un vrai échec pour ne pas afficher
  « Échec de l'export » sur une simple annulation.
- **Le mode lecture s'applique dès que le DOM est PARSÉ, pas quand la page a
  fini de CHARGER.** Il ne peut pas s'appliquer plus tôt (analyseur en cours ⇒
  article tronqué), mais attendre `onPageFinished`, qui répond à l'événement
  `load`, c'est attendre en plus les scripts tiers, les images et les cadres
  publicitaires — une à trois secondes de plus, à regarder un écran voilé alors
  que l'article était déjà là. D'où le guet (`watchDomReady`), qui interroge la
  page toutes les 80 ms depuis `onPageCommitVisible` et lance l'extraction au
  premier oui ; `onPageFinished` reste le repli pour les pages qu'il ne
  reconnaît pas, et `readChainGen` empêche les deux de lancer chacun leur
  chaîne. Le départ du guet est `onPageCommitVisible`, JAMAIS `onPageStarted` :
  au démarrage d'une navigation le document affiché est encore le précédent, et
  un rechargement le sert sous la même URL — on simplifierait une page sur le
  point d'être jetée. Ce que la sonde exige (URL, `readyState`, quatre `<p>`,
  feuilles de style chargées) est écrit dans son commentaire ; retenir surtout
  que `document.body.textContent.length` a été essayé et ne mesure RIEN (il
  compte le JSON des `<script>`, donc un squelette le franchit).
  Le voile, lui, ne change pas : on masque la WebView, on transforme, on révèle
  en fondu. Et le DOM parsé n'est qu'un DÉBUT : un gabarit de presse moderne
  pose son texte plusieurs secondes plus tard, d'où l'échelle de tentatives
  (`READ_RETRY_MS`), qui a gagné un palier en reculant son point de départ. Le
  voile ne tient que les deux premières (`READ_VEILED_TRIES`) — au-delà, mieux
  vaut une bascule tardive qu'un écran noir de cinq secondes.
- **Jeter la feuille du site RÉVÈLE ce qu'elle masquait.** Un site cache par
  CSS (pas par balisage) des légendes d'icônes, des métadonnées de citation,
  des intitulés d'accessibilité, des onglets repliés, une variante mobile de
  l'article entier — tout cela réapparaît en mode lecture. Le seul critère qui
  tienne est le rendu RÉEL (`getClientRects().length`), mesuré sur la page
  d'origine AVANT le clone : `style.display` en ligne ne voit presque rien, une
  classe ne se devine pas. La correspondance clone/original se fait par INDICE
  dans `getElementsByTagName("*")` — marquer les nœuds vivants invaliderait le
  style à chaque écriture, et chaque mesure suivante repaierait une mise en
  page. Deux garde-fous obligatoires : si le bloc lui-même n'a aucun rectangle
  (page pas encore mise en page, conteneur en attente d'hydratation), ne rien
  supprimer — tout serait supprimé ; et ne retirer que les racines masquées de
  MOINS de 200 caractères. **Masqué ne veut pas dire absent** : l'habillage
  mobile de MediaWiki (Minerva) ouvre TOUTES ses sections repliées, donc en
  `display:none` — sans ce seuil, l'article Wikipédia lu sur téléphone se
  réduit à ses titres. Perdre une section coûte infiniment plus cher que
  laisser passer un doublon masqué.
- **`display:block` sur un `<table>` coûte la mise en page de tableau.** Les
  lignes passent alors dans une table ANONYME dimensionnée sur son contenu :
  colonnes serrées à gauche, moitié droite vide, quelle que soit la largeur
  disponible (symptôme vu sur une infobox Wikipédia). Pour faire défiler un
  tableau trop large sans élargir la page, c'est une vraie ENVELOPPE
  (`div.sn-scroll` posée à l'élagage) qui porte l'`overflow-x`, jamais le
  tableau lui-même.
- **Un bloc rejeté ne doit pas emporter l'extraction entière.** Les garde-fous
  d'après élagage (trop peu de texte survivant, bloc hors sujet) s'appliquent au
  bloc le MIEUX NOTÉ — qui n'est pas toujours l'article : un bandeau de
  consentement resté dans le DOM, un tiroir de commentaires ou un gabarit
  englobant rassemblent souvent plus de texte. `reader_read.js` classe donc les
  candidats et essaie les cinq premiers, chacun devant passer les MÊMES
  garde-fous. Symptôme quand ce filet manquait : l'article s'ouvrait en page
  complète, alors que le bouton du lecteur, actionné à la main, le simplifiait
  sans peine (le DOM ayant bougé entre-temps).
- **Un rappel de `evaluateJavascript` est POSTÉ sur le fil principal**, donc il
  peut s'exécuter après `onDestroy` — où `web` vaut `null`. Chaque rappel doit
  reverifier `web` (et la génération `readGen`), y compris quand il ne fait
  qu'appeler un second `evaluateJavascript` imbriqué : c'est le NPE qui plantait
  l'app quand on refermait le lecteur juste après l'avoir ouvert.
- **`onReceivedError` sur la trame principale n'est pas définitif.** Une
  redirection abandonnée ou un lien suivi en déclenche un alors que la page
  suivante se charge très bien : l'écran d'erreur doit être effacé au DÉBUT de
  chaque navigation (`onPageStarted`), sinon il reste en travers d'un lecteur qui
  fonctionne.
- **Un `IntersectionObserver` retient FORTEMENT ses cibles.** Une carte retirée
  du DOM sans avoir jamais croisé l'écran (tout ce qu'un changement de dose
  écarte au-delà de l'horizon de 150 %) reste vivante toute la session si on ne
  l'`unobserve` pas — d'où `unobserveCard()` dans la boucle de retrait de
  `render()`.
- **Le retour arrière d'Android n'est intercepté par rien par défaut.** Un
  panneau ouvert, il QUITTE l'app (la WebView n'a pas d'historique, Capacitor
  referme l'activité). Les panneaux posent donc une entrée d'historique
  (`pushDialogState`) que `popstate` consomme. Corollaire : ne jamais passer
  `closeDialog`/`closePicker` directement en gestionnaire d'événement — le
  premier argument serait l'ÉVÉNEMENT, donc un `fromHistory` toujours vrai, et
  l'entrée ne serait jamais consommée.

---

## Banc de QA (`tools/qa-scenarios.js`)

`npm test` ne voit que `src/` et `api/` : **tout le JS en ligne d'`index.html`
— le fil, l'état, le stockage local — n'est couvert par aucun test**. Ce banc
comble le trou en jouant 40 scénarios réels dans Chromium, réseau entièrement
simulé (rien ne part vers une vraie source) : hors-ligne, réseau lent, coupure en
cours de requête, API en 500, RSS vide/tronqué/HTML, contenu démesuré, doublons,
120 sources, stockage et cache abîmés, quota saturé, actions enchaînées, retour
arrière, arrière-plan, relancement à froid, articles en mémoire, ↻ sur la moitié
Wikipédia (`forcewiki` pour le contenu du lot, `tetewiki` pour la TÊTE du fil —
les deux, parce que le premier ne voyait pas que les deux premières cartes, elles,
ne bougeaient jamais — et `avancewiki` pour la VITESSE du ↻, qui compte les
requêtes parties à l'appui et doit en trouver zéro dès le second).

`lentnews` est le pendant côté ACTUS de ces trois-là : il mesure une réouverture
au-delà des 30 min avec 40 sources dont 3 lentes et 2 mortes, et distingue deux
jalons que rien ne séparait avant — le moment où le fil AFFICHÉ devient neuf
(échéance) et celui où le chargement se termine VRAIMENT (budget par source).
Il vérifie aussi que le budget ne coûte RIEN en contenu : 120 actus retenues,
comme sans lui. Repères actuels : 2,6 s / 13,8 s, contre 24,6 s pour les deux
avant l'échéance.

`equite` mesure la place laissée à une source LENTE parmi des sources bavardes :
15 sources dont une à 1 article/h, et il vérifie les deux moitiés de la règle —
la lente revient régulièrement ET la carte 1 reste l'actu la plus récente.
Repères : 1 carte sur 120 (en position 94) avant le tour de rôle, 8 après.
`redites` en est le pendant indispensable : il parcourt VRAIMENT les cartes
(c'est le passage d'une carte à l'autre qui marque « vu ») puis compte ce qui
revient après trois ↻. Repères : 1 article distinct d'une source lente sur
quatre lectures sans la mémoire des actus, 4 avec — et zéro redite d'actu.
`quitte` couvre l'autre façon de quitter une carte, celle que `redites` ne joue
pas : quitter l'APP dessus. Il lit cinq cartes, envoie
`visibilitychange`/`pagehide` en restant sur la cinquième, et vérifie les deux
moitiés de la règle — restée 30 s sous les yeux elle est mémorisée (et écrite
sur le disque), effleurée 200 ms elle ne l'est pas. Repère avant correctif :
4 mémorisées sur 5 lues.

`video` joue un flux Atom de chaîne YouTube (avec son `<media:group>`, et un
`media:content` en pièce jointe vidéo qu'il ne faut pas prendre pour une image) et
vérifie cinq choses qui ne se lisent pas dans le code : que le lien et la
vignette sortent vraiment du parsing, que ZÉRO `/api/og` part sur ces cartes, qu'il
n'y a jamais deux lecteurs vivants, que `render()` distingue une carte
DÉPLACÉE (arrêt) d'un lot simplement INSÉRÉ devant (la lecture continue), et que
l'URL RÉELLEMENT interrogée est la playlist `UUSH…` (Shorts seuls) pendant que
l'URL enregistrée garde son `channel_id`. Le banc route `youtube-nocookie.com`
vers une page inerte : rien ne part vers Google. Son identifiant de chaîne a la
forme d'un vrai (`UC` + 22 caractères) — un identifiant fantaisiste ne serait pas
réécrit, et le scénario mesurerait le flux de la chaîne entière.

`shortsvide` en est le pendant : une chaîne qui ne publie AUCUN Short. Son flux
répond parfaitement, mais vide — et un flux vide ressemble à une panne. Il
vérifie qu'elle n'est pas annoncée « injoignable », qu'elle ne déclenche pas le
repli rss2json (une requête tierce par chargement et par chaîne, pour rien),
pendant qu'une source vraiment morte, elle, continue d'être signalée. Ses
`net::ERR_CONNECTION_REFUSED` sont le sujet du troisième point, pas une
régression.

`teteouverture` est le pendant de `forcetop` pour l'OUVERTURE à froid : cache
périmé peint tout de suite, les deux moitiés qui repartent, et l'utilisateur qui
glisse dès la première carte. Il compte les remontées en tête SUBIES — au plus
UNE, jamais deux — et journalise chaque `render()` avec son ancre, pour dire
laquelle des deux moitiés a provoqué le saut. Zéro est même devenu le résultat
COURANT depuis que la première révélation attend un contenu déjà stable (voir
`rienEncoreAffiche` plus haut) : le premier swipe simulé tombe alors sur un fil
qui ne bougera plus, il n'y a donc plus rien à « reprendre ».

`coursetete` couvre un symptôme voisin mais différent : la carte 0 elle-même qui
change d'IDENTITÉ (pas seulement le SAUT de défilement, que `teteouverture`
couvre déjà) quand Wikipédia répond avant les actus sur un renouvellement.
Trois cas, chacun surveillant `items[0]` render après render : actus lentes
(aucune reprise ne doit être visible), actus mortes (Wikipédia s'affiche quand
même, après une attente bornée plutôt qu'immédiatement), et dose sans actus
actives (aucune attente, rien à coordonner).

`sujets` couvre le regroupement par sujet : une carte pour quatre versions,
la pastille et sa feuille, la case décochée sans requête réseau, « vu » sur
tout le sujet, stockage abîmé.

`motsmasques`, `pausedouce` et `ecoute` couvrent les trois fonctions du même
nom. `motsmasques` vérifie qu'un mot agit SANS requête réseau, survit au
relancement et à un stockage abîmé ; `pausedouce` le palier exact (rien à 24,
la feuille à 25, rien de plus avant le palier suivant) ; `ecoute` joue un faux
moteur de synthèse, côté web PUIS pont natif simulé, et vérifie l'avance
automatique, la reprise après un swipe et les arrêts (panneau, arrière-plan).

Deux d'entre eux signalent des lignes qui ne sont PAS des régressions, et qu'il
ne faut pas partir corriger : `offline` fait remonter des
`net::ERR_INTERNET_DISCONNECTED` (c'est son sujet) et `back` un
`PAGEERROR: Failed to read the 'localStorage' property` (il navigue exprès vers
`about:blank`, qui n'y a pas accès). Les deux sont présents à l'identique sur
`main` — les comparer à un checkout propre avant d'y voir autre chose.

Mise en place et choix des scénarios selon la zone touchée : skill
`swipernews-verifier`. Un scénario seul : `node tools/qa-scenarios.js <nom>`
(sans argument, il liste les scénarios).

C'est ce banc qui a trouvé les deux pannes critiques de
`AUDIT-ROBUSTESSE-2026-08.md` — invisibles en lecture de code, parce qu'elles
supposent une donnée locale abîmée. À rejouer après toute modification du
chargement du fil, du cache ou de l'état.

---

## Ressources pour les agents

### Pour Vibe Code
- **Fichier dédié** : `.vibe/instructions.md` contient le contexte et les instructions spécifiques à Vibe Code
- **Configuration** : `.vibe/config.json` définit les restrictions et conventions pour Vibe Code

### Outils d'analyse
- **Script d'analyse** : `scripts/vibe-analyze.js` - Analyse du repository (ES modules)
- **Script de vérification** : `scripts/vibe-check.js` - Vérification pré-commit (ES modules)

### Commandes utiles
```bash
# Analyse du repository
npm run vibe:analyze

# Vérification pré-commit
npm run vibe:check

# Lint + Format + Tests (CI)
npm run lint
npm run format:check
npm test

# Build Android
npm run cap:sync
cd android && ./gradlew assembleDebug
```

### Documentation complémentaire
- **README.md** : Philosophie et architecture du projet
- **docs/architecture/** : Décisions architecturales détaillées
- **AUDIT-*.md** : Audits de robustesse et corrections
- **.claude/skills/** : Procédures répétitives automatisées

---

*Ce fichier est le guide principal pour tous les agents IA. Pour les instructions spécifiques à Vibe Code, voir `.vibe/instructions.md`.*
