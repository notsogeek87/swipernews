const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");

async function preparer(pref, powerSave) {
  const demandes = [];
  let minuteur;
  const children = [..."AABBCDEFGHIJK"];
  const ctx = {
    feedEl: { children },
    currentIndex: () => 0,
    currentCardEl: () => ({ dataset: {} }),
    carteResumable: (el) => el,
    newsKey: (it) => it,
    cardAiCarte: "A",
    cardAiPref: pref,
    cardAiMode: false,
    cardAiEtat: {},
    cardAiFlux: null,
    cardAiT: null,
    cardAiUtilise: false,
    ecouteActive: false,
    document: { visibilityState: "visible" },
    pontResume: () => ({}),
    etatResume: async () => ({
      engine: true,
      installed: true,
      unmetered: true,
      charging: true,
      powerSave,
    }),
    cardAiDispo: () => true,
    setCardAiMode: (on) => (ctx.cardAiMode = on),
    modeResumeActif: () => ctx.cardAiMode,
    appliquerMode: () => {},
    noterDiag: () => {},
    clearTimeout: () => {},
    setTimeout: (fn) => (minuteur = fn),
    cardAiCache: new Set("AB"),
    cardAiEchecs: new Set("C"),
    cardAiPrepEchecs: new Set("D"),
    cardAiEnVol: new Set("E"),
    cardAiPrep: new Map(),
    cardAiEcrit: new Map(),
    ecouterMorceaux: () => {},
    demanderResume: async (_, it) => {
      demandes.push(it);
      return { dropped: true };
    },
  };
  const fonction = (nom) => {
    const debut = html.indexOf(nom);
    return html.slice(debut, html.indexOf("\n}", debut) + 2);
  };
  vm.runInNewContext(
    [
      html.match(/const CARD_AI_DWELL_MS=.*/)[0],
      fonction("async function preparerResumes()"),
      fonction("function resumeDansCarte()"),
      "resumeDansCarte()",
    ].join("\n"),
    ctx
  );
  await minuteur();
  return demandes;
}

test("activer le mode sur une carte en cache prépare la suite sans swipe", async () => {
  assert.deepEqual(await preparer("on", false), [..."FGHI"]);
});

test("l’économiseur laisse Toujours actif pendant la lecture", async () => {
  assert.deepEqual(await preparer("on", true), [..."FGHI"]);
  assert.deepEqual(await preparer("wifi", true), []);
  assert.deepEqual(await preparer("wifi", false), [..."FGHI"]);
});
