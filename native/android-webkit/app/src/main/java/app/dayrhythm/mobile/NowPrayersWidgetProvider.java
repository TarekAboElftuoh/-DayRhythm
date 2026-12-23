package app.dayrhythm.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/** Now/Next row plus the five prayers (4x2), or one line (4x1). */
public class NowPrayersWidgetProvider extends AppWidgetProvider {
    private static final int COMPACT_BELOW_DP = 96;
    private static final int ACTIONS_FROM_DP = 150;
    private static final int[] CELLS = {R.id.prayer_cell_0, R.id.prayer_cell_1, R.id.prayer_cell_2,
            R.id.prayer_cell_3, R.id.prayer_cell_4};
    private static final int[] NAMES = {R.id.prayer_name_0, R.id.prayer_name_1, R.id.prayer_name_2,
            R.id.prayer_name_3, R.id.prayer_name_4};
    private static final int[] TIMES = {R.id.prayer_time_0, R.id.prayer_time_1, R.id.prayer_time_2,
            R.id.prayer_time_3, R.id.prayer_time_4};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) render(context, manager, id);
        WidgetBoundaryScheduler.rearm(context);
    }

    @Override
    public void onEnabled(Context context) {
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, NowPrayersWidgetProvider.class))) {
            render(context, manager, id);
        }
    }

    private static void render(Context context, AppWidgetManager manager, int widgetId) {
        int minHeight = manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
        boolean compact = minHeight > 0 && minHeight < COMPACT_BELOW_DP;
        boolean hideTime = compact && WidgetThemeBinder.narrowerThan(manager, widgetId, 275);
        RemoteViews views = buildViews(context, compact, hideTime);
        // Portrait height is MAX_HEIGHT; a short widget keeps its prayers instead of the buttons.
        int tall = manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (!compact && tall > 0 && tall < ACTIONS_FROM_DP) views.setViewVisibility(R.id.health_row, View.GONE);
        manager.updateAppWidget(widgetId, views);
    }

    static RemoteViews buildViews(Context context, boolean compact) {
        return buildViews(context, compact, false);
    }

    private static RemoteViews buildViews(Context context, boolean compact, boolean hideTime) {
        JSONObject snap = WidgetStore.snapshot(context);
        boolean stale = snap != null && WidgetStore.isStaleDay(snap);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        RemoteViews views = new RemoteViews(context.getPackageName(),
                compact ? R.layout.widget_now_prayers_compact : R.layout.widget_now_prayers);
        theme.bindCardAndShimmer(views);
        views.setOnClickPendingIntent(R.id.widget_root, WidgetThemeBinder.openApp(context, "open_schedule"));
        bindNow(context, views, theme, snap, stale, hideTime);

        JSONArray prayers = snap == null ? null : snap.optJSONArray("prayers");
        int next = nextPrayer(prayers, WidgetBoundaryScheduler.zone(snap));
        if (compact) {
            JSONObject p = stale || next < 0 ? null : prayers.optJSONObject(next);
            String label = p == null ? "" : p.optString("nameAr") + " " + compactTime(p.optString("time12h"));
            WidgetThemeBinder.text(views, R.id.compact_prayer, label, theme.accent);
            WidgetThemeBinder.background(views, R.id.compact_prayer, theme.glowPill());
            views.setViewVisibility(R.id.compact_prayer, label.isEmpty() ? View.GONE : View.VISIBLE);
        } else {
            WidgetThemeBinder.background(views, R.id.now_hero, theme.hero());
            WidgetThemeBinder.background(views, R.id.prayer_dock, theme.dock());
            WidgetThemeBinder.background(views, R.id.now_hairline, theme.divider());
            bindStrip(views, theme, prayers, next, stale);
            WidgetHealthRow.bind(context, views, theme, snap);
        }
        return views;
    }

    /** The next prayer by time of day, so it stays right after isha and on a day-old snapshot. */
    private static int nextPrayer(JSONArray prayers, java.time.ZoneId zone) {
        long now = System.currentTimeMillis();
        long best = Long.MAX_VALUE;
        int index = -1;
        for (int i = 0; prayers != null && i < prayers.length(); i++) {
            JSONObject p = prayers.optJSONObject(i);
            if (p == null) continue;
            long epoch = WidgetBoundaryScheduler.prayerEpoch(p);
            if (epoch <= 0) continue;
            long wait = WidgetBoundaryScheduler.nextDaily(epoch, now, zone) - now;
            if (wait < best) {
                best = wait;
                index = i;
            }
        }
        return index;
    }

    private static void bindStrip(RemoteViews views, WidgetThemeBinder theme, JSONArray prayers,
                                  int next, boolean stale) {
        long now = System.currentTimeMillis();
        for (int i = 0; i < CELLS.length; i++) {
            JSONObject p = prayers == null ? null : prayers.optJSONObject(i);
            boolean isNext = i == next;
            boolean passed = p != null && !stale && p.optLong("epochMs") <= now;
            int nameColor = isNext ? theme.accent : passed ? theme.dim : theme.text;
            int timeColor = isNext ? theme.accent : passed ? theme.dimMuted : theme.muted;
            String rawName = p == null ? "" : p.optString("nameAr");
            CharSequence nameText = isNext && !rawName.isEmpty() ? bold(rawName) : rawName;
            WidgetThemeBinder.text(views, NAMES[i], nameText, nameColor);
            WidgetThemeBinder.text(views, TIMES[i], p == null ? "" : compactTime(p.optString("time12h")), timeColor);
            WidgetThemeBinder.background(views, CELLS[i], isNext ? theme.glowPill() : 0);
        }
    }

    /** The pushed now-card while it is still ahead of us, else the first unfinished timeline item. */
    private static void bindNow(Context context, RemoteViews views, WidgetThemeBinder theme, JSONObject snap,
                                boolean stale, boolean hideTime) {
        long now = System.currentTimeMillis();
        JSONObject item = snap == null ? null : snap.optJSONObject("nowCard");
        boolean isNow = item != null && item.optBoolean("isNow");
        if (item != null && item.optLong("targetEpochMs") <= now) {
            item = null;
            isNow = false;
        }
        JSONArray timeline = snap == null ? null : snap.optJSONArray("timeline");
        for (int i = 0; item == null && timeline != null && i < timeline.length(); i++) {
            JSONObject entry = timeline.optJSONObject(i);
            if (entry == null || entry.optLong("endEpochMs") <= now || entry.optBoolean("completed")) continue;
            item = entry;
            isNow = entry.optLong("startEpochMs") <= now;
        }
        String emoji = item == null ? "" : item.optString("emoji");
        views.setViewVisibility(R.id.now_squircle, emoji.isEmpty() ? View.GONE : View.VISIBLE);
        WidgetThemeBinder.background(views, R.id.now_squircle, theme.squircle(false));
        WidgetEmojiRenderer.bind(context, views, R.id.now_emoji_img, R.id.now_emoji,
                item == null ? null : item.optString("emojiKey"), emoji, 28, false);
        String label = item == null ? "اليوم" : isNow ? "الآن" : "التالي";
        String title = item != null ? displayTitle(item.optString("kind"), item.optString("title"))
                : snap == null ? "افتح إيقاع اليوم للمزامنة" : "مفيش حاجة جاية";
        if (stale && item == null) title = "مواقيت أمس — المس للمزامنة";
        int labelPill = isNow ? theme.glowPill() : theme.aquaPill();
        WidgetThemeBinder.text(views, R.id.now_label, stale ? "أمس" : label, stale ? theme.warnText : theme.accent);
        WidgetThemeBinder.background(views, R.id.now_label, stale ? theme.warnPill() : labelPill);
        WidgetThemeBinder.text(views, R.id.now_title, title, theme.text);
        String time = item == null ? "" : WidgetThemeBinder.time(item.optString("time12h"));
        WidgetThemeBinder.text(views, R.id.now_time, time, theme.muted);
        views.setViewVisibility(R.id.now_time, hideTime || time.isEmpty() ? View.GONE : View.VISIBLE);
    }

    static String displayTitle(String kind, String title) {
        return "medication".equals(kind) ? "موعد جرعة" : title;
    }

    private static String compactTime(String time12h) {
        if (time12h.length() > 2 && time12h.charAt(0) == '0' && time12h.charAt(2) == ':') {
            time12h = time12h.substring(1);
        }
        return WidgetThemeBinder.time(time12h);
    }

    private static CharSequence bold(String value) {
        SpannableString span = new SpannableString(value);
        span.setSpan(new StyleSpan(Typeface.BOLD), 0, value.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return span;
    }
}
