package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Android Exact Alarm Receiver & Loud Audio Engine for DayRhythm (OnePlus 12R OxygenOS):
 * - Uses AlarmManager.setAlarmClock() so OxygenOS Doze NEVER defers or kills alarms.
 * - Uses dayrhythm_exact_alarms_v2 channel with explicit USAGE_ALARM sound + vibration + DND bypass.
 * - Plays loud native Ringtone + Vibrator with brief PARTIAL_WAKE_LOCK even when WebView is suspended.
 * - Supports configurable Snooze (5/10/15m, default 5) and clean single "تم" action.
 */
public class ReminderAlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "dayrhythm_fullscreen_alarms_v4";
    private static final String LEGACY_CHANNEL_ID = "dayrhythm_exact_alarms_v2";
    public static final String ACTION_FIRE_ALARM = "app.dayrhythm.mobile.ACTION_FIRE_ALARM";
    public static final String ACTION_MARK_DONE = "app.dayrhythm.mobile.ACTION_MARK_DONE";
    public static final String ACTION_SNOOZE = "app.dayrhythm.mobile.ACTION_SNOOZE";
    /** Notification swiped away / "stop" without marking anything done. */
    public static final String ACTION_DISMISS = "app.dayrhythm.mobile.ACTION_DISMISS";
    public static final String ACTION_PENDING_QUEUE_UPDATED = "app.dayrhythm.mobile.ACTION_PENDING_QUEUE_UPDATED";

    public static final String EXTRA_ALARM_ID = "alarm_id";
    public static final String EXTRA_NOTIF_ID = "notif_id";
    public static final String EXTRA_KIND = "kind";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_MED_ID = "med_id";
    public static final String EXTRA_DOSE_TIME = "dose_time";
    public static final String EXTRA_SNOOZE_MIN = "snooze_min";
    public static final String EXTRA_LOCAL_ONLY = "local_only";
    public static final String EXTRA_WATER_OP_ID = "water_op_id";
    /** Optional JSON of the fused sun-habit card: habitId, secondaryEmoji, primaryColorHex, secondaryColorHex, fusedDescriptionAr. "" when not fused. */
    public static final String EXTRA_FUSION = "fusion_json";

    /**
     * Builds the fusion extra from an alarm JSON item. Also carries the resolved soundFamily (one of the 15 dr_<family>
     * raw sounds) so it survives snooze / auto-snooze. "" unless it has a soundFamily or both habitId and secondaryEmoji.
     */
    static String fusionJsonFrom(JSONObject item) {
        if (item == null) return "";
        String habitId = item.optString("habitId", "");
        String secondary = item.optString("secondaryEmoji", "");
        String family = item.optString("soundFamily", "");
        String occKey = item.optString("occurrenceKey", "");
        boolean muted = item.optBoolean("muted", false);
        boolean meeting = item.has("meetingUntilMs");
        boolean fused = !habitId.isEmpty() && !secondary.isEmpty();
        if (!fused && !muted && !meeting && family.isEmpty() && occKey.isEmpty()) return "";
        try {
            JSONObject o = new JSONObject();
            o.put("soundFamily", family);
            o.put("occurrenceKey", occKey);
            if (muted) o.put("muted", true);
            if (meeting) o.put("meetingUntilMs", item.optLong("meetingUntilMs", 0L));
            if (!fused) return o.toString();
            o.put("habitId", habitId);
            o.put("secondaryEmoji", secondary);
            o.put("primaryColorHex", item.optString("primaryColorHex", ""));
            o.put("secondaryColorHex", item.optString("secondaryColorHex", ""));
            o.put("fusedDescriptionAr", item.optString("fusedDescriptionAr", ""));
            return o.toString();
        } catch (Exception e) {
            return "";
        }
    }

    static String soundFamilyFrom(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("soundFamily", "");
        } catch (Exception e) {
            return "";
        }
    }

    /** Exact web occurrenceKey carried inside the fusion blob so native "تم" never guesses it. "" when absent. */
    static String fusionOccurrenceKey(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("occurrenceKey", "");
        } catch (Exception e) {
            return "";
        }
    }

    /** Silent / vibrate-only / prayer-silence rule carried with the alarm. */
    static boolean fusionMuted(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return false;
        try {
            return new JSONObject(fusionJson).optBoolean("muted", false);
        } catch (Exception e) {
            return false;
        }
    }

    static String fusionHabitId(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("habitId", "");
        } catch (Exception e) {
            return "";
        }
    }

    public static String localDateKey() {
        return new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
    }

    public static final String PREFS_ALARMS = "dayrhythm_exact_alarms_prefs";
    public static final String KEY_SCHEDULED_IDS = "scheduled_request_codes";
    public static final String KEY_CACHED_SCHEDULE = "cached_schedule_json";
    private static final String KEY_PENDING_ACTIONS = "pending_quick_actions_json";
    private static final long[] VIBRATION_PATTERN = new long[]{0, 420, 220, 420, 220, 520};

    private static final Object AUDIO_LOCK = new Object();
    private static Ringtone activeRingtone = null;
    private static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final Runnable autoStopRingtoneRunnable = ReminderAlarmReceiver::stopRinging;
    private static AudioFocusRequest activeFocusRequest = null;
    private static final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        // Alarm audio takes priority; if transient loss occurs, alarm stream handles focus
    };
    private static final java.util.Map<String, Long> RECENT_FIRED_KEYS = new java.util.concurrent.ConcurrentHashMap<>();
    private static volatile Context lastAppContext = null;

    private static void requestAlarmAudioFocus(Context context) {
        if (context == null) return;
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;

            AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setFlags(AudioAttributes.FLAG_AUDIBILITY_ENFORCED)
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (activeFocusRequest == null) {
                    AudioFocusRequest.Builder reqBuilder =
                            new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                                    .setAudioAttributes(alarmAttrs)
                                    .setAcceptsDelayedFocusGain(false)
                                    .setWillPauseWhenDucked(false)
                                    .setOnAudioFocusChangeListener(focusChangeListener, mainHandler);
                    activeFocusRequest = reqBuilder.build();
                }
                am.requestAudioFocus(activeFocusRequest);
            } else {
                //noinspection deprecation
                am.requestAudioFocus(
                        focusChangeListener,
                        AudioManager.STREAM_ALARM,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
                );
            }
        } catch (Exception ignored) {
        }
    }

    private static void abandonAlarmAudioFocus(Context context) {
        if (context == null) return;
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (activeFocusRequest != null) {
                    am.abandonAudioFocusRequest(activeFocusRequest);
                    activeFocusRequest = null;
                }
            } else {
                //noinspection deprecation
                am.abandonAudioFocus(focusChangeListener);
            }
        } catch (Exception ignored) {
        }
    }

    /** Set when a primary alarm notification is posted; the Live Alert capsule stays out of its way. */
    public static volatile long lastPrimaryAlertPostedMs = 0L;

    // Shorter than the smallest snooze re-fire (5 min), long enough for the scheduled, live and relayed paths.
    private static final long KEY_DEDUPE_MS = 240_000L;
    private static final long TITLE_DEDUPE_MS = 90_000L;

    private static boolean firedWithin(String entry, long windowMs, long now) {
        Long prev = RECENT_FIRED_KEYS.get(entry);
        return prev != null && now - prev < windowMs;
    }

    /**
     * One ring per occurrence across every fire path. Keyed alarms dedupe by occurrenceKey; the title is
     * only compared when one of the two fires has no key.
     */
    private static synchronized boolean isDuplicateFire(String occurrenceKey, String title) {
        long now = System.currentTimeMillis();
        String t = title != null ? title.replaceAll("\\s+", " ").trim() : "";
        boolean keyed = occurrenceKey != null && !occurrenceKey.isEmpty();
        if (keyed) {
            if (firedWithin("occ:" + occurrenceKey, KEY_DEDUPE_MS, now)
                    || firedWithin("unkeyed:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("occ:" + occurrenceKey, now);
        } else {
            if (t.isEmpty()) return false;
            if (firedWithin("title:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("unkeyed:" + t, now);
        }
        RECENT_FIRED_KEYS.put("title:" + t, now);
        if (RECENT_FIRED_KEYS.size() > 80) {
            RECENT_FIRED_KEYS.entrySet().removeIf(e -> now - e.getValue() > KEY_DEDUPE_MS);
        }
        return false;
    }

    /** Notification that owns the current sound / watcher, and the one owning the pending auto-snooze. */
    private static volatile int ringingNotifId = -1;
    private static volatile int autoSnoozeNotifId = -1;

    /** Rings by the alarm's own sound family, or only vibrates when its silence rule applies. */
    private static void ringForAlarm(Context context, int notifId, boolean continuous, String kind, String fusionJson) {
        ringingNotifId = notifId;
        if (fusionMuted(fusionJson)) {
            stopRinging();
            vibrateOnce(context);
        } else {
            playNativeAlarmSound(context, continuous, kind, soundFamilyFrom(fusionJson));
        }
    }

    // Each category repeats smoothly after completion with a comfortable breathing pause.
    private static Runnable pulseRunnable = null;
    private static Runnable autoSnoozeRunnable = null;

    public static void cancelAutoSnooze() {
        if (autoSnoozeRunnable != null) {
            mainHandler.removeCallbacks(autoSnoozeRunnable);
            autoSnoozeRunnable = null;
        }
    }

    private static void scheduleUnattendedAutoSnooze(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            String fusionJson
    ) {
        cancelAutoSnooze();
        if (context == null || "charge".equals(kind) || "water".equals(kind)) return;
        final Context app = context.getApplicationContext();
        final AlertIdentity identity = new AlertIdentity(fusionOccurrenceKey(fusionJson), alarmId, kind, medId);
        autoSnoozeNotifId = notifId;
        autoSnoozeRunnable = () -> {
            autoSnoozeRunnable = null;
            closeAlert(app, notifId);
            // The web card has no timer of its own on Android: release it (and its queue) by key.
            notifyWebDismissed("", identity.signalAlertId(), "auto_snooze");
            if (soundFamilyFrom(fusionJson).matches("sunrise|noon_sun|sunset|sunlight_end") && String.valueOf(kind).matches("event|general")) return; // sunlight: no 5-min repeat
            long retryAtMs = System.currentTimeMillis() + 5L * 60_000L;
            scheduleSingleExactAlarm(
                    app,
                    notifId,
                    alarmId != null ? alarmId : ("autosnooze_" + notifId),
                    kind != null ? kind : "general",
                    title != null ? title : "تذكير · إيقاع اليوم",
                    body != null ? body : "إعادة تنبيه تلقائية بعد 5 دقائق",
                    medId != null ? medId : "",
                    doseTime != null ? doseTime : "",
                    retryAtMs,
                    5,
                    fusionJson
            );
        };
        mainHandler.postDelayed(autoSnoozeRunnable, 60_000L);
    }

    // The status bar shrinks setSmallIcon to a plain monochrome silhouette, so a full-color
    // launcher icon reads as the same indistinct blob for every category — prayer, water, task
    // and medication all looked identical at a glance. Each category now gets its own simple
    // shape (crescent, droplet, cross, calendar, check, bolt) so they're tellable apart by sight
    // the same way per-category tones already made them tellable apart by ear.
    private static int smallIconForKind(String kind) {
        if (kind == null) return R.drawable.ic_notif_default;
        switch (kind) {
            case "prayer":
                return R.drawable.ic_notif_prayer;
            case "water":
                return R.drawable.ic_notif_water;
            case "medication":
                return R.drawable.ic_notif_medication;
            case "event":
            case "calendar":
                return R.drawable.ic_notif_calendar;
            case "task":
            case "habit":
                return R.drawable.ic_notif_task;
            case "charge":
                return R.drawable.ic_notif_charge;
            default:
                return R.drawable.ic_notif_default;
        }
    }

    private static int postGapMsForKind(String kind) {
        if (kind == null) return 1800;
        switch (kind) {
            case "medication":
                return 1400; // prompt spacing after chime completes
            case "water":
                return 2000;
            case "charge":
                return 2400; // distinct unhurried battery chime pause
            case "prayer":
            case "sleep_suhoor":
                return 1900;
            default:
                return 1800;
        }
    }

    private static int sanitizeSnoozeMinutes(int raw) {
        if (raw == 5 || raw == 10 || raw == 15) return raw;
        return 5;
    }

    public static void ensureAlarmChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        try {
            nm.deleteNotificationChannel(LEGACY_CHANNEL_ID);
            nm.deleteNotificationChannel("dayrhythm_keepalive_v2");
            nm.deleteNotificationChannel("dayrhythm_reminders_v3");
        } catch (Exception ignored) {
        }

        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "تنبيهات إيقاع اليوم",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("تنبيهات الصلاة وشرب الماء والعلاجات والمهام — بصوت التطبيق نفسه لكل نوع");
        ch.enableVibration(true);
        ch.setVibrationPattern(VIBRATION_PATTERN);
        // No channel sound: the app plays its own sound for each category (playNativeAlarmSound).
        ch.setSound(null, null);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        nm.createNotificationChannel(ch);
    }

    /** Back-compat overload: no category known, falls back to the generic prompt tone. */
    public static void playNativeAlarmSound(Context context, boolean continuous) {
        playNativeAlarmSound(context, continuous, null);
    }

    private static void vibrateOnce(Context context) {
        if (context == null) return;
        // Never vibrate if MainActivity is in foreground and user is looking at the screen
        if (MainActivity.activeInstance != null && !MainActivity.activeInstance.isFinishing()) {
            return;
        }
        try {
            Vibrator vib = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vib != null && vib.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vib.vibrate(VibrationEffect.createWaveform(VIBRATION_PATTERN, -1));
                } else {
                    //noinspection deprecation
                    vib.vibrate(VIBRATION_PATTERN, -1);
                }
            }
        } catch (Exception ignored) {
        }
    }

    public static final String KEY_RING_GAP_MS = "ring_gap_ms";
    private static final String KEY_RING_REPEATS_PREFIX = "ring_repeats_";

    /** repeats: 1..N rings, 0 = continuous. gapSec: seconds between rings (1..6). */
    public static void saveRingPrefs(Context context, String kind, int repeats, float gapSec) {
        if (context == null || kind == null || kind.isEmpty()) return;
        float g = Math.max(1f, Math.min(6f, gapSec));
        context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE).edit()
                .putInt(KEY_RING_REPEATS_PREFIX + kind, Math.max(0, Math.min(10, repeats)))
                .putInt(KEY_RING_GAP_MS, Math.round(g * 1000f))
                .apply();
    }

    private static int getRingRepeats(Context context, String kind) {
        return context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE)
                .getInt(KEY_RING_REPEATS_PREFIX + kind, -1); // -1 = never configured
    }

    private static int getRingGapMs(Context context, int fallback) {
        return context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE)
                .getInt(KEY_RING_GAP_MS, fallback);
    }

    public static void playNativeAlarmSound(Context context, boolean continuous, String kind) {
        playNativeAlarmSound(context, continuous, kind, null);
    }

    public static void playNativeAlarmSound(Context context, boolean continuous, String kind, String soundFamily) {
        if (context == null) return;
        lastAppContext = context.getApplicationContext();
        stopRinging();

        try {
            // Request alarm audio focus so Android switches volume control to STREAM_ALARM,
            // ducks any other media, and guarantees audibility even if Media volume is 0.
            requestAlarmAudioFocus(lastAppContext);

            // The app's own sound for this category — the exact signature the web app plays
            // (rendered from audioEngine.ts into res/raw), strictly routed to STREAM_ALARM.
            final int soundRes = soundResForKind(context, kind, soundFamily);
            final int postGapMs = postGapMsForKind(kind);
            final Context app = context.getApplicationContext();
            final Object token = new Object();
            synchronized (AUDIO_LOCK) {
                activeSoundToken = token;
            }
            // Every kind honors the user's ring count + gap (0 = continuous, absent = caller's flag).
            final int configuredRings = getRingRepeats(app, kind);
            final int limitRings = String.valueOf(soundFamily).matches("sunrise|noon_sun|sunset|sunlight_end") && String.valueOf(kind).matches("event|general") ? 1 : Math.max(0, configuredRings); // sunlight rings once
            final int gapMs = getRingGapMs(app, postGapMs);
            final int[] played = new int[]{0};
            pulseRunnable = new Runnable() {
                @Override
                public void run() {
                    synchronized (AUDIO_LOCK) {
                        if (activeSoundToken != token) return; // stopped/replaced meanwhile
                    }
                    playSoundOnce(app, soundRes, () -> {
                        synchronized (AUDIO_LOCK) {
                            if (activeSoundToken != token) return;
                        }
                        played[0]++;
                        if (limitRings > 0 && played[0] >= limitRings) return; // exact ring count reached
                        mainHandler.postDelayed(this, gapMs);
                    });
                }
            };
            mainHandler.post(pulseRunnable);
            mainHandler.removeCallbacks(autoStopRingtoneRunnable);
            // Max 1 minute continuous audio per alert window before 5-minute snooze/wait cycle
            if (limitRings > 0) {
                // Safety cap only: rings * (assume <=15s sound + gap)
                mainHandler.postDelayed(autoStopRingtoneRunnable, (long) limitRings * (15_000L + gapMs) + 2_000L);
            } else {
                mainHandler.postDelayed(autoStopRingtoneRunnable, continuous || configuredRings == 0 ? 60_000L : 14_000L);
            }
        } catch (Exception ignored) {
        }

        vibrateOnce(context);
    }

    public static void stopRinging() {
        // Do NOT clear RECENT_FIRED_KEYS here: playNativeAlarmSound() calls stopRinging() on every
        // fire, which wiped the dedupe map and let the scheduled + live JS paths both post.
        mainHandler.removeCallbacks(autoStopRingtoneRunnable);
        if (pulseRunnable != null) {
            mainHandler.removeCallbacks(pulseRunnable);
            pulseRunnable = null;
        }
        synchronized (AUDIO_LOCK) {
            if (activeRingtone != null) {
                try {
                    if (activeRingtone.isPlaying()) activeRingtone.stop();
                } catch (Exception ignored) {
                }
                activeRingtone = null;
            }
            activeSoundToken = null;
            if (activePlayer != null) {
                try {
                    activePlayer.release();
                } catch (Exception ignored) {
                }
                activePlayer = null;
            }
        }
        if (lastAppContext != null) {
            abandonAlarmAudioFocus(lastAppContext);
            try {
                Vibrator vib = (Vibrator) lastAppContext.getSystemService(Context.VIBRATOR_SERVICE);
                if (vib != null) vib.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    private static Object activeSoundToken = null;
    private static MediaPlayer activePlayer = null;

    /** Resolved soundFamily first (dr_<family>); legacy kind map only for old alarms that carry no family. */
    private static int soundResForKind(Context context, String kind, String soundFamily) {
        int id = 0;
        if (soundFamily != null && !soundFamily.isEmpty()) {
            id = context.getResources().getIdentifier("dr_" + soundFamily, "raw", context.getPackageName());
        }
        if (id == 0) {
            String name;
            if (kind == null) {
                name = "general";
            } else {
                switch (kind) {
                    case "event":
                    case "calendar":
                    case "meeting_event":
                        name = "meeting";
                        break;
                    case "task":
                        name = "general";
                        break;
                    case "habit":
                    case "walk_health":
                        name = "movement";
                        break;
                    case "focus_work":
                        name = "focus";
                        break;
                    case "sleep_suhoor":
                        name = "sleep";
                        break;
                    default:
                        name = kind; // prayer, water, medication, pomodoro, charge, ...
                }
            }
            id = context.getResources().getIdentifier("dr_" + name, "raw", context.getPackageName());
        }
        return id != 0 ? id : R.raw.dr_general;
    }

    private static void playSoundOnce(Context app, int soundRes, Runnable onCompleted) {
        if (app == null) return;
        try {
            AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                    // Alarm usage so it is still heard when the media/ringer is on silent (the
                    // app's own meeting / prayer quiet modes decide that, not the volume sliders).
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setFlags(AudioAttributes.FLAG_AUDIBILITY_ENFORCED)
                    .build();

            AssetFileDescriptor afd = null;
            try {
                afd = app.getResources().openRawResourceFd(soundRes);
            } catch (Exception ignored) {
            }

            MediaPlayer mp;
            if (afd != null) {
                mp = new MediaPlayer();
                mp.setAudioAttributes(alarmAttrs);
                // Strict stream binding so Android/OxygenOS routes to Alarm volume, never Media
                //noinspection deprecation
                mp.setAudioStreamType(AudioManager.STREAM_ALARM);
                mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                afd.close();
                mp.prepare();
            } else {
                // Fallback to MediaPlayer.create if afd cannot be loaded directly
                mp = MediaPlayer.create(app, soundRes, alarmAttrs, 0);
                if (mp != null) {
                    //noinspection deprecation
                    mp.setAudioStreamType(AudioManager.STREAM_ALARM);
                }
            }

            if (mp == null) {
                // Fallback to system alarm ringtone on the alarm stream
                Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (alarmUri != null) {
                    Ringtone r = RingtoneManager.getRingtone(app, alarmUri);
                    if (r != null) {
                        r.setAudioAttributes(alarmAttrs);
                        //noinspection deprecation
                        r.setStreamType(AudioManager.STREAM_ALARM);
                        r.play();
                        synchronized (AUDIO_LOCK) {
                            activeRingtone = r;
                        }
                    }
                }
                if (onCompleted != null) {
                    mainHandler.postDelayed(onCompleted, 1400L);
                }
                return;
            }

            mp.setVolume(1.0f, 1.0f);

            synchronized (AUDIO_LOCK) {
                if (activePlayer != null) {
                    try {
                        activePlayer.release();
                    } catch (Exception ignored) {
                    }
                }
                activePlayer = mp;
            }
            mp.setOnCompletionListener(p -> {
                synchronized (AUDIO_LOCK) {
                    if (activePlayer == p) activePlayer = null;
                }
                p.release();
                if (onCompleted != null) onCompleted.run();
            });
            mp.start();
        } catch (Exception ignored) {
        }
    }

    public static boolean shouldShowFullScreenAlert(Context context) {
        if (context == null) return true;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            boolean isInteractive = pm != null && pm.isInteractive();
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            boolean isLocked = km != null && km.isKeyguardLocked();
            return !isInteractive || isLocked;
        } catch (Exception ignored) {
            return true;
        }
    }

    public static void triggerImmediateNativeAlarm(
            Context context,
            String title,
            String body,
            String kind,
            boolean continuous,
            int snoozeMinutes
    ) {
        triggerImmediateNativeAlarm(context, title, body, kind, continuous, snoozeMinutes, null, "", "", "");
    }

    /** Full-payload immediate path: alarmId / medId / doseTime / fusion blob (habit + occurrenceKey) reach "تم" intact. */
    public static void triggerImmediateNativeAlarm(
            Context context,
            String title,
            String body,
            String kind,
            boolean continuous,
            int snoozeMinutes,
            String alarmIdIn,
            String medIdIn,
            String doseTimeIn,
            String fusionJsonIn
    ) {
        if (context == null) return;
        final String medId = medIdIn != null ? medIdIn : "";
        final String doseTime = doseTimeIn != null ? doseTimeIn : "";
        final String fusionJson = fusionJsonIn != null ? fusionJsonIn : "";
        if (isDuplicateFire(fusionOccurrenceKey(fusionJson), title)) {
            if (fusionMuted(fusionJson)) stopRinging();
            return;
        }

        // The charge alarm is raised natively, so the page cannot silence it. Other kinds arrive already decided.
        if ("charge".equals(kind) && SilencePolicy.silences(context, kind, alarmIdIn, fusionJson)) {
            try {
                int notifId = 7100 + Math.abs((title != null ? title : "alarm").hashCode() % 1000);
                showInteractiveNotification(context, notifId, "live_" + notifId, kind, title, body, medId, doseTime,
                        sanitizeSnoozeMinutes(snoozeMinutes), false, fusionJson, true);
            } catch (Exception ignored) {
            }
            return;
        }

        boolean fullScreen = shouldShowFullScreenAlert(context);
        if (fullScreen) {
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    // Wake screen so the card / alert is immediately visible
                    PowerManager.WakeLock wakeLock = pm.newWakeLock(
                            PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                    | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                    | PowerManager.ON_AFTER_RELEASE,
                            "DayRhythm:ImmediateAlarmWakeLock"
                    );
                    wakeLock.acquire(15_000L);
                }
            } catch (Exception ignored) {
            }
        }

        try {
            int notifId = 7100 + Math.abs((title != null ? title : "alarm").hashCode() % 1000);
            final String alarmId = alarmIdIn != null && !alarmIdIn.isEmpty() ? alarmIdIn : "live_" + notifId;
            ringForAlarm(context, notifId, continuous, kind, fusionJson);
            showInteractiveNotification(
                    context,
                    notifId,
                    alarmId,
                    kind != null ? kind : "general",
                    title != null ? title : "تنبيه إيقاع اليوم",
                    body != null ? body : "",
                    medId,
                    doseTime,
                    sanitizeSnoozeMinutes(snoozeMinutes),
                    fullScreen,
                    fusionJson,
                    false
            );
            if (fullScreen) {
                launchAlarmCard(
                        context,
                        notifId,
                        alarmId,
                        kind != null ? kind : "general",
                        title != null ? title : "تنبيه إيقاع اليوم",
                        body != null ? body : "",
                        medId,
                        doseTime,
                        snoozeMinutes,
                        fusionJson
                );
            }
            if (!"water".equals(kind)) {
                scheduleUnattendedAutoSnooze(
                        context,
                        notifId,
                        alarmId,
                        kind != null ? kind : "general",
                        title != null ? title : "تنبيه إيقاع اليوم",
                        body != null ? body : "",
                        medId,
                        doseTime,
                        fusionJson
                );
            }
            CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(),
                    new AlertIdentity(fusionOccurrenceKey(fusionJson), alarmId, kind, medId));
        } catch (Exception ignored) {
        }
    }

    /** Alert relayed from another device: keeps its key, sound family and silence rule. */
    static void triggerRemoteAlarm(
            Context context, String title, String body, String kind, int snoozeMinutes,
            String occurrenceKey, String alertId, String soundFamily, boolean muted
    ) {
        String fusionJson = "";
        try {
            fusionJson = fusionJsonFrom(new JSONObject()
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("soundFamily", soundFamily != null ? soundFamily : "")
                    .put("muted", muted));
        } catch (Exception ignored) {
        }
        String id = occurrenceKey != null && !occurrenceKey.isEmpty() ? occurrenceKey : alertId;
        triggerImmediateNativeAlarm(context, title, body, kind, true, snoozeMinutes, id, "", "", fusionJson);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, 4001);
        String alarmId = intent.getStringExtra(EXTRA_ALARM_ID);
        String kind = intent.getStringExtra(EXTRA_KIND);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String medId = intent.getStringExtra(EXTRA_MED_ID);
        String doseTime = intent.getStringExtra(EXTRA_DOSE_TIME);
        String fusionJson = intent.getStringExtra(EXTRA_FUSION);
        if (fusionJson == null) fusionJson = "";
        int snoozeMin = sanitizeSnoozeMinutes(intent.getIntExtra(EXTRA_SNOOZE_MIN, 5));

        AlertIdentity identity = new AlertIdentity(fusionOccurrenceKey(fusionJson), alarmId, kind, medId);

        if (ACTION_DISMISS.equals(action)) {
            closeAlert(context, notifId);
            // The charging capsule's button carries no alert of its own: close the charge alert by kind.
            if ("charge".equals(kind)) dismissMatching(context, "", "charge", "native_dismiss", 0L);
            CloudSignalClient.noteDismissed(identity.ref());
            CloudSignalClient.sendAlarmDismiss(context, "native_dismiss", identity, null, null);
            notifyWebDismissed(identity.occurrenceKey, identity.signalAlertId(), "native_dismiss");
            DayRhythmSyncService.advanceScheduleIfExpired(context);
            return;
        }

        // Done / snooze reach the page once, through the pending-action queue: no second "close" event.
        if (ACTION_SNOOZE.equals(action)) {
            closeAlert(context, notifId);
            CloudSignalClient.noteDismissed(identity.ref());
            if (!intent.getBooleanExtra(EXTRA_LOCAL_ONLY, false)) {
                CloudSignalClient.sendAlarmDismiss(context, "native_snooze", identity, null, null);
            }
            long snoozeAtMs = System.currentTimeMillis() + (long) snoozeMin * 60_000L;
            scheduleSingleExactAlarm(
                    context,
                    notifId,
                    alarmId != null ? alarmId : ("snooze_" + notifId),
                    kind != null ? kind : "general",
                    title != null ? title : "تذكير مؤجّل · إيقاع اليوم",
                    body != null ? body : ("مرّت " + snoozeMin + " دقائق — حان وقت التنفيذ"),
                    medId != null ? medId : "",
                    doseTime != null ? doseTime : "",
                    snoozeAtMs,
                    snoozeMin,
                    fusionJson
            );
            enqueuePendingQuickAction(context, "snooze_dismiss", alarmId, medId, doseTime, null, "", fusionOccurrenceKey(fusionJson));
            broadcastPendingQueueUpdated(context);
            return;
        }

        if (ACTION_MARK_DONE.equals(action)) {
            closeAlert(context, notifId);
            CloudSignalClient.noteDismissed(identity.ref());
            if ("water".equals(kind)) {
                String waterOpId = intent.getStringExtra(EXTRA_WATER_OP_ID);
                if (waterOpId == null || waterOpId.isEmpty()) {
                    waterOpId = "w_nat_" + Long.toString(System.currentTimeMillis(), 36);
                }
                CloudSignalClient.sendAlarmDismiss(context, "water_confirmed", identity, localDateKey(), waterOpId);
                enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, waterOpId, fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson));
            } else {
                CloudSignalClient.sendAlarmDismiss(context, "native_done", identity, null, null);
                // Fused sun-habit card: the queued action carries habitId so the web completes that habit.
                enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, null, fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson));
            }
            broadcastPendingQueueUpdated(context);
            DayRhythmSyncService.advanceScheduleIfExpired(context);
            return;
        }

        if (ACTION_FIRE_ALARM.equals(action)) {
            String dedupeTitle = title != null && !title.trim().isEmpty() ? title : alarmId + ":" + kind;
            if (isDuplicateFire(identity.occurrenceKey, dedupeTitle)) return;

            // Silenced: no sound, wake, full screen or auto-snooze; the notification stays to be read.
            if (SilencePolicy.silences(context, kind, alarmId, fusionJson)) {
                try {
                    showInteractiveNotification(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, false, fusionJson, true);
                    String occ = identity.occurrenceKey.isEmpty() ? alarmId : identity.occurrenceKey;
                    CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, "", "", occ,
                            soundFamilyFrom(fusionJson), true);
                    DayRhythmSyncService.advanceScheduleIfExpired(context);
                } catch (Exception ignored) {
                }
                return;
            }

            boolean fullScreen = shouldShowFullScreenAlert(context);
            if (fullScreen) {
                try {
                    PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        PowerManager.WakeLock wakeLock = pm.newWakeLock(
                                PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                        | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                        | PowerManager.ON_AFTER_RELEASE,
                                "DayRhythm:AlarmWakeLock"
                        );
                        wakeLock.acquire(15_000L);
                    }
                } catch (Exception ignored) {
                }
            }
            try {
                // Play distinct per-category sound continuously with repeating vibration pulses
                boolean isContinuous = !"water".equals(kind) || getRingRepeats(context, kind) <= 0;
                ringForAlarm(context, notifId, isContinuous, kind, fusionJson);
                showInteractiveNotification(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fullScreen, fusionJson, false);

                // Launch desktop-style AlarmActivity card only when screen is off or device is locked
                if (fullScreen) {
                    launchAlarmCard(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fusionJson);
                }

                // If user does not acknowledge within 1 minute, automatically switch to 5-min snooze loop (skip water)
                if (!"water".equals(kind)) {
                    scheduleUnattendedAutoSnooze(context, notifId, alarmId, kind, title, body, medId, doseTime, fusionJson);
                }

                // Spotify Connect: Ultra-low latency LAN broadcast + cloud trigger (<5ms local)
                String trigOcc = fusionOccurrenceKey(fusionJson);
                if (trigOcc.isEmpty() && alarmId != null) trigOcc = alarmId;
                String trigEmoji = "";
                String trigSource = "";
                try {
                    if (fusionJson != null && !fusionJson.isEmpty()) {
                        JSONObject fj = new JSONObject(fusionJson);
                        trigEmoji = fj.optString("habitEmoji", "");
                        trigSource = fj.optString("sourceLabel", "");
                    }
                } catch (Exception ignored) {
                }
                CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, trigEmoji, trigSource, trigOcc,
                        soundFamilyFrom(fusionJson), fusionMuted(fusionJson));

                // If the PC (or another device) stops this alert, stop it here too.
                CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(), identity);

                // Immediately advance the background Live Alerts countdown to the next scheduled event
                DayRhythmSyncService.advanceScheduleIfExpired(context);
            } catch (Exception ignored) {
            }
        }
    }

    public static void launchAlarmCard(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin
    ) {
        launchAlarmCard(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, "");
    }

    public static void launchAlarmCard(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin,
            String fusionJson
    ) {
        if (context == null) return;
        try {
            Intent fsIntent = new Intent(context, AlarmActivity.class);
            fsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            fsIntent.putExtra(EXTRA_NOTIF_ID, notifId);
            fsIntent.putExtra(EXTRA_ALARM_ID, alarmId != null ? alarmId : ("live_" + notifId));
            fsIntent.putExtra(EXTRA_KIND, kind != null ? kind : "general");
            fsIntent.putExtra(EXTRA_TITLE, title != null ? title : "تنبيه إيقاع اليوم");
            fsIntent.putExtra(EXTRA_BODY, body != null ? body : "");
            fsIntent.putExtra(EXTRA_MED_ID, medId != null ? medId : "");
            fsIntent.putExtra(EXTRA_DOSE_TIME, doseTime != null ? doseTime : "");
            fsIntent.putExtra(EXTRA_SNOOZE_MIN, sanitizeSnoozeMinutes(snoozeMin));
            fsIntent.putExtra(EXTRA_FUSION, fusionJson != null ? fusionJson : "");

            if (Build.VERSION.SDK_INT >= 34) {
                android.app.ActivityOptions options = android.app.ActivityOptions.makeBasic();
                options.setPendingIntentBackgroundActivityStartMode(
                        android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                );
                context.startActivity(fsIntent, options.toBundle());
            } else {
                context.startActivity(fsIntent);
            }
        } catch (Exception ignored) {
        }
    }

    public static void rescheduleFromPrefs(Context context) {
        if (context == null) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String cached = prefs.getString(KEY_CACHED_SCHEDULE, "");
        if (cached == null || cached.trim().isEmpty()) {
            cached = prefs.getString("last_batch_raw", "");
        }
        if (cached == null || cached.trim().isEmpty()) {
            return;
        }
        scheduleBatchInternal(context, cached, true);
    }

    public static void scheduleBatchFromJson(Context context, String jsonArrayStr) {
        scheduleBatchInternal(context, jsonArrayStr, false);
    }

    private static void scheduleBatchInternal(Context context, String jsonArrayStr, boolean forceReschedule) {
        if (context == null || jsonArrayStr == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String prevBatch = prefs.getString("last_batch_raw", "");
        if (!forceReschedule && jsonArrayStr.equals(prevBatch)) {
            return;
        }

        // Parse old signature map: reqCode -> signature (or seed legacy KEY_SCHEDULED_IDS once after upgrade)
        java.util.Map<Integer, String> prevMap = new java.util.HashMap<>();
        try {
            String prevMapJson = prefs.getString("scheduled_sigs_map", "{}");
            JSONObject prevObj = new JSONObject(prevMapJson != null ? prevMapJson : "{}");
            java.util.Iterator<String> keys = prevObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                try {
                    prevMap.put(Integer.parseInt(k), prevObj.optString(k, ""));
                } catch (Exception ignored) {
                }
            }
            if (prevMap.isEmpty()) {
                String legacyCsv = prefs.getString(KEY_SCHEDULED_IDS, "");
                if (legacyCsv != null && !legacyCsv.isEmpty()) {
                    for (String token : legacyCsv.split(",")) {
                        try {
                            prevMap.put(Integer.parseInt(token.trim()), "");
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }

        java.util.Map<Integer, String> nextMap = new java.util.HashMap<>();
        StringBuilder newIds = new StringBuilder();
        JSONObject nextMapObj = new JSONObject();
        long nowMs = System.currentTimeMillis();
        boolean anyAlarmChanged = false;

        String alarmsArrayStr = jsonArrayStr;
        try {
            String trimmed = jsonArrayStr.trim();
            JSONArray arr;
            if (trimmed.startsWith("{")) {
                JSONObject wrapper = new JSONObject(trimmed);
                SilencePolicy.save(context, wrapper);
                arr = wrapper.optJSONArray("alarms");
                if (arr == null) arr = new JSONArray();
                alarmsArrayStr = arr.toString();
            } else {
                arr = new JSONArray(trimmed);
                // A boot reschedule replays an old cache, which says nothing about the meeting now.
                if (!forceReschedule) SilencePolicy.reconcile(context, arr);
            }
            int maxItems = Math.min(arr.length(), 60);
            for (int i = 0; i < maxItems; i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                long triggerAtMs = item.optLong("triggerAtMs", 0L);
                if (triggerAtMs <= nowMs + 1_000L) continue;

                String alarmId = item.optString("id", "alarm_" + i);
                String kind = item.optString("kind", "general");
                String title = item.optString("title", "تنبيه إيقاع اليوم");
                String body = item.optString("body", "");
                String medId = item.optString("medicationId", "");
                String doseTime = item.optString("doseTime24", "");
                int snoozeMin = sanitizeSnoozeMinutes(item.optInt("snoozeMinutes", 5));
                String fusionJson = fusionJsonFrom(item);
                int reqCode = 5000 + Math.abs(alarmId.hashCode() % 40000);
                String sig = triggerAtMs + "|" + kind + "|" + title + "|" + body + "|" + medId + "|" + doseTime + "|" + snoozeMin + "|" + fusionJson;
                nextMap.put(reqCode, sig);
                nextMapObj.put(String.valueOf(reqCode), sig);
                if (newIds.length() > 0) newIds.append(",");
                newIds.append(reqCode);

                String oldSig = prevMap.get(reqCode);
                if (forceReschedule || !sig.equals(oldSig)) {
                    anyAlarmChanged = true;
                    scheduleSingleExactAlarm(
                            context,
                            reqCode,
                            alarmId,
                            kind,
                            title,
                            body,
                            medId,
                            doseTime,
                            triggerAtMs,
                            snoozeMin,
                            fusionJson
                    );
                }
            }
        } catch (Exception ignored) {
        }

        // Cancel only alarms removed from the new schedule (instead of wiping all 60 every time)
        for (Integer oldReqCode : prevMap.keySet()) {
            if (!nextMap.containsKey(oldReqCode)) {
                anyAlarmChanged = true;
                try {
                    Intent cancelIntent = new Intent(context, ReminderAlarmReceiver.class);
                    cancelIntent.setAction(ACTION_FIRE_ALARM);
                    PendingIntent pi = PendingIntent.getBroadcast(
                            context,
                            oldReqCode,
                            cancelIntent,
                            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                    );
                    if (pi != null) {
                        am.cancel(pi);
                        pi.cancel();
                    }
                } catch (Exception ignored) {
                }
            }
        }

        // Explicitly cancel any stale water_* PendingIntents (e.g., slots 10..20 when switching to fasting mode)
        try {
            java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            sdf.setTimeZone(java.util.TimeZone.getTimeZone("Africa/Cairo"));
            String todayIso = sdf.format(new java.util.Date(nowMs));
            for (int cup = 1; cup <= 20; cup++) {
                String waterId = "water_" + todayIso + "_" + cup;
                int wReqCode = 5000 + Math.abs(waterId.hashCode() % 40000);
                if (!nextMap.containsKey(wReqCode)) {
                    Intent cancelWater = new Intent(context, ReminderAlarmReceiver.class);
                    cancelWater.setAction(ACTION_FIRE_ALARM);
                    PendingIntent wPi = PendingIntent.getBroadcast(
                            context,
                            wReqCode,
                            cancelWater,
                            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                    );
                    if (wPi != null) {
                        am.cancel(wPi);
                        wPi.cancel();
                        anyAlarmChanged = true;
                    }
                }
            }
        } catch (Exception ignored) {
        }

        SharedPreferences.Editor editor = prefs.edit()
                .putString("scheduled_sigs_map", nextMapObj.toString())
                .putString(KEY_SCHEDULED_IDS, newIds.toString())
                .putString(KEY_CACHED_SCHEDULE, alarmsArrayStr);
        if (!forceReschedule) {
            editor.putString("last_batch_raw", jsonArrayStr);
        }
        editor.apply();
        if (anyAlarmChanged || prevMap.isEmpty() || forceReschedule) {
            DayRhythmSyncService.onScheduleUpdated(context);
        }
    }

    private static final int FOCUS_ALARM_REQUEST_CODE = 49950;

    /** Native alarm for the running Focus (Pomodoro) phase end; replaced on each start, cancelled on pause/stop. */
    public static void scheduleFocusAlarm(Context context, long triggerAtMs, String title, String body, int snoozeMinutes) {
        if (context == null || triggerAtMs <= System.currentTimeMillis()) return;
        scheduleSingleExactAlarm(
                context,
                FOCUS_ALARM_REQUEST_CODE,
                "focus_pomodoro",
                "pomodoro",
                title,
                body,
                "",
                "",
                triggerAtMs,
                snoozeMinutes
        );
    }

    public static void cancelFocusAlarm(Context context) {
        if (context == null) return;
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent cancelIntent = new Intent(context, ReminderAlarmReceiver.class);
            cancelIntent.setAction(ACTION_FIRE_ALARM);
            PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    FOCUS_ALARM_REQUEST_CODE,
                    cancelIntent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
        }
    }

    public static void scheduleSingleExactAlarm(
            Context context,
            int requestCode,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            long triggerAtMs,
            int snoozeMinutes
    ) {
        scheduleSingleExactAlarm(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes, "");
    }

    public static void scheduleSingleExactAlarm(
            Context context,
            int requestCode,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            long triggerAtMs,
            int snoozeMinutes,
            String fusionJson
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent fireIntent = new Intent(context, ReminderAlarmReceiver.class);
        fireIntent.setAction(ACTION_FIRE_ALARM);
        fireIntent.putExtra(EXTRA_NOTIF_ID, requestCode);
        fireIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fireIntent.putExtra(EXTRA_KIND, kind);
        fireIntent.putExtra(EXTRA_TITLE, title);
        fireIntent.putExtra(EXTRA_BODY, body);
        fireIntent.putExtra(EXTRA_MED_ID, medId);
        fireIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        fireIntent.putExtra(EXTRA_SNOOZE_MIN, sanitizeSnoozeMinutes(snoozeMinutes));
        fireIntent.putExtra(EXTRA_FUSION, fusionJson != null ? fusionJson : "");

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                requestCode,
                fireIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent showPi = PendingIntent.getActivity(
                context,
                requestCode + 300_000,
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        boolean canExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                canExact = am.canScheduleExactAlarms();
            } catch (Throwable ignored) {
                canExact = false;
            }
        }
        if (canExact) {
            try {
                // setAlarmClock() bypasses OnePlus OxygenOS Doze & background throttling reliably!
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showPi), pi);
                return;
            } catch (SecurityException ignored) {
                // Exact alarm permission revoked (e.g. OxygenOS / Android 12-16); fall back safely.
            } catch (Throwable ignored) {
                // Fall back safely.
            }
        }
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {
        }
    }

    private static void showInteractiveNotification(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin,
            boolean fullScreen,
            String fusionJson,
            boolean silent
    ) {
        final String fusion = fusionJson != null ? fusionJson : "";
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        ensureAlarmChannel(context);
        if (silent) PrayerSilence.ensureChannel(nm);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
                context,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent doneIntent = new Intent(context, ReminderAlarmReceiver.class);
        doneIntent.setAction(ACTION_MARK_DONE);
        doneIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        doneIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        doneIntent.putExtra(EXTRA_KIND, kind);
        doneIntent.putExtra(EXTRA_MED_ID, medId);
        doneIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        doneIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent donePi = PendingIntent.getBroadcast(
                context,
                notifId + 100_000,
                doneIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(context, ReminderAlarmReceiver.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        snoozeIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        snoozeIntent.putExtra(EXTRA_KIND, kind);
        snoozeIntent.putExtra(EXTRA_TITLE, title);
        snoozeIntent.putExtra(EXTRA_BODY, body);
        snoozeIntent.putExtra(EXTRA_MED_ID, medId);
        snoozeIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        snoozeIntent.putExtra(EXTRA_SNOOZE_MIN, snoozeMin);
        snoozeIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent snoozePi = PendingIntent.getBroadcast(
                context,
                notifId + 200_000,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        // Locked / screen off → full-screen alert (AlarmActivity). Phone in use → Android shows a
        // heads-up banner from the top instead, never a full-screen takeover.
        Intent fsIntent = new Intent(context, AlarmActivity.class);
        fsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        fsIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        fsIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fsIntent.putExtra(EXTRA_KIND, kind);
        fsIntent.putExtra(EXTRA_TITLE, title);
        fsIntent.putExtra(EXTRA_BODY, body);
        fsIntent.putExtra(EXTRA_MED_ID, medId);
        fsIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        fsIntent.putExtra(EXTRA_SNOOZE_MIN, snoozeMin);
        fsIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent fullScreenPi = PendingIntent.getActivity(
                context,
                notifId + 300_000,
                fsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent dismissIntent = new Intent(context, ReminderAlarmReceiver.class);
        dismissIntent.setAction(ACTION_DISMISS);
        dismissIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        dismissIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        dismissIntent.putExtra(EXTRA_KIND, kind);
        dismissIntent.putExtra(EXTRA_MED_ID, medId);
        dismissIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent dismissPi = PendingIntent.getBroadcast(
                context,
                notifId + 400_000,
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String doneLabel = "water".equals(kind)
                ? "💧 شربت كوب ماء"
                : "medication".equals(kind)
                    ? "💊 أخذت الجرعة"
                    : "charge".equals(kind)
                        ? "🔋 فصلت الشاحن"
                        : "✓ تم";

        String kindLabelAr = "water".equals(kind)
                ? "ترطيب يومي"
                : "medication".equals(kind)
                    ? "العلاجات والأدوية"
                    : "charge".equals(kind)
                        ? "حماية البطارية"
                        : "prayer".equals(kind)
                            ? "مواقيت الصلاة"
                            : ("event".equals(kind) || "calendar".equals(kind))
                                ? "تقويم Google"
                                : "task".equals(kind)
                                    ? "مهام اليوم"
                                    : "habit".equals(kind)
                                        ? "عادات اليوم"
                                        : "إيقاع اليوم";

        String time12h = new java.text.SimpleDateFormat("hh:mm a", new java.util.Locale("ar")).format(new java.util.Date());
        String displayTitle = (title != null && !title.isEmpty()) ? title : "تنبيه إيقاع اليوم";
        String baseDesc = (body != null && !body.trim().isEmpty()) ? body.trim() : (kindLabelAr + " · " + time12h);
        String nextQueueHint = findNextScheduledSummary(context, alarmId);

        // Concise priority-ordered lines: 1) Core detail, 2) Next event
        StringBuilder richSb = new StringBuilder(baseDesc);
        if (doseTime != null && !doseTime.isEmpty() && "medication".equals(kind)) {
            richSb.append(" (").append(doseTime).append(")");
        }
        if (!nextQueueHint.isEmpty()) {
            richSb.append("\n⏭ ").append(nextQueueHint);
        }
        String shownBody = richSb.toString();

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, silent ? PrayerSilence.CHANNEL_ID : CHANNEL_ID)
                .setSmallIcon(smallIconForKind(kind))
                .setContentTitle(displayTitle)
                .setContentText(baseDesc)
                .setSubText(time12h)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .setBigContentTitle(displayTitle)
                        .setSummaryText(kindLabelAr + " · " + time12h)
                        .bigText(shownBody))
                // 1 minute active notification window; auto-snooze re-rings in 5m if unhandled
                .setTimeoutAfter(60_000L)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setColor(0xFF7FFFD4)
                .setVibrate(VIBRATION_PATTERN)
                .setAutoCancel(true)
                .setContentIntent(dismissPi)
                .setDeleteIntent(dismissPi)
                .addAction(0, "🔕 إيقاف", dismissPi)
                .addAction(0, doneLabel, donePi)
                .addAction(0, "⏰ تأجيل " + snoozeMin + " د", snoozePi);
        if (fullScreen) {
            builder.setFullScreenIntent(fullScreenPi, true);
        }
        if (silent) {
            // 0 removes the 60s timeout: the user reads this after the prayer.
            builder.setSilent(true).setVibrate(null).setPriority(NotificationCompat.PRIORITY_LOW).setTimeoutAfter(0L);
        }

        ActiveAlertStore.put(context, notifId, new AlertIdentity(fusionOccurrenceKey(fusion), alarmId, kind, medId));
        try {
            // Its own id, never the service's 1001: the service rewrites 1001 with the countdown
            // every few seconds, which wiped this alert (and its تم / تأجيل buttons) right away.
            nm.notify(notifId, builder.build());
            lastPrimaryAlertPostedMs = System.currentTimeMillis();
        } catch (SecurityException ignored) {
        }
    }

    /** Closes the lock-screen card for one notification, or every card when notifId is -1. */
    private static void closeAlarmUi(Context context, int notifId) {
        try {
            Intent close = new Intent(AlarmActivity.ACTION_CLOSE_ALARM_UI);
            close.setPackage(context.getPackageName());
            close.putExtra(EXTRA_NOTIF_ID, notifId);
            context.sendBroadcast(close);
        } catch (Exception ignored) {
        }
    }

    /** Tells the page to close only the card matching this key / id. */
    static void notifyWebDismissed(String occurrenceKey, String alertId, String action) {
        MainActivity activity = MainActivity.activeInstance;
        if (activity == null) return;
        try {
            JSONObject detail = new JSONObject()
                    .put("remote", true)
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("alertId", alertId != null ? alertId : "")
                    .put("action", action != null ? action : "");
            activity.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: " + detail + " }));"
            );
        } catch (Exception ignored) {
        }
    }

    /** Closes one alert; sound, auto-snooze and watcher stop only if that alert owns them. */
    static void closeAlert(Context context, int notifId) {
        if (autoSnoozeNotifId == notifId) cancelAutoSnooze();
        if (ringingNotifId == notifId) {
            stopRinging();
            CloudSignalClient.stopWatching();
        }
        cancelNotification(context, notifId);
        ActiveAlertStore.remove(context, notifId);
        closeAlarmUi(context, notifId);
    }

    /** Closes only the posted alerts this dismissal is about. */
    static void dismissMatching(Context context, String signalKey, String signalAlertId, String action, long signalTsMs) {
        if (context == null) return;
        boolean closed = false;
        for (ActiveAlertStore.Entry e : ActiveAlertStore.all(context)) {
            if (e.identity.matches(signalKey, signalAlertId, action, signalTsMs, e.firedAtMs)) {
                closeAlert(context, e.notifId);
                closed = true;
            }
        }
        if (closed) DayRhythmSyncService.advanceScheduleIfExpired(context);
    }

    public static String findNextScheduledSummary(Context context, String excludeAlarmId) {
        if (context == null) return "";
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_CACHED_SCHEDULE, "");
            if (raw == null || raw.isEmpty()) return "";
            JSONArray arr = new JSONArray(raw);
            long now = System.currentTimeMillis();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "");
                if (excludeAlarmId != null && !excludeAlarmId.isEmpty() && excludeAlarmId.equals(id)) {
                    continue;
                }
                long tMs = item.optLong("triggerAtMs", 0L);
                if (tMs > now + 20_000L) {
                    String nextTitle = item.optString("title", "").trim();
                    if (nextTitle.isEmpty()) continue;
                    String clock = new java.text.SimpleDateFormat("hh:mm a", new java.util.Locale("ar")).format(new java.util.Date(tMs));
                    return nextTitle + " (" + clock + ")";
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    /** The page closed one card: close its alert here, and let a deliberate re-trigger ring again. */
    static void dismissFromPage(Context context, String ref) {
        RECENT_FIRED_KEYS.keySet().removeIf(k -> !k.startsWith("occ:"));
        dismissMatching(context, ref, "", "", 0L);
    }

    /** Unkeyed "silence everything" from the page. Keyed dedupe entries stay, so nothing rings twice. */
    public static void cancelAllActiveAlarms(Context context) {
        RECENT_FIRED_KEYS.keySet().removeIf(k -> !k.startsWith("occ:"));
        cancelAutoSnooze();
        stopRinging();
        CloudSignalClient.stopWatching();
        if (context == null) return;
        closeAlarmUi(context, -1);
        for (ActiveAlertStore.Entry e : ActiveAlertStore.all(context)) {
            if (!PrayerSilence.isSilentNotification(context, e.notifId)) cancelNotification(context, e.notifId);
        }
        ActiveAlertStore.clear(context);
        DayRhythmSyncService.advanceScheduleIfExpired(context);
    }

    private static void cancelNotification(Context context, int notifId) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(notifId);
        }
    }

    private static void enqueuePendingQuickAction(
            Context context,
            String kind,
            String alarmId,
            String medId,
            String doseTime,
            String waterOpId
    ) {
        enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, waterOpId, "", "");
    }

    private static void broadcastPendingQueueUpdated(Context context) {
        Intent notifyIntent = new Intent(ACTION_PENDING_QUEUE_UPDATED);
        notifyIntent.setPackage(context.getPackageName());
        context.sendBroadcast(notifyIntent);
    }

    private static synchronized void enqueuePendingQuickAction(
            Context context,
            String kind,
            String alarmId,
            String medId,
            String doseTime,
            String waterOpId,
            String habitId,
            String occurrenceKey
    ) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
            String existing = prefs.getString(KEY_PENDING_ACTIONS, "[]");
            JSONArray arr = new JSONArray(existing != null ? existing : "[]");
            JSONObject obj = new JSONObject();
            obj.put("kind", kind != null ? kind : "general");
            obj.put("alarmId", alarmId != null ? alarmId : "");
            obj.put("medicationId", medId != null ? medId : "");
            obj.put("doseTime24", doseTime != null ? doseTime : "");
            if (habitId != null && !habitId.isEmpty()) obj.put("habitId", habitId);
            if (occurrenceKey != null && !occurrenceKey.isEmpty()) obj.put("occurrenceKey", occurrenceKey);
            obj.put("timestampMs", System.currentTimeMillis());
            if ("water".equals(kind)) {
                obj.put("waterOpId", waterOpId != null && !waterOpId.isEmpty() ? waterOpId : "w_nat_" + Long.toString(System.currentTimeMillis(), 36));
                obj.put("hydrationDateKey", localDateKey());
            }
            arr.put(obj);
            prefs.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized String consumePendingQuickActionsJson(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        if (raw != null && !raw.equals("[]")) {
            prefs.edit().putString(KEY_PENDING_ACTIONS, "[]").apply();
            return raw;
        }
        return "[]";
    }
}
