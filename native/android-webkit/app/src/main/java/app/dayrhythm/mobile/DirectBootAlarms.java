package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.UserManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A minimal device-protected snapshot of the actual batch slots and their silence policy. */
final class DirectBootAlarms {
    static final String EXTRA_REPLAY = "direct_boot_alarm_replay";
    private static final String TAG = "DayRhythmDirectBoot";
    private static final String SCHEDULE = "direct_boot_slots";
    private static final String QUIET_MODE = "silence_quiet_mode";
    private static final String QUIET_UNTIL = "silence_quiet_until_ts";
    private static final String SLIDER = "alert_slider_linked";
    private static final String FAMILIES = "vibrate_sound_families";
    private static final String SLEEP = "sleep_silence_windows_json";

    private DirectBootAlarms() {}

    static boolean isUnlocked(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return true;
        UserManager users = context.getSystemService(UserManager.class);
        return users != null && users.isUserUnlocked();
    }

    private static Context deviceContext(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return null;
        return context.createDeviceProtectedStorageContext();
    }

    private static SharedPreferences prefs(Context device) {
        return device.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    static JSONObject entry(JSONObject item, int code, String id, String kind, long at) throws JSONException {
        JSONObject audio = new JSONObject()
                .put("soundFamily", item.optString("soundFamily", ""))
                .put("muted", item.optBoolean("muted"));
        if (item.has("meetingUntilMs")) audio.put("meetingUntilMs", item.optLong("meetingUntilMs"));
        return new JSONObject().put("code", code).put("id", id).put("kind", kind)
                .put("occurrenceKey", "medication".equals(kind) ? item.optString("occurrenceKey") : null)
                .put("at", at).put("audio", audio);
    }

    static boolean hasSchedule(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return true;
        try {
            Context device = deviceContext(context);
            return device != null && prefs(device).contains(SCHEDULE);
        } catch (RuntimeException failure) {
            return false;
        }
    }

    /** Mirror only fields used by the locked alarm path. Names, notes and account data stay private. */
    static void save(Context context, SharedPreferences source, JSONArray slots) {
        try {
            Context device = deviceContext(context);
            if (device == null) return;
            SharedPreferences.Editor editor = prefs(device).edit()
                    .putString(QUIET_MODE, source.getString(QUIET_MODE, "normal"))
                    .putLong(QUIET_UNTIL, source.getLong(QUIET_UNTIL, 0L))
                    .putBoolean(SLIDER, source.getBoolean(SLIDER, true))
                    .putStringSet(FAMILIES, source.getStringSet(FAMILIES, VibrateFamilies.DEFAULTS))
                    .putString(SLEEP, source.getString(SLEEP, "[]"))
                    .putString(PrayerSilence.KEY_WINDOWS, source.getString(PrayerSilence.KEY_WINDOWS, "[]"));
            if (slots != null) editor.putString(SCHEDULE, slots.toString());
            if (!editor.commit()) Log.w(TAG, "Could not persist the locked alarm snapshot");
        } catch (RuntimeException failure) {
            Log.w(TAG, "Could not mirror the alarm snapshot", failure);
        }
    }

    static void restore(Context context, long graceMs) {
        synchronized (ExactAlarmScheduler.class) {
            if (isUnlocked(context)) return; // BOOT_COMPLETED uses the full cache once unlocked.
            Context device = deviceContext(context);
            if (device == null) return;
            long now = System.currentTimeMillis();
            JSONArray stored = readSlots(prefs(device));
            MissedDoses.locked(device, stored, graceMs);
            JSONArray slots = LockedDoseRenewal.extend(device, stored, now);
            prefs(device).edit().putString(SCHEDULE, slots.toString()).commit();
            for (int i = 0; i < slots.length(); i++) {
                JSONObject slot = slots.optJSONObject(i);
                if (slot == null) continue;
                int code = slot.optInt("code");
                long at = slot.optLong("at");
                String id = slot.optString("id");
                if (!AlarmIds.isBatchCode(code) || at <= now || id.isEmpty()) continue;
                AlarmRegistration.registerDirectBoot(device, code, id, slot.optString("kind", "general"),
                        at, slot.optString("audio", "{}"));
            }
        }
    }

    private static JSONArray readSlots(SharedPreferences storage) {
        try {
            return new JSONArray(storage.getString(SCHEDULE, "[]"));
        } catch (JSONException | RuntimeException failure) {
            Log.w(TAG, "Invalid locked alarm snapshot", failure);
            return new JSONArray();
        }
    }

    static void receive(Context context, Intent intent, android.content.BroadcastReceiver.PendingResult result) {
        android.os.PowerManager.WakeLock lock = AlarmAudioEngine.keepAwake(context, 9000L);
        new Thread(() -> {
            try {
                synchronized (ExactAlarmScheduler.class) { fire(context, intent); }
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
                if (result != null) result.finish();
            }
        }, "DayRhythmLockedAlarm").start();
    }

    private static void fire(Context context, Intent intent) {
        try {
            Context device = deviceContext(context);
            if (device == null) return;
            SharedPreferences storage = prefs(device);
            JSONArray slots = readSlots(storage);
            int code = intent.getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
            long at = intent.getLongExtra(ReminderAlarmReceiver.EXTRA_TRIGGER_AT_MS, 0L);
            String id = intent.getStringExtra(ReminderAlarmReceiver.EXTRA_ALARM_ID);
            if (!AlarmIds.isBatchCode(code) || at <= 0 || id == null || id.isEmpty()) return;
            for (int i = 0; i < slots.length(); i++) {
                JSONObject slot = slots.optJSONObject(i);
                if (slot == null || slot.optInt("code") != code || slot.optLong("at") != at
                        || !id.equals(slot.optString("id"))) continue;
                slots.remove(i);
                storage.edit().putString(SCHEDULE, slots.toString()).apply();
                String kind = slot.optString("kind", "general");
                consume(() -> {
                    if (!alreadyFired(device, kind, slot.optString("occurrenceKey"), id)) {
                        deliver(device, code, id, kind, slot.optString("audio", "{}"));
                    }
                }, () -> restore(device, StaleAlarmCleaner.DELIVERY_GRACE_MS));
                return;
            }
        } catch (RuntimeException failure) {
            Log.w(TAG, "Locked alarm delivery failed", failure);
        }
    }

    static void consume(Runnable delivery, Runnable renew) {
        try {
            delivery.run();
        } finally {
            renew.run();
        }
    }

    // Shared with unlocked delivery. The anchored id also covers older locked snapshots.
    static synchronized boolean alreadyFired(Context context, String kind, String key, String id) {
        if (!"medication".equals(kind)) return false;
        SharedPreferences store = NativeMedRuleStore.prefs(context);
        long now = System.currentTimeMillis();
        SharedPreferences.Editor edit = store.edit();
        for (var entry : store.getAll().entrySet()) {
            if ((entry.getKey().startsWith("fired:") || entry.getKey().startsWith("missed")) && entry.getValue() instanceof Long at
                    && now - at > 3 * 86_400_000L) edit.remove(entry.getKey());
        }
        boolean duplicate = false;
        for (String slot : doseKeys(key, id)) {
            if (store.contains(slot)) duplicate = true;
            else edit.putLong(slot, now);
        }
        if (!edit.commit()) Log.w(TAG, "Could not persist dose delivery");
        return duplicate;
    }

    static java.util.List<String> doseKeys(String key, String id) {
        java.util.List<String> keys = new java.util.ArrayList<>();
        if (key != null && key.startsWith("med_")) keys.add("fired:key:" + key);
        if (id != null && id.startsWith("med_") && (keys.isEmpty() || id.contains("_anchor_"))) {
            keys.add("fired:id:" + id);
        }
        return keys;
    }

    private static void deliver(Context device, int code, String id, String kind, String audio) {
        boolean silent = SilencePolicy.silences(device, kind, id, audio);
        String family = VibrateFamilies.resolve(kind, QuickActionProcessor.soundFamilyFrom(audio), id, "", "");
        if (!silent) {
            String effectiveAudio = SilencePolicy.nightFusion(device, kind, id, audio);
            if (!QuickActionProcessor.fusionMuted(effectiveAudio) && !SilencePolicy.vibrateOnly(device, family)) {
                int res = AlarmSoundCatalog.soundResForKind(device, kind, family);
                playOnce(device, res);
            }
            AlarmHaptics.vibrate(device, family);
        }
        postNotice(device, code, silent);
    }

    private static void playOnce(Context context, int res) {
        MediaPlayer player = AlarmPlayers.prepareRaw(context, res);
        if (player == null) return;
        try {
            player.setOnCompletionListener(MediaPlayer::release);
            player.setOnErrorListener((failed, what, extra) -> { failed.release(); return true; });
            player.start();
        } catch (RuntimeException failure) {
            player.release();
            Log.w(TAG, "Locked alarm playback failed", failure);
        }
    }

    private static void postNotice(Context context, int code, boolean silent) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        try {
            if (silent) PrayerSilence.ensureChannel(manager);
            else AlarmNotifier.ensureAlarmChannel(context);
            String channel = silent ? PrayerSilence.CHANNEL_ID : AlarmNotifier.channelId(manager);
            manager.notify(code, new Notification.Builder(context, channel)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setCategory(Notification.CATEGORY_ALARM)
                    .setContentTitle("تنبيه إيقاع اليوم")
                    .setContentText("تنبيه مجدول قبل فتح القفل")
                    .setAutoCancel(true)
                    .build());
        } catch (RuntimeException failure) {
            Log.w(TAG, "Locked alarm notification unavailable", failure);
        }
    }
}
