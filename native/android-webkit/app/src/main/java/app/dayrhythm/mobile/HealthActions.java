package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Widget / overlay water and dose taps, their short undo window and what is still unapplied. */
final class HealthActions {
    static final String ACTION_WIDGET_DOSE = "app.dayrhythm.mobile.ACTION_WIDGET_DOSE";
    static final String EXTRA_KEY = "dose_key";
    static final String EXTRA_SAFE = "dose_safe_at";
    private static final String PREFS = "dayrhythm_quick";
    private static final String LAST = "last_health_action";
    private static final long UNDO_MS = 120_000L;

    private HealthActions() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The snapshot's next dose when it is today's and well formed, else null. */
    static JSONObject dose(JSONObject snap) {
        if (snap == null || WidgetStore.isStaleDay(snap)) return null;
        JSONObject d = snap.optJSONObject("nextDose");
        return d != null && MedicationDose.validId(d.opt("medicationId"))
                && MedicationDose.validId(d.opt("occurrenceKey")) ? d : null;
    }

    private static JSONObject queued(Context c, String kind, String field, String value) {
        JSONArray queue = WidgetStore.queue(c);
        for (int i = 0; i < queue.length(); i++) {
            JSONObject a = queue.optJSONObject(i);
            if (a != null && kind.equals(a.optString("kind")) && value.equals(a.optString(field))) return a;
        }
        return null;
    }

    static JSONObject queuedUndo(Context c, String key) {
        return queued(c, "med_confirm", "occurrenceKey", key);
    }

    /** The page applies an undo to its current day, so one left over from an earlier day must not reach it. */
    static boolean expired(Context c, JSONObject a) {
        return a.optBoolean("undo") && "med_confirm".equals(a.optString("kind"))
                && !QuickActions.today(c).equals(a.optString("dateKey"));
    }

    /** Cups tapped here that the page has not applied to its snapshot yet. */
    static int pendingCups(Context c) {
        JSONArray queue = WidgetStore.queue(c);
        String today = QuickActions.today(c);
        int cups = 0;
        for (int i = 0; i < queue.length(); i++) {
            JSONObject a = queue.optJSONObject(i);
            if (a != null && "water_add".equals(a.optString("kind")) && today.equals(a.optString("dateKey"))) {
                cups += a.optInt("cups", 1);
            }
        }
        return cups;
    }

    static void addWater(Context c) {
        String id = QuickActions.water(c, "widget", null, 1);
        if (id == null) return;
        remember(c, "water", id, "", "");
        WidgetBoundaryScheduler.refreshAll(c);
    }

