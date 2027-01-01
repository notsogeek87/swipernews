package eu.lielu.news;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import androidx.activity.result.ActivityResult;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Pont JS → natif du navigateur intégré — et, depuis {@link #syncBackgroundFeeds}
 * et {@link #setBackgroundNotifications}, de la vérification en arrière-plan
 * (voir {@link NewsCheckWorker}). Même plugin, pas un second : les deux
 * partagent déjà le même point d'entrée côté web ({@code Capacitor.Plugins.InAppBrowser}),
 * ouvrir un second plugin pour deux méthodes n'aurait rien apporté.
 *
 * <p>Côté web, {@code index.html} appelle
 * {@code Capacitor.Plugins.InAppBrowser.open({url, title})} : c'est le seul
 * point d'entrée. Hors app packagée le plugin n'existe pas, et le lien garde
 * son comportement de navigateur (target=_blank) — voir {@code openArticle}.
 */
@CapacitorPlugin(name = "InAppBrowser", permissions = {
    @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
})
public class InAppBrowserPlugin extends Plugin {
    @PluginMethod
    public void syncWidget(PluginCall call) {
        JSArray articles = call.getArray("articles");
        if (android.os.Build.VERSION.SDK_INT >= 31 && articles != null) {
            NewsWidget.save(getContext(), articles);
        }
        call.resolve();
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (!InAppBrowserActivity.isWebUrl(url)) {
            call.reject("URL invalide");
            return;
        }
        Activity activity = getActivity();
        Intent intent = new Intent(activity, InAppBrowserActivity.class);
        intent.putExtra(InAppBrowserActivity.EXTRA_URL, url);
        intent.putExtra(InAppBrowserActivity.EXTRA_TITLE, call.getString("title", ""));
        // Réglage porté par le web (localStorage) et transmis à chaque ouverture :
        // le natif ne garde aucun état de préférence de son côté.
        intent.putExtra(InAppBrowserActivity.EXTRA_HIDE_CMP,
            Boolean.TRUE.equals(call.getBoolean("hideCmp", Boolean.TRUE)));
        // Blocage des pubs : FALSE par défaut, contrairement aux bandeaux — il
        // s'active sciemment (voir adsPref dans index.html).
        intent.putExtra(InAppBrowserActivity.EXTRA_BLOCK_ADS,
            Boolean.TRUE.equals(call.getBoolean("blockAds", Boolean.FALSE)));
        intent.putExtra(InAppBrowserActivity.EXTRA_VIDEO_ID, call.getString("videoId", ""));
        intent.putExtra(InAppBrowserActivity.EXTRA_SUMMARY_ONLY,
            Boolean.TRUE.equals(call.getBoolean("summaryOnly", Boolean.FALSE)));
        intent.putExtra(InAppBrowserActivity.EXTRA_READER,
            Boolean.TRUE.equals(call.getBoolean("reader", Boolean.FALSE)));
        // Habillage du mode lecture (taille du texte, fond). Deux chaînes courtes,
        // validées côté activité : le natif ne fait que les relayer au script.
        intent.putExtra(InAppBrowserActivity.EXTRA_READER_SIZE, call.getString("readerSize", "m"));
        intent.putExtra(InAppBrowserActivity.EXTRA_READER_THEME, call.getString("readerTheme", "dark"));
        // Couleurs de l'habillage actif (Flamme, Bleuté, Sobre ; sombre ou clair),
        // lues par le web dans ses variables CSS : la feuille de résumé les reprend
        // au lieu de recopier ici une palette qui divergerait au premier nouveau
        // thème. Une valeur invalide est écartée (repli sur Flamme côté activité).
        final String appTheme = call.getString("theme", "");
        if (SummaryTheme.isValid(appTheme)) {
            intent.putExtra(InAppBrowserActivity.EXTRA_APP_THEME, appTheme);
        }
        final String sysVoice = call.getString("sysVoice", "");
        if (sysVoice != null && sysVoice.matches("[A-Za-z0-9_.\\-]{1,80}")) {
            intent.putExtra(InAppBrowserActivity.EXTRA_SYS_VOICE, sysVoice);
        }
        cardAiBackground = null; // Le lecteur utilise le même moteur de résumé.
        activity.startActivity(intent);
        // API 34+ : l'animation est déclarée par l'activité entrante elle-même.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            activity.overridePendingTransition(R.anim.reader_in, R.anim.reader_hold);
        }
        call.resolve();
    }

    /**
     * Feuille de partage du système : celle du téléphone, avec ses applications.
     *
     * <p>La WebView d'Android n'implémente pas {@code navigator.share} — dans
     * l'APK, le partage retombait donc sur le menu de repli d'{@code index.html},
     * une grille de cinq services web codés en dur. C'est pourtant la seule
     * plateforme où l'appareil sait faire mieux : {@code ACTION_SEND} propose
     * tout ce qui est installé, dans l'ordre des habitudes de l'utilisateur.
     */
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("rien à partager");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("activité indisponible");
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        // EXTRA_SUBJECT : l'objet du courriel, ignoré par les messageries.
        if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
        send.putExtra(Intent.EXTRA_TEXT, text);
        try {
            activity.startActivity(
                Intent.createChooser(send, activity.getString(R.string.share_chooser)));
        } catch (ActivityNotFoundException e) {
            call.reject("aucune application de partage");   // le web reprend la main
            return;
        }
        call.resolve();
    }

    /**
     * Enregistre un fichier via le sélecteur système (Storage Access Framework).
     *
     * <p>L'export des sources (OPML, JSON) reposait sur un {@code <a download>}
     * et une URL {@code blob:}. Ça marche dans un navigateur ; pas ici. La
     * WebView d'Android n'implémente pas l'attribut {@code download}, ne sait
     * pas naviguer vers une URL {@code blob:}, et Capacitor s'en lave
     * explicitement les mains ({@code Bridge.launchIntent} rend {@code false}
     * pour les schémas {@code data} et {@code blob}). Sans {@code DownloadListener}
     * sur la WebView du pont — il n'y en a que sur celle du lecteur d'articles —
     * le clic ne produisait donc rien du tout, et le toast « Sources exportées »
     * mentait.
     *
     * <p>{@code ACTION_CREATE_DOCUMENT} — pas {@code ACTION_SEND} : la première
     * version passait par une feuille de PARTAGE (fichier écrit dans le cache de
     * l'app, exposé via {@code FileProvider}), qui propose des applications à qui
     * ENVOYER le fichier mais n'enregistre nulle part par elle-même — exactement
     * le symptôme remonté (« impossible de vraiment l'enregistrer », selon les
     * apps installées, jamais un simple choix de dossier). Le sélecteur SAF est le
     * vrai dialogue « Enregistrer » du système : Téléchargements, stockage de
     * l'appareil, Drive…, et l'écriture se fait par flux directement dans l'URI
     * choisie, sans rien laisser sur le disque de l'app.
     */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        String mime = call.getString("mime", "application/octet-stream");
        if (name == null || data == null || name.trim().isEmpty()) {
            call.reject("fichier vide");
            return;
        }
        // Le nom vient du web : n'en garder que la dernière composante, pour
        // qu'un « ../ » ne puisse pas désigner un fichier hors du dossier.
        name = new File(name).getName();
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("activité indisponible");
            return;
        }
        // Un export déjà enregistré sous ce nom est ÉCRASÉ sur place : le
        // sélecteur crée toujours un nouveau fichier (« nom (1).opml »), donc
        // les exports s'accumulaient. Si l'ancien emplacement n'est plus
        // accessible (fichier supprimé, droit perdu), on retombe sur le sélecteur.
        SharedPreferences sp = getContext().getSharedPreferences(EXPORT_PREFS, Context.MODE_PRIVATE);
        String known = sp.getString(EXPORT_KEY + name, null);
        if (known != null) {
            try {
                if (writeTo(Uri.parse(known), data)) {
                    call.resolve();
                    return;
                }
            } catch (Exception ignored) {
                // repli sur le sélecteur
            }
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "handleSaveFileResult");
        } catch (ActivityNotFoundException e) {
            call.reject("aucune application pour enregistrer le fichier");
        }
    }

    /** Callback de {@link #saveFile}, une fois l'emplacement choisi (ou l'annulation). */
    @ActivityCallback
    private void handleSaveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
            || result.getData().getData() == null) {
            call.reject("annulé");
            return;
        }
        String data = call.getString("data");
        Uri uri = result.getData().getData();
        try {
            if (!writeTo(uri, data)) {
                call.reject("écriture impossible");
                return;
            }
            try {
                getContext().getContentResolver().takePersistableUriPermission(uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                String name = new File(call.getString("name", "")).getName();
                getContext().getSharedPreferences(EXPORT_PREFS, Context.MODE_PRIVATE)
                    .edit().putString(EXPORT_KEY + name, uri.toString()).apply();
            } catch (SecurityException ignored) {
                // pas de droit durable : le prochain export repassera par le sélecteur
            }
            call.resolve();
        } catch (IOException e) {
            String msg = e.getMessage();
            call.reject(msg == null ? "écriture impossible" : msg);
        }
    }

    private static final String EXPORT_PREFS = "export_files";
    private static final String EXPORT_KEY = "uri:";

    /** Écrit en TRONQUANT ("wt") : sans cela, un fichier plus court garde la fin de l'ancien. */
    private boolean writeTo(Uri uri, String data) throws IOException {
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (os == null) return false;
            os.write(data.getBytes(StandardCharsets.UTF_8));
            return true;
        }
    }

    /**
     * Télécharge une liste de blocage et remplace le cache local.
     *
     * <p>Sur un fil séparé : la liste pèse plus d'un mégaoctet et le pont
     * Capacitor s'exécute sur le fil principal — la télécharger là gèlerait le
     * fil pendant tout le transfert.
     */
    @PluginMethod
    public void syncBlocklist(PluginCall call) {
        String url = call.getString("url");
        new Thread(() -> {
            try {
                int count = BlocklistStore.sync(getContext(), url);
                JSObject res = new JSObject();
                res.put("count", count);
                call.resolve(res);
            } catch (Exception e) {
                String msg = e.getMessage();
                call.reject(msg == null ? "téléchargement impossible" : msg);
            }
        }, "blocklist-sync").start();
    }

    /** Revient à la seule liste intégrée. */
    @PluginMethod
    public void clearBlocklist(PluginCall call) {
        if (BlocklistStore.clear(getContext())) call.resolve();
        else call.reject("cache non supprimable");
    }

    /**
     * Hauteur, en px CSS, de ce que le système dessine PAR-DESSUS le haut
     * ({@code top}) et PAR-DESSOUS le bas ({@code bottom}) de la WebView : côté
     * haut, barre d'état et poinçon/encoche de caméra ; côté bas, barre de
     * navigation et, sur un grand écran déplié, la barre des tâches (voir
     * {@link #bottomOverlapDp}).
     *
     * <p>Pourquoi le natif et pas {@code env(safe-area-inset-top/bottom)} : sur une
     * WebView Android qui s'étend sous les barres système (bord à bord, imposé
     * depuis {@code targetSdk 35}), cet inset CSS ne décrit que la découpe
     * d'écran, et plusieurs versions de WebView le rapportent tout simplement à
     * zéro. Le haut de la barre d'outils se retrouve alors sous le poinçon —
     * qui, centré, tombe pile sur un bouton.
     *
     * <p>La valeur rendue est un CHEVAUCHEMENT, jamais l'inset brut : on
     * retranche la position à l'écran de la WebView. Si une couche quelconque
     * (Capacitor, un thème, une future version d'Android) a déjà décalé la
     * WebView sous la barre d'état, la réponse est 0 et le web ne réserve rien —
     * sans quoi on compterait la marge deux fois, et la barre descendrait d'une
     * hauteur de barre d'état pour rien.
     *
     * <p>Lu sur le fil principal (accès à une vue), et rendu en px CSS : avec
     * {@code width=device-width, initial-scale=1}, 1 px CSS = 1 dp.
     */
    @PluginMethod
    public void systemInsets(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("pas d'activité");
            return;
        }
        activity.runOnUiThread(() -> {
            JSObject res = new JSObject();
            res.put("top", topOverlapDp(activity));
            res.put("bottom", bottomOverlapDp(activity));
            call.resolve(res);
        });
    }

    private int topOverlapDp(Activity activity) {
        try {
            android.view.View view = getBridge() != null ? getBridge().getWebView() : null;
            if (view == null) view = activity.getWindow().getDecorView();
            android.view.WindowInsets insets = view.getRootWindowInsets();
            if (insets == null) return 0;
            int top;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                top = insets.getInsets(
                    android.view.WindowInsets.Type.statusBars()
                        | android.view.WindowInsets.Type.displayCutout()).top;
            } else {
                top = insets.getSystemWindowInsetTop();
            }
            int[] pos = new int[2];
            view.getLocationOnScreen(pos);
            int overlap = Math.max(0, top - Math.max(0, pos[1]));
            float density = activity.getResources().getDisplayMetrics().density;
            if (density <= 0) return 0;
            return Math.round(overlap / density);
        } catch (Exception e) {
            return 0;   // aucune raison de faire échouer le fil pour une marge
        }
    }

    /**
     * Symétrique de {@link #topOverlapDp} pour le bas : ce que le système
     * dessine PAR-DESSOUS le bas de la WebView — barre de navigation, et sur
     * un grand écran déplié (Z Fold, tablette), la barre des tâches Samsung,
     * qui vit dans le même groupe d'insets et reste affichée en permanence
     * (réglage système, hors de portée de l'app).
     *
     * <p>Repéré en PAYSAGE sur un tel écran seulement : {@code
     * env(safe-area-inset-bottom)} évite déjà correctement la barre des
     * tâches en portrait, mais pas dans cette orientation, où le fil se
     * dessine visiblement dessous (visible par transparence). Même mesure de
     * CHEVAUCHEMENT que le haut — jamais l'inset brut — pour ne rien compter
     * en double là où l'inset CSS est déjà bon.
     */
    private int bottomOverlapDp(Activity activity) {
        try {
            android.view.View view = getBridge() != null ? getBridge().getWebView() : null;
            if (view == null) view = activity.getWindow().getDecorView();
            android.view.WindowInsets insets = view.getRootWindowInsets();
            if (insets == null) return 0;
            int bottom;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                bottom = insets.getInsets(android.view.WindowInsets.Type.navigationBars()).bottom;
            } else {
                bottom = insets.getSystemWindowInsetBottom();
            }
            int[] pos = new int[2];
            view.getLocationOnScreen(pos);
            int screenBottom = activity.getWindow().getDecorView().getHeight();
            int viewBottom = pos[1] + view.getHeight();
            int gap = Math.max(0, screenBottom - viewBottom);
            int overlap = Math.max(0, bottom - gap);
            float density = activity.getResources().getDisplayMetrics().density;
            if (density <= 0) return 0;
            return Math.round(overlap / density);
        } catch (Exception e) {
            return 0;
        }
    }

    /**
     * Export automatique : ouvre le sélecteur de DOSSIER du système
     * ({@code ACTION_OPEN_DOCUMENT_TREE}), garde l'accès de façon persistante
     * (indispensable pour écrire depuis un worker, app fermée) et résout avec
     * le nom du dossier. Annuler rejette avec « annulé », comme
     * {@link #saveFile}. N'active rien par lui-même : voir
     * {@link #setAutoExport}.
     */
    @PluginMethod
    public void pickAutoExportFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try {
            startActivityForResult(call, intent, "handlePickAutoExportFolder");
        } catch (ActivityNotFoundException e) {
            call.reject("aucune application pour choisir un dossier");
        }
    }

    @ActivityCallback
    private void handlePickAutoExportFolder(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
            || result.getData().getData() == null) {
            call.reject("annulé");
            return;
        }
        Uri tree = result.getData().getData();
        try {
            AutoExportWorker.takePermission(getContext(), tree);
        } catch (SecurityException e) {
            call.reject("accès au dossier refusé");
            return;
        }
        SharedPreferences prefs = getContext()
            .getSharedPreferences(AutoExportWorker.PREFS_NAME, Context.MODE_PRIVATE);
        String old = prefs.getString(AutoExportWorker.KEY_FOLDER, null);
        if (old != null && !old.equals(tree.toString())) {
            AutoExportWorker.releasePermission(getContext(), Uri.parse(old));
        }
        prefs.edit().putString(AutoExportWorker.KEY_FOLDER, tree.toString())
            .remove(AutoExportWorker.KEY_LAST_AT).remove(AutoExportWorker.KEY_LAST_OK).apply();
        call.resolve(autoExportState());
    }

    /**
     * Active ({@code enabled} + {@code days}, {@code settings})
     * ou désactive l'export automatique. Le contenu vient du web, déjà
     * sérialisé : le worker ne fait que l'écrire. L'activation suppose un
     * dossier déjà choisi ({@link #pickAutoExportFolder}). Pas de lancement
     * manuel en plus : WorkManager exécute déjà la tâche périodique tout de
     * suite, et un second passage écrivait le fichier deux fois.
     */
    @PluginMethod
    public void setAutoExport(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", Boolean.FALSE));
        SharedPreferences prefs = getContext()
            .getSharedPreferences(AutoExportWorker.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = prefs.edit();
        if (!enabled) {
            String old = prefs.getString(AutoExportWorker.KEY_FOLDER, null);
            if (old != null) AutoExportWorker.releasePermission(getContext(), Uri.parse(old));
            ed.putBoolean(AutoExportWorker.KEY_ENABLED, false)
                .remove(AutoExportWorker.KEY_FOLDER)
                .remove(AutoExportWorker.KEY_SETTINGS).remove(AutoExportWorker.KEY_LAST_AT)
                .remove(AutoExportWorker.KEY_LAST_OK).apply();
            AutoExportWorker.cancel(getContext());
            call.resolve(autoExportState());
            return;
        }
        if (prefs.getString(AutoExportWorker.KEY_FOLDER, null) == null) {
            call.reject("aucun dossier choisi");
            return;
        }
        int days = call.getInt("days", 7);
        if (days != 1 && days != 7 && days != 30) days = 7;
        String settings = call.getString("settings");
        if (settings != null) ed.putString(AutoExportWorker.KEY_SETTINGS, settings);
        ed.putBoolean(AutoExportWorker.KEY_ENABLED, true).putInt(AutoExportWorker.KEY_DAYS, days).commit();
        AutoExportWorker.schedule(getContext(), days);
        call.resolve(autoExportState());
    }

    /** Met à jour le contenu que le prochain export écrira — appelé par le web
     *  quand l'app passe en arrière-plan, sans effet si l'export est éteint. */
    @PluginMethod
    public void syncAutoExport(PluginCall call) {
        SharedPreferences prefs = getContext()
            .getSharedPreferences(AutoExportWorker.PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getBoolean(AutoExportWorker.KEY_ENABLED, false)) {
            SharedPreferences.Editor ed = prefs.edit();
            String settings = call.getString("settings");
            if (settings != null) ed.putString(AutoExportWorker.KEY_SETTINGS, settings);
            ed.apply();
        }
        call.resolve();
    }

    /** État pour l'affichage : actif, dossier (nom, ou vide s'il est perdu),
     *  fréquence, résultat du dernier passage. */
    @PluginMethod
    public void autoExportStatus(PluginCall call) {
        call.resolve(autoExportState());
    }

    private JSObject autoExportState() {
        SharedPreferences prefs = getContext()
            .getSharedPreferences(AutoExportWorker.PREFS_NAME, Context.MODE_PRIVATE);
        JSObject res = new JSObject();
        res.put("enabled", prefs.getBoolean(AutoExportWorker.KEY_ENABLED, false));
        res.put("days", prefs.getInt(AutoExportWorker.KEY_DAYS, 7));
        String folder = prefs.getString(AutoExportWorker.KEY_FOLDER, null);
        res.put("hasFolder", folder != null);
        if (folder != null) {
            Uri tree = Uri.parse(folder);
            String name = AutoExportWorker.displayName(getContext(), tree);
            res.put("folder", name == null ? "" : name);
            res.put("permission", AutoExportWorker.hasPermission(getContext(), tree));
        }
        if (prefs.contains(AutoExportWorker.KEY_LAST_AT)) {
            res.put("lastAt", prefs.getLong(AutoExportWorker.KEY_LAST_AT, 0L));
            res.put("lastOk", prefs.getBoolean(AutoExportWorker.KEY_LAST_OK, false));
        }
        return res;
    }

    /**
     * Instantané des sources actives que {@link NewsCheckWorker} relira à son
     * prochain réveil : chaque entrée porte l'URL RÉELLEMENT interrogée (déjà
     * résolue côté web par {@code urlDuFlux}, jamais recalculée ici) et le
     * lien de son article le plus récent tel qu'affiché dans le fil — voir
     * {@code backgroundFeedSnapshot()} dans index.html. Appelé après chaque
     * fil renouvelé, et pas seulement à l'activation du réglage : sinon le
     * repère natif resterait celui du jour d'activation pour toujours.
     *
     * <p>Simple écriture, aucun aller-retour attendu par le web au-delà de la
     * confirmation : {@code feeds} est déjà un JSON valide dans la forme que
     * le worker attend, il n'y a rien à transformer.
     */
    @PluginMethod
    public void syncBackgroundFeeds(PluginCall call) {
        JSArray feeds = call.getArray("feeds");
        if (feeds == null) { call.resolve(); return; }
        getContext().getSharedPreferences(NewsCheckWorker.PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putString(NewsCheckWorker.KEY_FEEDS, feeds.toString()).apply();
        call.resolve();
    }

    /**
     * Active ou désactive la vérification en arrière-plan (voir
     * {@code setNotifPref} dans index.html). L'activation seule peut demander
     * la permission système POST_NOTIFICATIONS (Android 13+) — d'où l'aller-
     * retour par {@link #requestPermissionForAlias}, contrairement au reste
     * des réglages du lecteur qui n'écrivent jamais que du localStorage.
     */
    @PluginMethod
    public void setBackgroundNotifications(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", Boolean.FALSE));
        if (enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermCallback");
            return;
        }
        applyBackgroundNotifications(enabled);
        call.resolve();
    }

    /** Suite de {@link #setBackgroundNotifications} après la réponse au dialogue
     *  système. Un refus n'est PAS une erreur du point de vue du plugin — c'est
     *  un choix légitime — donc jamais {@code call.reject} : le web redescend
     *  sa case à cocher sur "enabled":false dans la réponse résolue. */
    @PermissionCallback
    private void notificationPermCallback(PluginCall call) {
        boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
        applyBackgroundNotifications(granted);
        JSObject res = new JSObject();
        res.put("enabled", granted);
        call.resolve(res);
    }

    private void applyBackgroundNotifications(boolean enabled) {
        SharedPreferences prefs = getContext()
            .getSharedPreferences(NewsCheckWorker.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(NewsCheckWorker.KEY_ENABLED, enabled).apply();
        if (enabled) NewsCheckWorker.schedule(getContext());
        else NewsCheckWorker.cancel(getContext());
    }

    /** État actuel de l'exemption d'optimisation batterie — interrogé à
     *  l'ouverture des réglages pour savoir si {@link #requestIgnoreBatteryOptimizations}
     *  a encore un sens à proposer (voir batteryHTML côté web). */
    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        JSObject res = new JSObject();
        res.put("ignoring", isIgnoringBatteryOptimizationsNow());
        call.resolve(res);
    }

    private boolean isIgnoringBatteryOptimizationsNow() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    /**
     * Demande au système d'exclure SwiperNews de l'optimisation de batterie —
     * seul levier qui améliore VRAIMENT la fiabilité de {@link NewsCheckWorker} :
     * Doze et les économiseurs constructeur retardent (parfois indéfiniment) un
     * réveil {@code WorkManager} périodique tant que cette exemption n'est pas
     * posée, quelle que soit la cadence choisie côté code.
     *
     * <p>Proposé comme un choix explicite dans les réglages, jamais un aller-
     * retour automatique à l'activation des notifs : le dialogue système
     * (« Autoriser [app] à ignorer l'optimisation de la batterie ? ») est
     * intrusif, il ne doit apparaître qu'à une action volontaire.
     *
     * <p>Déjà exempté : on ne redemande rien, {@code call.resolve} tout de
     * suite. Intent absent (certains OEM le retirent) : repli sur l'écran de
     * liste générique ({@code ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS}),
     * qui existe partout — un tour de plus pour l'utilisateur (il doit
     * retrouver SwiperNews dans la liste), jamais un échec sec. Ce repli ne
     * peut pas suivre le choix de l'utilisateur (pas de résultat exploitable
     * pour un écran de LISTE) : la réponse reflète l'état au moment de l'appel,
     * un second appui après coup corrige l'affichage.
     */
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        if (isIgnoringBatteryOptimizationsNow()) {
            JSObject res = new JSObject();
            res.put("ignoring", true);
            call.resolve(res);
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("activité indisponible");
            return;
        }
        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:" + getContext().getPackageName()));
        try {
            startActivityForResult(call, intent, "handleBatteryResult");
        } catch (ActivityNotFoundException e) {
            try {
                activity.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (ActivityNotFoundException e2) {
                call.reject("réglages indisponibles");
                return;
            }
            JSObject res = new JSObject();
            res.put("ignoring", isIgnoringBatteryOptimizationsNow());
            call.resolve(res);
        }
    }

    /** Callback de {@link #requestIgnoreBatteryOptimizations} : le code de
     *  retour du dialogue système n'est pas fiable (varie selon les versions),
     *  donc on se fie uniquement à l'état RÉEL relu après coup. */
    @ActivityCallback
    private void handleBatteryResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        res.put("ignoring", isIgnoringBatteryOptimizationsNow());
        call.resolve(res);
    }

    // ---------- Synthèse vocale (« Écouter le fil ») ----------
    //
    // La WebView d'Android n'implémente pas speechSynthesis : sans ce pont,
    // « Écouter le fil » n'existerait que sur le web. Le moteur est celui du
    // système (aucun tiers, aucun réseau de notre part), créé à la PREMIÈRE
    // demande seulement — qui n'écoute jamais ne paie aucune initialisation.
    //
    // Une demande = une phrase : speak() ne se résout qu'à la FIN de la lecture
    // (onDone), et se rejette si elle est coupée (stopSpeaking, ou une demande
    // suivante en QUEUE_FLUSH). C'est ce qui permet au web d'enchaîner les
    // cartes sans écouteur d'événements.

    private TextToSpeech tts;
    /** 0 : jamais demandé, 1 : initialisation en cours, 2 : prêt, -1 : indisponible. */
    private int ttsState = 0;
    private final List<Runnable> ttsWaiting = new ArrayList<>();
    private final Map<String, PluginCall> ttsCalls = new HashMap<>();

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("rien à lire");
            return;
        }
        String lang = call.getString("lang", "fr-FR");
        final String voice = call.getString("voice", "");
        synchronized (this) {
            if (ttsState == -1) {
                call.reject("synthèse vocale indisponible");
                return;
            }
            if (ttsState != 2) {
                ttsWaiting.add(() -> doSpeak(call, text, lang, voice));
                if (ttsState == 0) {
                    ttsState = 1;
                    // Affecté SOUS le verrou : onTtsInit (fil principal) le
                    // prend aussi, donc ne peut pas voir un champ encore nul.
                    tts = new TextToSpeech(getContext(), this::onTtsInit);
                }
                return;
            }
        }
        doSpeak(call, text, lang, voice);
    }

    /**
     * Les voix françaises (ou de la langue demandée) du moteur de synthèse du système, pour
     * que la page en propose le choix. Même initialisation différée que {@link #speak}.
     */
    @PluginMethod
    public void systemVoices(PluginCall call) {
        final String lang = call.getString("lang", "fr-FR");
        synchronized (this) {
            if (ttsState == -1) {
                call.reject("synthèse vocale indisponible");
                return;
            }
            if (ttsState != 2) {
                ttsWaiting.add(() -> doVoices(call, lang));
                if (ttsState == 0) {
                    ttsState = 1;
                    tts = new TextToSpeech(getContext(), this::onTtsInit);
                }
                return;
            }
        }
        doVoices(call, lang);
    }

    private void doVoices(PluginCall call, String lang) {
        JSArray list = new JSArray();
        synchronized (this) {
            if (ttsState != 2 || tts == null) {
                call.reject("synthèse vocale indisponible");
                return;
            }
            for (android.speech.tts.Voice v : SystemVoice.forLanguage(tts, lang)) {
                JSObject o = new JSObject();
                o.put("name", v.getName());
                o.put("locale", v.getLocale().toLanguageTag());
                o.put("network", v.isNetworkConnectionRequired());
                list.put(o);
            }
        }
        JSObject res = new JSObject();
        res.put("voices", list);
        call.resolve(res);
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        synchronized (this) {
            if (tts != null && ttsState == 2) tts.stop();
        }
        call.resolve();
    }

    private void onTtsInit(int status) {
        List<Runnable> waiting;
        synchronized (this) {
            ttsState = status == TextToSpeech.SUCCESS && tts != null ? 2 : -1;
            if (ttsState == 2) {
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) { }

                    @Override
                    public void onDone(String id) { finishUtterance(id, null); }

                    @Override
                    @Deprecated
                    public void onError(String id) { finishUtterance(id, "erreur de lecture"); }

                    @Override
                    public void onError(String id, int errorCode) { finishUtterance(id, "erreur de lecture"); }

                    @Override
                    public void onStop(String id, boolean interrupted) { finishUtterance(id, "interrompu"); }
                });
            }
            waiting = new ArrayList<>(ttsWaiting);
            ttsWaiting.clear();
        }
        for (Runnable r : waiting) r.run();
    }

    private void doSpeak(PluginCall call, String text, String lang, String voice) {
        synchronized (this) {
            if (ttsState != 2 || tts == null) {
                call.reject("synthèse vocale indisponible");
                return;
            }
            int support = tts.setLanguage(Locale.forLanguageTag(lang));
            if (support == TextToSpeech.LANG_MISSING_DATA || support == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("langue indisponible");
                return;
            }
            SystemVoice.apply(tts, voice);
            int max = TextToSpeech.getMaxSpeechInputLength();
            String t = text.length() > max ? text.substring(0, max) : text;
            String id = UUID.randomUUID().toString();
            ttsCalls.put(id, call);
            if (tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.ERROR) {
                ttsCalls.remove(id);
                call.reject("lecture impossible");
            }
        }
    }

    private void finishUtterance(String id, String error) {
        PluginCall c;
        synchronized (this) {
            c = ttsCalls.remove(id);
        }
        if (c == null) return;
        if (error == null) c.resolve();
        else c.reject(error);
    }

    // ---------- Mode radio (ListenService) ----------
    //
    // Le service lit la file SANS la WebView (figée écran éteint) ; ces trois
    // méthodes ne font que le démarrer, l'arrêter et dire où il en est. L'état
    // revient au JS par l'événement « listen » tant que la page est vivante, et
    // par listenStatus à chaque retour au premier plan (la page a pu être figée
    // pendant que la lecture avançait).

    @PluginMethod
    public void listenStart(PluginCall call) {
        cardAiBackground = null; // Le service audio possède sa propre file.
        JSArray arr = call.getArray("items");
        if (arr == null || arr.length() == 0) {
            call.reject("rien à lire");
            return;
        }
        List<ListenService.Entry> queue = new ArrayList<>();
        // Flash info en résumé IA : chaque article porte alors sa tête, son lien et son extrait.
        final boolean aiFlash = Boolean.TRUE.equals(call.getBoolean("ai", false));
        try {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                JSONArray cs = o.optJSONArray("chunks");
                if (cs == null || cs.length() == 0) continue;
                List<String> chunks = new ArrayList<>();
                for (int j = 0; j < cs.length(); j++) {
                    String c = cs.optString(j, "").trim();
                    if (!c.isEmpty()) chunks.add(c);
                }
                if (chunks.isEmpty()) continue;
                List<String> head = null;
                final JSONArray hs = o.optJSONArray("head");
                if (aiFlash && hs != null && hs.length() > 0) {
                    head = new ArrayList<>();
                    for (int j = 0; j < hs.length(); j++) {
                        final String c = hs.optString(j, "").trim();
                        if (!c.isEmpty()) head.add(c);
                    }
                }
                queue.add(new ListenService.Entry(o.optString("key", ""),
                    o.optString("source", ""), o.optString("title", ""), chunks, true,
                    head, o.optString("link", ""), o.optString("excerpt", "")));
            }
        } catch (JSONException e) {
            call.reject("file illisible");
            return;
        }
        if (queue.isEmpty()) {
            call.reject("rien à lire");
            return;
        }
        String intro = call.getString("intro", "");
        if (intro != null && !intro.trim().isEmpty()) {
            // L'annonce prend la clé du 1er article : l'événement « listen » ne fera
            // pas défiler la page, elle est déjà sur cette carte.
            List<String> ic = new ArrayList<>();
            ic.add(intro.trim());
            queue.add(0, new ListenService.Entry(queue.get(0).key, "", "", ic, false));
        }
        Double rate = call.getDouble("rate", 1.0);
        Integer sleep = call.getInt("sleepMin", 0);
        ListenService.setSystemVoice(call.getString("sysVoice", ""));
        ListenService.prepare(queue, 0, call.getString("lang", "fr-FR"),
            rate == null ? 1f : rate.floatValue(), sleep == null ? 0 : sleep,
            Boolean.TRUE.equals(call.getBoolean("keepTimer", false)),
            call.getString("voice", ""));
        ListenService.setListener((active, key, reason) -> {
            JSObject ev = new JSObject();
            ev.put("active", active);
            ev.put("key", key);
            ev.put("reason", reason);
            ev.put("heard", new JSArray(ListenService.heardKeys()));
            ev.put("detail", ListenService.voiceError());
            ev.put("paused", ListenService.isPaused());
            notifyListeners("listen", ev);
        });
        try {
            Intent i = new Intent(getContext(), ListenService.class).setAction(ListenService.ACTION_START);
            if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(i);
            else getContext().startService(i);
        } catch (RuntimeException e) {
            call.reject("service indisponible");
            return;
        }
        call.resolve();
    }

    // ---------- Voix neuronales hors ligne (NeuralVoices) ----------
    //
    // Le JS ne voit que des identifiants d'ARCHIVE (siwis, tom) : un
    // téléchargement par modèle, même si un modèle portait plusieurs voix. L'état
    // d'une opération en cours revient par l'événement « voice ».

    private NeuralVoices voices;

    private NeuralVoices voices() {
        if (voices == null) voices = new NeuralVoices(getContext());
        return voices;
    }

    private JSObject voiceEvent(String archive, String state) {
        JSObject ev = new JSObject();
        ev.put("archive", archive);
        ev.put("state", state);
        return ev;
    }

    @PluginMethod
    public void voiceStatus(PluginCall call) {
        NeuralVoices v = voices();
        v.purgeLegacy();
        JSArray list = new JSArray();
        for (NeuralVoices.Archive a : NeuralVoices.ARCHIVES) {
            JSObject o = new JSObject();
            o.put("archive", a.id);
            o.put("size", a.size);
            o.put("installed", v.isInstalled(a));
            o.put("partial", v.partialBytes(a));
            list.put(o);
        }
        JSObject res = new JSObject();
        res.put("archives", list);
        res.put("busy", v.isBusy());
        call.resolve(res);
    }

    @PluginMethod
    public void voiceDownload(PluginCall call) {
        final NeuralVoices.Archive a = NeuralVoices.archive(call.getString("archive", ""));
        if (a == null) {
            call.reject("voix inconnue");
            return;
        }
        voices().download(a, new NeuralVoices.Listener() {
            @Override
            public void onProgress(long done, long total) {
                JSObject ev = voiceEvent(a.id, "progress");
                ev.put("done", done);
                ev.put("total", total);
                notifyListeners("voice", ev);
            }

            @Override
            public void onDone() { notifyListeners("voice", voiceEvent(a.id, "done")); }

            @Override
            public void onCancelled() { notifyListeners("voice", voiceEvent(a.id, "cancelled")); }

            @Override
            public void onError(int code) {
                JSObject ev = voiceEvent(a.id, "error");
                ev.put("code", code);
                notifyListeners("voice", ev);
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void voiceCancel(PluginCall call) {
        voices().cancel();
        call.resolve();
    }

    @PluginMethod
    public void voiceRemove(PluginCall call) {
        final NeuralVoices.Archive a = NeuralVoices.archive(call.getString("archive", ""));
        if (a == null) {
            call.reject("voix inconnue");
            return;
        }
        voices().remove(a);
        notifyListeners("voice", voiceEvent(a.id, "removed"));
        call.resolve();
    }

    /**
     * Pause / reprise, article précédent, article suivant : les mêmes commandes que les
     * boutons de la notification (elles passent par les mêmes actions du service), pour la
     * pastille de l'écran. Sans effet quand rien ne joue.
     */
    @PluginMethod
    public void listenControl(PluginCall call) {
        final String a = call.getString("action", "");
        final String action;
        switch (a) {
            case "toggle": action = ListenService.ACTION_TOGGLE; break;
            case "next": action = ListenService.ACTION_NEXT; break;
            case "prev": action = ListenService.ACTION_PREV; break;
            default:
                call.reject("action inconnue");
                return;
        }
        if (ListenService.isActive()) {
            getContext().startService(new Intent(getContext(), ListenService.class).setAction(action));
        }
        call.resolve();
    }

    /** Le résumé IA est-il possible ici ? (moteur natif utilisable ET modèle de résumé installé) */
    @PluginMethod
    public void summaryStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("engine", Summarizer.isAvailable());
        res.put("installed", new SummaryModelStore(getContext()).activeFile() != null);
        call.resolve(res);
    }

    // ---------- ESSAI : résumé IA sur les cartes du fil ----------
    /*
     * La page demande un résumé pour les une ou deux PROCHAINES cartes pendant qu'on lit
     * la courante (voir planifierResumes, index.html). Même moteur et même consigne que
     * le flash info (FlashSummarizer : page de l'article, deux phrases), UN article à la
     * fois. Chaque réponse porte ses MESURES (attente, lecture de la page, génération) :
     * c'est le but de l'essai, savoir si le résumé arrive avant le doigt.
     *
     * Le modèle pèse des centaines de Mo : il est libéré après CARD_AI_IDLE_MS sans
     * demande, et à la demande de la page (lecteur ouvert, écoute, passage au service). Le
     * drapeau d'annulation du moteur est GLOBAL (summarizer_jni.cpp) : la page ne doit
     * jamais faire tourner ces résumés en même temps que ceux du lecteur ou de l'écoute.
     */
    private static final long CARD_AI_IDLE_MS = 90_000;
    /** Le début de l'article suffit pour deux phrases, et se lit plus vite (voir FlashSummarizer). */
    static final int CARD_AI_ARTICLE_CHARS = 3000;
    /** Délai avant libération du modèle ; allongé par cardSummaryWarm en mode résumé. */
    private long cardAiIdleMs = CARD_AI_IDLE_MS;
    private FlashSummarizer cardAi;
    private String cardAiLang = "";
    private int cardAiSeq = 0;
    private final Map<Integer, PluginCall> cardAiCalls = new HashMap<>();
    private final Map<Integer, String> cardAiKeys = new HashMap<>();
    /** Travaux abandonnés -> POURQUOI (rendu à la page, qui l'affiche dans son diagnostic). */
    private final Map<Integer, String> cardAiDropped = new HashMap<>();
    private final android.os.Handler cardAiMain = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable cardAiIdle = () -> releaseCardAi("inactivite");

    /** Le résumé est-il possible, et dans quelles conditions (Wi-Fi, en charge, économiseur) ? */
    @PluginMethod
    public void cardSummaryStatus(PluginCall call) {
        final Context ctx = getContext();
        JSObject res = new JSObject();
        res.put("engine", Summarizer.isAvailable());
        res.put("installed", new SummaryModelStore(ctx).activeFile() != null);
        res.put("unmetered", isUnmetered(ctx));
        res.put("charging", isCharging(ctx));
        res.put("powerSave", isPowerSave(ctx));
        call.resolve(res);
    }

    private static boolean isUnmetered(Context ctx) {
        android.net.ConnectivityManager cm = ctx.getSystemService(android.net.ConnectivityManager.class);
        android.net.Network network = cm == null ? null : cm.getActiveNetwork();
        android.net.NetworkCapabilities caps = network == null ? null : cm.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }

    private static boolean isCharging(Context ctx) {
        android.os.BatteryManager battery = ctx.getSystemService(android.os.BatteryManager.class);
        return battery != null && battery.isCharging();
    }

    private static boolean isPowerSave(Context ctx) {
        PowerManager power = ctx.getSystemService(PowerManager.class);
        return power != null && power.isPowerSaveMode();
    }

    static boolean cardSummaryAllowed(Context ctx, boolean wifiOnly) {
        return !isPowerSave(ctx) && (!wifiOnly || (isUnmetered(ctx) && isCharging(ctx)));
    }

    private static final class CardAiBatch {
        final JSONArray articles;
        final String lang;
        final int maxChars;
        final boolean wifiOnly;

        CardAiBatch(JSONArray articles, String lang, int maxChars, boolean wifiOnly) {
            this.articles = articles;
            this.lang = lang;
            this.maxChars = maxChars;
            this.wifiOnly = wifiOnly;
        }
    }

    private volatile CardAiBatch cardAiBackground;
    private boolean cardAiPaused;

    /** Instantané envoyé pendant que le fil est visible. Aucun calcul n'est démarré ici. */
    @PluginMethod
    public void cardSummaryQueue(PluginCall call) {
        final JSArray requested = call.getArray("articles");
        final JSONArray articles = new JSONArray();
        if (requested != null) {
            for (int i = 0; i < requested.length() && articles.length() < CardSummaryService.MAX_ARTICLES; i++) {
                final JSONObject item = requested.optJSONObject(i);
                if (item != null && !item.optString("key").isEmpty()
                    && InAppBrowserActivity.isWebUrl(item.optString("link"))) {
                    articles.put(item);
                }
            }
        }
        cardAiBackground = articles.length() == 0 ? null
            : new CardAiBatch(articles, call.getString("lang", "fr"), call.getInt("maxChars", 0),
                Boolean.TRUE.equals(call.getBoolean("wifiOnly", false)));
        call.resolve();
    }

    @PluginMethod
    public void cardSummaryResults(PluginCall call) {
        final JSObject results = new JSObject();
        CardSummaryService.results(getContext()).getAll().forEach(results::put);
        call.resolve(results);
    }

    @Override
    protected void handleOnPause() {
        cardAiPaused = true;
        final CardAiBatch batch = cardAiBackground;
        cardAiBackground = null;
        final Context ctx = getContext();
        releaseCardAi("liberation");
        if (batch == null || ListenService.isActive() || !cardSummaryAllowed(ctx, batch.wifiOnly)
            || !Summarizer.isAvailable() || new SummaryModelStore(ctx).activeFile() == null) return;
        CardSummaryService.start(ctx, batch.articles, batch.lang, batch.maxChars, batch.wifiOnly);
    }

    @Override
    protected void handleOnResume() {
        cardAiPaused = false;
    }

    @PluginMethod
    public void cardSummarize(PluginCall call) {
        cardAiMain.post(() -> cardSummarizeOnMain(call));
    }

    private void cardSummarizeOnMain(PluginCall call) {
        final String key = call.getString("key", "");
        if (cardAiPaused) {
            JSObject result = new JSObject();
            result.put("key", key);
            result.put("dropped", true);
            result.put("reason", "liberation");
            call.resolve(result);
            return;
        }
        final String lang = "en".equals(call.getString("lang", "fr")) ? "en" : "fr";
        if (!ensureCardAi(lang)) {
            call.reject("indisponible");
            return;
        }
        final String videoId = call.getString("videoId", "");
        final Integer place = call.getInt("maxChars");
        if (place != null && place > 0) cardAi.setBudget(place);
        final int i = ++cardAiSeq;
        cardAiCalls.put(i, call);
        cardAiKeys.put(i, key);
        final String title = call.getString("title", ""), link = call.getString("link", ""),
            excerpt = call.getString("excerpt", "");
        if (Boolean.TRUE.equals(call.getBoolean("stream", false))) {
            // Toucher sur une carte : passe devant, écrit en direct (événement cardSummaryPiece).
            // Le travail préparé d'avance qu'il interrompt est rendu comme ABANDONNÉ, pas raté.
            final int busyIdx = cardAi.currentIndex();
            if (busyIdx >= 0) cardAiDropped.put(busyIdx, "priorite");
            cardAi.requestNow(i, title, link, excerpt, videoId, this::cardAiPiece);
        } else {
            // Préparation d'avance : elle aussi s'écrit au fil de l'eau. La page n'en montre
            // rien tant qu'on n'est pas sur la carte ; si on y arrive pendant qu'elle
            // s'écrit, on voit le texte déjà écrit puis la suite, comme en direct.
            cardAi.request(i, title, link, excerpt, videoId, this::cardAiPiece);
        }
    }

    private boolean ensureCardAi(String lang) {
        if (cardAi != null && !lang.equals(cardAiLang)) releaseCardAi("langue");
        if (cardAi == null) {
            final FlashSummarizer fs =
                new FlashSummarizer(getContext(), lang, this::cardAiResult, CARD_AI_ARTICLE_CHARS, true);
            if (!fs.ready()) {
                fs.release();
                return false;
            }
            cardAi = fs;
            cardAiLang = lang;
        }
        cardAiMain.removeCallbacks(cardAiIdle);
        cardAiMain.postDelayed(cardAiIdle, cardAiIdleMs);
        return true;
    }

    /**
     * Mode résumé : charge le modèle d'avance (le chargement, des centaines de Mo, est la
     * part la plus lente du premier résumé) et le garde plus longtemps entre deux demandes.
     */
    @PluginMethod
    public void cardSummaryWarm(PluginCall call) {
        cardAiMain.post(() -> cardSummaryWarmOnMain(call));
    }

    private void cardSummaryWarmOnMain(PluginCall call) {
        if (cardAiPaused) {
            call.resolve();
            return;
        }
        final String lang = "en".equals(call.getString("lang", "fr")) ? "en" : "fr";
        final long keep = call.getLong("keepMs", CARD_AI_IDLE_MS);
        cardAiIdleMs = Math.max(CARD_AI_IDLE_MS, Math.min(keep, 10 * 60_000L));
        if (ensureCardAi(lang)) cardAi.warm();
        call.resolve();
    }

    private void cardAiPiece(int index, String piece) {
        JSObject ev = new JSObject();
        ev.put("key", cardAiKeys.get(index));
        ev.put("piece", piece);
        notifyListeners("cardSummaryPiece", ev);
    }

    /** Abandonne les demandes dont la clé n'est pas dans {@code keep} (cartes dépassées). */
    @PluginMethod
    public void cardSummaryDrop(PluginCall call) {
        cardAiMain.post(() -> cardSummaryDropOnMain(call));
    }

    private void cardSummaryDropOnMain(PluginCall call) {
        final java.util.Set<String> keep = new java.util.HashSet<>();
        final JSArray arr = call.getArray("keep");
        if (arr != null) {
            for (int k = 0; k < arr.length(); k++) keep.add(arr.optString(k, ""));
        }
        if (cardAi != null) {
            final java.util.Set<Integer> keepIdx = new java.util.HashSet<>();
            for (Map.Entry<Integer, String> e : cardAiKeys.entrySet()) {
                if (keep.contains(e.getValue())) keepIdx.add(e.getKey());
                else cardAiDropped.put(e.getKey(), "abandon");
            }
            cardAi.dropExcept(keepIdx, (index, chunks) -> settleCardAi(index, null, "abandon"));
        }
        call.resolve();
    }

    @PluginMethod
    public void cardSummaryRelease(PluginCall call) {
        cardAiMain.post(() -> cardSummaryReleaseOnMain(call));
    }

    private void cardSummaryReleaseOnMain(PluginCall call) {
        releaseCardAi("liberation");
        call.resolve();
    }

    private void cardAiResult(int index, List<String> chunks) {
        // Le travail EN COURS abandonné repasse par ici (finish) : ni résultat ni mesure.
        settleCardAi(index, chunks, cardAiDropped.remove(index));
    }

    /** @param dropped raison de l'abandon, ou null pour un travail mené à son terme */
    private void settleCardAi(int index, List<String> chunks, String dropped) {
        if (dropped != null) cardAiDropped.remove(index);
        final PluginCall c = cardAiCalls.remove(index);
        final String key = cardAiKeys.remove(index);
        if (c == null) return;
        JSObject res = new JSObject();
        res.put("key", key);
        res.put("text", chunks == null ? "" : android.text.TextUtils.join(" ", chunks));
        res.put("dropped", dropped != null);
        if (dropped != null) res.put("reason", dropped);
        if (dropped == null && cardAi != null) {
            res.put("waitMs", cardAi.lastWaitMs);
            res.put("fetchMs", cardAi.lastFetchMs);
            res.put("genMs", cardAi.lastGenMs);
            res.put("source", cardAi.lastSource);
        }
        c.resolve(res);
    }

    private void releaseCardAi(String reason) {
        cardAiMain.removeCallbacks(cardAiIdle);
        if (cardAi != null) {
            cardAi.release();
            cardAi = null;
        }
        for (Integer i : new ArrayList<>(cardAiCalls.keySet())) settleCardAi(i, null, reason);
    }

    @PluginMethod
    public void listenStop(PluginCall call) {
        // Seulement s'il tourne : démarrer un service juste pour lui dire de
        // s'arrêter serait refusé (ou inutile) quand rien ne joue.
        if (ListenService.isActive()) {
            getContext().startService(new Intent(getContext(), ListenService.class)
                .setAction(ListenService.ACTION_STOP));
        }
        call.resolve();
    }

    @PluginMethod
    public void listenStatus(PluginCall call) {
        ListenService.setListener((active, key, reason) -> {
            JSObject ev = new JSObject();
            ev.put("active", active);
            ev.put("key", key);
            ev.put("reason", reason);
            ev.put("heard", new JSArray(ListenService.heardKeys()));
            ev.put("detail", ListenService.voiceError());
            ev.put("paused", ListenService.isPaused());
            notifyListeners("listen", ev);
        });
        JSObject res = new JSObject();
        res.put("active", ListenService.isActive());
        res.put("key", ListenService.currentKey());
        res.put("heard", new JSArray(ListenService.heardKeys()));
        res.put("paused", ListenService.isPaused());
        call.resolve(res);
    }

    @Override
    protected void handleOnDestroy() {
        // Le service survit à l'activité (c'est son but) : on le détache seulement,
        // pour ne pas retenir un plugin détruit. Le suivant se rebranche (listenStatus).
        ListenService.setListener(null);
        releaseCardAi("fin");
        List<PluginCall> pending;
        synchronized (this) {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
                tts = null;
            }
            ttsState = 0;
            pending = new ArrayList<>(ttsCalls.values());
            ttsCalls.clear();
            ttsWaiting.clear();
        }
        for (PluginCall c : pending) c.reject("arrêté");
        super.handleOnDestroy();
    }
}
