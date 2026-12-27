package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_RING_GAP_MS;

import android.content.Context;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.os.Vibrator;
import android.util.Log;

/** Loud native alarm audio and vibration: one ringing alert at a time. */
final class AlarmAudioEngine {
    private AlarmAudioEngine() {}
    private static final String TAG = "DRAlarmAudio";
    static final long[] VIBRATION_PATTERN = new long[]{0, 420, 220, 420, 220, 520};
    static final int FOCUS_FULL = 0, FOCUS_DUCKED = 1, FOCUS_PAUSED = 2;

    static final Object AUDIO_LOCK = new Object();
    static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final HandlerThread audioThread = new HandlerThread("DRAlarmAudio");
    static { audioThread.start(); }
    static final Handler audioHandler = new Handler(audioThread.getLooper());
    private static Runnable autoStopRingtone;
    private static volatile Context lastAppContext = null;

    static Ringtone activeRingtone = null;
    static Object activeSoundToken = null;
    static MediaPlayer activePlayer = null;
    private static float playbackGain = 1f, focusGain = 1f;
    static float fadeGain = 1f;
    static int focusState = FOCUS_FULL;

    static volatile int ringingNotifId = -1;

    static boolean isRingingFor(int notifId) {
        synchronized (AUDIO_LOCK) {
            return notifId != -1 && ringingNotifId == notifId && activeSoundToken != null;
        }
    }

    /** Effective volume = lift gain x wake fade x the lower of focus and voice duck. Caller holds AUDIO_LOCK. */
    static void applyVolume() {
        float voiceGain = AlarmVoiceAudio.STATE.gain(ringingNotifId, SystemClock.elapsedRealtime());
        float v = AlarmRingLoop.effectiveGain(playbackGain, fadeGain, Math.min(focusGain, voiceGain));
        try {
            if (activePlayer != null) activePlayer.setVolume(v, v);
            if (activeRingtone != null && Build.VERSION.SDK_INT >= 28) activeRingtone.setVolume(v);
        } catch (Exception e) {
            Log.w(TAG, "setVolume failed", e);
        }
    }

    static void refreshVolume() {
        synchronized (AUDIO_LOCK) {
            applyVolume();
        }
    }

    /** Under the class lock, so a new ring cannot lose the focus it just took. */
    static synchronized void endVoiceSession(int notifId) {
        if (AlarmVoiceAudio.STATE.end(notifId)) AlarmAudioFocus.abandonAlarmAudioFocus(lastAppContext);
        AlarmAudioFocus.voiceEnded();
        refreshVolume();
    }

    static void lowerVolumeForLift(int notifId) {
        synchronized (AUDIO_LOCK) {
            if (!isRingingFor(notifId) || playbackGain < 1f) return;
            Object token = activeSoundToken;
            new Runnable() {
                @Override public void run() {
                    synchronized (AUDIO_LOCK) {
                        if (activeSoundToken != token) return;
                        playbackGain = AlarmRingLoop.liftStep(playbackGain);
                        applyVolume();
                        if (playbackGain > AlarmRingLoop.LIFT_FLOOR) audioHandler.postDelayed(this, 40L);
                    }
                }
            }.run();
        }
    }

    static void onFocusChanged(int state) {
        synchronized (AUDIO_LOCK) {
            int prev = focusState;
            focusState = state;
            focusGain = state == FOCUS_DUCKED ? 0.3f : 1f;
            try {
                if (activePlayer != null) {
                    if (state == FOCUS_PAUSED && activePlayer.isPlaying()) activePlayer.pause();
                    else if (prev == FOCUS_PAUSED && state != FOCUS_PAUSED) activePlayer.start();
                }
                if (state == FOCUS_PAUSED && activeRingtone != null && activeRingtone.isPlaying()) activeRingtone.stop();
            } catch (Exception e) {
                Log.w(TAG, "focus change " + state + " failed", e);
            }
            applyVolume();
        }
    }