    private static void remember(Context c, String type, String ref, String medicationId, String doseTime) {
        try {
            prefs(c).edit().putString(LAST, new JSONObject().put("type", type).put("ref", ref)
                    .put("medicationId", medicationId).put("doseTime24", doseTime)
                    .put("at", System.currentTimeMillis()).toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    /** Confirms in MedicationTakenActivity, which owns the early-dose guard. */
    static boolean confirm(Context c, String key, long safeAtMs) {
        try {
            c.startActivity(confirmIntent(c, key).putExtra(EXTRA_SAFE, safeAtMs));
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    static Intent confirmIntent(Context c, String key) {
        return new Intent(c, MedicationTakenActivity.class).setAction(ACTION_WIDGET_DOSE)
                .putExtra(EXTRA_KEY, key).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    /** Logs a confirmed dose through the guarded recordDose path. */
    static boolean record(Context c, JSONObject d, long tap) {
        String key = d.optString("occurrenceKey");
        String medicationId = d.optString("medicationId");
        String doseTime = d.optString("doseTime24");
        if (!MedicationDose.validDoseTime(doseTime)) doseTime = ""; // untimed doses use "day"
        synchronized (ExactAlarmScheduler.class) {
            JSONObject undo = queuedUndo(c, key);
            if (undo != null) WidgetStore.ack(c, undo.optString("actionId"));
            if (!MedicationDose.taken(c, "medication", key) && !QuickActionProcessor.recordDose(c,
                    new AlertIdentity(key, medicationId, "medication", medicationId), doseTime, tap)) {
                return false;
            }
        }
        remember(c, "dose", key, medicationId, doseTime);
        WidgetBoundaryScheduler.refreshAll(c);
        return true;
    }

    /** What the undo button would revert now, or null. */
    static JSONObject undoable(Context c, JSONObject snap) {
        JSONObject dose = dose(snap);
        try {
            JSONObject last = new JSONObject(prefs(c).getString(LAST, ""));
            if (System.currentTimeMillis() - last.optLong("at") < UNDO_MS) {
                String ref = last.optString("ref");
                if ("water".equals(last.optString("type"))) {
                    if (queued(c, "water_add", "actionId", ref) != null) return last;
                } else if (MedicationDose.taken(c, "medication", ref) && queuedUndo(c, ref) == null
                        && !untickedInApp(c, dose, ref)) {
                    return last;
                }
            }
        } catch (JSONException none) {
            // No recent tap: fall through to the snapshot's own undo.
        }
        if (dose == null || !dose.optBoolean("taken") || !dose.optBoolean("canUndo")
                || queuedUndo(c, dose.optString("occurrenceKey")) != null) return null;
        try {
            return new JSONObject().put("type", "dose").put("ref", dose.optString("occurrenceKey"))
                    .put("medicationId", dose.optString("medicationId"))
                    .put("doseTime24", dose.optString("doseTime24"));
        } catch (JSONException e) {
            return null;
        }
    }

    /** The page shows the dose untaken and holds nothing of ours: an undo would tick it again. */
    private static boolean untickedInApp(Context c, JSONObject dose, String key) {
        return dose != null && key.equals(dose.optString("occurrenceKey")) && !dose.optBoolean("taken")
                && nativePending(c, key) == null;
    }

    /** actionId of a dose logged here that the page has not consumed yet, or null. */
    private static String nativePending(Context c, String key) {
        try {
            JSONArray pending = new JSONArray(QuickActionProcessor.consumePendingQuickActionsJson(c));
            for (int i = 0; i < pending.length(); i++) {
                JSONObject a = pending.getJSONObject(i);
                if ("medication".equals(a.optString("kind")) && key.equals(a.optString("occurrenceKey"))) {
                    return a.optString("actionId");
                }
            }
        } catch (JSONException ignored) {
        }
        return null;
    }

    /** Reverts only what the tapped button named: a stale button just redraws. */
    static void undo(Context c, String ref) {
        JSONObject target = undoable(c, WidgetStore.snapshot(c));
        if (target == null || !target.optString("ref").equals(ref)) {
            WidgetBoundaryScheduler.refreshAll(c);
            return;
        }
        if ("water".equals(target.optString("type"))) WidgetStore.ack(c, target.optString("ref"));
        else revert(c, target.optString("ref"), target.optString("medicationId"), target.optString("doseTime24"));
        prefs(c).edit().remove(LAST).apply();
        WidgetBoundaryScheduler.refreshAll(c);
    }

    /** The overlay's undo: only a dose this device knows was taken. */
    static boolean undoDose(Context c, String key) {
        JSONObject target = undoable(c, WidgetStore.snapshot(c));
        if (target == null || !key.equals(target.optString("ref"))) return false;
        undo(c, key);
        return true;
    }

    private static void revert(Context c, String key, String medicationId, String doseTime) {
        synchronized (ExactAlarmScheduler.class) {
            try {
                // Not consumed by the page yet: drop it, so the dose is never logged at all.
                String pending = nativePending(c, key);
                if (pending != null) {
                    QuickActionProcessor.acknowledge(c, pending);
                } else {
                    long now = System.currentTimeMillis();
                    QuickActions.push(c, new JSONObject().put("actionId", "u-" + now).put("kind", "med_confirm")
                            .put("source", "widget").put("medicationId", medicationId).put("doseTime24", doseTime)
                            .put("occurrenceKey", key).put("undo", true).put("tappedAtMs", now)
                            .put("dateKey", QuickActions.today(c))
                            .put("timestampMs", now));
                }
            } catch (JSONException e) {
                return;
            }
            release(() -> MedicationDose.forget(c, key), () -> ExactAlarmScheduler.restore(c, false));
        }
    }

    /** Taking the dose cancelled its alarm: clear the markers first, then arm it again without the app. */
    static void release(Runnable forget, Runnable rearm) {
        forget.run();
        rearm.run();
    }
}
