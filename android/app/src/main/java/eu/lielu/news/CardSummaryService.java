package eu.lielu.news;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.text.TextUtils;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.util.List;

import org.json.JSONArray;
import org.json.JSONObject;

/** Prépare un lot borné d'articles sans dépendre de la WebView. */
public final class CardSummaryService extends Service {
    static final int MAX_ARTICLES = 6; // La carte en cours et les cinq suivantes.
    private static final String CHANNEL = "card_summaries";
    private static final int NOTIFICATION_ID = 5904;
    private static final String RESULTS = "card_summary_results";
    private static final String EXTRA_MAX_CHARS = "maxChars";

    // Cycle de vie et lancement sur le fil principal. Le numéro invalide
    // un démarrage encore en attente si l'utilisateur revient aussitôt.
    private static int generation;
    private static CardSummaryService active;

    private FlashSummarizer summarizer;
    private JSONArray articles;
    private int count;
    private boolean wifiOnly;
    private PowerManager.WakeLock wakeLock;

    static void start(Context context, JSONArray articles, String lang, int maxChars, boolean wifiOnly) {
        Intent intent = new Intent(context, CardSummaryService.class)
            .putExtra("generation", ++generation)
            .putExtra("articles", articles.toString())
            .putExtra("lang", lang)
            .putExtra(EXTRA_MAX_CHARS, maxChars)
            .putExtra("wifiOnly", wifiOnly);
        try {
            ContextCompat.startForegroundService(context, intent);
        } catch (IllegalStateException | SecurityException e) {
            // Certains appareils considèrent déjà l'activité en arrière-plan.
            // Le fil reprend la préparation au prochain retour.
            Log.d("CardSummaryService", "Démarrage différé au retour dans le fil", e);
        }
    }

    static void stopForResume() {
        generation++;
        if (active != null) active.finish();
    }

    static android.content.SharedPreferences results(Context context) {
        return context.getSharedPreferences(RESULTS, Context.MODE_PRIVATE);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        final boolean shouldRun = intent != null && intent.getIntExtra("generation", -1) == generation
            && !ListenService.isActive()
            && InAppBrowserPlugin.cardSummaryAllowed(this, intent.getBooleanExtra("wifiOnly", false));
        // Chaque démarrage demandé à Android doit être promu, même si un retour
        // immédiat dans le fil a déjà rendu ce lot caduc.
        final NotificationManager manager = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            final NotificationChannel channel = new NotificationChannel(CHANNEL,
                getString(R.string.card_summary_notification), NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        final PendingIntent open = PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        try {
            startForeground(NOTIFICATION_ID, new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(getString(R.string.card_summary_notification))
                .setContentIntent(open)
                .setOngoing(true)
                .setForegroundServiceBehavior(shouldRun ? NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE
                    : NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
                .build());
        } catch (IllegalStateException | SecurityException e) {
            Log.d("CardSummaryService", "Service au premier plan indisponible", e);
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (!shouldRun) {
            finish();
            return START_NOT_STICKY;
        }
        try {
            articles = new JSONArray(intent.getStringExtra("articles"));
        } catch (org.json.JSONException e) {
            finish();
            return START_NOT_STICKY;
        }
        count = Math.min(articles.length(), MAX_ARTICLES);
        if (count == 0) {
            finish();
            return START_NOT_STICKY;
        }
        active = this;

        summarizer = new FlashSummarizer(this, intent.getStringExtra("lang"), this::onResult,
            InAppBrowserPlugin.CARD_AI_ARTICLE_CHARS, true);
        if (!summarizer.ready()) {
            finish();
            return START_NOT_STICKY;
        }
        final int budget = intent.getIntExtra(EXTRA_MAX_CHARS, 0);
        if (budget > 0) summarizer.setBudget(budget);
        final PowerManager power = getSystemService(PowerManager.class);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SwiperNews:CardSummary");
        wakeLock.acquire(count * FlashSummarizer.JOB_TIMEOUT_MS + 5_000L);
        // Un lot par sortie. Les résultats restent disponibles si Android recrée le fil.
        results(this).edit().clear().apply();
        wifiOnly = intent.getBooleanExtra("wifiOnly", false);
        request(0);
        return START_NOT_STICKY;
    }

    private void request(int index) {
        if (index >= count || !InAppBrowserPlugin.cardSummaryAllowed(this, wifiOnly)) {
            finish();
            return;
        }
        final JSONObject article = articles.optJSONObject(index);
        summarizer.request(index, article.optString("title"), article.optString("link"),
            article.optString("excerpt"), article.optString("videoId"), null);
    }

    private void onResult(int index, List<String> chunks) {
        if (chunks != null) {
            final String text = TextUtils.join(" ", chunks);
            if (text.length() >= 30) {
                results(this).edit().putString(articles.optJSONObject(index).optString("key"), text).apply();
            }
        }
        request(index + 1);
    }

    private void finish() {
        release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void release() {
        if (active == this) active = null;
        if (summarizer != null) {
            summarizer.release();
            summarizer = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
    }

    @Override
    public void onTimeout(int startId, int foregroundServiceType) {
        finish();
    }

    @Override
    public void onDestroy() {
        release();
        super.onDestroy();
    }
}