    static synchronized void ringForAlarm(Context context, int notifId, boolean continuous, String kind,
                                          String fusionJson, String alarmId, String title, boolean testRing) {
        if (context == null) return;
        stopRinging();
        lastAppContext = context.getApplicationContext();
        ringingNotifId = notifId;
        String key = QuickActionProcessor.fusionOccurrenceKey(fusionJson);
        String family = VibrateFamilies.resolve(kind, QuickActionProcessor.soundFamilyFrom(fusionJson), alarmId, key, title);
        boolean muted = QuickActionProcessor.fusionMuted(fusionJson) || (!testRing && SilencePolicy.vibrateOnly(context, family));
        if ("fajr".equals(family)) family = "prayer";
        if (muted) AlarmHaptics.vibrate(context, family);
        else AlarmRingLoop.play(lastAppContext, continuous, kind, family, AlarmFirePipeline.isSunlightAlert(key, kind, family));
    }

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

    static int getRingRepeats(Context context, String kind) {
        return context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE)
                .getInt(KEY_RING_REPEATS_PREFIX + kind, -1); // -1 = never configured
    }

    static int getRingGapMs(Context context, int fallback) {
        return context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE)
                .getInt(KEY_RING_GAP_MS, fallback);
    }

    /** Caller holds the class lock. Stops this ring after timeoutMs unless a newer one replaced it. */
    static void scheduleAutoStop(long timeoutMs) {
        ringWake = keepAwake(lastAppContext, timeoutMs + 1000L);
        autoStopRingtone = new Runnable() {
            @Override public void run() {
                synchronized (AlarmAudioEngine.class) {
                    if (autoStopRingtone == this) stopRinging(AlarmVoiceAudio.STATE.keepFocus(ringingNotifId));
                }
            }
        };
        mainHandler.postDelayed(autoStopRingtone, timeoutMs);
    }

    public static synchronized void stopRinging() {
        AlarmVoiceAudio.STATE.ringStopped();
        stopRinging(false);
    }

    private static android.os.PowerManager.WakeLock ringWake;
    static android.os.PowerManager.WakeLock keepAwake(Context context, long timeout) {
        try {
            android.os.PowerManager.WakeLock lock = context.getSystemService(android.os.PowerManager.class)
                    .newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "DayRhythm:AlarmAudio");
            lock.setReferenceCounted(false);
            lock.acquire(timeout);
            return lock;
        } catch (RuntimeException e) { Log.w(TAG, "Wake lock unavailable", e); return null; }
    }

    /** keepFocus: the ring ran out while a voice session still listens, so paused media stays paused. */
    private static synchronized void stopRinging(boolean keepFocus) {
        if (ringWake != null && ringWake.isHeld()) ringWake.release();
        ringWake = null;
        if (autoStopRingtone != null) mainHandler.removeCallbacks(autoStopRingtone);
        autoStopRingtone = null;
        audioHandler.removeCallbacksAndMessages(null); // pulse, fade, lift and ringtone-completion loops
        synchronized (AUDIO_LOCK) {
            releaseRingtone();
            activeSoundToken = null;
            playbackGain = fadeGain = focusGain = 1f;
            focusState = FOCUS_FULL;
            releasePlayer();
        }
        Context app = lastAppContext;
        if (app != null) {
            if (!keepFocus) AlarmAudioFocus.abandonAlarmAudioFocus(app);
            try {
                Vibrator vib = (Vibrator) app.getSystemService(Context.VIBRATOR_SERVICE);
                if (vib != null) vib.cancel();
            } catch (Exception e) {
                Log.w(TAG, "vibrator cancel failed", e);
            }
        }
    }

    /** Caller holds AUDIO_LOCK. */
    static void releaseRingtone() {
        if (activeRingtone == null) return;
        try { activeRingtone.stop(); }
        catch (Exception e) { Log.w(TAG, "ringtone stop failed", e); }
        activeRingtone = null;
    }

    /** Caller holds AUDIO_LOCK. */
    static void releasePlayer() {
        if (activePlayer == null) return;
        try { activePlayer.release(); }
        catch (Exception e) { Log.w(TAG, "player release failed", e); }
        activePlayer = null;
    }
}
