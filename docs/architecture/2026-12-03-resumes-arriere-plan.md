# Résumés du fil Android en arrière-plan

La WebView transmet les cinq prochains articles admissibles à Android pendant
que le fil est visible. Le lot inclut aussi l’article affiché si le mode résumé
est actif et que son résumé manque. Les textes en cache sont ignorés.

```js
await InAppBrowser.cardSummaryQueue({
  articles, // { key, title, link, excerpt, videoId }
  lang: "fr",
  maxChars,
  wifiOnly: true,
});
```

À la mise en pause de l’activité, le plugin libère le moteur du fil. Si le
modèle est installé et les conditions du réglage sont satisfaites, il lance
`CardSummaryService`. Le service utilise le moteur de résumé local et traite
les articles séquentiellement. Sa notification et son verrou CPU sont
temporaires. Les résumés terminés sont stockés sur l’appareil.

Au retour, Android arrête le service et la WebView importe les résultats dans
le cache du fil. La préparation ordinaire reprend sur cette base. Si Android
refuse le lancement du service, le fil reprend aussi au retour. Le lecteur et
le mode écoute gardent chacun leur propre file.
