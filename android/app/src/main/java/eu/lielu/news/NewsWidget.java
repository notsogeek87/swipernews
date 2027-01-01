package eu.lielu.news;

import android.annotation.TargetApi;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Patterns;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

@TargetApi(31)
public class NewsWidget extends AppWidgetProvider {
    static void save(Context context, JSONArray articles) {
        SharedPreferences prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        String data = articles.toString();
        if (data.equals(prefs.getString("articles", null))) return;
        prefs.edit().putString("articles", data).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, NewsWidget.class));
        if (ids.length > 0) new NewsWidget().onUpdate(context, manager, ids);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        JSONArray articles;
        try {
            articles = new JSONArray(context.getSharedPreferences("widget", Context.MODE_PRIVATE)
                    .getString("articles", "[]"));
        } catch (JSONException e) {
            articles = new JSONArray();
        }
        String pkg = context.getPackageName();
        RemoteViews views = new RemoteViews(pkg, R.layout.news_stack);
        RemoteViews.RemoteCollectionItems.Builder cards = new RemoteViews.RemoteCollectionItems.Builder();
        for (int i = 0; i < Math.min(30, articles.length()); i++) {
            JSONObject item = articles.optJSONObject(i);
            if (item == null) continue;
            String url = item.optString("link");
            if (url.length() > 4096 || !(url.startsWith("https://") || url.startsWith("http://"))
                    || !Patterns.WEB_URL.matcher(url).matches()) continue;
            String title = limit(item.optString("title"), 300);
            RemoteViews card = new RemoteViews(pkg, R.layout.news_card);
            card.setTextViewText(R.id.news_source, limit(item.optString("source"), 80));
            card.setTextViewText(R.id.news_title, title);
            card.setTextViewText(R.id.news_desc, limit(item.optString("desc"), 500));
            card.setOnClickFillInIntent(R.id.news_card, new Intent()
                    .putExtra(InAppBrowserActivity.EXTRA_URL, url)
                    .putExtra(InAppBrowserActivity.EXTRA_TITLE, title));
            cards.addItem(i, card);
        }
        PendingIntent open = PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.news_open, open);
        views.setOnClickPendingIntent(R.id.news_empty, open);
        views.setEmptyView(R.id.news_stack, R.id.news_empty);
        views.setPendingIntentTemplate(R.id.news_stack, PendingIntent.getActivity(context, 1,
                new Intent(context, InAppBrowserActivity.class), PendingIntent.FLAG_MUTABLE));
        views.setRemoteAdapter(R.id.news_stack, cards.setViewTypeCount(1).build());
        manager.updateAppWidget(ids, views);
    }

    private static String limit(String value, int max) {
        return value.substring(0, Math.min(value.length(), max));
    }
}
