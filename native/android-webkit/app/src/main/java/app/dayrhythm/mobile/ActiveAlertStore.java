package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** Posted alert notifications (notifId → identity), persisted so a dismissal can close exactly one. */
final class ActiveAlertStore {
    private static final String KEY = "active_alerts_json";
    private static final long STALE_MS = 12L * 60L * 60_000L;

    static final class Entry {
        final int notifId;
        final AlertIdentity identity;
        final long firedAtMs;

        Entry(int notifId, AlertIdentity identity, long firedAtMs) {
            this.notifId = notifId;
            this.identity = identity;
            this.firedAtMs = firedAtMs;
        }
    }

    private ActiveAlertStore() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    private static JSONObject read(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY, "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void write(Context context, JSONObject all) {
        prefs(context).edit().putString(KEY, all.toString()).apply();
    }

    static synchronized void put(Context context, int notifId, AlertIdentity id) {
        AlarmVoiceHub.stop(notifId);
        try {
            long now = System.currentTimeMillis();
            JSONObject all = read(context);
            List<String> stale = new ArrayList<>();
            for (Iterator<String> it = all.keys(); it.hasNext(); ) {
                String k = it.next();
                JSONObject o = all.optJSONObject(k);
                if (o == null || now - o.optLong("at", 0L) > STALE_MS) stale.add(k);
            }
            for (String k : stale) all.remove(k);
            all.put(String.valueOf(notifId), new JSONObject()
                    .put("key", id.occurrenceKey)
                    .put("id", id.alertId)
                    .put("kind", id.kind)
                    .put("med", id.medicationId)
                    .put("at", now));
            write(context, all);
        } catch (Exception ignored) {
        }
    }

    static synchronized void remove(Context context, int notifId) {
        JSONObject all = read(context);
        all.remove(String.valueOf(notifId));
        write(context, all);
    }

    static synchronized long firedAtMs(Context context, int notifId) {
        JSONObject entry = read(context).optJSONObject(String.valueOf(notifId));
        return entry == null ? 0L : entry.optLong("at", 0L);
    }

    static synchronized boolean matches(Context context, int notifId, AlertIdentity identity) {
        JSONObject entry = read(context).optJSONObject(String.valueOf(notifId));
        return entry != null && identity.alertId.equals(entry.optString("id"))
                && identity.occurrenceKey.equals(entry.optString("key"));
    }

    static synchronized List<Entry> all(Context context) {
        List<Entry> out = new ArrayList<>();
        JSONObject all = read(context);
        for (Iterator<String> it = all.keys(); it.hasNext(); ) {
            String k = it.next();
            JSONObject o = all.optJSONObject(k);
            if (o == null) continue;
            try {
                out.add(new Entry(
                        Integer.parseInt(k),
                        new AlertIdentity(o.optString("key"), o.optString("id"), o.optString("kind"), o.optString("med")),
                        o.optLong("at", 0L)));
            } catch (NumberFormatException ignored) {
            }
        }
        return out;
    }

    static synchronized void clear(Context context) {
        write(context, new JSONObject());
    }
}
