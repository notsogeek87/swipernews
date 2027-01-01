#!/usr/bin/env node
/* Banc de QA de SwiperNews : joue des scénarios RÉELS dans Chromium, avec un
 * réseau entièrement simulé (aucune requête ne part vers une vraie source).
 *
 * Ce que `npm test` ne peut pas voir : il ne couvre que `src/` et `api/`, jamais
 * le JS en ligne d'`index.html` — c'est-à-dire tout le fil, tout l'état, tout le
 * stockage local. Ces scénarios-là sont ceux qui ont trouvé les deux pannes
 * critiques de AUDIT-ROBUSTESSE-2026-08.md (§2.1, §2.2), invisibles en lecture
 * de code parce qu'elles supposent une donnée locale abîmée.
 *
 * Volontairement hors de `package.json` (playwright-core n'est pas une
 * dépendance du projet, qui n'en a aucune à l'exécution) :
 *
 *   npm i playwright-core --prefix /tmp/qa
 *   python3 -m http.server 8124            # servir le dépôt
 *   NODE_PATH=/tmp/qa/node_modules node tools/qa-scenarios.js <scénario>
 *
 * Sans argument, la liste des scénarios s'affiche.
 */
const { chromium } = require("playwright-core");
const URL_APP = "http://localhost:8124/index.html";

const RSS_OK = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
${Array.from({ length: 12 }, (_, i) => `<item><title>Actu ${i}</title><link>https://ex.test/a${i}</link><description>Resume ${i} un peu de texte</description><pubDate>${new Date(Date.now() - i * 3600e3).toUTCString()}</pubDate></item>`).join("\n")}
</channel></rss>`;

/* Flux aux articles BIEN À ELLE, pour la source ajoutée en cours de route par
   `dirty`. Le fourre-tout de boot() sert RSS_OK à toutes les sources : leurs
   articles portent alors les mêmes liens, dedupNews (par lien canonique) n'en
   garde qu'un exemplaire, sous le nom de la première source servie — et la
   question « la source ajoutée est-elle dans le fil ? » répondait toujours
   non, sans rien dire de l'app. */
const RSS_NEUF = `<?xml version="1.0"?><rss version="2.0"><channel><title>Neuf</title>
${Array.from({ length: 6 }, (_, i) => `<item><title>Neuf ${i}</title><link>https://neuf.test/n${i}</link><description>Article ${i} de la source ajoutee</description><pubDate>${new Date(Date.now() - i * 600e3).toUTCString()}</pubDate></item>`).join("\n")}
</channel></rss>`;

const WIKI_OK = JSON.stringify({
  query: {
    pages: Array.from({ length: 20 }, (_, i) => ({
      title: "Wiki " + i,
      extract: "x".repeat(200) + " article " + i,
      canonicalurl: "https://fr.wikipedia.org/wiki/W" + i,
      thumbnail: { source: "https://img.test/w" + i + ".jpg" },
    })),
  },
});

async function boot(opts = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.QA_CHROMIUM || "/opt/pw-browsers/chromium",
  });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "warning" && /SwiperNews/.test(m.text()))
      errors.push("WARN: " + m.text());
    if (m.type() === "error") errors.push("CONSOLE: " + m.text());
  });
  // Réseau : tout ce qui sort est simulé, rien ne part vers de vraies sources.
  await page.route("**/*", async (route) => {
    const u = route.request().url();
    const api = /\/api\/(feed|learn|og)/.test(u);
    if (u.startsWith("http://localhost:8124") && !api) return route.continue();
    if (opts.offline) return route.abort("internetdisconnected");
    if (/api\/feed|allorigins|corsproxy|codetabs|thingproxy/.test(u))
      return route.fulfill({
        status: 200,
        contentType: "application/xml",
        body: (opts.rssFor && opts.rssFor(u)) ?? opts.rss ?? RSS_OK,
      });
    if (/wikipedia\.org|api\/learn/.test(u))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: opts.wiki ?? WIKI_OK,
      });
    if (/api\/og/.test(u))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: '{"image":"","paywalled":false,"sponsored":false}',
      });
    // ytimg : les vignettes YouTube. Sans cette ligne elles tomberaient sur le
    // fourre-tout ci-dessous (corps vide), donc `probeWidth` rendrait 0 et le
    // scénario `video` ne mesurerait pas ce qu'il croit mesurer.
    if (/img\.test|images\.unsplash|ytimg\.com/.test(u))
      return route.fulfill({
        status: 200,
        contentType: "image/gif",
        body: Buffer.from("R0lGODlhAQABAAAAACw=", "base64"),
      });
    // Lecteur YouTube : une page inerte servie sous la même URL. RIEN ne doit
    // partir vers Google depuis le banc — on vérifie qu'une iframe est montée,
    // pas que YouTube fonctionne.
    if (/youtube-nocookie\.com|youtube\.com\/embed/.test(u))
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><title>lecteur simulé</title><body>lecteur",
      });
    return route.fulfill({ status: 200, body: "" });
  });
  /* La feuille « Nouveautés » s'ouvre d'elle-même dès qu'APP_VERSION a changé
     depuis la dernière ouverture (voir openChangelogIfNew) — donc à CHAQUE
     lancement du banc, où rien n'a jamais été vu. Pour un scénario qui pose
     déjà un fil (donc pas un premier lancement), elle s'ouvrait par-dessus le
     fil et interceptait les clics : `video` et `memoire` échouaient en
     TimeoutError « changelogSheet intercepts pointer events », sans aucun
     rapport avec ce qu'ils mesurent. On la déclare vue par défaut ; un
     scénario qui voudrait l'étudier n'a qu'à repasser la clé dans
     `opts.storage`, qui a le dernier mot. */
  const kvBase = { "fluxswipe.changelog.seen.v1": "999999" };
  await page.addInitScript(
    (kv) => {
      if (window !== window.top) return; // Ne pas initialiser le stockage des lecteurs intégrés.
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
    },
    Object.assign(kvBase, opts.storage || {})
  );
  await page.addInitScript(() => {
    window.__rejections = [];
    addEventListener("unhandledrejection", (e) => {
      window.__rejections.push(String((e.reason && e.reason.message) || e.reason));
    });
  });
  if (opts.init) await page.addInitScript(opts.init, opts.initArg);
  return { browser, ctx, page, errors };
}

/* La barre du haut est un calque qui se masque au moindre défilement ET repart
   tout seul au bout de TOP_AWAY_MS (3 s, voir armerRetraitBarre dans
   index.html). Un scénario qui attend le chargement d'un lot entre deux appuis
   vise donc un bouton déjà parti — d'où « element is outside of the
   viewport ». On la ramène d'un showTop(), même geste que `memoire`/`back`
   pour les boutons du menu.
   Les deux fonctions plutôt qu'une : `avancewiki` CHRONOMÈTRE l'appui, et doit
   pouvoir rappeler la barre AVANT de lancer son chrono — sinon les 200 ms
   d'attente entrent dans la mesure et le « ~80 ms servi par la réserve »
   devient ~280 ms, pour une raison qui n'a rien à voir avec la réserve. */
async function ramenerBarre(page) {
  await page.evaluate(() => showTop());
  // 400 ms, pas 200 : la barre revient par une TRANSITION de .32 s, et
  // page.click() attend qu'un élément soit « stable » (immobile) avant de
  // cliquer. À 200 ms, cette attente-là tombait DANS le chrono d'`avancewiki`
  // et gonflait ses ~80 ms à ~300 — un chiffre qui n'aurait rien dit de la
  // réserve.
  await page.waitForTimeout(400);
}
async function appuyerRecharger(page) {
  await ramenerBarre(page);
  await page.click("#reloadBtn");
}

const READY = {
  "fluxswipe.interests.v1": JSON.stringify(["sciences", "histoire"]),
  "fluxswipe.lang.v1": "fr",
};

/* Identifiant de chaîne dans sa forme réelle (UC + 22 caractères) : c'est LUI
   qui permet de dériver la playlist « Shorts » (UUSH + les 22 caractères). Un
   identifiant fantaisiste ne serait pas réécrit, et le scénario `video`
   mesurerait alors le flux de la chaîne entière — exactement ce qu'on ne veut
   plus servir. */
const YT_CHAN = "sT0YIqwnpJCM-mx7-gSA4Q";
/* Flux d'une chaîne YouTube, dans la forme RÉELLE que sert
   youtube.com/feeds/videos.xml?playlist_id=UUSH… : de l'Atom, où le lien est un
   attribut `href` (et non du texte), la vignette vit dans un <media:group>, et
   le <media:content> est une pièce jointe vidéo qu'il ne faut PAS prendre pour
   une image. Les identifiants font 11 caractères, comme les vrais.
   Le <title> du flux est celui de la PLAYLIST auto-générée, pas celui de la
   chaîne : le nom de la chaîne n'est porté que par l'auteur des entrées, d'où
   les deux ici — servir « YT · Shorts » à toutes les chaînes ramènerait le
   défaut que youtubeFeedName corrige. */
const RSS_YT = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<title>Shorts</title>
${Array.from({ length: 8 }, (_, i) => {
  const id = "vIdeO00000" + i; // 11 caractères
  return `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId>
  <title>Vidéo ${i}</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=${id}"/>
  <author><name>Une chaîne</name><uri>https://www.youtube.com/channel/UC${YT_CHAN}</uri></author>
  <published>${new Date(Date.now() - i * 3600e3).toISOString()}</published>
  <media:group>
    <media:title>Vidéo ${i}</media:title>
    <media:content url="https://www.youtube.com/v/${id}?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
    <media:thumbnail url="https://i.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>
    <media:description>Description de la vidéo ${i}, un peu de texte pour remplir la carte.</media:description>
  </media:group>
</entry>`;
}).join("\n")}
</feed>`;

