package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.time.*;
import org.json.JSONArray;
import org.json.JSONObject;

/** Battery-safe non-wakeup boundary scheduler and unified refresher for all five widgets. */
final class WidgetBoundaryScheduler {
    static final int REQUEST_CODE = 9450;
    private static final long BOUNDARY_GRACE_MS = 500L;

    private WidgetBoundaryScheduler() {
    }

    static void refreshAll(Context context) {
        Context app = context.getApplicationContext();
        TasksWidgetProvider.refresh(app);
        HabitsWidgetProvider.refresh(app);
        RemainingDayWidgetProvider.refresh(app);
        NowPrayersWidgetProvider.refresh(app);
        GeminiWidgetProvider.refresh(app);
    }

    static void refreshAndRearm(Context context) {
        Context app = context.getApplicationContext();
        if (totalPinnedCount(app) == 0) {
            cancel(app);
            return;
        }
        refreshAll(app);
        rearm(app);
    }

    static void rearm(Context context) {
        Context app = context.getApplicationContext();
        if (totalPinnedCount(app) == 0) {
            cancel(app);
            return;
        }
        JSONObject snap = WidgetStore.snapshot(app);
        AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (snap == null || alarms == null) {
            cancel(app);
            return;
        }
        long now = System.currentTimeMillis();
        long next = computeNextBoundary(snap, now);
        if (next <= now) {
            cancel(app);
            return;
        }
        long triggerAt = next + BOUNDARY_GRACE_MS;
        PendingIntent pending = boundaryPendingIntent(app,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        scheduleRtc(alarms, triggerAt, pending);
    }

    static void cancel(Context context) {
        Context app = context.getApplicationContext();
        AlarmManager alarms = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pending = boundaryPendingIntent(app,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (alarms != null && pending != null) {
            alarms.cancel(pending);
            pending.cancel();
        }
    }

    static int totalPinnedCount(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return 0;
        return count(manager, context, TasksWidgetProvider.class)
                + count(manager, context, HabitsWidgetProvider.class)
                + count(manager, context, RemainingDayWidgetProvider.class)
                + count(manager, context, NowPrayersWidgetProvider.class)
                + count(manager, context, GeminiWidgetProvider.class);
    }

    private static int count(AppWidgetManager manager, Context context, Class<?> provider) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider));
        return ids == null ? 0 : ids.length;
    }

    private static long computeNextBoundary(JSONObject snap, long now) {
        ZoneId zone = zone(snap);
        long best = midnight(now, zone);
        JSONArray timeline = snap.optJSONArray("timeline");
        for (int i = 0; timeline != null && i < timeline.length(); i++) {
            JSONObject item = timeline.optJSONObject(i);
            if (item == null || item.optBoolean("completed")) continue;
            best = minFuture(best, item.optLong("startEpochMs"), now);
            best = minFuture(best, item.optLong("endEpochMs"), now);
        }

        JSONArray prayers = snap.optJSONArray("prayers");
        for (int i = 0; prayers != null && i < prayers.length(); i++) {
            JSONObject p = prayers.optJSONObject(i);
            if (p == null) continue;
            long adhan = prayerEpoch(p);
            if (adhan <= 0L) continue;
            best = Math.min(best, nextDaily(adhan, now, zone));
        }

        best = minFuture(best, snap.optLong("sleepEpochMs"), now);

        if (snap.optBoolean("autoSun")) {
            long sunrise = snap.optLong("sunriseEpochMs");
            if (sunrise > 0L) best = Math.min(best, WidgetStore.nextDaily(sunrise, now));
            long maghrib = snap.optLong("maghribEpochMs");
            if (maghrib > 0L) best = Math.min(best, WidgetStore.nextDaily(maghrib, now));
        }

        return best;
    }

    static ZoneId zone(JSONObject snap) {
        try { return ZoneId.of(snap.getString("timeZone")); }
        catch (Exception invalid) { return ZoneId.systemDefault(); }
    }

    static long midnight(long now, ZoneId zone) {
        return Instant.ofEpochMilli(now).atZone(zone).toLocalDate().plusDays(1)
                .atStartOfDay(zone).toInstant().toEpochMilli();
    }

    static long nextDaily(long epoch, long now, ZoneId zone) {
        LocalTime time = Instant.ofEpochMilli(epoch).atZone(zone).toLocalTime();
        LocalDate today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        long candidate = today.atTime(time).atZone(zone).toInstant().toEpochMilli();
        return candidate > now ? candidate : today.plusDays(1).atTime(time).atZone(zone).toInstant().toEpochMilli();
    }

    static long prayerEpoch(JSONObject prayer) {
        long adhan = prayer.optLong("adhanEpochMs");
        return adhan > 0L ? adhan : prayer.optLong("epochMs");
    }

    private static long minFuture(long currentBest, long candidate, long now) {
        return candidate > now ? Math.min(currentBest, candidate) : currentBest;
    }

    private static PendingIntent boundaryPendingIntent(Context context, int flags) {
        Intent intent = new Intent(context, WidgetActionReceiver.class)
                .setAction(WidgetActionReceiver.ACTION_WIDGET_BOUNDARY);
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags);
    }

    private static void scheduleRtc(AlarmManager alarms, long triggerAt, PendingIntent pending) {
        boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || alarms.canScheduleExactAlarms();
        if (canExact) {
            try {
                alarms.setExact(AlarmManager.RTC, triggerAt, pending);
                return;
            } catch (SecurityException ignored) {
            }
        }
        alarms.set(AlarmManager.RTC, triggerAt, pending);
    }
}