const scenarios = {
  async filcourt() {
    // Douze actus dont dix lues récemment, aucune dose de Wikipédia.
    let suite = false;
    const { browser, page, errors } = await boot({
      rssFor: () => (suite ? RSS_NEUF : RSS_OK),
      storage: {
        ...READY,
        "fluxswipe.cardspercard.v1": "1",
        "fluxswipe.mix.v1": "0",
        "fluxswipe.seennews.v1": JSON.stringify(
          Array.from({ length: 10 }, (_, i) => ["ex.test/a" + (i + 2), Date.now()])
        ),
      },
    });
    try {
      await page.goto(URL_APP);
      await page.waitForFunction(() => newsSettled && items.length);
      const assert = require("node:assert/strict");
      assert.deepEqual(await page.evaluate(() => items.slice(0, 2).map((i) => i.title)), [
        "Actu 0",
        "Actu 1",
      ]);
      assert.equal(await page.evaluate(() => items.length), 12);
      // Rejouer le cache tronqué de la version 372.
      await page.evaluate(() => {
        const e = { t: Date.now(), items: items.slice(0, 4) };
        localStorage.setItem(LS_CACHE, JSON.stringify({ [feedKey()]: e }));
      });
      await page.reload();
      await page.waitForFunction(() => newsSettled && items.length === 12, null, {
        timeout: 5000,
      });
      for (const n of [3, 1, 5, 3]) {
        await page.evaluate((n) => setCardsPerSwipe(n), n);
        await page.waitForTimeout(250);
        await page.evaluate(() => {
          feedEl.scrollTop = feedEl.clientHeight;
        });
        await page.waitForTimeout(500);
        assert.equal(
          await page.evaluate(() => feedEl.scrollTop === feedEl.clientHeight),
          true
        );
        assert.equal(await page.evaluate(() => learnItems.length), 0);
      }
      assert.deepEqual(
        await page.evaluate(() => [...feedEl.children].map((c) => cardItems(c).length)),
        [3, 3, 3, 3]
      );
      suite = true;
      await page.evaluate(() => {
        feedEl.scrollTop = feedEl.scrollHeight;
      });
      await page.waitForFunction(() => items.length === 18, null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => new Set(items.map(newsKey)).size), 18);
      assert.equal(await page.evaluate(() => feedEl.scrollTop / feedEl.clientHeight), 3);
      assert.equal(await page.evaluate(() => learnItems.length), 0);
      await page.evaluate(() => loadFeeds(true));
      await page.waitForFunction(() => newsSettled && items.length === 6, null, {
        timeout: 5000,
      });
      assert.equal(
        await page.evaluate(() => items.every((it) => it.title.startsWith("Neuf"))),
        true
      );
      await page.evaluate(() => {
        items = items.slice(0, 4);
        render(true);
      });
      assert.deepEqual(
        await page.evaluate(() =>
          [...feedEl.children].map((c) => c.querySelectorAll(".pvrow").length)
        ),
        [3, 1]
      );
      assert.deepEqual(
        errors.filter((e) => e.startsWith("PAGEERROR")),
        []
      );
    } finally {
      await browser.close();
    }
  },

  // 1. Premier lancement, réseau nominal
  async firstrun() {
    const { browser, page, errors } = await boot();
    await page.goto(URL_APP);
    await page.waitForTimeout(1500);
    /* Le 1er lancement ouvre welcomeSheet, pas le panneau de réglages : les
       deux ont été séparés (voir openWelcome/startWelcome), et l'accueil a son
       propre bouton de validation. Viser #sheet/#applySettings testait donc un
       panneau resté fermé — d'où « element is not visible ». */
    const sheetOpen = await page.$eval("#welcomeSheet", (e) =>
      e.classList.contains("open")
    );
    console.log("panneau d'accueil ouvert :", sheetOpen);
    await page.click("#welcomeStart");
    await page.waitForTimeout(2500);
    console.log("cartes :", await page.$$eval("#feed .card", (e) => e.length));
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 2. Stockage local corrompu : feeds n'est pas un tableau
  async corruptfeeds() {
    for (const bad of ['{"a":1}', "[null]", '["https://x.test/rss"]', "42", '"texte"']) {
      const { browser, page, errors } = await boot({
        storage: {
          ...READY,
          "fluxswipe.feeds.v1": bad,
          "fluxswipe.newssrc.v1": '["https://www.lemonde.fr/rss/une.xml"]',
        },
      });
      await page.goto(URL_APP);
      await page.waitForTimeout(1200);
      const cards = await page.$$eval("#feed .card", (e) => e.length).catch(() => -1);
      console.log(
        `feeds=${bad.padEnd(26)} cartes=${cards} err=${errors.length ? errors[0].slice(0, 90) : "aucune"}`
      );
      await browser.close();
    }
  },

  // 3. Cache disque corrompu
  async corruptcache() {
    const key = "mix|fr|all|all:sciences,histoire|s";
    for (const bad of [
      JSON.stringify({ [key]: { t: Date.now(), items: [null, null, null] } }),
      JSON.stringify({ [key]: { t: Date.now(), items: ["a", "b", "c"] } }),
      JSON.stringify({ [key]: { t: Date.now(), items: [{}, {}, {}] } }),
      "pas du json",
    ]) {
      const { browser, page, errors } = await boot({
        storage: { ...READY, "fluxswipe.cache.v1": bad },
      });
      await page.goto(URL_APP);
      await page.waitForTimeout(2000);
      const cards = await page.$$eval("#feed .card", (e) => e.length).catch(() => -1);
      const rej = await page.evaluate(() => window.__rejections);
      console.log("  rejets:", rej);
      console.log(
        `cache=${bad.slice(0, 40).padEnd(42)} cartes=${cards} err=${errors.length ? errors[0].slice(0, 80) : "aucune"}`
      );
      await browser.close();
    }
  },

  // 4. Hors ligne total au 1er lancement
  async offline() {
    const { browser, page, errors } = await boot({ offline: true, storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(14000);
    console.log("cartes :", await page.$$eval("#feed .card", (e) => e.length));
    console.log(
      "badge démo :",
      await page.$eval("#demobadge", (e) => !e.classList.contains("hidden"))
    );
    console.log(
      "état vide :",
      await page.$eval("#empty", (e) => !e.classList.contains("hidden"))
    );
    console.log(
      "chargement visible :",
      await page.$eval("#loading", (e) => !e.classList.contains("hidden"))
    );
    console.log(
      "barre sync :",
      await page.$eval("#syncbar", (e) => e.classList.contains("on"))
    );
    console.log("erreurs :", errors.slice(0, 3));
    await browser.close();
  },

  // 5. RSS vide / malformé / items sans rien
  async badrss() {
    const cases = {
      vide: "",
      "xml tronqué": '<?xml version="1.0"?><rss><channel><item><title>A',
      "html au lieu de xml":
        "<html><body><h1>404 not found</h1></body></html>" + "x".repeat(300),
      "items sans titre":
        '<?xml version="1.0"?><rss><channel><item><link>https://x.test/1</link></item></channel></rss>',
      "sans lien ni image":
        '<?xml version="1.0"?><rss><channel>' +
        Array.from(
          { length: 5 },
          (_, i) => `<item><title>Sans lien ${i}</title></item>`
        ).join("") +
        "</channel></rss>",
      "desc énorme":
        '<?xml version="1.0"?><rss><channel>' +
        Array.from(
          { length: 5 },
          (_, i) =>
            `<item><title>Long ${i}</title><link>https://x.test/l${i}</link><description>${"mot ".repeat(20000)}</description></item>`
        ).join("") +
        "</channel></rss>",
      doublons:
        '<?xml version="1.0"?><rss><channel>' +
        Array.from(
          { length: 8 },
          () =>
            `<item><title>Même titre</title><link>https://x.test/same</link><description>Texte assez long pour compter</description></item>`
        ).join("") +
        "</channel></rss>",
    };
    for (const [nom, rss] of Object.entries(cases)) {
      const { browser, page, errors } = await boot({ rss, storage: READY });
      await page.goto(URL_APP);
      // Les 3 sources par défaut répondent (200) mais ne livrent RIEN
      // d'exploitable (les cas ci-dessus) : `collected` reste vide, et comme
      // elles répondent plus vite que leur propre échéance de 2,5 s, chaque
      // tentative de loadNewsPart annule le minuteur d'armerEcheance avant
      // qu'il n'ait pu se prononcer (voir teteDecidee/HEAD_COORD_MS) — c'est
      // le filet de sécurité qui révèle finalement Wikipédia, pas la
      // décision normale des actus. D'où le délai généreux ici.
      await page.waitForTimeout(7200);
      const n = await page.$$eval("#feed .card", (e) => e.length);
      const bytes = await page.evaluate(
        () => (localStorage.getItem("fluxswipe.cache.v1") || "").length
      );
      console.log(
        `${nom.padEnd(22)} cartes=${String(n).padEnd(4)} cacheOctets=${String(bytes).padEnd(9)} err=${errors.length ? errors[0].slice(0, 70) : "aucune"}`
      );
      await browser.close();
    }
  },

  // 6. Le rafraîchissement périodique efface feedsDirty pendant qu'on règle
  async dirty() {
    const { browser, page } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const avant = await page.$$eval("#feed .card", (e) => e.length);
    // Les réglages sont passés dans le tiroir menuSheet, comme « Articles en
    // mémoire » (voir memoire) : #openSheet existe toujours, mais dans un
    // tiroir fermé. On ouvre le menu d'abord, comme l'utilisateur.
    await page.evaluate(() => showTop());
    await page.click("#menuBtn");
    await page.waitForTimeout(300);
    await page.click("#openSheet");
    await page.waitForTimeout(300);
    // Ses propres articles (voir RSS_NEUF) : sans ça, dedupNews les confond
    // avec ceux des autres sources du banc et la source ajoutée reste
    // invisible quoi qu'il arrive. La route posée en dernier a priorité.
    await page.route(/neuf\.test/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/xml",
        body: RSS_NEUF,
      })
    );
    // On ajoute une source (comme un tap sur une suggestion)
    await page.evaluate(() => {
      feeds.push({ name: "Neuf", url: "https://neuf.test/rss", on: true });
      save();
    });
    console.log("feedsDirty après ajout :", await page.evaluate(() => feedsDirty));
    // ... puis le filet périodique se déclenche (setInterval 60 s / retour au 1er plan)
    await page.evaluate(() => loadFeeds());
    await page.waitForTimeout(200);
    console.log(
      "feedsDirty après le filet périodique :",
      await page.evaluate(() => feedsDirty)
    );
    // Validation : recharge-t-elle vraiment ?
    const seqAvant = await page.evaluate(() => loadSeq);
    await page.click("#applySettings");
    await page.waitForTimeout(4000); // le rechargement doit ABOUTIR, pas juste partir
    const seqApres = await page.evaluate(() => loadSeq);
    console.log(
      "loadSeq avant/après validation :",
      seqAvant,
      seqApres,
      seqApres > seqAvant ? "→ rechargé" : "→ AUCUN rechargement"
    );
    console.log(
      "la source ajoutée est-elle dans le fil ? ",
      await page.evaluate(() => newsItems.some((i) => i.source === "Neuf"))
    );
    console.log(
      "cartes avant/après :",
      avant,
      await page.$$eval("#feed .card", (e) => e.length)
    );
    await browser.close();
  },

  // 7. Doigt posé sur le fil : la file whenFeedIdle se vide-t-elle toujours ?
  async pointer() {
    const { browser, page } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    // Doigt posé sur une carte, puis relâché AILLEURS (rail fixe hors du fil)
    await page.mouse.move(200, 500);
    await page.mouse.down();
    await page.evaluate(() => loadMore());
    await page.waitForTimeout(800);
    console.log(
      "en attente pendant le contact :",
      await page.evaluate(() => pendingFeedUpdates.length)
    );
    // L'app passe en arrière-plan pendant le contact (cas réel : appel entrant)
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.mouse.up();
    await page.waitForTimeout(500);
    console.log("pointeurs restants :", await page.evaluate(() => feedPointers.size));
    console.log(
      "file après relâche :",
      await page.evaluate(() => pendingFeedUpdates.length)
    );
    await browser.close();
  },

  // 8. Instantanés : mémoire retenue par les allers-retours de filtre
  async snapmem() {
    const { browser, page } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    for (let i = 0; i < 12; i++) {
      await page.evaluate((n) => setCat(n % 2 ? "sciences" : "histoire"), i);
      await page.waitForTimeout(700);
    }
    const info = await page.evaluate(() => ({
      snaps: Object.keys(feedSnap).length,
      octets: Object.values(feedSnap).reduce((n, s) => n + s.html.length, 0),
      caches: Object.keys(JSON.parse(localStorage.getItem("fluxswipe.cache.v1") || "{}"))
        .length,
      cacheOctets: (localStorage.getItem("fluxswipe.cache.v1") || "").length,
    }));
    console.log("instantanés :", info.snaps, "octets HTML retenus :", info.octets);
    console.log("entrées de cache disque :", info.caches, "octets :", info.cacheOctets);
    await browser.close();
  },

  // 9. Enchaînement rapide d'actions (swipes, filtres, dose)
  async rapid() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    for (let i = 0; i < 25; i++) {
      await page.evaluate((n) => {
        if (n % 3 === 0) setMixScore(n % 6);
        if (n % 3 === 1) setCat(n % 2 ? "sciences" : "all");
        if (n % 3 === 2) feedEl.scrollBy({ top: 900 });
        if (n % 7 === 0) loadFeeds(true);
      }, i);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(4000);
    const st = await page.evaluate(() => ({
      cartes: feedEl.querySelectorAll(".card").length,
      items: items.length,
      sync: syncCount,
      barre: document.getElementById("syncbar").classList.contains("on"),
      loading: !document.getElementById("loading").classList.contains("hidden"),
      vide: !document.getElementById("empty").classList.contains("hidden"),
      rejets: window.__rejections,
    }));
    console.log(st);
    console.log("erreurs :", errors.filter((e) => !/404/.test(e)).slice(0, 4));
    await browser.close();
  },

  // 10. Quota localStorage saturé par le cache : le reste tient-il encore ?
  async quota() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    // On sature comme le ferait le cache disque au fil des filtres et des langues
    const rempli = await page.evaluate(() => {
      const bloc = "x".repeat(512 * 1024);
      let n = 0;
      try {
        for (; n < 40; n++) localStorage.setItem("bourrage." + n, bloc);
      } catch (e) {
        return n;
      }
      return n;
    });
    console.log("blocs de 512 Ko écrits avant saturation :", rempli);
    // Position de lecture : écriture immédiate à chaque swipe (rememberPos)
    const ok = await page.evaluate(() => {
      localStorage.removeItem("fluxswipe.pos.v1");
      feedEl.scrollTop = feedEl.children[3].offsetTop;
      onCardChange();
      return localStorage.getItem("fluxswipe.pos.v1");
    });
    console.log("position mémorisée :", ok);
    const seen = await page.evaluate(async () => {
      localStorage.removeItem("fluxswipe.seen.v1");
      seenDirty = true;
      persistSeen();
      return localStorage.getItem("fluxswipe.seen.v1");
    });
    console.log("« déjà vu » mémorisé :", seen ? "oui" : "NON");
    console.log("erreurs :", errors.filter((e) => /SwiperNews/.test(e)).slice(0, 3));
    await browser.close();
  },

  // 11. /api/og répond 200 avec une erreur : verdict figé à vie ?
  async ogerror() {
    const { browser, page } = await boot({
      storage: READY,
      rss: '<?xml version="1.0"?><rss><channel><item><title>Article payant</title><link>https://www.lemonde.fr/politique/article/2026/08/x.html</link><description>Un resume de taille normale pour la carte</description></item></channel></rss>',
    });
    // /api/og en panne côté éditeur : la fonction répond 200 + error
    await page.route(/\/api\/og/, (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/json",
        body: '{"image":"","paywalled":false,"sponsored":false,"error":"fetch failed"}',
      })
    );
    await page.goto(URL_APP);
    await page.waitForTimeout(3000);
    const cache = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("fluxswipe.artmeta.v1") || "{}")
    );
    console.log("cache artmeta persisté :", JSON.stringify(cache).slice(0, 200));
    console.log(
      "→ un échec amont est-il mémorisé comme verdict ?",
      Object.keys(cache).length > 0 ? "OUI" : "non"
    );
    await browser.close();
  },

  // 12. Bornes : instantanés et cache disque sur beaucoup de fils différents
  async bounds() {
    const { browser, page } = await boot({
      storage: {
        "fluxswipe.interests.v1": JSON.stringify([
          "sciences",
          "histoire",
          "espace",
          "nature",
          "tech",
          "films",
          "musique",
          "philo",
        ]),
        "fluxswipe.lang.v1": "fr",
      },
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    for (const k of [
      "sciences",
      "histoire",
      "espace",
      "nature",
      "tech",
      "films",
      "musique",
      "philo",
      "all",
    ]) {
      await page.evaluate((c) => setCat(c), k);
      await page.waitForTimeout(600);
    }
    const info = await page.evaluate(() => ({
      snaps: Object.keys(feedSnap).length,
      caches: Object.keys(JSON.parse(localStorage.getItem("fluxswipe.cache.v1") || "{}"))
        .length,
      octets: (localStorage.getItem("fluxswipe.cache.v1") || "").length,
      cartes: feedEl.querySelectorAll(".card").length,
    }));
    console.log("après 9 changements de thème :", info);
    await browser.close();
  },

  // 13. Retour arrière : referme le panneau, ne quitte pas l'app
  async back() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const urlAvant = page.url();
    /* Les réglages sont passés dans le tiroir menuSheet (voir memoire/dirty).
       Passer par le menu n'est pas qu'un détour de banc : c'est justement le
       chemin que replaceDialog existe pour traiter — le panneau REPREND
       l'entrée d'historique déjà posée par le menu au lieu d'en empiler une
       seconde. Ce que ce scénario mesure reste donc exactement le même : une
       entrée posée, une seule, consommée par le retour. */
    const ouvrirReglages = async () => {
      await page.evaluate(() => showTop());
      await page.waitForTimeout(200);
      await page.click("#menuBtn");
      await page.waitForTimeout(300);
      await page.click("#openSheet");
      await page.waitForTimeout(300);
    };
    // Panneau de réglages
    await ouvrirReglages();
    console.log(
      "panneau ouvert :",
      await page.$eval("#sheet", (e) => e.classList.contains("open"))
    );
    await page.goBack();
    await page.waitForTimeout(400);
    console.log(
      "après retour → panneau ouvert :",
      await page.$eval("#sheet", (e) => e.classList.contains("open")),
      "| même page :",
      page.url() === urlAvant,
      "| fil intact :",
      (await page.$$eval("#feed .card", (e) => e.length)) > 0
    );
    // Fermeture normale : l'entrée d'historique doit être consommée
    await ouvrirReglages();
    await page.click("#applySettings");
    await page.waitForTimeout(1500);
    console.log(
      "panneau fermé au bouton :",
      !(await page.$eval("#sheet", (e) => e.classList.contains("open")))
    );
    // ... donc un retour maintenant doit VRAIMENT quitter la page
    await page.goBack().catch(() => {});
    await page.waitForTimeout(600);
    console.log(
      "retour hors panneau → a quitté la page :",
      page.url() !== urlAvant,
      "(url:",
      page.url(),
      ")"
    );
    // Feuille de filtre : la sélection doit s'appliquer même en sortant par retour
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const visible = await page.$eval("#srcBtn", (e) => !e.classList.contains("hidden"));
    console.log("pastille sources visible :", visible);
    if (visible) {
      await page.click("#srcBtn");
      await page.waitForTimeout(300);
      await page.evaluate(() =>
        document.querySelector('#pickGrid [data-k]:not([data-k="all"])').click()
      );
      await page.waitForTimeout(200);
      await page.goBack();
      await page.waitForTimeout(1200);
      console.log(
        "feuille fermée :",
        !(await page.$eval("#pickSheet", (e) => e.classList.contains("open"))),
        "| sélection appliquée :",
        await page.evaluate(() => newsSrc.length)
      );
    }
    console.log(
      "erreurs :",
      errors.filter((e) => !/404/.test(e))
    );
    await browser.close();
  },

  // 14. Réseau très lent, puis coupure au milieu des requêtes
  async slow() {
    const { browser, page, ctx, errors } = await boot({ storage: READY });
    let coupe = false;
    await page.route(/allorigins|corsproxy|codetabs|thingproxy|api\/feed/, async (r) => {
      await new Promise((res) => setTimeout(res, 4000)); // au-delà du timeout de 7 s ? non : juste très lent
      if (coupe) return r.abort("internetdisconnected");
      return r.fulfill({ status: 200, contentType: "application/xml", body: RSS_OK });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(1500);
    console.log(
      "pendant l'attente → chargement visible :",
      await page.$eval("#loading", (e) => !e.classList.contains("hidden")),
      "| barre sync :",
      await page.$eval("#syncbar", (e) => e.classList.contains("on"))
    );
    coupe = true;
    await page.evaluate(() => loadFeeds(true)); // coupure pendant la requête
    await page.waitForTimeout(16000);
    console.log(
      "après coupure → cartes :",
      await page.$$eval("#feed .card", (e) => e.length),
      "| barre sync :",
      await page.$eval("#syncbar", (e) => e.classList.contains("on")),
      "| écran vide :",
      await page.$eval("#empty", (e) => !e.classList.contains("hidden")),
      "| chargement :",
      await page.$eval("#loading", (e) => !e.classList.contains("hidden"))
    );
    console.log(
      "erreurs inattendues :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  // 15. Backend et proxys tous en 500
  async http500() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.route(
      /allorigins|corsproxy|codetabs|thingproxy|api\/feed|rss2json|wikipedia|api\/learn/,
      (r) => r.fulfill({ status: 500, body: "erreur serveur" })
    );
    await page.goto(URL_APP);
    await page.waitForTimeout(16000);
    console.log(
      "cartes :",
      await page.$$eval("#feed .card", (e) => e.length),
      "| démo :",
      await page.$eval("#demobadge", (e) => !e.classList.contains("hidden")),
      "| vide :",
      await page.$eval("#empty", (e) => !e.classList.contains("hidden")),
      "| chargement :",
      await page.$eval("#loading", (e) => !e.classList.contains("hidden")),
      "| sync :",
      await page.$eval("#syncbar", (e) => e.classList.contains("on"))
    );
    console.log(
      "bouton réessayer utilisable :",
      (await page.$eval("#emptyRetry", (e) => !!e.offsetParent)) ||
        "écran vide non affiché"
    );
    console.log(
      "erreurs :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  // 16. Beaucoup de sources (OPML de 120 flux) et beaucoup d'articles
  async manyfeeds() {
    const feeds = Array.from({ length: 120 }, (_, i) => ({
      name: "Source " + i,
      url: "https://s" + i + ".test/rss",
      on: true,
    }));
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.feeds.v1": JSON.stringify(feeds) },
      rss: null,
    });
    let n = 0;
    await page.route(/allorigins|corsproxy|codetabs|thingproxy|api\/feed/, (r) => {
      const id = n++;
      r.fulfill({
        status: 200,
        contentType: "application/xml",
        body:
          '<?xml version="1.0"?><rss><channel>' +
          Array.from(
            { length: 30 },
            (_, i) =>
              `<item><title>S${id} art ${i}</title><link>https://s${id}.test/a${i}</link><description>Un resume de longueur normale pour cet article</description><pubDate>${new Date(Date.now() - i * 6e5).toUTCString()}</pubDate></item>`
          ).join("") +
          "</channel></rss>",
      });
    });
    const t0 = Date.now();
    await page.goto(URL_APP);
    await page.waitForTimeout(20000);
    const st = await page.evaluate(() => ({
      cartes: feedEl.querySelectorAll(".card").length,
      items: items.length,
      news: newsItems.length,
      wiki: learnItems.length,
      cacheKo: Math.round(
        (localStorage.getItem("fluxswipe.cache.v1") || "").length / 1024
      ),
      sync: document.getElementById("syncbar").classList.contains("on"),
    }));
    console.log("requêtes flux émises :", n, "| en", Date.now() - t0, "ms");
    console.log(st);
    // Défilement long : le fil doit rester borné
    for (let i = 0; i < 40; i++) {
      await page.evaluate(() => feedEl.scrollBy({ top: 2000 }));
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2500);
    console.log(
      "après 40 défilements :",
      await page.evaluate(() => ({
        cartes: feedEl.querySelectorAll(".card").length,
        items: items.length,
        registre: cardReg.size,
        vus: seen.size,
      }))
    );
    console.log(
      "erreurs :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  /* 17. Les DEUX fenêtres de la règle produit :
       — rouvrir AVANT 30 min : aucun appel réseau, on reprend où on en était ;
       — rouvrir APRÈS 30 min : tout est rafraîchi et la première carte sous les
         yeux est l'article publié le plus récemment, la reprise est abandonnée.
     Les deux fonctions ont chacune leur fenêtre : elles ne se disputent plus le
     même rendu (voir `perime` / resumePending, index.html). */
  async resume() {
    const { browser, page, errors } = await boot({ storage: READY });
    let requetes = 0;
    await page.route(/allorigins|corsproxy|codetabs|thingproxy|api\/feed/, (r) => {
      requetes++;
      return r.fulfill({ status: 200, contentType: "application/xml", body: RSS_OK });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const lu = await page.evaluate(() => {
      feedEl.scrollTop = feedEl.children[6].offsetTop;
      onCardChange();
      persistAll();
      return { idx: currentIndex(), carte: (currentItem() || {}).title };
    });
    console.log(`quitté sur : ${lu.carte} (index ${lu.idx})`);

    // 1) réouverture DANS la fenêtre : le cache est servi tel quel
    const avant = requetes;
    await page.reload();
    await page.waitForTimeout(3000);
    const dans = await page.evaluate(() => ({
      idx: currentIndex(),
      carte: (currentItem() || {}).title,
    }));
    console.log(
      `avant 30 min → ${dans.carte} (index ${dans.idx}), ${requetes - avant} requête(s) réseau`,
      dans.carte === lu.carte && requetes === avant
        ? "→ REPRISE, sans réseau"
        : "→ inattendu"
    );

    // 2) réouverture AU-DELÀ : le fil est neuf, le plus récent NON LU en tête
    // On capture les actus déjà vues AVANT de recharger : après, la carte
    // qu'on nous propose est elle-même marquée vue dans la seconde, et le
    // contrôle se mordrait la queue.
    const vuesAvant = await page.evaluate(() => [...seenNews]);
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem("fluxswipe.cache.v1") || "{}");
      for (const k in c) c[k].t = Date.now() - 45 * 60 * 1000;
      localStorage.setItem("fluxswipe.cache.v1", JSON.stringify(c));
    });
    await page.reload();
    await page.waitForTimeout(3500);
    /* La règle de tête est « l'article le plus récent qu'on n'a pas DÉJÀ EU
       sous les yeux », et non le plus récent dans l'absolu : rouvrir l'app sur
       la carte qu'on vient de lire n'apprend rien (voir seenNews et le tri des
       files dans rebuild). Ici la session précédente a affiché la carte de
       lancement puis celle où l'on s'est arrêté — le plus récent absolu est
       donc déjà lu, et la bonne réponse est le suivant. */
    const apres = await page.evaluate((vuesAvant) => {
      const avant = new Set(vuesAvant);
      const frais = newsItems.filter((i) => !avant.has(newsKey(i)));
      const vivier = frais.length ? frais : newsItems;
      const cible = vivier.reduce(
        (a, b) => (Date.parse(a.date) >= Date.parse(b.date) ? a : b),
        vivier[0] || { date: "" }
      );
      return {
        idx: currentIndex(),
        carte: (currentItem() || {}).title,
        haut: Math.round(feedEl.scrollTop),
        attendu: cible && cible.title,
        plusRecentAbsolu: newsItems.length
          ? newsItems.reduce((a, b) => (Date.parse(a.date) >= Date.parse(b.date) ? a : b))
              .title
          : null,
      };
    }, vuesAvant);
    console.log(
      `après 30 min → ${apres.carte} (index ${apres.idx}, scrollTop ${apres.haut})`,
      apres.idx === 0 && apres.carte === apres.attendu
        ? `→ EN TÊTE, sur l'article le plus récent NON LU` +
            (apres.attendu === apres.plusRecentAbsolu
              ? ""
              : ` (${apres.plusRecentAbsolu} est plus récent mais déjà vu)`)
        : `→ inattendu (attendu : ${apres.attendu})`
    );
    console.log(
      "erreurs :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  // 18. Le saut en tête doit rester pour ↻ et pour un rafraîchissement en session
  async forcetop() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
      feedEl.scrollTop = feedEl.children[6].offsetTop;
      onCardChange();
    });
    await page.waitForTimeout(200);
    console.log("position de lecture :", await page.evaluate(() => currentIndex()));
    // ↻ explicite
    await page.evaluate(() => document.getElementById("reloadBtn").click()); // la barre se masque au swipe : clic programmatique
    await page.waitForTimeout(3000);
    console.log(
      "après ↻ → en tête :",
      await page.evaluate(() => feedEl.scrollTop < 5),
      "idx =",
      await page.evaluate(() => currentIndex())
    );
    // rafraîchissement AUTOMATIQUE en cours de session (cache vieilli)
    await page.evaluate(() => {
      feedEl.scrollTop = feedEl.children[6].offsetTop;
      onCardChange();
    });
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem("fluxswipe.cache.v1"));
      for (const k in c) c[k].t = Date.now() - 45 * 60 * 1000;
      localStorage.setItem("fluxswipe.cache.v1", JSON.stringify(c));
      lastNewsLoad = Date.now() - 45 * 60 * 1000;
    });
    await page.evaluate(() => loadFeeds());
    await page.waitForTimeout(3000);
    console.log(
      "après rafraîchissement auto en session → en tête :",
      await page.evaluate(() => feedEl.scrollTop < 5),
      "idx =",
      await page.evaluate(() => currentIndex())
    );

    /* Et l'envers de la même règle : on remonte en tête UNE fois, pas deux.
       Les deux moitiés du fil se rendent chacune de leur côté ; quand elles ne
       répondent pas en même temps — ici Wikipédia délibérément plus lent que
       l'échéance des actus — chacune remontait en tête pour son compte. Vécu
       par l'utilisateur : le fil se rafraîchit, on remonte en tête, on glisse
       quelques cartes, puis le fil remonte tout seul une seconde fois sur la
       MÊME carte au moment où la barre de chargement s'éteint. */
    let numLot = 0;
    await page.route(/api\/learn|wikipedia\.org\/w\/api\.php/, async (r) => {
      const n = ++numLot;
      await new Promise((z) => setTimeout(z, 6000)); // > NEWS_DEADLINE_MS
      // Un lot RECONNAISSABLE : sans quoi on ne saurait pas si le rendu de
      // cette moitié a seulement eu lieu.
      return r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: Array.from({ length: 20 }, (_, i) => ({
            source: "Wikipédia",
            title: `Wiki lot${n}-${i}`,
            desc: "x".repeat(200),
            link: `https://fr.wikipedia.org/wiki/L${n}_${i}`,
            img: "https://img.test/w.jpg",
          })),
        }),
      });
    });
    // La réserve d'avance court-circuiterait le réseau, donc le RETARD qu'on
    // veut simuler (voir learnSpare) : on la vide juste avant l'appui.
    await page.evaluate(() => {
      learnSpare = null;
      document.getElementById("reloadBtn").click();
    });
    // On attend l'échéance des actus (remontée n°1), puis on glisse.
    await page.waitForTimeout(3200);
    const apresEcheance = await page.evaluate(() => currentIndex());
    await page.evaluate(() => {
      feedEl.scrollTop = feedEl.children[5].offsetTop;
      onCardChange();
    });
    await page.waitForTimeout(200);
    const lu = await page.evaluate(() => (currentItem() || {}).title || "—");
    // Puis le lot Wikipédia arrive, bien après.
    await page.waitForTimeout(3500);
    const apresWiki = await page.evaluate(() => ({
      idx: currentIndex(),
      titre: (currentItem() || {}).title || "—",
      enTete: feedEl.scrollTop < 5,
      lotRendu: items.some((i) => /^Wiki lot/.test(i.title || "")),
    }));
    console.log(
      `Wikipédia en retard → remontée n°1 idx=${apresEcheance}, lu « ${lu} »,` +
        ` après le lot : idx=${apresWiki.idx} « ${apresWiki.titre} »` +
        (!apresWiki.lotRendu
          ? "  ← le lot tardif n'a pas été rendu, le scénario ne prouve RIEN"
          : apresWiki.enTete
            ? "  ← REMONTÉE une 2e fois (régression)"
            : "  → position conservée ✓")
    );
    console.log(
      "erreurs :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  /* 19. Le rafraîchissement des 30 minutes se déclenche-t-il tout seul ? Et
     ne saute-t-il pas directement d'un article à un autre sous le doigt de
     l'utilisateur ? Horloge SIMULÉE : Date.now(), setInterval et setTimeout
     suivent le temps qu'on avance à la main, donc le filet périodique et le
     seuil de fraîcheur jouent leur vraie partition, sans attendre une
     demi-heure.
     L'app n'a ici JAMAIS été tuée (`sameFeed` : la clé n'a pas changé, le fil
     est encore en mémoire) — contrairement à une réouverture après un vrai
     redémarrage (cache disque, voir `lentnews`/`teteouverture`), qui, elle,
     passait déjà par l'écran de chargement. Avant correctif, ce cas-ci ne
     passait PAS par lui : la vieille carte restait affichée jusqu'au
     remplacement en un instant par le lot neuf — le sursaut remonté par un
     utilisateur (« je lis un article, et op, il est remplacé par un
     autre »). Le rendu est donc surveillé (wrapper sur `render`, pas un
     minutage réel) pour vérifier qu'un passage à zéro carte (l'écran de
     chargement) a bien lieu ENTRE la dernière carte périmée et la première
     carte neuve. */
  async autorefresh() {
    const lot = (prefixe, n, ageMin) =>
      '<?xml version="1.0"?><rss><channel>' +
      Array.from(
        { length: n },
        (_, i) =>
          `<item><title>${prefixe} ${i}</title><link>https://ex.test/${prefixe}${i}</link>` +
          `<description>Un resume de longueur ordinaire</description>` +
          `<pubDate>${new Date(Date.now() - (ageMin + i) * 60000).toUTCString()}</pubDate></item>`
      ).join("") +
      "</channel></rss>";

    const browser = await chromium.launch({
      executablePath: "/opt/pw-browsers/chromium",
    });
    const page = await (
      await browser.newContext({ viewport: { width: 412, height: 900 } })
    ).newPage();
    await page.clock.install(); // AVANT tout chargement
    let rss = lot("Vieux", 10, 120);
    let requetes = 0;
    await page.addInitScript((kv) => {
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
    }, READY);
    await page.route("**/*", (r) => {
      const u = r.request().url();
      if (/wikipedia|api\/learn/.test(u))
        return r.fulfill({ status: 200, contentType: "application/json", body: WIKI_OK });
      if (/allorigins|corsproxy|codetabs|thingproxy|api\/feed/.test(u)) {
        requetes++;
        return r.fulfill({ status: 200, contentType: "application/xml", body: rss });
      }
      if (u.startsWith("http://localhost:8124")) return r.continue();
      return r.fulfill({ status: 200, body: "" });
    });
    const etat = async () =>
      page.evaluate(() => (newsItems.slice(0, 3).map((i) => i.title) || []).join(", "));

    await page.goto(URL_APP);
    await page.clock.runFor(3000);
    await page.waitForTimeout(1500);
    console.log(`t+0      ${requetes} requêtes  ${await etat()}`);
    rss = lot("Frais", 6, 0); // les sources publient du neuf
    await page.clock.runFor(25 * 60 * 1000);
    await page.waitForTimeout(1500);
    console.log(`t+25min  ${requetes} requêtes  ${await etat()}   ← doit être INCHANGÉ`);
    // Surveille le passage par l'écran de chargement (0 carte) pendant le
    // franchissement du seuil, plutôt que d'attraper l'instant au vol : le
    // rendu qui vide le fil et celui qui le repeuple peuvent survenir dans le
    // même tick simulé, invisible à un simple sondage entre deux `waitForTimeout`.
    await page.evaluate(() => {
      window.__renders = [];
      const orig = window.render;
      window.render = function (...a) {
        const r = orig.apply(this, a);
        window.__renders.push(items.length);
        return r;
      };
    });
    await page.clock.runFor(6 * 60 * 1000);
    await page.waitForTimeout(2500);
    const renders = await page.evaluate(() => window.__renders);
    const vide = renders.some((n) => n === 0);
    console.log(
      `t+31min  ${requetes} requêtes  ${await etat()}   ← doit s'être RAFRAÎCHI`
    );
    console.log(
      `écran de chargement pendant la transition : ${vide ? "oui ✓" : "NON — sursaut, l'ancien article reste jusqu'au remplacement brutal"}` +
        `  (rendus : ${renders.join(",")})`
    );
    await browser.close();
  },

  /* 20. Chargement plus long que le filet périodique (réseau lent) : les tours
     suivants doivent RESPECTER le chargement en cours, pas tout relancer — et la
     garde doit se relever une fois les délais d'expiration écoulés, sinon plus
     aucun rafraîchissement ne serait possible de la session. */
  async relance() {
    const { browser, page } = await boot({ storage: READY });
    let requetes = 0;
    let lent = false;
    const gele = [];
    // Le chargement initial se passe NORMALEMENT ; c'est ensuite que le réseau
    // devient trop lent pour répondre avant le tour suivant du filet.
    await page.route(/allorigins|corsproxy|codetabs|thingproxy|api\/feed/, (r) => {
      requetes++;
      if (lent) {
        gele.push(r);
        return;
      }
      return r.fulfill({ status: 200, contentType: "application/xml", body: RSS_OK });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    console.log(`chargement initial : ${requetes} requêtes`);
    lent = true;
    const vieillir = () =>
      page.evaluate(() => {
        const c = JSON.parse(localStorage.getItem("fluxswipe.cache.v1") || "{}");
        for (const k in c) c[k].t = Date.now() - 45 * 60 * 1000;
        localStorage.setItem("fluxswipe.cache.v1", JSON.stringify(c));
        lastNewsLoad = Date.now() - 45 * 60 * 1000;
      });
    await vieillir();
    const tours = [];
    for (let i = 0; i < 3; i++) {
      const avant = requetes;
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(800);
      tours.push(requetes - avant);
    }
    console.log(
      `requêtes par tour du filet : ${tours.join(", ")}`,
      tours[1] + tours[2] === 0
        ? "→ le chargement en cours est respecté"
        : "→ CHAQUE tour relance tout"
    );
    // La garde doit se relever une fois les délais d'expiration écoulés, sinon
    // plus aucun rafraîchissement ne serait possible de toute la session.
    const avant = requetes;
    await page.waitForTimeout(30000);
    console.log(
      "encore en vol après 30 s :",
      await page.evaluate(() => newsLoadingSeq === loadSeq)
    );
    await vieillir();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(1000);
    console.log(
      requetes - avant > 0
        ? "→ la garde s'est relevée, un nouveau tour repart"
        : "→ BLOQUÉ : plus aucun rafraîchissement possible"
    );
    await browser.close();
  },

  /* 21. Le fil est-il VRAIMENT infini ? La moitié Wikipédia doit se
     réapprovisionner d'elle-même en descendant, sans fin et sans redite.
     Temps réel : le défilement passe par requestAnimationFrame, qu'une horloge
     simulée fausserait. */
  async infini() {
    let wiki = 0,
      lot = 0;
    const WIKI = () =>
      JSON.stringify({
        query: {
          pages: Array.from({ length: 20 }, (_, i) => ({
            title: `Wiki L${lot}-${i}`, // des articles NEUFS à chaque lot
            extract: "x".repeat(200),
            canonicalurl: `https://fr.wikipedia.org/wiki/W${lot}_${i}`,
            thumbnail: { source: "https://img.test/w.jpg" },
          })),
        },
      });
    const { browser, page, errors } = await boot({ storage: READY });
    await page.route(/wikipedia\.org\/w\/api\.php|\/api\/learn/, (r) => {
      wiki++;
      lot++;
      return r.fulfill({ status: 200, contentType: "application/json", body: WIKI() });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const etat = async (l) =>
      console.log(
        l.padEnd(20),
        JSON.stringify(
          await page.evaluate(() => ({
            reserve: learnItems.length,
            cartes: feedEl.querySelectorAll(".card").length,
            vus: seen.size,
            toursVides: learnMoreVide,
            doublons: items.length - new Set(items.map((i) => i.title)).size,
          }))
        )
      );
    await etat("au lancement");
    for (let i = 0; i < 60; i++) {
      await page.evaluate(() => feedEl.scrollBy({ top: feedEl.clientHeight }));
      await page.waitForTimeout(180);
      if (i === 39) await etat("après 40 écrans");
    }
    await page.waitForTimeout(1500);
    await etat("après 60 écrans");
    console.log("lots Wikipédia demandés :", wiki);
    console.log(
      "erreurs :",
      errors.filter((e) => /PAGEERROR/.test(e))
    );
    await browser.close();
  },

  /* 22. Même règle, vue depuis une carte Wikipédia : on quitte l'app dessus, le
     cache vieillit au-delà de 30 min, on rouvre. La moitié Wikipédia est
     renouvelée (voir `perime`) et le fil repart en tête — la reprise ne vaut que
     dans la fenêtre de fraîcheur. */
  async reprisewiki() {
    let lot = 0;
    const WIKI = () =>
      JSON.stringify({
        query: {
          pages: Array.from({ length: 20 }, (_, i) => ({
            title: `Wiki L${lot}-${i}`,
            extract: "x".repeat(200),
            canonicalurl: `https://fr.wikipedia.org/wiki/W${lot}_${i}`,
            thumbnail: { source: "https://img.test/w.jpg" },
          })),
        },
      });
    const { browser, page } = await boot({ storage: READY });
    await page.route(/wikipedia\.org\/w\/api\.php|\/api\/learn/, (r) => {
      lot++;
      return r.fulfill({ status: 200, contentType: "application/json", body: WIKI() });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const quitte = await page.evaluate(() => {
      const i = items.findIndex((it, n) => n > 2 && it.kind === "learn");
      feedEl.scrollTop = feedEl.children[i].offsetTop;
      onCardChange();
      persistAll();
      return { i, lien: items[i].link, titre: items[i].title };
    });
    console.log("quitté sur la carte Wikipédia :", quitte.titre, `(index ${quitte.i})`);
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem("fluxswipe.cache.v1") || "{}");
      for (const k in c) c[k].t = Date.now() - 45 * 60 * 1000;
      localStorage.setItem("fluxswipe.cache.v1", JSON.stringify(c));
    });
    await page.reload();
    await page.waitForTimeout(3000);
    const s = await page.evaluate(() => ({
      idx: currentIndex(),
      haut: Math.round(feedEl.scrollTop),
      surLaCarte: (currentItem() || {}).title,
    }));
    console.log(
      `retrouvé sur : ${s.surLaCarte} (index ${s.idx}, scrollTop ${s.haut})`,
      s.idx === 0
        ? "→ EN TÊTE, comme attendu au-delà du seuil"
        : "→ inattendu : pas en tête"
    );
    await browser.close();
  },

  // 23. Articles en mémoire : retrouver une carte dépassée d'un swipe de trop
  async memoire() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    // La barre du haut se masque à chaque défilement (hideTop) : comme
    // l'utilisateur, on la ramène d'un tap AVANT de viser son bouton — et
    // toujours après que le défilement en cours a fini de la faire fuir.
    // « Articles en mémoire » ne vit plus dans la barre du haut : elle ne
    // porte que ↻ et le bouton menu, qui ouvre le tiroir où sont passées les
    // quatre actions (voir menuSheet/replaceDialog). Viser #histBtn
    // directement échouait donc en « element is outside of the viewport » :
    // le bouton existe, mais dans un tiroir fermé.
    const ouvrirMemoire = async () => {
      await page.waitForTimeout(400);
      await page.evaluate(() => showTop());
      await page.waitForTimeout(250);
      await page.click("#menuBtn");
      await page.waitForTimeout(300);
      await page.click("#histBtn");
      await page.waitForTimeout(350);
    };
    // On swipe loin
    await page.evaluate(() => {
      feedEl.scrollTop = feedEl.children[8].offsetTop;
      onCardChange();
    });
    const depasse = await page.evaluate(() => items[3].title);
    await ouvrirMemoire();
    const vue = await page.evaluate(() => {
      const p = document.querySelector("#histSheet .sheet__panel");
      const now = document.querySelector(".histrow--now");
      const r = now.getBoundingClientRect(),
        pr = p.getBoundingClientRect();
      return {
        rangees: document.querySelectorAll(".histrow").length,
        articles: items.length,
        surLaCarte: now.querySelector(".histrow__ttl").textContent.trim(),
        memeQueLeFil:
          now.querySelector(".histrow__ttl").textContent.trim() === currentItem().title,
        passees: document.querySelectorAll(".histrow--past").length,
        idx: currentIndex(),
        // La liste doit s'ouvrir SUR la position courante, pas en haut
        couranteVisible: r.top >= pr.top - 2 && r.bottom <= pr.bottom + 2,
      };
    });
    console.log(
      `${vue.rangees} rangées pour ${vue.articles} articles | repère « ici » sur ${vue.surLaCarte}`,
      `(carte du fil : ${vue.memeQueLeFil}) | ${vue.passees} dépassées pour un index de ${vue.idx}`
    );
    console.log("liste ouverte sur la position courante :", vue.couranteVisible);
    // Retour sur un article déjà dépassé
    await page.$$eval(".histrow", (rows) => rows[3].click());
    await page.waitForTimeout(700);
    const apres = await page.evaluate(() => ({
      idx: currentIndex(),
      titre: (currentItem() || {}).title,
      fermee: !document.getElementById("histSheet").classList.contains("open"),
      inert: !!feedEl.inert,
    }));
    console.log(
      `retour sur : ${apres.titre} (index ${apres.idx}) — visé : ${depasse}`,
      apres.titre === depasse ? "→ OK" : "→ inattendu"
    );
    console.log(
      "feuille refermée :",
      apres.fermee,
      "| fond rendu au fil :",
      !apres.inert
    );
    // Retour arrière système : la feuille se ferme sans quitter l'app
    const url = page.url();
    await ouvrirMemoire();
    await page.goBack();
    await page.waitForTimeout(400);
    console.log(
      "retour arrière → feuille fermée :",
      !(await page.$eval("#histSheet", (e) => e.classList.contains("open"))),
      "| même page :",
      page.url() === url,
      "| toujours sur l'index",
      await page.evaluate(() => currentIndex())
    );
    // Article jeté du fil entre l'ouverture de la feuille et le toucher
    await ouvrirMemoire();
    await page.evaluate(() => {
      items = items.slice(10);
      render(true);
    });
    await page.$$eval(".histrow", (rows) => rows[0].click());
    await page.waitForTimeout(400);
    console.log(
      "article disparu → prévenu :",
      await page.$eval("#toast", (e) => e.classList.contains("show") && e.textContent)
    );
    // Fil vide : aucune rangée, un message, aucune erreur
    await page.evaluate(() => {
      items = [];
      render(true);
    });
    await ouvrirMemoire();
    console.log(
      "fil vide →",
      await page.$eval(".histempty", (e) => e.textContent),
      "|",
      await page.$$eval(".histrow", (e) => e.length),
      "rangée(s)"
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 24. ↻ : la moitié Wikipédia doit VRAIMENT changer
  //
  // Le faux /api/learn imite les deux caches du chemin réel : une URL à
  // « seau » (b=…) rend toujours le MÊME lot pour ce seau (CDN s-maxage, et
  // surtout la copie disque du navigateur, que la réponse laisse resservir une
  // heure durant) ; une URL à nonce (n=…) rend un tirage neuf. Un ↻ qui repart
  // sur un seau se voit donc resservir ce qu'on vient de lire — c'était le
  // symptôme : les actus se renouvelaient, la moitié Wikipédia non.
  async forcewiki() {
    const lots = new Map(); // seau → lot figé, comme le ferait un cache
    let neufs = 0;
    const url = (u) => new URL(u, "http://x/");
    const lot = (n) =>
      JSON.stringify({
        items: Array.from({ length: 20 }, (_, i) => ({
          source: "Wikipédia",
          title: `Wiki L${n}-${i}`,
          desc: "x".repeat(200),
          link: `https://fr.wikipedia.org/wiki/W${n}_${i}`,
          img: "https://img.test/w.jpg",
        })),
      });
    const { browser, page, errors } = await boot({ storage: READY });
    const vus = [];
    await page.route(/\/api\/learn/, (r) => {
      const q = url(r.request().url()).searchParams;
      vus.push(q.get("n") ? "nonce" : "seau " + q.get("b"));
      let corps;
      if (q.get("n")) corps = lot("N" + ++neufs);
      else {
        const b = q.get("b");
        if (!lots.has(b)) lots.set(b, lot("B" + b));
        corps = lots.get(b);
      }
      return r.fulfill({ status: 200, contentType: "application/json", body: corps });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const wikis = () =>
      page.evaluate(() =>
        items
          .filter((i) => i.kind === "learn")
          .slice(0, 4)
          .map((i) => i.title)
      );
    // On compare à TOUS les lots déjà servis, pas seulement au précédent : le
    // symptôme n'est pas « deux ↻ de suite identiques » mais « ↻ repioche dans
    // les quelques lots du vivier », donc rend au bout de trois appuis un lot
    // déjà lu.
    const dejaVus = [];
    const rendreCompte = async (quoi) => {
      const l = await wikis();
      const cle = l.join("|");
      const redite = dejaVus.includes(cle);
      dejaVus.push(cle);
      console.log(
        `${quoi} :`,
        l.join(", "),
        redite ? "→ DÉJÀ SERVI (régression)" : "→ neuf"
      );
    };
    await rendreCompte("au lancement");
    for (let k = 1; k <= 5; k++) {
      await appuyerRecharger(page);
      await page.waitForTimeout(2500);
      await rendreCompte(`↻ n°${k}`);
    }
    console.log("appels /api/learn :", vus.join(", "));
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 25. La TÊTE du fil doit se renouveler aussi. `forcewiki` (ci-dessus) ne
  // regardait que le contenu du lot : il ne pouvait pas voir que les deux
  // premières cartes, elles, ne bougeaient jamais. Le rendu de la moitié
  // Wikipédia gelait la tête (la carte affichée et son aperçu) à CHAQUE fois,
  // y compris sur un renouvellement — les deux premiers articles de l'ancien
  // fil étaient donc reportés en tête du neuf, ↻ après ↻.
  // Dose « Wikipédia seul » exprès : c'est là que rien ne rattrapait le défaut,
  // les actus (dont la repeinture finale, elle, ne gèle pas) n'étant jamais
  // chargées.
  async tetewiki() {
    let n = 0;
    const lot = () => {
      const k = ++n;
      return JSON.stringify({
        items: Array.from({ length: 20 }, (_, i) => ({
          source: "Wikipédia",
          title: `Wiki L${k}-${i}`,
          desc: "x".repeat(200),
          link: `https://fr.wikipedia.org/wiki/W${k}_${i}`,
          img: "https://img.test/w.jpg",
        })),
      });
    };
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.mix.v1": "5" }, // 5 = Wikipédia seul
    });
    await page.route(/wikipedia\.org|\/api\/learn/, (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: lot() })
    );
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const tetes = () => page.evaluate(() => items.slice(0, 3).map((i) => i.title));
    let avant = await tetes();
    console.log("au lancement :", avant.join(" | "));
    for (let k = 1; k <= 3; k++) {
      await appuyerRecharger(page);
      await page.waitForTimeout(2500);
      const apres = await tetes();
      const revenues = apres.filter((t) => avant.includes(t));
      console.log(
        `↻ n°${k} :`,
        apres.join(" | "),
        revenues.length
          ? `→ ${revenues.length} carte(s) REVENUE(S) : ${revenues.join(", ")} (régression)`
          : "→ tête neuve"
      );
      avant = apres;
    }
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 26. Le lot Wikipédia d'AVANCE. Un ↻ ne peut pas être rapide en allant
  // chercher son lot au moment de l'appui : il court-circuite les deux caches
  // HTTP par construction, donc il paie le chemin complet à chaque fois. La
  // réserve le rend instantané sans rien céder — le lot est réclamé d'avance,
  // avec le même nonce, simplement plus tôt.
  // Ce qu'on vérifie, et qui ne se lit pas dans le code : que le 2e ↻ ne
  // produise AUCUNE requête au moment de l'appui, et que le contenu soit tout
  // de même neuf à chaque tour (une réserve servie deux fois, ou servie après
  // un changement de fil, se verrait ici).
  async avancewiki() {
    let n = 0;
    const lot = () => {
      const k = ++n;
      return JSON.stringify({
        items: Array.from({ length: 20 }, (_, i) => ({
          source: "Wikipédia",
          title: `Wiki L${k}-${i}`,
          desc: "x".repeat(200),
          link: `https://fr.wikipedia.org/wiki/W${k}_${i}`,
          img: "https://img.test/w.jpg",
        })),
      });
    };
    const LAT = 900; // latence simulée : sans elle, « instantané » ne veut rien dire
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.mix.v1": "5" }, // 5 = Wikipédia seul
    });
    let appels = [];
    await page.route(/wikipedia\.org\/w\/api\.php|\/api\/learn/, async (r) => {
      appels.push(Date.now());
      await new Promise((z) => setTimeout(z, LAT));
      r.fulfill({ status: 200, contentType: "application/json", body: lot() });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500 + LAT);
    const tete = () => page.evaluate(() => (items[0] || {}).title || "—");
    let avant = await tete();
    for (let k = 1; k <= 3; k++) {
      // On laisse le temps à la réserve de se constituer (LEARN_SPARE_DELAY_MS
      // + la latence), comme le ferait quelqu'un qui lit entre deux appuis.
      await page.waitForTimeout(2500 + LAT + 600);
      appels = [];
      // Barre ramenée AVANT le chrono : voir le commentaire de ramenerBarre.
      await ramenerBarre(page);
      const t0 = Date.now();
      await page.click("#reloadBtn");
      let vu = -1;
      for (let i = 0; i < 100; i++) {
        await page.waitForTimeout(40);
        if ((await tete()) !== avant) {
          vu = Date.now() - t0;
          break;
        }
      }
      // Requêtes parties dans les 300 ms suivant l'appui : c'est ce que la
      // réserve doit éviter. Celle qui la RECHARGE part bien plus tard.
      const pendant = appels.filter((t) => t - t0 < 300).length;
      const apres = await tete();
      console.log(
        `↻ n°${k} : tête ${apres} après ${vu < 0 ? "JAMAIS" : vu + " ms"}` +
          `  — requêtes à l'appui : ${pendant}` +
          (k === 1
            ? "  (le 1er arme la réserve, il paie le réseau : normal)"
            : pendant === 0
              ? "  → servi par la réserve ✓"
              : "  → RÉSEAU au lieu de la réserve (régression)") +
          (apres === avant ? "  ← tête INCHANGÉE (régression)" : "")
      );
      avant = apres;
    }

    /* La réserve est constituée AVANT que l'utilisateur ne lise, et servie
       plusieurs minutes plus tard : entre les deux, il a rendu « déjà vus » des
       articles qu'elle contient. `fetchLearn` ne peut pas le prévoir (son
       dropSeen est appliqué à la constitution), et le filet « tout est déjà
       vu » de loadLearnPart ne se déclenche que si le lot est INTÉGRALEMENT vu
       — jamais dans le cas ordinaire, qui est partiel. Mesuré avant correctif :
       5 cartes déjà lues sur 20 resservies au ↻ suivant.
       On reproduit exactement ça : on marque comme vus quelques articles que la
       réserve contient, puis on appuie. */
    await page.waitForTimeout(2500 + LAT + 600);
    const marques = await page.evaluate(() => {
      if (!learnSpare) return null;
      const lus = learnSpare.items.slice(0, 5);
      lus.forEach(addSeen);
      return { titres: lus.map((i) => i.title), taille: learnSpare.items.length };
    });
    if (!marques) console.log("réserve absente : impossible de tester le refiltrage");
    else {
      await appuyerRecharger(page);
      await page.waitForTimeout(1200);
      const revenus = await page.evaluate(
        (t) => items.filter((i) => t.includes(i.title)).map((i) => i.title),
        marques.titres
      );
      console.log(
        `réserve de ${marques.taille} articles dont 5 lus entre-temps →` +
          ` ${revenus.length} resservi(s)` +
          (revenus.length
            ? `  ← DÉJÀ VUS reservis (${revenus.slice(0, 3).join(", ")})`
            : "  → refiltrée à l'usage ✓")
      );
    }

    // Le garde-fou qui coûterait le plus cher s'il lâchait : une réserve
    // constituée pour un fil ne doit JAMAIS être servie à un autre (langue,
    // source ou centre d'intérêt changés entre-temps), et une réserve
    // inspectée doit être consommée dans tous les cas — sinon elle reviendrait
    // servir le même lot deux fois.
    await page.waitForTimeout(2500 + LAT + 600);
    const garde = await page.evaluate(() => {
      const avait = !!learnSpare;
      const mauvais = takeLearnSpare("un|autre|fil");
      return { avait, servi: !!mauvais, videeQuandMeme: !learnSpare };
    });
    console.log(
      `réserve présente : ${garde.avait} | servie à un AUTRE fil : ${garde.servi}` +
        ` (doit être false) | vidée quand même : ${garde.videeQuandMeme} (doit être true)`
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 30. REDITES : un rafraîchissement doit apporter du neuf, pas reposer les
     mêmes cartes. Le pendant indispensable du tour de rôle (voir `equite`) :
     celui-ci a rendu les sources lentes visibles, mais à l'intérieur d'une
     file l'ordre restait la date — donc l'article le plus récent d'une source
     horaire tenait la tête de sa file pendant une heure et revenait à CHAQUE
     ↻, à la même place. Mesuré avant correctif : un seul article distinct
     d'une source lente sur quatre lectures.
     On parcourt vraiment les cartes (c'est l'affichage qui marque « vu »,
     comme pour Wikipédia), puis on compte ce qui revient. */
  async redites() {
    const N = 15;
    const feeds = Array.from({ length: N }, (_, i) => ({
      url: `https://src${i}.test/rss`,
      name: i === 0 ? "Lente" : "Bavarde " + i,
      on: true,
    }));
    // La lente ne publie RIEN entre les rafraîchissements : c'est le cas dur.
    // Les bavardes, elles, publient cinq articles de plus à chaque tour.
    let tour = 0;
    const rss = (i) => {
      const pas = i === 0 ? 60 : 6;
      const neufs = i === 0 ? 0 : tour * 5;
      const nom = i === 0 ? "L" : "B" + i;
      return `<?xml version="1.0"?><rss version="2.0"><channel><title>S${i}</title>${Array.from(
        { length: 15 },
        (_, k) =>
          `<item><title>${nom} art ${neufs + k}</title>` +
          `<link>https://src${i}.test/n/${neufs + k}</link>` +
          `<description>${"texte ".repeat(20)}</description><pubDate>` +
          `${new Date(Date.now() - (k * pas + (i === 0 ? 37 : i)) * 60e3).toUTCString()}` +
          `</pubDate></item>`
      ).join("")}</channel></rss>`;
    };
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.feeds.v1": JSON.stringify(feeds) },
    });
    await page.route(/src\d+\.test/, (r) => {
      const u = r.request().url();
      if (/\/api\/og/.test(u)) return r.fallback();
      const m = u.match(/src(\d+)\.test/);
      return r
        .fulfill({ status: 200, contentType: "application/xml", body: rss(+m[1]) })
        .catch(() => {});
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(5000);
    // Parcourt réellement les 20 premières cartes, comme un doigt : chacune
    // devient la carte courante, donc chacune est marquée « vue ».
    const parcourir = () =>
      page.evaluate(() => {
        const vus = [];
        for (let i = 0; i < 20 && i < feedEl.children.length; i++) {
          feedEl.scrollTop = feedEl.children[i].offsetTop;
          onCardChange();
          if (items[i]) vus.push(items[i].title);
        }
        return vus;
      });
    const lus = new Set(await parcourir());
    const lente = new Set([...lus].filter((x) => /^L art /.test(x)));
    for (let t = 1; t <= 3; t++) {
      tour = t;
      await page.evaluate(() => document.getElementById("reloadBtn").click());
      await page.waitForTimeout(5000);
      const apres = await page.evaluate(() => items.slice(0, 20).map((i) => i.title));
      const actus = apres.filter((x) => !/^Wiki /.test(x));
      const red = actus.filter((x) => lus.has(x));
      console.log(
        `↻ n°${t} : ${red.length}/${actus.length} actus déjà lues` +
          (red.length
            ? `  ← REDITE (${red.slice(0, 2).join(", ")})`
            : "  → que du neuf ✓")
      );
      apres.filter((x) => /^L art /.test(x)).forEach((x) => lente.add(x));
      (await parcourir()).forEach((x) => lus.add(x));
    }
    console.log(
      `articles DISTINCTS de la source lente vus en 4 lectures : ${lente.size}` +
        (lente.size >= 3
          ? "  → elle puise dans son fond ✓"
          : "  ← TOUJOURS LE MÊME (régression)")
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 29. ÉQUITÉ ENTRE SOURCES : une source lente ne doit pas être enterrée.
     Le fil était trié par date décroissante, et un tri par date enterre les
     sources lentes : une source à 1 article/h a ses dix plus récents étalés sur
     dix heures, une à 10 articles/h les a sur une heure. Classés ensemble par
     fraîcheur, les bavardes occupent tout le haut. Mesuré ici avec 15 sources
     dont une lente : elle obtenait UNE carte sur 120.
     On vérifie les deux moitiés de la règle : la lente revient régulièrement,
     ET la carte 1 reste l'actu la plus récente (c'est cette règle-là que
     forceTop et la reprise de lecture supposent). */
  async equite() {
    const LENTE = "Lente";
    const N = 15; // 1 lente (1 art./h) + 14 bavardes (1 art./6 min)
    const feeds = Array.from({ length: N }, (_, i) => ({
      url: `https://src${i}.test/rss`,
      name: i === 0 ? LENTE : "Bavarde " + i,
      on: true,
    }));
    // La lente n'est délibérément PAS la plus fraîche (37 min de retard) :
    // sinon elle tiendrait la tête du fil par hasard et le test ne prouverait
    // rien sur l'invariant « le plus récent d'abord ».
    const rss = (i) => {
      const pas = i === 0 ? 60 : 6;
      const nom = i === 0 ? "L" : "B" + i;
      return `<?xml version="1.0"?><rss version="2.0"><channel><title>S${i}</title>${Array.from(
        { length: 15 },
        (_, k) =>
          `<item><title>${nom} article ${k}</title><link>https://src${i}.test/n/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description><pubDate>` +
          `${new Date(Date.now() - (k * pas + (i === 0 ? 37 : i)) * 60e3).toUTCString()}` +
          `</pubDate></item>`
      ).join("")}</channel></rss>`;
    };
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.feeds.v1": JSON.stringify(feeds) },
    });
    await page.route(/src\d+\.test/, (r) => {
      const u = r.request().url();
      // /api/og?url=https://src0.test/… porte le nom d'une source dans SON
      // paramètre : c'est une sonde de métadonnées, pas un flux. On la rend au
      // gestionnaire général, qui sait y répondre.
      if (/\/api\/og/.test(u)) return r.fallback();
      const m = u.match(/src(\d+)\.test/);
      return r
        .fulfill({ status: 200, contentType: "application/xml", body: rss(+m[1]) })
        .catch(() => {});
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(3500);
    const r = await page.evaluate((LENTE) => {
      const src = items.map((i) => i.source);
      const pos = [];
      src.forEach((s, i) => {
        if (s === LENTE) pos.push(i);
      });
      const dates = items
        .filter((i) => i.kind !== "learn")
        .map((i) => Date.parse(i.date) || 0);
      return {
        total: items.length,
        cartes: pos.length,
        premieres: pos.slice(0, 5),
        tete: (items[0] || {}).title,
        teteRecente: dates.length ? Math.max(...dates) === dates[0] : true,
        distinctes: new Set(src.slice(0, 30)).size,
      };
    }, LENTE);
    console.log(
      `fil : ${r.total} cartes | sources distinctes dans les 30 premières : ${r.distinctes}`
    );
    console.log(
      `« ${LENTE} » : ${r.cartes} cartes` +
        (r.cartes >= 5 ? "  → plus enterrée ✓" : "  ← ENTERRÉE (régression)") +
        ` | positions : ${r.premieres.join(", ")}`
    );
    console.log(
      `carte 1 : « ${r.tete} » — l'actu la plus récente est-elle en tête ? ` +
        (r.teteRecente ? "oui ✓" : "NON (régression)")
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 28. OUVERTURE de l'app au-delà des 30 min, en glissant pendant que ça
     charge. Le pendant de `forcetop` (qui, lui, part d'une session déjà en
     cours) : ici le cache périmé est peint tout de suite, les DEUX moitiés
     repartent, et l'utilisateur glisse dès la première carte affichée.
     Une seule remontée en tête est due — celle de la repeinture qui renouvelle
     vraiment le fil. On en comptait deux : la moitié Wikipédia, plus rapide
     (une requête contre quarante), prenait la tête sur un fil dont les actus
     étaient encore celles du cache ; la repeinture des actus, dépossédée,
     tentait ensuite de garder l'ancre — un article du cache qu'elle venait de
     retirer —, ne le trouvait pas, et retombait sur un saut sec en haut. */
  async teteouverture() {
    const N = 40;
    const feeds = Array.from({ length: N }, (_, i) => ({
      url: `https://src${i}.test/rss`,
      name: "S" + i,
      on: true,
    }));
    const latence = (i) => (i >= 38 ? null : i >= 35 ? 5000 : i >= 25 ? 1200 : 250);
    const rss = (i) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>S${i}</title>${Array.from(
        { length: 12 },
        (_, k) =>
          `<item><title>NEUF s${i} a${k}</title><link>https://src${i}.test/n/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description>` +
          `<pubDate>${new Date(Date.now() - (i * 12 + k) * 60e3).toUTCString()}</pubDate></item>`
      ).join("")}</channel></rss>`;
    let nl = 0;
    const lot = () => {
      const n = ++nl;
      return JSON.stringify({
        items: Array.from({ length: 20 }, (_, i) => ({
          source: "Wikipédia",
          title: `Wiki L${n}-${i}`,
          desc: "x".repeat(200),
          link: `https://fr.wikipedia.org/wiki/L${n}_${i}`,
          img: "https://img.test/w.jpg",
        })),
      });
    };
    const KEY = "mix|fr|all|all:sciences,histoire|s";
    const vieux = Array.from({ length: 40 }, (_, i) => ({
      kind: "news",
      source: "S" + i,
      title: "VIEUX s" + i,
      desc: "ancien",
      link: `https://src${i}.test/v/${i}`,
      img: "",
      date: new Date(Date.now() - 40 * 60e3).toUTCString(),
    }));
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.cache.v1": JSON.stringify({
          [KEY]: { t: Date.now() - 35 * 60e3, items: vieux },
        }),
      },
    });
    await page.route(/src\d+\.test|rss2json|api\/learn|wikipedia\.org/, async (r) => {
      const u = r.request().url();
      if (/\/api\/og/.test(u)) return r.fallback();
      const m = u.match(/src(\d+)\.test/);
      if (m) {
        const l = latence(+m[1]);
        if (l === null) return; // morte : jamais de réponse
        await new Promise((z) => setTimeout(z, l));
        return r
          .fulfill({ status: 200, contentType: "application/xml", body: rss(+m[1]) })
          .catch(() => {});
      }
      if (/rss2json/.test(u)) {
        await new Promise((z) => setTimeout(z, 7000));
        return r.fulfill({ status: 502, body: "{}" }).catch(() => {});
      }
      // Wikipédia répond AVANT l'échéance des actus : c'est tout l'enjeu.
      await new Promise((z) => setTimeout(z, 1500));
      return r
        .fulfill({ status: 200, contentType: "application/json", body: lot() })
        .catch(() => {});
    });
    // Journal des rendus : on veut savoir non seulement COMBIEN de remontées,
    // mais laquelle les a provoquées.
    await page.addInitScript(() => {
      window.__J = [];
      const t0 = Date.now();
      addEventListener("DOMContentLoaded", () => {
        const r = window.render;
        window.render = function (top) {
          const anc = anchorLink();
          const av = feedEl.scrollTop;
          const out = r.apply(this, arguments);
          window.__J.push(
            `${Date.now() - t0}ms render(top=${!!top}) ancre=${(anc || "—").slice(-12)}` +
              ` i=${anc ? items.findIndex((x) => x.link === anc) : "n/a"}` +
              ` scroll ${Math.round(av)}→${Math.round(feedEl.scrollTop)}`
          );
          return out;
        };
      });
    });
    await page.goto(URL_APP);
    // L'utilisateur glisse d'une carte dès qu'il se retrouve en haut.
    const remontees = [];
    let precedent = 0;
    for (let i = 0; i < 200; i++) {
      const s = await page.evaluate(() => ({
        sc: Math.round(feedEl.scrollTop),
        n: feedEl.children.length,
        sync: document.getElementById("syncbar").classList.contains("on"),
      }));
      if (s.sc === 0 && precedent > 0) remontees.push(`${i * 100} ms : ${precedent} → 0`);
      if (s.sc === 0 && s.n > 2) {
        await page.evaluate(() => {
          feedEl.scrollTop = feedEl.children[1].offsetTop;
          onCardChange();
        });
        precedent = await page.evaluate(() => Math.round(feedEl.scrollTop));
      } else precedent = s.sc;
      if (!s.sync && i > 30) break;
      await page.waitForTimeout(100);
    }
    // 0 ou 1, jamais plus : 0 est même le résultat IDÉAL depuis que la toute
    // première révélation attend d'avoir un contenu déjà stable (voir
    // scheduleRender/rienEncoreAffiche) — rien n'est montré tant que ça peut
    // encore changer, donc il n'y a parfois plus rien à « reprendre » : le
    // premier swipe simulé tombe alors sur un fil déjà définitif. 2 ou plus
    // est la seule vraie régression (deux remontées disjointes, chacune
    // arrachant l'utilisateur à ce qu'il venait de commencer à lire).
    console.log(
      `remontées en tête SUBIES : ${remontees.length}` +
        (remontees.length <= 1
          ? "  → au plus une, comme prévu ✓"
          : "  ← plus d'une (régression)")
    );
    remontees.forEach((r) => console.log("   " + r));
    console.log("--- journal des rendus");
    console.log((await page.evaluate(() => window.__J)).join("\n"));
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 27. VITESSE d'un rafraîchissement d'actus au-delà des 30 min, avec des
  // sources lentes et mortes dans le lot. Le scénario que l'utilisateur vit à
  // chaque réouverture : un cache périmé est peint tout de suite, mais le fil
  // NEUF n'apparaissait qu'une fois la DERNIÈRE source close — donc après le
  // délai d'expiration des sources mortes, replis compris.
  // Ce qu'on mesure, et qui n'est pas la même chose : quand le fil AFFICHÉ
  // devient neuf (échéance NEWS_DEADLINE_MS), et quand le chargement se termine
  // VRAIMENT (budget FEED_BUDGET_MS par source). Mesuré avant correctif :
  // 24,6 s pour les deux.
  async lentnews() {
    const N = 40;
    const feeds = Array.from({ length: N }, (_, i) => ({
      url: `https://src${i}.test/rss`,
      name: "Source " + i,
      on: true,
    }));
    // 25 rapides, 10 moyennes, 3 lentes, 2 MORTES (aucune réponse, jamais).
    const latence = (i) => (i >= 38 ? null : i >= 35 ? 5000 : i >= 25 ? 1200 : 250);
    const rss = (i) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>S${i}</title>${Array.from(
        { length: 12 },
        (_, k) =>
          `<item><title>NEUF s${i} a${k}</title><link>https://src${i}.test/n/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description>` +
          `<pubDate>${new Date(Date.now() - (i * 12 + k) * 60e3).toUTCString()}</pubDate></item>`
      ).join("")}</channel></rss>`;
    const lot = () =>
      JSON.stringify({
        items: Array.from({ length: 20 }, (_, i) => ({
          source: "Wikipédia",
          title: "NEUF Wiki " + i,
          desc: "x".repeat(200),
          link: "https://fr.wikipedia.org/wiki/N" + i,
          img: "https://img.test/w.jpg",
        })),
      });
    // Cache disque vieux de 35 min : au-delà d'AUTO_RELOAD_MS, donc les deux
    // moitiés repartent — mais il y a bien quelque chose à l'écran d'ici là.
    const KEY = "mix|fr|all|all:sciences,histoire|s";
    const vieux = Array.from({ length: 40 }, (_, i) => ({
      kind: "news",
      source: "Source " + i,
      title: "VIEUX s" + i,
      desc: "texte ancien",
      link: `https://src${i}.test/v/${i}`,
      img: "",
      date: new Date(Date.now() - 40 * 60e3).toUTCString(),
    }));
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.cache.v1": JSON.stringify({
          [KEY]: { t: Date.now() - 35 * 60e3, items: vieux },
        }),
      },
    });
    await page.route(/src\d+\.test|rss2json|api\/learn|wikipedia\.org/, async (r) => {
      const u = r.request().url();
      // /api/og?url=https://src0.test/… porte le nom d'une source dans SON
      // paramètre : c'est une sonde de métadonnées, pas un flux. On la rend au
      // gestionnaire général, qui sait y répondre.
      if (/\/api\/og/.test(u)) return r.fallback();
      const m = u.match(/src(\d+)\.test/);
      if (m) {
        const lat = latence(+m[1]);
        if (lat === null) return; // morte : on ne répond JAMAIS
        await new Promise((z) => setTimeout(z, lat));
        return r
          .fulfill({ status: 200, contentType: "application/xml", body: rss(+m[1]) })
          .catch(() => {});
      }
      if (/rss2json/.test(u)) {
        await new Promise((z) => setTimeout(z, 7000));
        return r.fulfill({ status: 502, body: "{}" }).catch(() => {});
      }
      await new Promise((z) => setTimeout(z, 1500)); // deepcategory : lent
      return r
        .fulfill({ status: 200, contentType: "application/json", body: lot() })
        .catch(() => {});
    });
    const t0 = Date.now();
    await page.goto(URL_APP);
    const jalons = {};
    const jalon = (k) => {
      if (!jalons[k]) jalons[k] = Date.now() - t0;
    };
    for (let i = 0; i < 500; i++) {
      const st = await page
        .evaluate(() => {
          const t = [...document.querySelectorAll("#feed .card h2")].map(
            (h) => h.textContent
          );
          return {
            n: t.length,
            neuves: t.filter((x) => /^NEUF s/.test(x)).length,
            wiki: t.some((x) => /^NEUF Wiki/.test(x)),
            teteNeuve: /^NEUF/.test(t[0] || ""),
            sync: document.getElementById("syncbar").classList.contains("on"),
          };
        })
        .catch(() => null);
      if (!st) break;
      if (st.n) jalon("cartes du cache");
      if (st.wiki) jalon("Wikipédia neuf");
      if (st.neuves) jalon("actus neuves À L'ÉCRAN");
      if (st.teteNeuve) jalon("carte du haut neuve");
      if (st.neuves && !st.sync) {
        jalon("chargement TERMINÉ");
        jalons.__n = st.neuves;
        break;
      }
      await page.waitForTimeout(60);
    }
    const total = jalons.__n;
    delete jalons.__n;
    for (const k of [
      "cartes du cache",
      "Wikipédia neuf",
      "actus neuves À L'ÉCRAN",
      "carte du haut neuve",
      "chargement TERMINÉ",
    ])
      console.log(
        "  " + k.padEnd(24) + (jalons[k] ? jalons[k] + " ms" : "JAMAIS (>30 s)")
      );
    // Le budget ne doit RIEN coûter en contenu : les 38 sources vivantes
    // rapportent de quoi remplir MAX_NEWS, comme avant.
    // MAX_NEWS vaut 120. Le GEL de la tête (remix(true)) peut reporter jusqu'à
    // deux cartes qui ne sont plus dans le classement — c'est son rôle, il
    // protège ce qui est sous le doigt — d'où la tolérance.
    console.log("  actus neuves retenues   " + total + " (attendu : 120 à 122)");
    console.log("erreurs :", errors);
    await browser.close();
  },

  // `nature` : le sélecteur Articles | Tout | Vidéos. Cas qui a trahi la 1re
  // version — une chaîne YouTube répond tout de suite, les actus 2,5 s plus tard,
  // et l'utilisateur bascule sur « Articles » juste après l'ouverture. Le fil ne
  // doit jamais rester sur « Aucun article » : il doit se remplir tout seul.
  async nature() {
    const feeds = [
      {
        name: "YT · Chaîne",
        url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC" + YT_CHAN,
        on: true,
      },
      { name: "Actus", url: "https://src1.test/rss", on: true },
    ];
    const { browser, page, errors } = await boot({
      storage: { ...READY, "fluxswipe.feeds.v1": JSON.stringify(feeds) },
    });
    await page.route(/api\/feed/, async (route) => {
      const cible = decodeURIComponent(
        /url=([^&]+)/.exec(route.request().url())?.[1] || ""
      );
      if (/youtube/.test(cible))
        return route.fulfill({
          status: 200,
          contentType: "application/xml",
          body: RSS_YT,
        });
      await new Promise((r) => setTimeout(r, 2500));
      return route.fulfill({ status: 200, contentType: "application/xml", body: RSS_OK });
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(400);
    await page.evaluate(() => setNature("articles"));
    const trace = [];
    for (let i = 0; i < 14; i++) {
      await page.waitForTimeout(500);
      trace.push(
        await page.evaluate(() => ({
          items: items.length,
          news: newsItems.length,
          vide: !document.getElementById("empty").classList.contains("hidden"),
          cartes: document.querySelectorAll(".card").length,
        }))
      );
    }
    console.log(
      "trace (items/news/message/cartes) :",
      trace
        .map((t) => `${t.items}/${t.news}/${t.vide ? "MSG" : "-"}/${t.cartes}`)
        .join(" ")
    );
    const fin = trace[trace.length - 1];
    console.log(
      "à la fin — cartes :",
      fin.cartes,
      "message « aucun article » :",
      fin.vide,
      "(attendu : >0, false)"
    );
    await page.evaluate(() => setNature("videos"));
    await page.waitForTimeout(800);
    console.log(
      "vidéos seules — cartes :",
      await page.evaluate(() => document.querySelectorAll(".card").length),
      "(attendu : >0)"
    );
    // Le cache disque ne doit PAS être celui du filtre : après un passage en
    // « Vidéos », il garde les actus (un cache de vidéos seules rendait
    // « Articles » vide à la réouverture, jusqu'à un ↻ forcé).
    await page.evaluate(() => persistAll());
    const cache = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem(LS_CACHE) || "{}");
      const l = (Object.values(c)[0] || { items: [] }).items;
      return { total: l.length, videos: l.filter((i) => videoIdOf(i)).length };
    });
    console.log(
      "cache disque après « Vidéos » :",
      cache.total,
      "articles dont",
      cache.videos,
      "vidéos (attendu : plus de vidéos que 0 ET des actus)"
    );
    await page.reload();
    await page.waitForTimeout(600);
    await page.evaluate(() => setNature("articles"));
    await page.waitForTimeout(4500);
    console.log(
      "réouverture → Articles — cartes :",
      await page.evaluate(() => document.querySelectorAll(".card").length),
      "message :",
      await page.evaluate(
        () => !document.getElementById("empty").classList.contains("hidden")
      ),
      "(attendu : >0, false)"
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 28. Cartes vidéo : lecture SUR la carte, sans ouvrir le lecteur d'articles.
  // Quatre choses qui ne se lisent pas dans le code :
  //   a) le flux YouTube est de l'Atom avec <media:group> — il faut vérifier que
  //      le lien et la vignette en sortent vraiment, pas le croire ;
  //   b) une carte vidéo doit être écartée des sondes /api/og, comme Wikipédia.
  //      C'est le défaut mesuré là-bas : une invocation serverless PAR CARTE ;
  //   c) il ne doit JAMAIS y avoir deux lecteurs vivants, quoi qu'on fasse ;
  //   d) déplacer une carte qui joue recharge son iframe (autoplay=1 ⇒ la vidéo
  //      repartirait de zéro toute seule) — render() doit donc l'arrêter avant ;
  //   e) une chaîne est interrogée sur sa playlist « Shorts » (UUSH…), jamais
  //      sur channel_id : c'est la SEULE façon de n'avoir que des Shorts, rien
  //      dans l'Atom ne distinguant un Short d'une vidéo classique. L'URL
  //      ENREGISTRÉE, elle, ne doit pas bouger.
  async video() {
    const feeds = [
      {
        // Nom d'hôte, comme après un ajout manuel : le vrai nom doit être
        // appris DANS le flux (ici sur l'auteur des entrées, le <title> étant
        // celui de la playlist auto-générée).
        name: "youtube.com",
        url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC" + YT_CHAN,
        on: true,
      },
    ];
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.mix.v1": "0", // 0 = actus seules : que des cartes vidéo dans le fil
      },
      rss: RSS_YT,
    });
    // Ce que le banc doit compter lui-même : les requêtes réellement parties.
    const calls = { og: 0, player: 0, flux: [] };
    page.on("request", (r) => {
      const u = r.url();
      if (/api\/og/.test(u)) calls.og++;
      if (/youtube-nocookie\.com|youtube\.com\/embed/.test(u)) calls.player++;
      // Le flux passe par le proxy : la vraie cible est dans son paramètre.
      const m = /api\/feed\?url=([^&]+)/.exec(u);
      if (m) calls.flux.push(decodeURIComponent(m[1]));
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);

    const carte = await page.evaluate(() => {
      const c = document.querySelector(".card");
      const it = c && cardReg.get(+c.dataset.id);
      return {
        cartes: document.querySelectorAll(".card[data-vid]").length,
        total: document.querySelectorAll(".card").length,
        vid: c && c.dataset.vid,
        lien: it && it.link,
        img: it && it.img,
        // Les trois marqueurs de sonde doivent être absents.
        pw: !!(c && c.hasAttribute("data-pw")),
        sponsor: !!(c && c.hasAttribute("data-sponsor")),
        noimg: !!document.querySelector(".card[data-vid] [data-noimg-link]"),
        // Le titre lance la vidéo au lieu d'ouvrir un lien.
        titreJoue: !!(c && c.querySelector(".card__title [data-play]")),
        pastille: c && c.querySelector(".card__open span")?.textContent,
        // Le nom de la source : « youtube.com » (le nom d'hôte, seul nom que
        // l'URL permet) doit avoir cédé la place au nom annoncé par le flux —
        // sur la carte, dans le panneau Sources ET dans la puce de filtre.
        surCarte: c && c.querySelector(".card__source .txt")?.textContent,
        enregistre: feeds[0] && feeds[0].name,
        pucesFiltre: filterChips("src").map((x) => x.label),
      };
    });
    console.log("cartes vidéo :", carte.cartes, "/", carte.total, "cartes");
    console.log("identifiant  :", carte.vid, "  lien :", carte.lien);
    console.log("vignette     :", carte.img);
    console.log(
      "marqueurs de sonde (tous doivent être false) :",
      "pw=" + carte.pw,
      "sponsor=" + carte.sponsor,
      "noimg=" + carte.noimg
    );
    console.log(
      "titre jouable:",
      carte.titreJoue,
      "  pastille :",
      JSON.stringify(carte.pastille)
    );
    console.log(
      "nom de la source — carte :",
      JSON.stringify(carte.surCarte),
      " enregistré :",
      JSON.stringify(carte.enregistre),
      " puces :",
      JSON.stringify(carte.pucesFiltre)
    );
    console.log(
      "flux interrogés (attendu : playlist_id=UUSH…, jamais channel_id) :",
      JSON.stringify(calls.flux)
    );
    console.log(
      "URL ENREGISTRÉE inchangée (attendu : channel_id=UC…) :",
      await page.evaluate(() => feeds[0] && feeds[0].url)
    );
    console.log("/api/og partis (attendu : 0) :", calls.og);
    console.log("lecteurs chargés AVANT tout appui (attendu : 0) :", calls.player);

    /* « Vu » se marque de la MÊME façon pour une vidéo que pour un article :
       par le SWIPE qui quitte la carte (markOneSeen), jamais par le lancement
       seul. On swipe la 1re carte SANS l'avoir lancée : elle doit être
       mémorisée vue quand même, comme n'importe quel article.
       (Le pendant côté actus, lui, est vérifié par `redites`.) */
    await page.evaluate(() =>
      feedEl.scrollTo({ top: feedEl.clientHeight, behavior: "instant" })
    );
    await page.waitForTimeout(500);
    console.log(
      "1re carte vidéo swipée SANS l'avoir lancée — mémorisées vues (attendu : 1) :",
      await page.evaluate(() => seenNews.size)
    );

    // Lancer la carte COURANTE (▶) SANS la swiper ne doit rien marquer de plus :
    // le lancement seul n'est plus une façon d'être « vue ».
    // Sur petit écran, le bloc de texte peut recouvrir le centre du ▶.
    const carteVideo = page.locator(".card[data-vid]:nth-child(2)");
    await carteVideo
      .locator(".card__body")
      .evaluate((el) => (el.style.minHeight = "65%"));
    const icone = await carteVideo.locator(".card__play svg").boundingBox();
    await page.mouse.click(icone.x + icone.width / 2, icone.y + icone.height / 2);
    await carteVideo
      .locator(".card__video")
      .waitFor({ state: "attached", timeout: 3000 });
    await page.waitForTimeout(600);
    console.log(
      "après ▶ SANS swiper — mémorisées vues (attendu : toujours 1) :",
      await page.evaluate(() => seenNews.size)
    );
    console.log(
      "après ▶ — iframes :",
      await page.evaluate(() => document.querySelectorAll(".card__video").length),
      " lecteurs chargés :",
      calls.player
    );
    console.log(
      "après ▶ — barre du haut masquée (attendu : true) :",
      await page.evaluate(
        () => document.querySelector(".top")?.classList.contains("top--away") ?? "n/a"
      )
    );

    // On glisse d'une carte : la lecture doit s'arrêter, ET la carte qui jouait
    // doit à son tour être marquée vue — même règle, vidéo jouée ou non.
    await page.evaluate(() =>
      feedEl.scrollTo({ top: feedEl.clientHeight * 2, behavior: "instant" })
    );
    await page.waitForTimeout(400);
    console.log(
      "après swipe — iframes (attendu : 0) :",
      await page.evaluate(() => document.querySelectorAll(".card__video").length)
    );
    console.log(
      "après swipe DEPUIS la carte qui jouait — mémorisées vues (attendu : 2) :",
      await page.evaluate(() => seenNews.size)
    );

    await page.click(".card[data-vid]:nth-child(3) .card__titleplay");
    await page.waitForTimeout(400);
    // Un lot arrive en arrière-plan et s'INSÈRE devant la carte qui joue. Insérer
    // un frère ne touche pas au nœud de la carte : la lecture doit continuer —
    // c'est le cas courant, et l'interrompre serait un défaut à part entière.
    const insere = await page.evaluate(() => {
      const avant = document.querySelectorAll(".card__video").length;
      items.unshift({ ...items[0], link: "https://ex.test/intrus" });
      render();
      return { avant, apres: document.querySelectorAll(".card__video").length };
    });
    console.log(
      "lot inséré DEVANT la carte — iframes avant/après :",
      insere.avant,
      "→",
      insere.apres,
      "(attendu : 1 → 1, la lecture continue)"
    );
    // Le fil se RÉORDONNE et la carte qui joue change de place. Là, `render()`
    // la passe à insertBefore, ce qui détruit le contexte de navigation de son
    // iframe et la recharge — avec autoplay=1, la vidéo repartirait de zéro.
    // L'ancrage garde l'utilisateur sur la MÊME carte, donc seul le déplacement
    // peut expliquer l'arrêt (ce n'est pas le changement de carte courante).
    const dep = await page.evaluate(() => {
      const avant = document.querySelectorAll(".card__video").length;
      const lien = cardReg.get(+playingCard.dataset.id).link;
      const i = items.findIndex((it) => it.link === lien);
      items.splice(i, 1); // on la remonte de deux crans : sa carte DOIT bouger
      items.splice(Math.max(0, i - 2), 0, cardReg.get(+playingCard.dataset.id));
      render();
      return { avant, apres: document.querySelectorAll(".card__video").length };
    });
    console.log(
      "carte DÉPLACÉE par un render — iframes avant/après :",
      dep.avant,
      "→",
      dep.apres,
      "(attendu : 1 → 0, pas de redémarrage fantôme)"
    );
    // Passage en ARRIÈRE-PLAN (répondre à un message) puis retour : la vidéo est
    // bien coupée en partant (aucun son hors de l'app), mais elle reprend au
    // retour, sur la même carte, à la position relevée (`start=`).
    await page.evaluate(() => {
      const c = [...feedEl.children].find((x) => x.dataset.vid);
      feedEl.scrollTo({
        top: feedEl.clientHeight * [...feedEl.children].indexOf(c),
        behavior: "instant",
      });
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => startVideo(currentCardEl()));
    await page.waitForTimeout(300);
    const reprise = await page.evaluate(async () => {
      playingCard.querySelector(".card__video")._t = 42.7; // relevé d'infoDelivery
      const vis = (v) => {
        Object.defineProperty(document, "visibilityState", {
          value: v,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      };
      vis("hidden");
      const parti = document.querySelectorAll(".card__video").length;
      await new Promise((r) => setTimeout(r, 300));
      vis("visible");
      const f = document.querySelector(".card__video");
      return {
        parti,
        src: f ? f.src : "",
        meme: !!f && f.closest(".card") === currentCardEl(),
      };
    });
    console.log(
      "arrière-plan — iframes en partant (attendu : 0) :",
      reprise.parti,
      "| au retour, même carte (attendu : true) :",
      reprise.meme,
      "| reprise à 42 s (attendu : true) :",
      /[?&]start=42(&|$)/.test(reprise.src)
    );
    await page.waitForTimeout(400);
    console.log(
      "lecteurs chargés au total :",
      calls.player,
      "(attendu : 4, un par appui + la reprise)"
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  // 29. Chaîne YouTube SANS aucun Short : servir les Shorts seuls rend son flux
  // légitimement vide, et un flux vide ressemble à une panne. Trois choses à
  // vérifier, aucune visible en lecture de code :
  //   a) elle n'est pas annoncée « injoignable » — ce serait désigner à la
  //      suppression une source qui répond parfaitement ;
  //   b) elle ne déclenche PAS le repli rss2json (une requête tierce par
  //      chargement et par chaîne, qui ne trouverait rien de plus) ;
  //   c) une source vraiment morte, elle, continue d'être signalée.
  // Les `CONSOLE: net::ERR_CONNECTION_REFUSED` sont le sujet du (c), pas une
  // régression — la source morte l'est pour de bon, comme dans `offline`.
  async shortsvide() {
    const feeds = [
      {
        name: "YT · Sans Shorts",
        url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC" + YT_CHAN,
        on: true,
      },
      { name: "Actus", url: "https://src1.test/rss", on: true },
      { name: "Morte", url: "https://src9.test/rss", on: true },
    ];
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.mix.v1": "0", // actus seules : le fil ne tient qu'à elles
      },
    });
    const calls = { rss2json: 0, flux: [] };
    page.on("request", (r) => {
      const u = r.url();
      if (/rss2json/.test(u)) calls.rss2json++;
      const m = /api\/feed\?url=([^&]+)/.exec(u);
      if (m) calls.flux.push(decodeURIComponent(m[1]));
    });
    /* Sur le web, un flux part par le proxy : sa vraie cible est un paramètre
       ENCODÉ de l'URL demandée (`/api/feed?url=…`). Filtrer sur l'URL brute
       laisserait donc passer tout ce qui contient un `/` encodé — d'où le
       fourre-tout, qui décode la cible et rend la main (`fallback`) pour tout
       ce qui ne le concerne pas. */
    await page.route("**/*", async (r) => {
      const brute = r.request().url();
      const m = /api\/feed\?url=([^&]+)/.exec(brute);
      const u = m ? decodeURIComponent(m[1]) : brute;
      // Playlist « Shorts » d'une chaîne qui n'en publie aucun : YouTube répond
      // 200 avec un Atom parfaitement valide, simplement sans <entry>. L'en-tête
      // est repris de la vraie réponse — un corps riquiqui serait tenu pour vide
      // par le proxy (voir fetchViaProxy et son plancher de 200 caractères), et
      // le scénario mesurerait un échec de transport au lieu d'un flux vide.
      if (/UUSH/.test(u))
        return r
          .fulfill({
            status: 200,
            contentType: "application/xml",
            body: `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${YT_CHAN}"/>
 <id>yt:playlist:UUSH${YT_CHAN}</id>
 <yt:playlistId>UUSH${YT_CHAN}</yt:playlistId>
 <title>Shorts</title>
 <link rel="alternate" href="https://www.youtube.com/playlist?list=UUSH${YT_CHAN}"/>
 <author><name>Sans Shorts</name><uri>https://www.youtube.com/channel/UC${YT_CHAN}</uri></author>
 <published>${new Date(Date.now() - 300 * 24 * 3600e3).toISOString()}</published>
</feed>`,
          })
          .catch(() => {});
      if (/src9\.test/.test(u)) return r.abort("connectionrefused").catch(() => {});
      if (/rss2json/.test(u))
        return r.fulfill({ status: 502, body: "{}" }).catch(() => {});
      return r.fallback();
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(3500);

    console.log("flux interrogés :", JSON.stringify(calls.flux));
    console.log(
      "cartes :",
      await page.evaluate(() => document.querySelectorAll(".card").length),
      "— d'où (attendu : les actus seules) :",
      JSON.stringify(
        await page.evaluate(() => [
          ...new Set(items.map((it) => it.kind + ":" + it.source)),
        ])
      )
    );
    console.log(
      "appels rss2json (attendu : 1, la source morte — jamais la chaîne) :",
      calls.rss2json
    );
    console.log(
      "sources marquées injoignables (attendu : la morte seule) :",
      await page.evaluate(() => [...unreachable])
    );
    console.log(
      "toast :",
      await page.$eval("#toast", (e) => e.classList.contains("show") && e.textContent)
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 29. Le mélange des GENRES d'actus (chaînes YouTube vs presse classique)
     quand l'utilisateur glisse dès la première carte, SANS attendre la fin du
     chargement — le cas d'un rafraîchissement AUTOMATIQUE (30 min, filet,
     retour au premier plan), où rien à l'écran ne dit qu'un chargement est en
     cours. `remix()` fige tout ce qui a déjà défilé sous les yeux (pas
     seulement la carte suivante) : si le tout premier tour de rôle n'est
     construit qu'à partir des quelques sources les plus rapides (ici les
     "rapides", en pratique souvent des chaînes YouTube), ce déséquilibre reste
     figé pour toute la portion du fil déjà consommée — même une fois les
     sources lentes arrivées. Voir NEWS_DIVERSITY_MIN dans CONFIG.
     Un rafraîchissement FORCÉ, où l'utilisateur attend la barre de
     chargement avant de swiper, ne rencontre jamais ce problème : bien plus
     de sources ont répondu avant le premier geste. */
  async melangeprecoce() {
    const FAST = 4,
      SLOW = 10;
    const feeds = [
      ...Array.from({ length: FAST }, (_, i) => ({
        url: `https://fast${i}.test/rss`,
        name: "YT · Rapide" + i,
        on: true,
      })),
      ...Array.from({ length: SLOW }, (_, i) => ({
        url: `https://slow${i}.test/rss`,
        name: "Presse " + i,
        on: true,
      })),
    ];
    const rss = (nom) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>${nom}</title>${Array.from(
        { length: 12 },
        (_, k) =>
          `<item><title>${nom} article ${k}</title><link>https://x.test/${encodeURIComponent(nom)}/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description><pubDate>` +
          `${new Date(Date.now() - k * 5 * 60e3).toUTCString()}</pubDate></item>`
      ).join("")}</channel></rss>`;
    const KEY = "mix|fr|all|all:sciences,histoire|s";
    const vieux = feeds.map((f, i) => ({
      kind: "news",
      source: f.name,
      title: "VIEUX " + f.name,
      desc: "ancien",
      link: `https://x.test/vieux/${i}`,
      img: "",
      date: new Date(Date.now() - 40 * 60e3).toUTCString(),
    }));
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.cache.v1": JSON.stringify({
          [KEY]: { t: Date.now() - 35 * 60e3, items: vieux },
        }),
      },
    });
    await page.route(/fast\d+\.test|slow\d+\.test/, async (r) => {
      const u = r.request().url();
      const mf = u.match(/fast(\d+)\.test/);
      const ms = u.match(/slow(\d+)\.test/);
      const nom = mf ? "YT · Rapide" + mf[1] : "Presse " + ms[1];
      const lat = mf ? 100 : 3000; // rapide (type chaîne YouTube) vs lent (presse)
      await new Promise((z) => setTimeout(z, lat));
      return r
        .fulfill({ status: 200, contentType: "application/xml", body: rss(nom) })
        .catch(() => {});
    });
    await page.goto(URL_APP);
    // Le doigt glisse dès la première carte affichée, sans jamais attendre la
    // fin du chargement (ni même l'échéance) — voir teteouverture pour le même
    // principe de simulation.
    // La toute première révélation n'arrive plus au fil de l'eau depuis
    // rienEncoreAffiche() (voir scheduleRender) : elle attend l'échéance ou la
    // diversité, donc un SEUL lot déjà conséquent apparaît d'un coup au lieu
    // de plusieurs petits — d'où la garde `st.n<=dernierIndex+2` en plus de
    // `!sync`, sinon la boucle sortait dès que le chargement se terminait,
    // avant même d'avoir fini de glisser dans ce premier (et souvent unique)
    // lot.
    let dernierIndex = 0;
    for (let i = 0; i < 300; i++) {
      const st = await page.evaluate(() => ({
        n: feedEl.children.length,
        sync: document.getElementById("syncbar").classList.contains("on"),
      }));
      if (st.n > dernierIndex + 2) {
        dernierIndex++;
        await page.evaluate((idx) => {
          feedEl.scrollTop = feedEl.children[idx].offsetTop;
          onCardChange();
        }, dernierIndex);
      }
      if (!st.sync && i > 30 && st.n <= dernierIndex + 2) break;
      await page.waitForTimeout(100);
    }
    const r = await page.evaluate(
      ({ dernierIndex }) => {
        const fenetre = items
          .slice(0, dernierIndex + 3)
          .filter((it) => it.kind !== "learn");
        const distinctes = new Set(fenetre.map((it) => it.source));
        const lentesVues = [...distinctes].filter((s) => /^Presse /.test(s)).length;
        const rapidesVues = [...distinctes].filter((s) => /^YT · /.test(s)).length;
        return {
          total: fenetre.length,
          distinctes: distinctes.size,
          lentesVues,
          rapidesVues,
        };
      },
      { dernierIndex }
    );
    console.log(
      `swipe simulé jusqu'à l'index ${dernierIndex} — ${r.total} cartes actus dans cette fenêtre`
    );
    console.log(
      `sources distinctes déjà figées : ${r.distinctes} (rapides vues : ${r.rapidesVues}/${FAST}, lentes vues : ${r.lentesVues}/${SLOW}, attendu : ${SLOW})`
    );
    // Sans la garde de diversité, seules 3 des 10 sources lentes sur 10 (mesuré)
    // avaient eu le temps de répondre avant que le swipe simulé ne les fige
    // hors du fil visible — le seuil ci-dessous doit rester bien au-dessus.
    console.log(
      r.lentesVues >= SLOW - 1
        ? "  → sources lentes quasi toutes représentées, mélange non biaisé ✓"
        : "  ← trop peu de sources lentes, fenêtre biaisée vers les rapides (régression)"
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 30. Séries de cartes VIDÉO d'affilée quand on swipe dès la première carte
     affichée (rafraîchissement AUTOMATIQUE), avec des chaînes YouTube qui
     répondent plus vite que les sites de presse — cas réel signalé.
     mixLists (voir remix, index.html) entrelace déjà vidéo et article au
     prorata de ce que chacun a à offrir (weightedRoundRobin, src/lib.js) —
     mais UNIQUEMENT dans la portion pas encore figée. Si le tout premier tour
     de rôle est peint avant qu'un seul article ne soit arrivé (typiquement :
     seules des chaînes vidéo rapides ont répondu), la portion consommée
     pendant que l'utilisateur glisse déjà reste alors purement vidéo, sans
     plus jamais repasser par mixLists une fois figée. Le pendant, pour la
     NATURE des cartes, de `melangeprecoce` (pour la diversité des SOURCES) :
     même mécanisme, même correctif (armerEcheance exige maintenant aussi la
     présence des DEUX natures avant de figer, voir `melangeAttendu`). */
  async seriesvideo() {
    const VID = 20,
      PRESSE = 5;
    // Vraies URL de flux YouTube (channel_id=UC…) : `melangeAttendu`
    // (index.html) juge de la NATURE d'une source via isYoutubeFeedUrl, qui
    // n'y voit rien sur un domaine de complaisance. urlDuFlux() réécrit
    // ensuite la requête RÉELLE vers la playlist Shorts (UUSH…) — voir
    // youtubeShortsFeedUrl (src/lib.js) — d'où la table suffixe→i ci-dessous
    // pour reconnaître la chaîne d'origine dans l'URL effectivement appelée.
    const chanSuffix = (i) => ("chan" + i).padEnd(22, "0");
    const suffixToI = new Map(Array.from({ length: VID }, (_, i) => [chanSuffix(i), i]));
    const feeds = [
      ...Array.from({ length: VID }, (_, i) => ({
        url: `https://www.youtube.com/feeds/videos.xml?channel_id=UC${chanSuffix(i)}`,
        name: "YT · Chaîne" + i,
        on: true,
      })),
      ...Array.from({ length: PRESSE }, (_, i) => ({
        url: `https://presse${i}.test/rss`,
        name: "Presse " + i,
        on: true,
      })),
    ];
    const rssVideo = (i) =>
      `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<title>Shorts</title>
${Array.from({ length: 12 }, (_, k) => {
  const id = ("vid" + i + "_" + k).padEnd(11, "0").slice(0, 11);
  return (
    `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId>` +
    `<title>Vidéo c${i} n${k}</title>` +
    `<link rel="alternate" href="https://www.youtube.com/watch?v=${id}"/>` +
    `<author><name>Chaîne${i}</name><uri>https://www.youtube.com/channel/UC${chanSuffix(i)}</uri></author>` +
    `<published>${new Date(Date.now() - (i * 12 + k) * 5 * 60e3).toISOString()}</published>` +
    `<media:group><media:title>Vidéo c${i} n${k}</media:title>` +
    `<media:thumbnail url="https://i.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>` +
    `<media:description>${"texte ".repeat(20)}</media:description></media:group></entry>`
  );
}).join("\n")}
</feed>`;
    const rssPresse = (i) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>Presse${i}</title>${Array.from(
        { length: 12 },
        (_, k) =>
          `<item><title>Presse p${i} n${k}</title><link>https://presse${i}.test/n/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description><pubDate>` +
          `${new Date(Date.now() - (i * 12 + k) * 5 * 60e3).toUTCString()}</pubDate></item>`
      ).join("")}</channel></rss>`;
    const KEY = "mix|fr|all|all:sciences,histoire|s";
    const vieux = feeds.map((f, i) => ({
      kind: "news",
      source: f.name,
      title: "VIEUX " + f.name,
      desc: "ancien",
      link: `https://x.test/vieux/${i}`,
      img: "",
      date: new Date(Date.now() - 40 * 60e3).toUTCString(),
    }));
    const { browser, page, errors } = await boot({
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.cache.v1": JSON.stringify({
          [KEY]: { t: Date.now() - 35 * 60e3, items: vieux },
        }),
      },
    });
    await page.route(/\/api\/feed\?url=|presse\d+\.test/, async (r) => {
      const raw = r.request().url();
      // `/api/og?url=…presse0.test…` matche AUSSI ce motif (la cible encodée
      // porte le même sous-texte) : sans cette sortie, les sondes de carte
      // (checkPaywall/checkMissingImage, IntersectionObserver) recevaient du
      // XML de flux là où elles attendent le JSON de boot() — laisser
      // retomber sur son mock générique, correct.
      if (/\/api\/og/.test(raw)) return r.fallback();
      // Le web passe par le backend même origine (`/api/feed?url=`, voir
      // PROXIES dans index.html), qui encode la cible en `encodeURIComponent`
      // — les `/` d'une vraie URL YouTube y deviennent `%2F` : il faut décoder
      // avant de reconnaître channel_id/playlist_id.
      const m = raw.match(/[?&]url=([^&]+)/);
      const u = m ? decodeURIComponent(m[1]) : raw;
      const mp = u.match(/presse(\d+)\.test/);
      if (mp) {
        await new Promise((z) => setTimeout(z, 3000)); // site de presse lent
        return r
          .fulfill({
            status: 200,
            contentType: "application/xml",
            body: rssPresse(+mp[1]),
          })
          .catch(() => {});
      }
      const mv = u.match(/playlist_id=UUSH([A-Za-z0-9_-]{22})/);
      const i = mv ? suffixToI.get(mv[1]) : undefined;
      if (i === undefined) return r.fallback();
      await new Promise((z) => setTimeout(z, 100)); // chaîne YouTube rapide
      return r
        .fulfill({ status: 200, contentType: "application/xml", body: rssVideo(i) })
        .catch(() => {});
    });
    await page.addInitScript(() => {
      window.__J = [];
      const t0 = Date.now();
      addEventListener("DOMContentLoaded", () => {
        const r = window.render;
        window.render = function (top) {
          const out = r.apply(this, arguments);
          const kind = (it) => (it.kind === "learn" ? "w" : videoIdOf(it) ? "v" : "a");
          window.__J.push(
            `${Date.now() - t0}ms render(top=${!!top}) news=${newsItems.length} first10=` +
              newsItems.slice(0, 10).map(kind).join("")
          );
          return out;
        };
      });
    });
    await page.goto(URL_APP);
    // Le doigt glisse dès la première carte affichée, sans jamais attendre la
    // fin du chargement — voir melangeprecoce pour le même principe, et pour
    // la garde `st.n<=dernierIndex+2` (la révélation arrive maintenant en un
    // seul gros lot, voir rienEncoreAffiche/scheduleRender).
    let dernierIndex = 0;
    for (let i = 0; i < 300; i++) {
      const st = await page.evaluate(() => ({
        n: feedEl.children.length,
        sync: document.getElementById("syncbar").classList.contains("on"),
      }));
      if (st.n > dernierIndex + 2) {
        dernierIndex++;
        await page.evaluate((idx) => {
          feedEl.scrollTop = feedEl.children[idx].offsetTop;
          onCardChange();
        }, dernierIndex);
      }
      if (!st.sync && i > 30 && st.n <= dernierIndex + 2) break;
      await page.waitForTimeout(100);
    }
    const r = await page.evaluate(
      ({ dernierIndex }) => {
        // La fenêtre déjà FIGÉE (voir remix, `fige`) : ce que l'utilisateur a
        // déjà sous les yeux ou vient de dépasser, donc ce que mixLists ne
        // recompose plus.
        const fenetre = items.slice(0, dernierIndex + 3);
        const kind = (it) =>
          it.kind === "learn" ? "wiki" : videoIdOf(it) ? "video" : "article";
        let run = 0,
          max = 0,
          prev;
        for (const it of fenetre) {
          const k = kind(it);
          run = k === prev ? run + 1 : 1;
          prev = k;
          if (k === "video" && run > max) max = run;
        }
        return {
          total: fenetre.length,
          videos: fenetre.filter((it) => kind(it) === "video").length,
          max,
        };
      },
      { dernierIndex }
    );
    console.log(
      `swipe simulé jusqu'à l'index ${dernierIndex} — ${r.total} cartes déjà figées (${r.videos} vidéos), plus longue série vidéo : ${r.max}`
    );
    console.log(
      r.max <= 3
        ? "  → jamais de longue série vidéo d'affilée dans la portion déjà figée ✓"
        : "  ← série vidéo trop longue dans la portion déjà figée (régression)"
    );
    console.log("--- journal des rendus");
    console.log((await page.evaluate(() => window.__J)).join("\n"));
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 35. LA CARTE SUR LAQUELLE ON QUITTE L'APP est-elle mémorisée ?
     Une carte n'est marquée « vue » qu'au SWIPE (voir pendingSeenItem /
     onCardChange dans index.html) : c'est la bonne règle pour un fil qu'on
     parcourt, mais on ne quitte pas toujours une carte en swipant — on quitte
     aussi l'app dessus, et cette carte-là n'était alors jamais marquée. Chaque
     session laissait donc UN article « jamais vu » derrière elle, précisément
     celui sur lequel on s'était arrêté ; au lancement suivant, le tri « non lu
     d'abord » (rebuild) le remettait en tête de la file de sa source, donc en
     haut du fil. Symptôme remonté : « je revois certains articles ».
     Mesuré avant correctif : 4 mémorisés sur 5 réellement lus, le manquant
     toujours le dernier. Le scénario vérifie les DEUX moitiés de la règle —
     une carte gardée assez longtemps sous les yeux compte comme lue, une
     carte à peine effleurée (app refermée aussitôt) ne compte toujours pas,
     sans quoi on reviendrait au défaut que la règle du swipe corrigeait. */
  async quitte() {
    const N = 4;
    const rss = (i) =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>S${i}</title>${Array.from(
        { length: 20 },
        (_, k) =>
          `<item><title>S${i} art ${k}</title><link>https://s${i}.test/n/${k}</link>` +
          `<description>${"texte ".repeat(20)}</description><pubDate>` +
          `${new Date(Date.now() - (k * 45 + i) * 60e3).toUTCString()}</pubDate></item>`
      ).join("")}</channel></rss>`;
    const feeds = Array.from({ length: N }, (_, i) => ({
      url: `https://s${i}.test/rss`,
      name: "S" + i,
      on: true,
    }));
    const { browser, page, errors } = await boot({
      // dose « Actus seules » : on ne mesure ici que la mémoire des actus.
      storage: {
        ...READY,
        "fluxswipe.feeds.v1": JSON.stringify(feeds),
        "fluxswipe.mix.v1": "0",
      },
    });
    await page.route(/s\d\.test/, (r) => {
      const u = r.request().url();
      if (/\/api\/og/.test(u)) return r.fallback();
      const m = u.match(/s(\d)\.test/);
      return r
        .fulfill({ status: 200, contentType: "application/xml", body: rss(+m[1]) })
        .catch(() => {});
    });
    await page.goto(URL_APP);
    await page.waitForTimeout(5000);

    /* Cinq cartes lues, l'app quittée EN RESTANT sur la cinquième — le geste
       ordinaire de fin de session. `visibilitychange` puis `pagehide` : les
       deux signaux que l'app écoute (voir persistAll). */
    const quitter = (dwell) =>
      page.evaluate(async (dwell) => {
        /* Remise à zéro AVANT de vider la mémoire, pas après : revenir de la
           carte 4 (où le tour précédent s'est arrêté) à la carte 0 est un
           changement de carte comme un autre, donc marque la 4 au passage —
           et le second tour partait alors avec le résultat du premier. */
        feedEl.scrollTop = feedEl.children[0].offsetTop;
        onCardChange(true);
        seenNews.clear();
        for (let i = 1; i < 5 && i < feedEl.children.length; i++) {
          feedEl.scrollTop = feedEl.children[i].offsetTop;
          onCardChange(true);
        }
        // Temps passé sur la dernière carte avant de quitter.
        pendingSeenAt = Date.now() - dwell;
        Object.defineProperty(document, "visibilityState", {
          value: "hidden",
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
        dispatchEvent(new Event("pagehide"));
        Object.defineProperty(document, "visibilityState", {
          value: "visible",
          configurable: true,
        });
        const lues = items.slice(0, 5).map((it) => ({ t: it.title, vu: itemSeen(it) }));
        return {
          lues,
          derniere: lues[4],
          // relu depuis le DISQUE : le marquage doit avoir été persisté, pas
          // seulement posé en mémoire (addSeenNews diffère l'écriture de 800 ms).
          disque: JSON.parse(localStorage.getItem("fluxswipe.seennews.v1") || "[]")
            .length,
        };
      }, dwell);

    const reste = await quitter(30000); // 30 s sur la dernière carte
    console.log(
      `restée 30 s sous les yeux → « ${reste.derniere.t} » ` +
        (reste.derniere.vu
          ? "mémorisée ✓"
          : "PAS mémorisée ← elle reviendra en tête (régression)")
    );
    console.log(
      `  ${reste.lues.filter((x) => x.vu).length}/5 cartes lues mémorisées, ` +
        `${reste.disque} entrées écrites sur le disque`
    );

    const file = await quitter(200); // app refermée aussitôt, sans rien lire
    console.log(
      `à peine effleurée (200 ms) → « ${file.derniere.t} » ` +
        (file.derniere.vu
          ? "MÉMORISÉE ← trop tôt, la règle du swipe est perdue (régression)"
          : "pas mémorisée ✓")
    );
    console.log(
      `  ${file.lues.filter((x) => x.vu).length}/5 cartes lues mémorisées (4 attendues)`
    );
    console.log("erreurs :", errors);
    await browser.close();
  },

  /* 36. Sur un renouvellement (chargement à froid, ou ↻), Wikipédia répond
     presque toujours le premier — UNE requête, contre plusieurs flux RSS pour
     les actus. Sans coordination, la toute première carte visible est donc un
     article Wikipédia... qui se fait reprendre par un article d'actu dès que
     les actus répondent à leur tour, souvent moins d'une seconde plus tard :
     remonté par un utilisateur, « je vois un article, et même pas 1 s après,
     un autre arrive ». `loadLearnPart` retient sa première révélation tant
     que les actus (qui réservent la tête, voir teteReservee) n'ont pas
     PRIS DE DÉCISION sur cette tête (`teteDecidee`, voir sa définition) —
     `HEAD_COORD_MS` n'est qu'un filet de sécurité généreux, pas le signal
     normal. Trois cas : actus LENTES (1,7 s — un réseau mobile ordinaire
     pour plusieurs flux RSS, PAS un cas dégénéré : c'est ce délai
     précisément qui a fait passer un premier correctif, à minuteur fixe, de
     900 ms puis 3000 ms, chacun trop court pour un cas que le suivant ne
     couvrait pas non plus — inaperçu par ce scénario tant qu'il ne testait
     qu'un délai plus favorable), actus MORTES (échec de connexion IMMÉDIAT
     et systématique sur toutes les tentatives — un cas dégénéré où même
     `armerEcheance` n'arrive jamais à son terme, voir HEAD_COORD_MS : chaque
     tentative échoue plus vite que sa propre échéance de 2,5 s et la relance
     suivante annule le minuteur avant qu'il n'ait pu se prononcer — Wikipédia
     s'affiche quand même, après le filet de sécurité), et dose SANS actus
     actives (aucune attente, rien à coordonner). */
  async coursetete() {
    const WIKI_OK = JSON.stringify({
      query: {
        pages: Array.from({ length: 20 }, (_, i) => ({
          title: "Wiki " + i,
          extract: "x".repeat(200) + " article " + i,
          canonicalurl: "https://fr.wikipedia.org/wiki/W" + i,
          thumbnail: { source: "https://img.test/w" + i + ".jpg" },
        })),
      },
    });
    const rss = () =>
      '<?xml version="1.0"?><rss><channel>' +
      Array.from(
        { length: 10 },
        (_, i) =>
          `<item><title>Actu ${i}</title><link>https://ex.test/a${i}</link>` +
          `<description>Un resume de longueur ordinaire pour eviter le rejet</description>` +
          `<pubDate>${new Date(Date.now() - i * 60000).toUTCString()}</pubDate></item>`
      ).join("") +
      "</channel></rss>";

    async function essai(label, newsMode) {
      const browser = await chromium.launch({
        executablePath: "/opt/pw-browsers/chromium",
      });
      const page = await (
        await browser.newContext({ viewport: { width: 412, height: 900 } })
      ).newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
      await page.addInitScript(
        (kv) => {
          for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
        },
        Object.assign(
          { "fluxswipe.changelog.seen.v1": "999999" },
          READY,
          newsMode === "sansactus" ? { "fluxswipe.feeds.v1": "[]" } : {}
        )
      );
      await page.route("**/*", async (r) => {
        const u = r.request().url();
        if (/wikipedia|api\/learn/.test(u))
          return r.fulfill({
            status: 200,
            contentType: "application/json",
            body: WIKI_OK,
          });
        if (/allorigins|corsproxy|codetabs|thingproxy|api\/feed/.test(u)) {
          if (newsMode === "mortes") return r.abort("connectionrefused").catch(() => {});
          // 1,7 s : voir le commentaire du scénario — délibérément AU-DESSUS
          // de l'ancien HEAD_COORD_MS (900 ms) qui a laissé passer ce cas.
          if (newsMode === "lentes") await new Promise((res) => setTimeout(res, 1700));
          return r.fulfill({ status: 200, contentType: "application/xml", body: rss() });
        }
        if (u.startsWith("http://localhost:8124")) return r.continue();
        return r.fulfill({ status: 200, body: "" });
      });

      const t0 = Date.now();
      await page.goto(URL_APP);
      await page.evaluate(() => {
        window.__log = [];
        const orig = window.render;
        window.render = function (...a) {
          const r = orig.apply(this, a);
          const first = items[0];
          window.__log.push({
            dt: Date.now(),
            first: first ? { kind: first.kind, title: first.title } : null,
          });
          return r;
        };
      });
      await page.waitForTimeout(
        newsMode === "mortes" ? 7200 : newsMode === "lentes" ? 2500 : 1500
      );
      const log = await page.evaluate(() => window.__log);
      const kinds = log.map((e) => e.first && e.first.kind);
      const repris =
        kinds.includes("learn") &&
        kinds.slice(kinds.indexOf("learn") + 1).includes("news");
      console.log(
        `${label} — têtes successives : ${kinds.join(" → ")} (${log.map((e) => `+${e.dt - t0}ms`).join(", ")})` +
          `  ${repris ? "← REPRISE visible (régression)" : "✓ pas de reprise"}`
      );
      console.log(`  erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }

    await essai("actus lentes (1,7 s)", "lentes");
    await essai("actus mortes", "mortes");
    await essai("sans actus actives", "sansactus");
  },

  /* Mots masqués : un mot ajouté sort du fil À L'INSTANT et sans réseau (les
     articles restent dans les réserves, seul l'entrelacement change), un mot
     retiré les ramène, et le réglage survit à un relancement. Le titre visé
     est « Actu 3 » : mot entier, il ne doit PAS emporter « Actu 30 » ni
     « Actu 0 ». Couvre aussi Wikipédia (« Wiki 5 »). */
  async motsmasques() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const titres = () => page.evaluate(() => items.map((i) => i.title));
    const avant = await titres();
    let requetes = 0;
    page.on("request", (r) => {
      if (/api\/(feed|learn)|wikipedia/.test(r.url())) requetes++;
    });
    await page.evaluate(() => setMutedWords(["actu 3", "WIKI 5"]));
    await page.waitForTimeout(300);
    const apres = await titres();
    const dom = await page.evaluate(() =>
      [...document.querySelectorAll(".card__title")].map((t) => t.textContent.trim())
    );
    console.log(
      `avant : ${avant.length} articles (Actu 3 : ${avant.includes("Actu 3")}, Wiki 5 : ${avant.includes("Wiki 5")})`
    );
    console.log(
      `après : ${apres.length} articles | Actu 3 : ${apres.includes("Actu 3")} | Wiki 5 : ${apres.includes("Wiki 5")} | dans le DOM : ${dom.includes("Actu 3") || dom.includes("Wiki 5")}`
    );
    console.log(
      `autres gardés : ${["Actu 0", "Actu 4", "Wiki 4"].every((t) => apres.includes(t) === avant.includes(t))}`
    );
    console.log(`requêtes réseau déclenchées : ${requetes} (attendu 0)`);
    // Relancement : le réglage persiste
    await page.reload();
    await page.waitForTimeout(2500);
    const relance = await page.evaluate(() => ({
      mots: mutedWords,
      present: items.some((i) => i.title === "Actu 3"),
    }));
    console.log(
      `après relancement : mots ${JSON.stringify(relance.mots)}, Actu 3 présent : ${relance.present}`
    );
    // Puces dans le panneau, puis retrait d'un mot par sa puce
    // Les réglages sont rangés en sections repliables (voir majSectionsReglages) :
    // on ouvre celle des mots masqués, comme l'utilisateur.
    await page.evaluate(() => openSettings());
    await page.waitForTimeout(300);
    await page.click('#sheet .setgrp[data-grp="mute"] > summary');
    await page.waitForTimeout(200);
    const puces = await page.$$eval("#muteList [data-unmute]", (b) =>
      b.map((x) => x.textContent)
    );
    await page.click('#muteList [data-unmute="0"]');
    await page.waitForTimeout(300);
    const retour = await page.evaluate(() => ({
      mots: mutedWords,
      present: items.some((i) => i.title === "Actu 3"),
    }));
    console.log(
      `puces : ${JSON.stringify(puces)} → après retrait : ${JSON.stringify(retour.mots)}, Actu 3 revenu : ${retour.present}`
    );
    // Saisie libre au clavier
    await page.fill("#muteInput", "foo, bar ; foo");
    await page.press("#muteInput", "Enter");
    const saisie = await page.evaluate(() => mutedWords);
    console.log(`saisie « foo, bar ; foo » → ${JSON.stringify(saisie)}`);
    // Stockage abîmé : aucun mot, jamais d'exception
    await page.evaluate(() =>
      localStorage.setItem("fluxswipe.mutes.v1", '{"pas":"un tableau"}')
    );
    await page.reload();
    await page.waitForTimeout(2500);
    const abime = await page.evaluate(() => ({
      mots: mutedWords,
      cartes: feedEl.children.length,
    }));
    console.log(
      `stockage abîmé : mots ${JSON.stringify(abime.mots)}, ${abime.cartes} cartes affichées`
    );
    console.log(`erreurs : ${JSON.stringify(errors)}`);
    await browser.close();
  },

  /* Pause douce : désactivée par défaut (aucune feuille), proposée au palier
     choisi, jamais deux fois au même palier, et « Continuer » la referme. */
  async pausedouce() {
    const { browser, page, errors } = await boot({ storage: READY });
    await page.goto(URL_APP);
    await page.waitForTimeout(2500);
    const swiper = async (n) => {
      for (let k = 0; k < n; k++) {
        await page.evaluate(() => {
          const i = currentIndex();
          scrollToCard(i + 1);
          onCardChange(true);
        });
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(900);
    };
    const ouverte = () =>
      page.evaluate(() =>
        document.getElementById("pauseSheet").classList.contains("open")
      );
    await swiper(30);
    console.log(
      `défaut (désactivée), 30 cartes : feuille ouverte = ${await ouverte()} (attendu false)`
    );
    // Retour en tête : le fil simulé n'a qu'une trentaine de cartes, et un
    // swipe au-delà de la dernière ne compte rien.
    await page.evaluate(() => {
      cardCounter.reset();
      setPausePref("25");
      scrollToCard(0);
      onCardChange(false);
    });
    await page.waitForTimeout(300);
    await swiper(24);
    const a24 = await ouverte();
    await swiper(1);
    const a25 = await ouverte();
    const msg = await page.$eval("#pauseMsg", (e) => e.textContent);
    console.log(
      `réglée à 25 : après 24 = ${a24} (attendu false), après 25 = ${a25} (attendu true) — « ${msg} »`
    );
    await page.click("#pauseContinue");
    await page.waitForTimeout(300);
    console.log(`« Continuer » referme : ${!(await ouverte())}`);
    await swiper(10);
    console.log(`10 cartes de plus : rouverte = ${await ouverte()} (attendu false)`);
    await page.click("#pauseStop").catch(() => {});
    const persiste = await page.evaluate(() =>
      localStorage.getItem("fluxswipe.pause.v1")
    );
    console.log(`réglage enregistré : ${persiste}`);
    console.log(`erreurs : ${JSON.stringify(errors)}`);
    await browser.close();
  },

  /* Écouter le fil : un faux moteur de synthèse (web, puis pont natif simulé)
     enregistre ce qui est lu. Vérifie que la lecture avance d'elle-même de
     carte en carte, qu'un swipe la reprend sur la carte d'arrivée (sans
     relire celle qu'on quitte), et que l'ouverture d'un panneau ou le passage
     en arrière-plan la coupe. */
  async ecoute() {
    for (const natif of [false, true]) {
      const RSS_LONG = RSS_OK.replace(
        "<title>Actu 0</title>",
        "<title>Actu 0 🔥</title>"
      ).replace(
        "Resume 0 un peu de texte",
        "Resume 0 un peu de texte. " +
          "Une phrase de détail qui allonge nettement le résumé de cette carte. ".repeat(
            8
          )
      );
      const { browser, page, errors } = await boot({
        // Le rappel « active les notifications » s'ouvre sinon tout seul
        // dans l'app packagée et intercepte les clics.
        storage: Object.assign({ "fluxswipe.notifnudge.answered.v1": "1" }, READY),
        rss: RSS_LONG,
        init: natif
          ? () => {
              window.__dits = [];
              window.__stops = 0;
              let fin = null;
              window.Capacitor = {
                isNativePlatform: () => true,
                Plugins: {
                  CapacitorHttp: {
                    request: async (o) => {
                      // Pages d'articles (sondes payant/image) : une page
                      // banale, servie ici — un fetch passerait par le service
                      // worker, donc hors de la simulation réseau du banc.
                      if (/^https:\/\/ex\.test\//.test(o.url))
                        return {
                          status: 200,
                          data:
                            "<!doctype html><title>a</title>" + "<p>texte</p>".repeat(40),
                        };
                      const r = await fetch(
                        "http://localhost:8124/__qa_feed?u=" + encodeURIComponent(o.url)
                      );
                      return { status: 200, data: await r.text() };
                    },
                  },
                  InAppBrowser: {
                    open: () => Promise.resolve(),
                    speak: (o) =>
                      new Promise((ok, ko) => {
                        if (fin) fin.ko(new Error("interrompu"));
                        window.__dits.push(o);
                        const t = setTimeout(() => {
                          fin = null;
                          ok();
                        }, 250);
                        fin = { ko: (e) => (clearTimeout(t), ko(e)) };
                      }),
                    stopSpeaking: () => {
                      window.__stops++;
                      if (fin) fin.ko(new Error("interrompu"));
                      fin = null;
                      return Promise.resolve();
                    },
                  },
                },
              };
            }
          : () => {
              window.__dits = [];
              window.__stops = 0;
              let cur = null;
              const fake = {
                speak(u) {
                  cur = u;
                  window.__dits.push({ text: u.text, lang: u.lang });
                  u.__t = setTimeout(() => {
                    if (cur === u) {
                      cur = null;
                      u.onend && u.onend();
                    }
                  }, 250);
                },
                cancel() {
                  window.__stops++;
                  if (cur) {
                    const u = cur;
                    cur = null;
                    clearTimeout(u.__t);
                    u.onerror && u.onerror({ error: "interrupted" });
                  }
                },
              };
              Object.defineProperty(window, "speechSynthesis", {
                value: fake,
                configurable: true,
              });
              window.SpeechSynthesisUtterance = function (t) {
                this.text = t;
              };
            },
      });
      if (natif)
        await page.route("**/__qa_feed*", (r) =>
          r.fulfill({ status: 200, contentType: "application/xml", body: RSS_LONG })
        );
      await page.goto(URL_APP);
      await page.waitForTimeout(3000);
      const label = natif ? "pont natif" : "web";
      const visible = await page.evaluate(
        () => !document.getElementById("listenBtn").classList.contains("hidden")
      );
      await page.evaluate(() => showTop());
      await page.waitForTimeout(400);
      await page.click("#menuBtn");
      await page.waitForTimeout(300);
      await page.click("#listenBtn");
      await page.waitForTimeout(1500);
      // Le DÉTAIL de la carte doit être lu, pas seulement son titre — et en
      // morceaux courts (au-delà de ~15 s d'un bloc, certains moteurs
      // abandonnent sans prévenir).
      const detail = await page.evaluate(() => ({
        lu: window.__dits.map((d) => d.text).join(" "),
        attendu: parle((cardItems(feedEl.children[0])[0] || {}).desc || ""),
        plusLong: Math.max(...window.__dits.map((d) => d.text.length)),
        emoji: window.__dits.some((d) => /🔥/.test(d.text)),
      }));
      console.log(
        `[${natif ? "pont natif" : "web"}] détail de la 1re carte lu : ${detail.lu.includes(detail.attendu.slice(0, 20).trim())} | plus long morceau : ${detail.plusLong} car. (≤ 200 attendu) | emoji prononcé : ${detail.emoji} (attendu false)`
      );
      const r1 = await page.evaluate(() => ({
        dits: window.__dits.map((d) => d.text.slice(0, 40)),
        lang: window.__dits[0] && window.__dits[0].lang,
        idx: currentIndex(),
        pilule: !document.getElementById("listenPill").classList.contains("hidden"),
      }));
      console.log(
        `[${label}] entrée de menu visible : ${visible} | pilule : ${r1.pilule} | langue : ${r1.lang}`
      );
      console.log(
        `[${label}] lu en 1,5 s : ${r1.dits.length} morceaux, index courant ${r1.idx} → ${JSON.stringify(r1.dits)}`
      );
      // Swipe manuel de 3 cartes : la lecture reprend sur la carte d'arrivée
      const avantSwipe = await page.evaluate(() => window.__dits.length);
      const cible = await page.evaluate(() => {
        const i = currentIndex() + 3;
        feedEl.scrollTop = feedEl.children[i].offsetTop;
        onCardChange(true);
        return { i, titre: cardItems(feedEl.children[i])[0].title };
      });
      await page.waitForTimeout(600);
      // Le premier morceau lu APRÈS le swipe doit être le titre de la carte
      // d'arrivée (le détail suit en morceaux, d'où le premier et pas le dernier).
      const r2 = await page.evaluate(
        (n) =>
          window.__dits
            .slice(n)
            .map((d) => d.text)
            .find((t) => !t.startsWith("France Info. Actu ")) || "",
        avantSwipe
      );
      console.log(
        `[${label}] swipe vers « ${cible.titre} » → lecture reprise sur : « ${r2.slice(0, 60)} » (reprise juste : ${r2.includes(await page.evaluate((t) => parle(t + "."), cible.titre))})`
      );
      // Un panneau ouvert coupe l'écoute
      await page.evaluate(() => openSettings());
      await page.waitForTimeout(200);
      const n = await page.evaluate(() => window.__dits.length);
      await page.waitForTimeout(800);
      const r3 = await page.evaluate(() => ({
        actif: ecouteActive,
        nouvelles: window.__dits.length,
        pilule: !document.getElementById("listenPill").classList.contains("hidden"),
      }));
      console.log(
        `[${label}] panneau ouvert : écoute active = ${r3.actif}, pilule = ${r3.pilule}, lectures après = ${r3.nouvelles - n} (attendu 0)`
      );
      // Arrière-plan coupe aussi
      await page.evaluate(() => closeDialog(sheet));
      await page.evaluate(() => demarrerEcoute());
      await page.waitForTimeout(300);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          value: "hidden",
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(100);
      console.log(
        `[${label}] arrière-plan : écoute active = ${await page.evaluate(() => ecouteActive)} (attendu false)`
      );
      console.log(
        `[${label}] rejets non gérés : ${JSON.stringify(await page.evaluate(() => window.__rejections))}`
      );
      console.log(`[${label}] erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
  },

  /* Mode radio (APK) : un FAUX service natif (listenStart/listenStop/
     listenStatus + événement « listen ») remplace ListenService. Vérifie ce
     que la page doit à ce service : lui remettre une file BORNÉE de cartes
     (clés, phrases courtes) en commençant par la carte courante ; NE PAS
     couper l'écoute à l'arrière-plan (tout son objet) ; suivre la carte que le
     service lit (défilement sans passer pour un swipe) ; se remettre à jour à
     la fin et au retour au premier plan ; et arrêter le service quand un
     panneau s'ouvre. */
  async ecouteradio() {
    const RSS_LONG = RSS_OK.replace(
      "Resume 0 un peu de texte",
      "Resume 0 un peu de texte. " +
        "Une phrase de détail qui allonge nettement le résumé de cette carte. ".repeat(8)
    );
    const { browser, page, errors } = await boot({
      storage: Object.assign({ "fluxswipe.notifnudge.answered.v1": "1" }, READY),
      rss: RSS_LONG,
      init: () => {
        window.__starts = [];
        window.__stopsSvc = 0;
        window.__dits = [];
        window.__svc = { active: false, key: "" };
        let ecoute = null;
        window.__push = (e) => ecoute && ecoute(e);
        let voix = null;
        window.__pushVoice = (e) => voix && voix(e);
        window.__voiceCalls = [];
        window.__ctl = [];
        window.__resume = { engine: true, installed: false };
        window.__archives = [
          { archive: "siwis", size: 67207459, installed: false, partial: 0 },
          { archive: "tom", size: 67202955, installed: false, partial: 0 },
        ];
        window.Capacitor = {
          isNativePlatform: () => true,
          Plugins: {
            CapacitorHttp: {
              request: async (o) => {
                if (/^https:\/\/ex\.test\//.test(o.url))
                  return {
                    status: 200,
                    data: "<!doctype html><title>a</title>" + "<p>texte</p>".repeat(40),
                  };
                const r = await fetch(
                  "http://localhost:8124/__qa_feed?u=" + encodeURIComponent(o.url)
                );
                return { status: 200, data: await r.text() };
              },
            },
            InAppBrowser: {
              open: () => Promise.resolve(),
              speak: (o) => (window.__dits.push(o), new Promise(() => {})),
              stopSpeaking: () => Promise.resolve(),
              addListener: (nom, f) => {
                if (nom === "listen") ecoute = f;
                if (nom === "voice") voix = f;
                return Promise.resolve({ remove() {} });
              },
              listenStart: (o) => {
                window.__starts.push(o);
                window.__svc = { active: true, key: o.items[0].key };
                return Promise.resolve();
              },
              listenStop: () => {
                window.__stopsSvc++;
                window.__svc.active = false;
                return Promise.resolve();
              },
              listenStatus: () => Promise.resolve(window.__svc),
              summaryStatus: () => Promise.resolve(window.__resume),
              listenControl: (o) => (window.__ctl.push(o.action), Promise.resolve()),
              voiceStatus: () =>
                Promise.resolve({ archives: window.__archives, busy: false }),
              voiceDownload: (o) => (
                window.__voiceCalls.push(["download", o.archive]),
                Promise.resolve()
              ),
              voiceCancel: () => (
                window.__voiceCalls.push(["cancel"]),
                Promise.resolve()
              ),
              voiceRemove: (o) => {
                window.__voiceCalls.push(["remove", o.archive]);
                window.__archives.find((a) => a.archive === o.archive).installed = false;
                return Promise.resolve();
              },
            },
          },
        };
      },
    });
    await page.route("**/__qa_feed*", (r) =>
      r.fulfill({ status: 200, contentType: "application/xml", body: RSS_LONG })
    );
    await page.goto(URL_APP);
    await page.waitForTimeout(3000);
    await page.evaluate(() => showTop());
    await page.waitForTimeout(400);
    await page.click("#menuBtn");
    await page.waitForTimeout(300);
    await page.click("#listenBtn");
    await page.waitForTimeout(400);
    const choix = await page.evaluate(() => ({
      feuille: document.getElementById("listenSheet").classList.contains("open"),
      menuFerme: !document.getElementById("menuSheet").classList.contains("open"),
      aucunDemarrage: window.__starts.length === 0,
      pasDeBoutonFlash: !document.getElementById("flashBtn"),
    }));
    console.log(
      `bouton « Écouter le fil » : feuille de choix ouverte ${choix.feuille}, menu fermé ${choix.menuFerme}, rien lancé avant le choix ${choix.aucunDemarrage}, plus de bouton flash dans le menu ${choix.pasDeBoutonFlash}`
    );
    // Structure de la feuille : les deux choix d'abord, les réglages REPLIÉS sous une ligne
    // de résumé qui dit aussi ce qui ne marchera pas encore.
    const ux = await page.evaluate(() => {
      const r = {};
      const mnt = document.getElementById("listenVoiceMount");
      const btn = document.getElementById("listenOptsBtn");
      const somme = () => document.getElementById("listenOptsSum").textContent;
      r.replie =
        mnt.classList.contains("hidden") && btn.getAttribute("aria-expanded") === "false";
      r.resume = somme();
      btn.click();
      r.deplie =
        !mnt.classList.contains("hidden") && btn.getAttribute("aria-expanded") === "true";
      r.rangees = mnt.querySelectorAll(".prefrow").length;
      btn.click();
      r.replieEncore = mnt.classList.contains("hidden");
      setEcouteVoix("tom");
      r.voixAbsente = /Tom \(.+\)/.test(somme());
      setFlashMode("ia");
      r.modeAbsent = /Résumé IA \(.+\)/.test(somme());
      r.subIa = document.getElementById("listenModeFlashSub").textContent;
      r.subFil = document.getElementById("listenModeFeedSub").textContent;
      setEcouteVoix("system");
      setFlashMode("extrait");
      r.subExtrait = document.getElementById("listenModeFlashSub").textContent;
      r.fermer = document.getElementById("listenModeCancel").textContent;
      r.deuxChoix = document.querySelectorAll("#listenSheet .listenmode").length;
      return r;
    });
    console.log(
      `feuille UX : ${ux.deuxChoix} choix, réglages repliés ${ux.replie} puis dépliés ${ux.deplie} (${ux.rangees} rangées) puis repliés ${ux.replieEncore} ; résumé « ${ux.resume} » ; voix à télécharger signalée ${ux.voixAbsente}, modèle absent signalé ${ux.modeAbsent} ; sous-titres « ${ux.subExtrait} » → « ${ux.subIa} » / fil « ${ux.subFil} » ; bouton « ${ux.fermer} »`
    );
    if (process.env.QA_SHOTS) {
      // Captures de la feuille « Écouter » (repliée puis dépliée), pour un regard humain.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: process.env.QA_SHOTS + "/ecouter-replie.png" });
      await page.click("#listenOptsBtn");
      await page.waitForTimeout(300);
      await page.screenshot({ path: process.env.QA_SHOTS + "/ecouter-deplie.png" });
      await page.click("#listenOptsBtn");
    }
    const mini = await page.evaluate(() => {
      const m = document.getElementById("listenVoiceMount");
      const btn = m.querySelector('[data-pref="listenvoice"][data-val="tom"]');
      btn.click();
      return {
        boutons: m.querySelectorAll('[data-pref="listenvoice"]').length,
        note: /français/.test(m.textContent),
        choisi: ecouteVoix,
        blocTelecharger: !!m.querySelector('[data-voiceact="download"]'),
      };
    });
    console.log(
      `feuille : ${mini.boutons} voix proposées (attendu 3), note « français » ${mini.note}, choix depuis la feuille → ${mini.choisi} (attendu tom), téléchargement proposé ${mini.blocTelecharger}`
    );
    await page.evaluate(() => setEcouteVoix("system"));
    await page.click("#listenModeFeed");
    await page.waitForTimeout(600);
    const a = await page.evaluate(() => {
      const f = window.__starts[0] && window.__starts[0].items;
      return {
        appels: window.__starts.length,
        n: f ? f.length : 0,
        premiere: f ? f[0].key === cleDeCarte(currentCardEl()) : false,
        phrases: f
          ? f.every((x) => x.chunks.length && x.chunks.every((c) => c.length <= 200))
          : false,
        lang: window.__starts[0] && window.__starts[0].lang,
        pilule: !document.getElementById("listenPill").classList.contains("hidden"),
        lecturePage: window.__dits.length,
      };
    });
    console.log(
      `démarrage : ${a.appels} appel, ${a.n} cartes (1..40 attendu), 1re = carte courante : ${a.premiere}, phrases ≤ 200 : ${a.phrases}, langue ${a.lang}, pilule ${a.pilule}, lecture par la page : ${a.lecturePage} (attendu 0)`
    );
    // Réglages du palier 2 : vitesse + minuteur transmis, annonce au lancement
    // explicite (menu) et PAS à la relance d'un swipe, qui garde le minuteur.
    await page.evaluate(() => {
      setEcouteRate("1.5");
      setEcouteSleep("30");
      arreterEcoute();
    });
    await page.evaluate(() => demarrerEcoute({ intro: true }));
    await page.evaluate(() => demarrerEcoute());
    const [d1, d2] = await page.evaluate(() => window.__starts.slice(-2));
    console.log(
      `annonce lue en toutes lettres : « ${d1.intro} » — contient « minute » ${/minute/.test(d1.intro)}, pas de « min. » épelé ${!/\bmin\b/.test(d1.intro)}`
    );
    console.log(
      `réglages : vitesse ${d1.rate} (1.5), minuteur ${d1.sleepMin} (30), annonce « ${d1.intro} », relance sans annonce : ${d2.intro === ""}, relance garde le minuteur : ${d2.keepTimer}`
    );
    await page.evaluate(() => {
      window.__stopsSvc = 0;
      window.__starts.length = 1;
    });
    console.log(
      `rangées de réglage affichées : ${await page.evaluate(() => document.querySelectorAll("[data-listenmount] .prefrow").length)} (attendu 5 : voix, vitesse, minuteur, flash, mode du flash)`
    );
    // Voix neuronale : choix, téléchargement, progression, installation. Une voix
    // non installée ne change RIEN au service (voix système), une installée est transmise.
    const vx = await page.evaluate(async () => {
      const att = (ms) => new Promise((r) => setTimeout(r, ms));
      const bloc = () => document.querySelector("[data-listenmount] .voixbloc");
      const r = {};
      r.sansBlocSysteme = !bloc();
      setEcouteVoix("tom");
      await att(100);
      r.blocTelecharger =
        !!bloc() && !!bloc().querySelector('[data-voiceact="download"]');
      r.bouton = bloc().querySelector("button").textContent;
      window.__starts.length = 0;
      demarrerEcoute();
      r.voixNonInstallee = window.__starts[0].voice === "";
      bloc().querySelector('[data-voiceact="download"]').click();
      await att(100);
      r.appel = JSON.stringify(window.__voiceCalls.at(-1));
      window.__pushVoice({ archive: "tom", state: "progress", done: 40, total: 80 });
      await att(50);
      r.progression = bloc().textContent.includes("50");
      window.__pushVoice({ archive: "tom", state: "progress", done: 80, total: 80 });
      await att(50);
      r.installation = /Installation/.test(bloc().textContent);
      window.__archives.find((a) => a.archive === "tom").installed = true;
      window.__pushVoice({ archive: "tom", state: "done" });
      await att(150);
      r.installee = !!bloc().querySelector('[data-voiceact="remove"]');
      window.__starts.length = 0;
      demarrerEcoute();
      r.voixTom = window.__starts[0].voice;
      setEcouteVoix("siwis");
      window.__starts.length = 0;
      demarrerEcoute();
      r.siwisPasInstallee = window.__starts[0].voice === "";
      setEcouteVoix("system");
      window.__starts.length = 0;
      demarrerEcoute();
      r.systeme = window.__starts[0].voice === "";
      r.sansBlocFin = !bloc();
      window.__archives.find((a) => a.archive === "tom").installed = false;
      voixEtat = null;
      return r;
    });
    console.log(
      `voix : bloc absent en voix système ${vx.sansBlocSysteme}, bouton « ${vx.bouton} », non installée → voix système ${vx.voixNonInstallee}, appel ${vx.appel}, progression 50 % ${vx.progression}, « Installation » ${vx.installation}, installée ${vx.installee}, tom → "${vx.voixTom}", siwis non installée → système ${vx.siwisPasInstallee}, retour système ${vx.systeme}`
    );
    await page.evaluate(() => {
      arreterEcoute();
      window.__starts.length = 0;
      demarrerEcoute();
      window.__stopsSvc = 0;
      window.__starts.length = 1;
    });
    // Une carte vidéo (simulée sur la carte 1) n'entre PAS dans la file
    const vid = await page.evaluate(() => {
      const orig = window.videoIdOf;
      const cle = cleDeCarte(feedEl.children[1]);
      const lien = cardItems(feedEl.children[1])[0].link;
      window.videoIdOf = (it) => (it && it.link === lien ? "abcdefghijk" : orig(it));
      const sans = fileEcoute().every((x) => x.key !== cle);
      window.videoIdOf = orig;
      const avec = fileEcoute().some((x) => x.key === cle);
      return { sans, avec };
    });
    console.log(
      `carte vidéo écartée de la file : ${vid.sans} (attendu true), présente sinon : ${vid.avec} (attendu true)`
    );
    // Flash info : actus récentes NON LUES, sans vidéo ni Wikipédia, bornées par
    // la durée ; ce qui est entendu (clés « heard ») est marqué lu.
    const fl = await page.evaluate(async () => {
      setFlashMin("5");
      const f5 = fileFlash();
      setFlashMin("20");
      const f20 = fileFlash();
      setFlashMin("5");
      const k0 = f5[0] && f5[0].key;
      const avantVu = f5.length ? itemSeen(ecouteCartes.get(k0)[0]) : null;
      window.__starts.length = 0;
      demarrerFlash();
      const d = window.__starts[0];
      marquerEntendus([k0]);
      const apresVu = itemSeen(ecouteCartes.get(k0)[0]);
      const f5bis = fileFlash();
      return {
        n5: f5.length,
        n20: f20.length,
        keys: new Set(f5.map((x) => x.key)).size === f5.length,
        flag: !!d && /Flash info/.test(d.intro),
        avantVu,
        apresVu,
        ecartee: !f5bis.some((x) => x.key === k0),
        flash: ecouteFlash,
      };
    });
    console.log(
      `flash : 5 min → ${fl.n5} infos, 20 min → ${fl.n20} (20 ≥ 5 attendu), clés distinctes ${fl.keys}, annonce « flash » envoyée ${fl.flag}, avant entendu vu=${fl.avantVu} → après vu=${fl.apresVu} (attendu false → true), écartée au flash suivant ${fl.ecartee}, mode flash ${fl.flash}`
    );
    // Flash en RÉSUMÉ IA : chaque article porte sa tête, son lien et son extrait (le service va
    // chercher la page et résume) ; le mode « extraits » n'envoie rien de tout cela.
    const ia = await page.evaluate(async () => {
      const att = (ms) => new Promise((r) => setTimeout(r, ms));
      const r = {};
      setFlashMode("extrait");
      const fx = fileFlash();
      r.extraitSansTete = fx.every((x) => !x.head && !x.link);
      r.carsExtrait = flashCars;
      setFlashMode("ia");
      const fi = fileFlash();
      r.iaAvecTete =
        fi.length > 0 &&
        fi.every((x) => x.head && x.link && typeof x.excerpt === "string");
      r.teteDansChunks = fi.every((x) => x.head.every((h, k) => x.chunks[k] === h));
      r.carsIa = flashCars;
      window.__starts.length = 0;
      demarrerFlash();
      const d = window.__starts[0];
      r.aiFlag = d.ai === true;
      r.intro = d.intro;
      // Description du réglage : modèle absent, puis installé
      r.descAbsent = /installer/.test(
        document
          .querySelector('[data-listenmount] [data-pref="flashmode"]')
          .closest(".prefrow").textContent
      );
      window.__resume = { engine: true, installed: true };
      rafraichirResume();
      await att(100);
      r.descPrete =
        /résumé/.test(
          document
            .querySelector('[data-listenmount] [data-pref="flashmode"]')
            .closest(".prefrow").textContent
        ) &&
        !/installer/.test(
          document
            .querySelector('[data-listenmount] [data-pref="flashmode"]')
            .closest(".prefrow").textContent
        );
      r.dansLaFeuille = !!document.querySelector(
        '#listenVoiceMount [data-pref="flashmode"]'
      );
      // Le service prévient que le résumé est impossible : un message, pas un silence
      const vus = [];
      const orig = window.toast;
      window.toast = (m) => vus.push(m);
      window.__push({ active: true, key: d.items[0].key, reason: "aifallback" });
      await att(50);
      window.toast = orig;
      r.toast = vus.join("|");
      arreterEcoute();
      setFlashMode("extrait");
      window.__starts.length = 0;
      demarrerFlash();
      r.extraitAiFalse = window.__starts[0].ai === false;
      arreterEcoute();
      return r;
    });
    console.log(
      `flash IA : mode extraits sans tête/lien ${ia.extraitSansTete}, mode IA avec tête+lien+extrait ${ia.iaAvecTete}, tête = début des morceaux ${ia.teteDansChunks}, ai envoyé ${ia.aiFlag}, annonce « ${ia.intro} », réglage → « installer » si modèle absent ${ia.descAbsent}, plus après installation ${ia.descPrete}, rangée dans la feuille ${ia.dansLaFeuille}, repli signalé « ${ia.toast} », extraits → ai=false ${ia.extraitAiFalse}`
    );
    // « Écouter le fil » aussi en résumé IA : les actus à carte simple portent tête+lien+extrait,
    // pas Wikipédia ; le réglage est le même que pour le flash.
    const fil = await page.evaluate(() => {
      const r = {};
      setFlashMode("ia");
      const f = fileEcoute();
      const avecIa = f.filter((x) => x.head);
      const sansIa = f.filter((x) => !x.head);
      r.total = f.length;
      r.avecIa = avecIa.length;
      r.iaToutesActus = avecIa.every(
        (x) => ecouteCartes.get(x.key)[0].kind !== "learn" && x.link
      );
      r.wikiSansIa = sansIa.every((x) =>
        ecouteCartes.get(x.key).some((it) => it.kind === "learn" || !it.link)
      );
      r.teteEstPrefixe = avecIa.every((x) => x.head.every((h, k) => x.chunks[k] === h));
      window.__starts.length = 0;
      demarrerEcoute({ intro: true });
      r.aiEnvoye = window.__starts[0].ai === true;
      arreterEcoute();
      setFlashMode("extrait");
      const g = fileEcoute();
      r.extraitsSansIa = g.every((x) => !x.head && !x.link);
      window.__starts.length = 0;
      demarrerEcoute();
      r.aiFauxEnExtraits = window.__starts[0].ai === false;
      arreterEcoute();
      return r;
    });
    console.log(
      `fil entier en IA : ${fil.avecIa}/${fil.total} cartes avec résumé IA (actus seulement ${fil.iaToutesActus}), Wikipédia sans IA ${fil.wikiSansIa}, tête = préfixe des morceaux ${fil.teteEstPrefixe}, ai envoyé ${fil.aiEnvoye} ; en extraits : aucune tête/lien ${fil.extraitsSansIa}, ai=false ${fil.aiFauxEnExtraits}`
    );
    // Contrôles dans l'app : pause / reprise, suivant, précédent, arrêt
    const ctl = await page.evaluate(async () => {
      const att = (ms) => new Promise((r) => setTimeout(r, ms));
      const r = {};
      window.__ctl.length = 0;
      window.__starts.length = 0;
      demarrerEcoute();
      await att(100);
      const pill = document.getElementById("listenPill");
      r.complete = pill.classList.contains("listenpill--full");
      r.boutons = [...pill.querySelectorAll("[data-ctl]")]
        .map((b) => b.dataset.ctl)
        .join(",");
      const tg = pill.querySelector('[data-ctl="toggle"]');
      r.labelPause = tg.getAttribute("aria-label");
      tg.click();
      await att(50);
      r.labelReprendre = tg.getAttribute("aria-label");
      r.pauseEnvoyee = window.__ctl.at(-1);
      // le service confirme (reprise venue de la notification) : l'icône revient
      window.__push({ active: true, key: ecouteCle, reason: "playing", paused: false });
      await att(50);
      r.labelApresReprise = tg.getAttribute("aria-label");
      pill.querySelector('[data-ctl="next"]').click();
      pill.querySelector('[data-ctl="prev"]').click();
      await att(50);
      r.suiv = window.__ctl.slice(-2).join(",");
      pill.querySelector('[data-ctl="stop"]').click();
      await att(50);
      r.arret = !ecouteActive && pill.classList.contains("hidden");
      return r;
    });
    console.log(
      `contrôles : pastille complète ${ctl.complete} (boutons ${ctl.boutons}), « ${ctl.labelPause} » → « ${ctl.labelReprendre} » après appui (commande ${ctl.pauseEnvoyee}), reprise confirmée par le service → « ${ctl.labelApresReprise} », suivant/précédent envoyés ${ctl.suiv}, arrêt ${ctl.arret}`
    );
    // Un geste pendant le flash ne remplace PAS la file
    const geste = await page.evaluate(async () => {
      window.__starts.length = 0;
      demarrerFlash();
      const n = window.__starts.length;
      feedEl.scrollTop = feedEl.children[currentIndex() + 2].offsetTop;
      onCardChange(true);
      await new Promise((r) => setTimeout(r, 800));
      return { relances: window.__starts.length - n, flash: ecouteFlash };
    });
    console.log(
      `flash + swipe : relances de file ${geste.relances} (attendu 0), flash toujours actif ${geste.flash}`
    );
    // Le même flash, choisi par la feuille (« Uniquement le flash info »)
    await page.evaluate(() => {
      arreterEcoute();
      window.__starts.length = 0;
      showTop();
    });
    await page.click("#menuBtn");
    await page.waitForTimeout(300);
    await page.click("#listenBtn");
    await page.waitForTimeout(300);
    await page.click("#listenModeFlash");
    await page.waitForTimeout(300);
    console.log(
      `feuille → « Uniquement le flash info » : annonce flash envoyée ${await page.evaluate(() => !!window.__starts[0] && /Flash info/.test(window.__starts[0].intro) && ecouteFlash)}, feuille refermée ${await page.evaluate(() => !document.getElementById("listenSheet").classList.contains("open"))}`
    );
    await page.evaluate(() => {
      arreterEcoute();
      demarrerEcoute();
      window.__stopsSvc = 0;
      window.__starts.length = 1;
    });
    // Arrière-plan : l'écoute doit SURVIVRE (le service continue écran éteint)
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        value: "hidden",
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(150);
    console.log(
      `arrière-plan : écoute active = ${await page.evaluate(() => ecouteActive)} (attendu true), arrêts du service = ${await page.evaluate(() => window.__stopsSvc)} (attendu 0)`
    );
    // Le service lit la carte 3 : la page doit la suivre, sans relancer de file
    const suivi = await page.evaluate(async () => {
      const cle = cleDeCarte(feedEl.children[3]);
      window.__push({ active: true, key: cle, reason: "playing" });
      await new Promise((r) => setTimeout(r, 900));
      return {
        index: currentIndex(),
        relances: window.__starts.length,
        cle: ecouteCle === cle,
      };
    });
    console.log(
      `service sur la carte 3 : index page ${suivi.index} (attendu 3), file relancée ${suivi.relances - 1} fois (attendu 0), clé suivie ${suivi.cle}`
    );
    // Retour au premier plan après un long arrière-plan : listenStatus recale
    await page.evaluate(() => {
      window.__svc = { active: true, key: cleDeCarte(feedEl.children[5]) };
      Object.defineProperty(document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(900);
    console.log(
      `retour au premier plan : index page ${await page.evaluate(() => currentIndex())} (attendu 5)`
    );
    // Fin de file annoncée par le service
    await page.evaluate(() => window.__push({ active: false, key: "", reason: "end" }));
    await page.waitForTimeout(200);
    const fin = await page.evaluate(() => ({
      actif: ecouteActive,
      pilule: !document.getElementById("listenPill").classList.contains("hidden"),
    }));
    console.log(
      `fin du service : écoute active = ${fin.actif}, pilule = ${fin.pilule} (attendu false/false)`
    );
    // Un panneau ouvert arrête le service
    await page.evaluate(() => demarrerEcoute());
    await page.waitForTimeout(300);
    const avant = await page.evaluate(() => window.__stopsSvc);
    await page.evaluate(() => openSettings());
    await page.waitForTimeout(300);
    console.log(
      `panneau ouvert : arrêts du service +${(await page.evaluate(() => window.__stopsSvc)) - avant} (attendu 1), écoute active = ${await page.evaluate(() => ecouteActive)}`
    );
    console.log(`erreurs : ${JSON.stringify(errors)}`);
    await browser.close();
  },

  /* Regroupement par sujet : chaque source sert UNE version du même événement
     (titres réécrits, liens distincts) plus ses propres articles. Vérifie : une
     seule carte pour le sujet, la pastille « N sources » sur elle, la feuille
     qui liste toutes les versions, la case décochée qui ramène les versions SANS
     réseau, et le marquage « vu » qui couvre tout le sujet (sinon une autre
     version revient en tête au ↻ suivant). */
  async sujets() {
    const titresSujet = [
      "Séisme de magnitude 7 au Japon : alerte au tsunami",
      "Japon : un séisme de magnitude 7,1 déclenche une alerte au tsunami",
      "Alerte au tsunami au Japon après un séisme de magnitude 7",
      "Séisme au Japon : magnitude 7 et alerte tsunami sur la côte est",
    ];
    const index = new Map();
    const rssFor = (u) => {
      const m = /[?&]url=([^&]+)/.exec(u);
      const cle = m ? decodeURIComponent(m[1]) : u;
      if (!index.has(cle)) index.set(cle, index.size);
      const n = index.get(cle);
      const now = Date.now();
      const items = [];
      if (n < titresSujet.length)
        items.push(
          `<item><title>${titresSujet[n]}</title><link>https://s${n}.test/seisme</link><description>Version ${n}</description><pubDate>${new Date(now - n * 60e3).toUTCString()}</pubDate></item>`
        );
      for (let i = 0; i < 4; i++)
        items.push(
          `<item><title>Sujet propre ${n}-${i} sans rapport ${i * 7 + n}</title><link>https://s${n}.test/p${i}</link><description>Texte ${n} ${i}</description><pubDate>${new Date(now - (i + 1) * 3600e3).toUTCString()}</pubDate></item>`
        );
      return `<?xml version="1.0"?><rss version="2.0"><channel><title>S${n}</title>${items.join("")}</channel></rss>`;
    };
    const { browser, page, errors } = await boot({ storage: READY, rssFor });
    await page.goto(URL_APP);
    await page.waitForTimeout(4000);
    const etat = () =>
      page.evaluate(() => {
        const s = items.filter((i) => /Japon/.test(i.title));
        const rep = s[0];
        const card = [...feedEl.children].find(
          (el) => cardReg.get(+el.dataset.id) === rep
        );
        const b = card && card.querySelector(".card__sujet");
        return {
          sources: index_sources(),
          dansLeFil: s.length,
          autres: rep ? autresDuSujet(rep).length : -1,
          pastille: b && !b.hidden ? b.textContent.trim() : "(absente)",
        };
        function index_sources() {
          return new Set(newsItems.map((i) => i.source)).size;
        }
      });
    const e1 = await etat();
    console.log(
      `regroupé : ${e1.dansLeFil} carte(s) « Japon » dans le fil (attendu 1), ${e1.autres} autres versions (attendu ${Math.min(titresSujet.length, e1.sources) - 1}), pastille « ${e1.pastille} », ${e1.sources} sources`
    );
    // Feuille
    await page.evaluate(() => {
      const rep = items.find((i) => /Japon/.test(i.title));
      openSujet(rep);
    });
    await page.waitForTimeout(300);
    const lignes = await page.$$eval("#sujetList .histrow__ttl", (n) => n.length);
    const ouverte = await page.evaluate(() =>
      document.getElementById("sujetSheet").classList.contains("open")
    );
    console.log(
      `feuille ouverte : ${ouverte}, ${lignes} versions listées (attendu ${Math.min(titresSujet.length, e1.sources)})`
    );
    await page.evaluate(() => closeDialog(document.getElementById("sujetSheet")));
    // Pastille cliquable dans le fil
    await page.evaluate(() => {
      const rep = items.find((i) => /Japon/.test(i.title));
      const k = [...feedEl.children].findIndex(
        (el) => cardReg.get(+el.dataset.id) === rep
      );
      scrollToCard(k);
    });
    await page.waitForTimeout(400);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.click(".card__sujet:not([hidden])");
    await page.waitForTimeout(300);
    console.log(
      `clic sur la pastille : feuille ouverte = ${await page.evaluate(() => document.getElementById("sujetSheet").classList.contains("open"))}`
    );
    await page.evaluate(() => closeDialog(document.getElementById("sujetSheet")));
    // Décocher : sans réseau
    let requetes = 0;
    page.on("request", (r) => {
      if (/api\/(feed|learn)|wikipedia/.test(r.url())) requetes++;
    });
    await page.evaluate(() => setRegrouperSujets(false));
    await page.waitForTimeout(300);
    const e2 = await etat();
    console.log(
      `case décochée : ${e2.dansLeFil} cartes « Japon » (attendu ${Math.min(titresSujet.length, e1.sources)}), pastille « ${e2.pastille} », requêtes ${requetes} (attendu 0)`
    );
    await page.evaluate(() => setRegrouperSujets(true));
    await page.waitForTimeout(300);
    const e3 = await etat();
    console.log(`recochée : ${e3.dansLeFil} carte « Japon » (attendu 1)`);
    // « Vu » couvre tout le sujet
    const vus = await page.evaluate(() => {
      const rep = items.find((i) => /Japon/.test(i.title));
      markOneSeen(rep);
      return newsItems.filter((i) => /Japon/.test(i.title)).map((i) => itemSeen(i));
    });
    console.log(
      `vu : ${vus.filter(Boolean).length}/${vus.length} versions marquées (attendu toutes)`
    );
    // Réglage persistant + stockage abîmé
    await page.reload();
    await page.waitForTimeout(3000);
    console.log(
      `après relancement : regroupement = ${await page.evaluate(() => regrouperSujets)}`
    );
    await page.evaluate(() => localStorage.setItem("fluxswipe.sujets.v1", "{abîmé"));
    await page.reload();
    await page.waitForTimeout(3000);
    const ab = await page.evaluate(() => ({
      r: regrouperSujets,
      c: feedEl.children.length,
    }));
    console.log(`stockage abîmé : regroupement = ${ab.r}, ${ab.c} cartes`);
    console.log(`erreurs : ${JSON.stringify(errors)}`);
    await browser.close();
  },

  /* ESSAI « résumé IA sur les cartes » (voir resumeDansCarte, index.html), pont natif
     simulé : un faux résumeur (600 ms d'avance, morceaux toutes les 150 ms en direct).
     Vérifie le MODE résumé : rien ne change sans geste ; le ✨ du rail passe tout le fil
     en mode résumé (gardé au relancement) — chaque carte d'actu s'affiche alors sur son
     résumé, immédiat s'il est préparé, sinon écrit en direct à l'arrivée, sans rien
     lancer pour une carte effleurée ; un nouvel ✨ revient aux extraits ; Wikipédia et
     la feuille du lecteur restent comme avant. Et ce qui ne doit rien coûter : réglage coupé par défaut,
     défilement rapide, Wikipédia, préparation hors Wi-Fi, stockage abîmé. */
  async resumecartes() {
    const lancer = async (storage, etat, rss = RSS_OK, echecPrep = false) => {
      const r = await boot({
        storage: Object.assign(
          { "fluxswipe.notifnudge.answered.v1": "1" },
          READY,
          storage
        ),
        init: ({ etat, echecPrep }) => {
          window.__calls = [];
          window.__drops = [];
          window.__releases = 0;
          window.__echec = new Set();
          window.__opens = [];
          // Trace du texte de la carte sous les yeux, dès l'ouverture (« ça saute au début »).
          window.__trace = [];
          setInterval(() => {
            try {
              const el = currentCardEl();
              const d = el && el.querySelector(".card__desc");
              const v = el
                ? el.dataset.id +
                  "|" +
                  (el.dataset.ai || "") +
                  "|" +
                  (d ? d.textContent : "")
                : "";
              const t = window.__trace;
              if (!t.length || t[t.length - 1].v !== v)
                t.push({ t: Math.round(performance.now()), v });
            } catch (e) {}
          }, 30);
          const enVol = new Map();
          let morceau = null;
          const texte = (o) =>
            window.__echec.has(o.title)
              ? ""
              : // Comme le vrai modèle : il dépasse et bute sur sa limite au milieu d'un mot.
                "Résumé simulé de « " +
                o.title +
                " », en deux phrases courtes. Voilà. Puis une suite coup";
          window.Capacitor = {
            isNativePlatform: () => true,
            Plugins: {
              CapacitorHttp: {
                request: async (o) => {
                  if (/^https:\/\/ex\.test\//.test(o.url))
                    return {
                      status: 200,
                      data: "<!doctype html><title>a</title>" + "<p>texte</p>".repeat(40),
                    };
                  // Lot imposé par le scénario (le service worker, une fois actif, ne
                  // laisserait plus passer les requêtes par les routes du banc).
                  if (window.__rss)
                    return { status: 200, data: await window.__rss(o.url) };
                  const r = await fetch(
                    "http://localhost:8124/__qa_feed?u=" + encodeURIComponent(o.url)
                  );
                  return { status: 200, data: await r.text() };
                },
              },
              InAppBrowser: {
                open: (o) => (window.__opens.push(o), Promise.resolve()),
                addListener: (nom, f) => {
                  if (nom === "cardSummaryPiece") morceau = f;
                  return Promise.resolve({ remove() {} });
                },
                cardSummaryStatus: () => Promise.resolve(etat),
                cardSummarize: (o) =>
                  new Promise((res) => {
                    window.__calls.push(o);
                    const fin = {
                      key: o.key,
                      dropped: false,
                      waitMs: 5,
                      fetchMs: 400,
                      genMs: 200,
                      source: "page",
                    };
                    if (o.stream) {
                      // Passe devant : la préparation en cours est abandonnée.
                      for (const [k, r] of [...enVol]) {
                        enVol.delete(k);
                        r({ key: k, text: "", dropped: true });
                      }
                      // Le banc peut interrompre l'écriture en cours, comme le natif le fait
                      // (lecteur ouvert, priorité à une autre carte…).
                      let coupe = false;
                      window.__couperDirect = (reason) => {
                        coupe = true;
                        res({ key: o.key, text: "", dropped: true, reason });
                      };
                      const t = texte(o);
                      const bouts = t ? t.match(/.{1,20}/g) : [];
                      bouts.forEach((b, i) =>
                        setTimeout(
                          () => !coupe && morceau && morceau({ key: o.key, piece: b }),
                          150 * (window.__lent || 1) * (i + 1)
                        )
                      );
                      setTimeout(
                        () => !coupe && res(Object.assign(fin, { text: t })),
                        150 * (window.__lent || 1) * (bouts.length + 1)
                      );
                      return;
                    }
                    enVol.set(o.key, res);
                    // Préparation : elle aussi s'écrit morceau par morceau (événement natif).
                    const tp = echecPrep ? "" : texte(o);
                    (tp ? tp.match(/.{1,20}/g) : []).forEach((b, i) =>
                      setTimeout(
                        () =>
                          enVol.has(o.key) &&
                          morceau &&
                          morceau({ key: o.key, piece: b }),
                        80 * (i + 1)
                      )
                    );
                    setTimeout(() => {
                      if (!enVol.has(o.key)) return;
                      enVol.delete(o.key);
                      res(Object.assign(fin, { text: tp }));
                    }, 600);
                  }),
                cardSummaryDrop: (o) => {
                  window.__drops.push(o.keep);
                  for (const [k, res] of [...enVol])
                    if (!o.keep.includes(k)) {
                      enVol.delete(k);
                      res({ key: k, text: "", dropped: true });
                    }
                  return Promise.resolve();
                },
                cardSummaryRelease: () => {
                  window.__releases++;
                  // Comme le natif : l'écriture en cours est rendue « abandonnée ».
                  if (window.__couperDirect) window.__couperDirect("liberation");
                  return Promise.resolve();
                },
                cardSummaryWarm: (o) => (
                  (window.__warms = (window.__warms || 0) + 1),
                  Promise.resolve()
                ),
              },
            },
          };
        },
        initArg: { etat, echecPrep },
      });
      await r.page.route("**/__qa_feed*", (x) =>
        x.fulfill({ status: 200, contentType: "application/xml", body: rss })
      );
      await r.page.goto(URL_APP);
      await r.page.waitForTimeout(3000);
      return r;
    };
    const OK = {
      engine: true,
      installed: true,
      unmetered: true,
      charging: true,
      powerSave: false,
    };
    const aller = (page, i) =>
      page.evaluate((i) => {
        feedEl.scrollTop = feedEl.children[i].offsetTop;
        onCardChange(true);
      }, i);
    const etatCartes = (page) =>
      page.evaluate(() =>
        [...feedEl.children]
          .filter((el) => el.classList.contains("card") && el.dataset.id)
          .map((el) => {
            const it = cardReg.get(+el.dataset.id);
            const d = el.querySelector(".card__desc");
            return {
              wiki: el.classList.contains("card--learn"),
              ai: el.dataset.ai || "",
              pastille: !!el.querySelector(".card__ai"),
              extrait: !!it && (d ? d.textContent : "") === (it.desc || ""),
            };
          })
      );
    // ✨ du rail sur la carte d'index i : état de la carte et du bouton juste après.
    const etincelle = (page, i) =>
      page.evaluate((i) => {
        const el = feedEl.children[i];
        const n = window.__opens.length;
        sumBtn.click();
        const lbl = el.querySelector(".card__ailbl");
        return {
          ai: el.dataset.ai || "",
          resume: /^Résumé simulé/.test(
            (el.querySelector(".card__desc") || {}).textContent || ""
          ),
          etiquette: !!lbl && !lbl.hidden,
          on: sumBtn.classList.contains("on"),
          busy: sumBtn.classList.contains("busy"),
          presse: sumBtn.getAttribute("aria-pressed"),
          feuille: window.__opens.length > n && !!window.__opens[n].summaryOnly,
        };
      }, i);
    const premiere = (page, pred) =>
      page.evaluate(
        (pred) =>
          [...feedEl.children].findIndex((el, i) => {
            const it = carteResumable(el);
            if (pred === "wiki") return el.classList.contains("card--learn");
            return (
              i > currentIndex() &&
              it &&
              !cardAiCache.has(newsKey(it)) &&
              !cardAiEchecs.has(newsKey(it))
            );
          }),
        pred
      );

    // Le service reçoit cinq articles admissibles et le fil importe ses résultats au retour.
    {
      const { browser, page } = await lancer({ "fluxswipe.cardai.v1": "wifi" }, OK);
      try {
        const r = await page.evaluate(async () => {
          const pont = window.Capacitor.Plugins.InAppBrowser;
          let lot;
          pont.cardSummaryQueue = async (value) => {
            lot = value;
          };
          const cartes = Array.from({ length: 8 }, (_, i) => {
            const el = document.createElement("article");
            el.className = "card";
            el.dataset.id = String(9000 + i);
            cardReg.set(9000 + i, {
              kind: i === 1 ? "learn" : "news",
              title: "Test " + i,
              link: "https://ex.test/arriere-plan/" + i,
            });
            return el;
          });
          feedEl.append(...cartes);
          cardAiMode = true;
          preparerLotArrierePlan(cartes[0]);
          const avecCourante = lot.articles.map((item) => item.title);
          cardAiMode = false;
          const cache = newsKey(cardReg.get(9003));
          const texte =
            "Résumé local préparé pendant que SwiperNews était en arrière-plan.";
          memoResume(cache, texte);
          preparerLotArrierePlan(cartes[0]);
          const wifi = lot.wifiOnly;
          const keys = lot.articles.map((item) => item.key);
          const titres = lot.articles.map((item) => item.title);
          pont.cardSummaryResults = async () => ({ [keys[0]]: texte });
          await recupererLotArrierePlan();
          const importe = cardAiCache.get(keys[0]) === texte;
          cardAiPref = "off";
          preparerLotArrierePlan(cartes[0]);
          return { titres, avecCourante, importe, off: lot.articles.length === 0, wifi };
        });
        if (
          r.avecCourante.join(",") !== "Test 0,Test 2,Test 3,Test 4,Test 5,Test 6" ||
          r.titres.join(",") !== "Test 2,Test 4,Test 5,Test 6" ||
          !r.importe ||
          !r.off ||
          !r.wifi
        ) {
          throw new Error("Lot de résumés invalide " + JSON.stringify(r));
        }
        console.log(
          "arrière-plan : cinq articles admissibles, cache importé et réglage Arrêt respecté"
        );
      } finally {
        await browser.close();
      }
    }

    // Écran déplié : une préparation vide ne doit pas faire sauter la carte suivante.
    {
      const { browser, page } = await lancer(
        { "fluxswipe.cardai.v1": "on", "fluxswipe.cardai.mode.v1": "1" },
        OK,
        RSS_OK,
        true
      );
      try {
        await page.setViewportSize({ width: 924, height: 1224 });
        const cible = await page.evaluate(() => {
          const appels = window.__calls.filter((c) => !c.stream);
          const i = [...feedEl.children].findIndex((el, i) => {
            const it = carteResumable(el);
            return i > currentIndex() && it && appels.some((c) => c.key === newsKey(it));
          });
          if (i < 0) throw new Error("Aucune carte suivante préparée");
          return i;
        });
        await aller(page, cible);
        await page.waitForFunction(
          (i) =>
            feedEl.children[i] === currentCardEl() &&
            currentCardEl().dataset.ai === "sum",
          cible
        );
        console.log(
          "écran déplié : le résumé démarre au swipe après une préparation vide"
        );
      } finally {
        await browser.close();
      }
    }

    // 0. Ouverture à froid, mode résumé déjà actif : le texte de la carte sous les yeux ne
    // doit jamais RECULER (retour d'essai : « le résumé de la première carte saute au début »).
    {
      const { browser, page, errors } = await lancer(
        { "fluxswipe.cardai.v1": "on", "fluxswipe.cardai.mode.v1": "1" },
        OK
      );
      await page.waitForTimeout(5000);
      const tr = await page.evaluate(() => window.__trace);
      let reculs = 0;
      for (let i = 1; i < tr.length; i++) {
        const [ida, aia, ta] = tr[i - 1].v.split("|");
        const [idb, aib, tb] = tr[i].v.split("|");
        if (
          ida === idb &&
          aia === "flux" &&
          ta &&
          !/préparation/.test(ta) &&
          !tb.startsWith(ta.slice(0, Math.min(ta.length, 30)))
        )
          reculs++;
        if (
          ida === idb &&
          aia === "flux" &&
          aib === "flux" &&
          tb.length < ta.length &&
          !/préparation/.test(ta)
        )
          reculs++;
      }
      console.log(
        `ouverture en mode résumé : ${tr.length} états, reculs ${reculs} (attendu 0)`
      );
      if (process.env.QA_TRACE)
        for (const x of tr) console.log("  " + x.t + " " + x.v.slice(0, 90));
      console.log(
        `demandes : ${JSON.stringify(await page.evaluate(() => window.__calls.map((c) => c.title + (c.stream ? " (direct)" : ""))))}`
      );
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 0 bis. Réouverture TARDIVE (fil en mémoire au-delà de 30 min), mode résumé actif :
    // le fil se renouvelle, et la première carte neuve ne doit afficher qu'UN résumé,
    // sans jamais reculer ni changer d'article sous les yeux.
    {
      const { browser, page, errors } = await lancer(
        { "fluxswipe.cardai.v1": "on", "fluxswipe.cardai.mode.v1": "1" },
        OK
      );
      await page.waitForTimeout(3000);
      // Lot neuf, sources plus ou moins lentes (comme un réseau mobile).
      await page.evaluate((rss) => {
        let n = 0;
        window.__rss = async (u) => {
          const d = [150, 600, 1200, 2200, 3200, 5000, 7000][n++ % 7];
          await new Promise((r) => setTimeout(r, d));
          const h =
            Math.abs([...u].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % 97;
          return rss
            .replace(/Actu (\d+)/g, (m, i) => `Neuve ${h}-${i}`)
            .replace(/a(\d+)<\/link>/g, (m, i) => `n${h}-${i}</link>`)
            .replace(
              /<pubDate>[^<]*/g,
              () => "<pubDate>" + new Date(Date.now() - h * 60e3).toUTCString()
            );
        };
      }, RSS_OK);
      await page.evaluate(() => {
        window.__lent = 12; // un vrai modèle sur téléphone : une dizaine de secondes
        lastNewsLoad = Date.now() - 2 * 3600e3;
        window.__trace.length = 0;
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "hidden",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "visible",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(20000);
      const tr = await page.evaluate(() => window.__trace);
      const ids = [...new Set(tr.map((x) => x.v.split("|")[0]).filter(Boolean))];
      let reculs = 0;
      for (let i = 1; i < tr.length; i++) {
        const [ida, aia, ta] = tr[i - 1].v.split("|");
        const [idb, aib, tb] = tr[i].v.split("|");
        if (
          ida === idb &&
          aia === "flux" &&
          aib === "flux" &&
          !/préparation/.test(ta) &&
          tb.length < ta.length
        )
          reculs++;
        if (ida === idb && aia && !aib) reculs++;
      }
      // La carte neuve ne montre JAMAIS son extrait avant le résumé : elle part directement
      // en préparation (pas de « affiche, retire, remet » sur la 1re carte).
      const neuve = ids[ids.length - 1];
      const etats = tr
        .filter((x) => x.v.split("|")[0] === neuve)
        .map((x) => x.v.split("|")[1] || "extrait");
      console.log(
        `réouverture tardive en mode résumé : ancienne carte puis ${ids.length - 1} carte neuve (attendu 1), états de la carte neuve ${[...new Set(etats)].join(" → ")} (attendu flux → sum), reculs ${reculs} (attendu 0), écritures en direct ${await page.evaluate(() => window.__calls.filter((c) => c.stream).length)}`
      );
      if (process.env.QA_TRACE)
        for (const x of tr) console.log("  " + x.t + " " + x.v.slice(0, 90));
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 0 ter. Arrière-plan PENDANT l'écriture, retour rapide (fil encore frais) : la carte
    // garde son texte, ne repasse jamais par l'extrait, et l'écriture reprend.
    {
      const { browser, page, errors } = await lancer(
        { "fluxswipe.cardai.v1": "on", "fluxswipe.cardai.mode.v1": "1" },
        OK
      );
      await page.evaluate(() => {
        window.__lent = 6;
      });
      await page.waitForTimeout(600);
      await page.evaluate(() => {
        delete window.__couperDirect;
        const el = currentCardEl(),
          it = cardReg.get(+el.dataset.id);
        cardAiCache.delete(newsKey(it));
        delete el.dataset.ai;
        cardAiCarte = null;
        planifierResumes(el);
      });
      await page.waitForTimeout(3000);
      await page.evaluate(() => {
        window.__trace.length = 0;
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "hidden",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "visible",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(9000);
      const tr = await page.evaluate(() => window.__trace);
      const etats = [...new Set(tr.map((x) => x.v.split("|")[1] || "extrait"))];
      console.log(
        `arrière-plan pendant l'écriture : états ${etats.join(" → ")} (attendu flux → sum, jamais l'extrait)`
      );
      if (process.env.QA_TRACE)
        for (const x of tr) console.log("  " + x.t + " " + x.v.slice(0, 90));
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 1. Par défaut : rien ne part, et le ✨ ouvre la feuille du lecteur comme avant.
    {
      const { browser, page, errors } = await lancer({}, OK);
      await page.waitForTimeout(2500);
      const n = await page.evaluate(() => window.__calls.length);
      const e = await etincelle(page, 0);
      console.log(
        `réglage par défaut (${await page.evaluate(() => cardAiPref)}) : ${n} demande(s) · ✨ → feuille du lecteur ${e.feuille}, carte inchangée ${!e.ai}`
      );
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // Le bouton d'une vidéo pilote aussi le mode du fil, y compris après un swipe.
    {
      const ids = ["abcdefghijk", "lmnopqrstuv"];
      const rss = RSS_OK.replace(
        /https:\/\/ex\.test\/a([01])<\/link>/g,
        (_, i) => `https://www.youtube.com/watch?v=${ids[i]}</link>`
      );
      const { browser, page } = await lancer({ "fluxswipe.cardai.v1": "on" }, OK, rss);
      try {
        await page.waitForFunction((id) => videoIdOf(currentItem()) === id, ids[0]);
        await page.locator("#sumBtn").click();
        await page.waitForFunction(() => currentCardEl().dataset.ai === "sum");
        const seconde = await page.evaluate((id) => {
          return [...feedEl.children].findIndex(
            (el) => videoIdOf(cardReg.get(+el.dataset.id)) === id
          );
        }, ids[1]);
        if (seconde < 0) throw new Error("Seconde carte YouTube absente du fil");
        await aller(page, seconde);
        await page.waitForFunction(
          (id) => videoIdOf(currentItem()) === id && currentCardEl().dataset.ai === "sum",
          ids[1]
        );
        await page.locator("#sumBtn").click();
        const correct = await page.evaluate((ids) => {
          return (
            !window.__opens.length &&
            ids.every((id) => window.__calls.some((c) => c.videoId === id)) &&
            sumBtn.getAttribute("aria-pressed") === "false" &&
            currentCardEl().dataset.ai !== "sum"
          );
        }, ids);
        if (!correct)
          throw new Error("Le bouton YouTube ne pilote pas le résumé sur la carte");
        console.log(
          "YouTube : activation, résumé automatique au swipe et retour aux extraits"
        );
      } finally {
        await browser.close();
      }
    }
    // 2. Activé : le ✨ est l'interrupteur du MODE résumé, pour tout le fil.
    {
      const { browser, page, errors } = await lancer({ "fluxswipe.cardai.v1": "on" }, OK);
      await page.waitForTimeout(1500);
      const cartes = await etatCartes(page);
      console.log(
        `après préparation : demandes ${JSON.stringify(await page.evaluate(() => window.__calls.map((c) => c.title + (c.stream ? " (direct)" : ""))))} · toutes sur l'extrait ${cartes.every((c) => c.extrait)} · pastille ${cartes.filter((c) => c.pastille).length} (attendu 0)`
      );
      const carte = (i) =>
        page.evaluate((i) => {
          const el = feedEl.children[i];
          const d = el.querySelector(".card__desc");
          return {
            ai: el.dataset.ai || "",
            txt: d ? d.textContent : "",
            resume: /^Résumé simulé.*Voilà\.$/.test(d ? d.textContent : ""),
            on: sumBtn.classList.contains("on"),
            busy: sumBtn.classList.contains("busy"),
            minH: d ? d.dataset.res || "" : "",
            // Le liseré (bord du paragraphe) n'occupe que la hauteur du texte, jamais la réserve.
            lisere: d ? d.offsetHeight <= d.scrollHeight + 2 : true,
            titre: Math.round(
              el.querySelector(".card__title").getBoundingClientRect().top
            ),
          };
        }, i);
      // Carte 1, préparée : ✨ active le mode, résumé immédiat.
      await aller(page, 1);
      const a = await etincelle(page, 1);
      console.log(
        `✨ sur une carte préparée : état ${a.ai}, résumé ${a.resume}, étiquette ${a.etiquette}, ✨ enfoncé ${a.on}, feuille ${a.feuille} · mode mémorisé ${await page.evaluate(() => localStorage.getItem("fluxswipe.cardai.mode.v1"))} · modèle préchargé ${await page.evaluate(() => window.__warms || 0)} fois`
      );
      // Swipe vers une carte NON préparée : elle se résume toute seule.
      const i2 = await premiere(page, "neuve");
      await aller(page, i2);
      const tout = await carte(i2);
      await page.waitForTimeout(450);
      const pendant = await carte(i2);
      await page.waitForTimeout(600);
      const pendant2 = await carte(i2); // toujours en écriture
      await page.waitForTimeout(1600);
      const fin = await carte(i2);
      const cale = await page.evaluate(
        (i) => !!feedEl.children[i].querySelector(".card__aires"),
        i2
      );
      console.log(
        `swipe en mode résumé, carte non préparée : à l'arrivée « ${tout.txt.slice(0, 30)} » (${tout.ai || "extrait"}) · après 450 ms : ${pendant.ai}, « ${pendant.txt.slice(0, 30)} », hauteur tenue ${!!pendant.minH}, liseré à la hauteur du texte ${pendant.lisere && fin.lisere}, ✨ respire ${pendant.busy} · à la fin : ${fin.ai}, résumé complet ${fin.resume}, ✨ enfoncé ${fin.on} · titre immobile pendant l'écriture ${pendant.titre === pendant2.titre} (${pendant.titre} → ${pendant2.titre} px, ${pendant2.ai}) · réserve refermée à la fin ${!cale}`
      );
      // Arrivée sur une carte dont la préparation est EN COURS : on l'attend, sans la relancer.
      const ip = await premiere(page, "neuve");
      await aller(page, ip - 1);
      await page.waitForTimeout(650); // préparation (400 ms) lancée, à moitié écrite (600 ms)
      const enCours = await page.evaluate((i) => {
        const it = carteResumable(feedEl.children[i]);
        return it ? cardAiPrep.has(newsKey(it)) : false;
      }, ip);
      const d0 = await page.evaluate(() => window.__calls.filter((c) => c.stream).length);
      await aller(page, ip);
      const att = await carte(ip);
      await page.waitForTimeout(900);
      const att2 = await carte(ip);
      const d1 = await page.evaluate(() => window.__calls.filter((c) => c.stream).length);
      console.log(
        `arrivée pendant la préparation (en cours : ${enCours}) : à l'arrivée ${att.ai} « ${att.txt.slice(0, 40)} » (texte déjà écrit visible : ${/^Résumé simulé/.test(att.txt)}) · puis ${att2.ai}, résumé ${att2.resume} · écritures en direct relancées ${d1 - d0} (attendu 0) · ${(await page.evaluate(() => texteMesures())).replace(/^.*(Dernier ✨)/, "$1")}`
      );
      // Écriture INTERROMPUE en plein milieu (retour d'essai : « ça apparaît, puis de
      // nouveau en préparation, puis ça revient ») : la carte garde le texte déjà écrit.
      const ic = await page.evaluate(() => {
        for (let i = currentIndex() + 1; i < feedEl.children.length; i++) {
          const it = carteResumable(feedEl.children[i]);
          if (it && !cardAiCache.has(newsKey(it)) && !cardAiPrep.has(newsKey(it)))
            return i;
        }
        return -1;
      });
      if (ic >= 0) {
        await aller(page, ic);
        await page.waitForTimeout(800); // 350 ms d'attente + quelques morceaux écrits
        const avant = await carte(ic);
        await page.evaluate(
          () => window.__couperDirect && window.__couperDirect("priorite")
        );
        await page.waitForTimeout(60);
        const juste = await carte(ic);
        await page.waitForTimeout(2500);
        const ensuite = await carte(ic);
        console.log(
          `écriture interrompue : avant « ${avant.txt.slice(0, 24)} » · juste après « ${juste.txt.slice(0, 24)} » (${juste.ai}) · jamais repassée par « en préparation » ${!/préparation/.test(juste.txt)} · à la fin ${ensuite.ai}, résumé ${ensuite.resume}`
        );
        console.log(
          `  historique : ${(await page.evaluate(() => texteHistorique())).split("\n").slice(0, 3).join(" | ")}`
        );
      } else console.log("écriture interrompue : aucune carte libre pour le test");
      // Retour sur la carte 1 : toujours son résumé.
      await aller(page, 1);
      const retour = await carte(1);
      console.log(`retour sur la carte 1 : ${retour.ai}, résumé ${retour.resume}`);
      // Résumé trop long pour la carte : coupé à la dernière phrase qui tient, jamais sur « … ».
      const long = await page.evaluate(() => {
        const el = currentCardEl(),
          it = cardReg.get(+el.dataset.id),
          k = newsKey(it);
        const ph =
          "Une phrase assez longue pour remplir plusieurs lignes de la carte sans peine.";
        cardAiCache.set(k, Array(14).fill(ph).join(" "));
        el.dataset.ai = "sum";
        afficherResume(el, it);
        const d = el.querySelector(".card__desc");
        return {
          tient: d.scrollHeight <= d.clientHeight + 2,
          fin: d.textContent.slice(-12),
          phrases: d.textContent.split(". ").length,
        };
      });
      console.log(
        `résumé trop long : tient dans la carte ${long.tient}, finit sur une phrase complète ${/\.$/.test(long.fin)} (${long.phrases} phrases gardées sur 14)`
      );
      // Défilement rapide en mode : aucune écriture lancée pour les cartes effleurées.
      const n0 = await page.evaluate(() => window.__calls.filter((c) => c.stream).length);
      const debut = await premiere(page, "neuve");
      for (let i = debut; i < debut + 5; i++) {
        await aller(page, i);
        await page.waitForTimeout(150);
      }
      const n1 = await page.evaluate(() => window.__calls.filter((c) => c.stream).length);
      console.log(
        `défilement rapide sur 5 cartes en mode résumé : ${n1 - n0} écriture(s) lancée(s) (attendu 0)`
      );
      await page.waitForTimeout(2500);
      // Échec en mode : extrait gardé, message, le mode reste actif.
      // Avec deux cartes d'avance, toutes les actus du banc sont déjà prêtes : on en
      // « oublie » une plus loin, et le faux modèle ne saura pas la résumer.
      const i3 = await page.evaluate(() => {
        const kids = [...feedEl.children];
        for (let i = 0; i < kids.length; i++) {
          if (Math.abs(i - currentIndex()) < 2) continue;
          const it = carteResumable(kids[i]);
          if (it && !cardAiPrep.has(newsKey(it))) {
            cardAiCache.delete(newsKey(it));
            window.__echec.add(it.title);
            return i;
          }
        }
        return -1;
      });
      await aller(page, i3);
      await page.waitForTimeout(1200);
      const ech = await page.evaluate((i) => {
        const el = feedEl.children[i],
          it = cardReg.get(+el.dataset.id);
        return {
          ai: el.dataset.ai,
          extrait: el.querySelector(".card__desc").textContent === it.desc,
          toast: document.getElementById("toast").textContent,
          mode: cardAiMode,
          on: sumBtn.classList.contains("on"),
        };
      }, i3);
      console.log(
        `article impossible à résumer en mode : état ${ech.ai}, extrait ${ech.extrait}, message « ${ech.toast} », mode toujours actif ${ech.mode}, ✨ enfoncé ${ech.on}`
      );
      // Wikipédia : ✨ garde la feuille du lecteur, le mode n'est pas touché.
      const iw = await premiere(page, "wiki");
      await aller(page, iw);
      const w = await etincelle(page, iw);
      console.log(
        `carte Wikipédia, ✨ → feuille du lecteur ${w.feuille}, carte inchangée ${!w.ai}, mode toujours actif ${await page.evaluate(() => cardAiMode)}`
      );
      // Relancement : le mode est gardé, la carte affichée se résume.
      await page.reload();
      await page.waitForTimeout(4000);
      // La reprise de lecture ramène sur la dernière carte lue (ici Wikipédia) : on va sur
      // une carte d'actu, comme le ferait le doigt.
      const ia = await page.evaluate(() =>
        [...feedEl.children].findIndex((el) => carteResumable(el))
      );
      await aller(page, ia);
      await page.waitForTimeout(2000);
      const apres = await page.evaluate(() => {
        const el = currentCardEl();
        return {
          mode: cardAiMode,
          ai: el.dataset.ai || "",
          on: sumBtn.classList.contains("on"),
        };
      });
      console.log(
        `après relancement : mode ${apres.mode}, carte affichée ${apres.ai}, ✨ enfoncé ${apres.on}`
      );
      // ✨ sur une carte d'actu : mode coupé, tout revient à l'extrait.
      await aller(page, 1);
      const off = await etincelle(page, 1);
      const reste = (await etatCartes(page)).filter((c) => c.ai && c.ai !== "").length;
      console.log(
        `✨ pour quitter le mode : état ${off.ai || "extrait"}, ✨ relâché ${!off.on}, cartes encore résumées ${reste}, mode mémorisé ${await page.evaluate(() => localStorage.getItem("fluxswipe.cardai.mode.v1"))}`
      );
      await page.evaluate(() => openArticle("https://ex.test/a1", "x"));
      console.log(
        `libérations après ouverture d'un article : ${await page.evaluate(() => window.__releases)}`
      );
      console.log(`mesures : ${await page.evaluate(() => texteMesures())}`);
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 3. « Wi-Fi et en charge » sur réseau facturé : pas de préparation, mais ✨ résume quand même.
    {
      const { browser, page, errors } = await lancer(
        { "fluxswipe.cardai.v1": "wifi" },
        Object.assign({}, OK, { unmetered: false })
      );
      await page.waitForTimeout(2500);
      const n = await page.evaluate(() => window.__calls.length);
      const e = await etincelle(page, 0);
      console.log(
        `Wi-Fi et en charge, réseau facturé : ${n} préparation(s) · ✨ → état ${e.ai}, feuille ${e.feuille}`
      );
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 4. Modèle absent : ✨ garde la feuille du lecteur (qui propose le téléchargement).
    {
      const { browser, page, errors } = await lancer(
        { "fluxswipe.cardai.v1": "on" },
        Object.assign({}, OK, { installed: false })
      );
      await page.waitForTimeout(2000);
      const e = await etincelle(page, 0);
      console.log(
        `modèle absent : ${await page.evaluate(() => window.__calls.length)} demande(s), ✨ → feuille du lecteur ${e.feuille}, carte inchangée ${!e.ai}`
      );
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
    // 5. Stockage abîmé.
    {
      const { browser, page, errors } = await lancer(
        {
          "fluxswipe.cardai.v1": "{x",
          "fluxswipe.cardai.cache.v2": "[1,2",
          "fluxswipe.cardai.mesures.v1": '{"a":1}',
          "fluxswipe.cardai.touchers.v1": "null",
        },
        OK
      );
      const r = await page.evaluate(() => ({
        pref: cardAiPref,
        n: feedEl.children.length,
      }));
      console.log(`stockage abîmé : réglage=${r.pref}, ${r.n} cartes`);
      console.log(`erreurs : ${JSON.stringify(errors)}`);
      await browser.close();
    }
  },
};

const which = process.argv[2];
if (!scenarios[which]) {
  console.log("scénarios :", Object.keys(scenarios).join(", "));
  process.exit(1);
}
scenarios[which]().catch((e) => {
  console.error(e);
  process.exit(1);
});
