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
    private static final long FADE_MS = 15_000L;
    private static final float FADE_FLOOR_DB = -36f;

    private static final Object AUDIO_LOCK = new Object();
    static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final HandlerThread audioThread = new HandlerThread("DRAlarmAudio");
    static { audioThread.start(); }
    static final Handler audioHandler = new Handler(audioThread.getLooper());
    private static Runnable autoStopRingtone;
    private static volatile Context lastAppContext = null;

    private static Ringtone activeRingtone = null;
    private static Object activeSoundToken = null;
    private static MediaPlayer activePlayer = null;
    private static float playbackGain = 1f, fadeGain = 1f, focusGain = 1f;
    private static int focusState = FOCUS_FULL;

    static volatile int ringingNotifId = -1;

    static boolean isRingingFor(int notifId) {
        synchronized (AUDIO_LOCK) {
            return notifId != -1 && ringingNotifId == notifId && activeSoundToken != null;
        }
    }

    /** Effective volume = lift gain x wake fade x focus duck. Caller holds AUDIO_LOCK. */
    private static void applyVolume() {
        float v = playbackGain * fadeGain * focusGain;
        try {
            if (activePlayer != null) activePlayer.setVolume(v, v);
            if (activeRingtone != null && Build.VERSION.SDK_INT >= 28) activeRingtone.setVolume(v);
        } catch (Exception e) {
            Log.w(TAG, "setVolume failed", e);
        }
    }

    static void lowerVolumeForLift(int notifId) {
        synchronized (AUDIO_LOCK) {
            if (!isRingingFor(notifId) || playbackGain < 1f) return;
            Object token = activeSoundToken;
            new Runnable() {
                @Override public void run() {
                    synchronized (AUDIO_LOCK) {
                        if (activeSoundToken != token) return;
                        playbackGain = Math.max(0.25f, playbackGain - 0.0625f);
                        applyVolume();
                        if (playbackGain > 0.25f) audioHandler.postDelayed(this, 40L);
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
        else playNativeAlarmSound(lastAppContext, continuous, kind, family, AlarmFirePipeline.isSunlightAlert(key, kind, family));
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

    private static int getRingGapMs(Context context, int fallback) {
        return context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE)
                .getInt(KEY_RING_GAP_MS, fallback);
    }

    private static void playNativeAlarmSound(Context app, boolean continuous, String kind, String soundFamily, boolean singleRing) {
        final String family = AlarmSoundCatalog.familyFor(kind, soundFamily);
        try {
            AlarmAudioFocus.requestAlarmAudioFocus(app);
            final int soundRes = AlarmSoundCatalog.soundResForKind(app, kind, soundFamily);
            final Object token = new Object();
            final boolean fadeIn = "wake".equals(family) || "movement".equals(family);
            synchronized (AUDIO_LOCK) {
                activeSoundToken = token;
                fadeGain = fadeIn ? fadeCurve(0L) : 1f;
            }
            final int configuredRings = getRingRepeats(app, kind);
            final int limitRings = singleRing ? 1 : Math.max(0, configuredRings);
            final int gapMs = getRingGapMs(app, AlarmSoundCatalog.postGapMsForKind(kind));
            final int[] played = new int[]{0};
            Runnable pulse = new Runnable() {
                @Override
                public void run() {
                    synchronized (AUDIO_LOCK) {
                        if (activeSoundToken != token) return; // stopped/replaced meanwhile
                    }
                    playSoundOnce(app, soundRes, token, () -> {
                        synchronized (AUDIO_LOCK) {
                            if (activeSoundToken != token) return;
                            played[0]++;
                            if (limitRings > 0 && played[0] >= limitRings) activeSoundToken = null;
                            else audioHandler.postDelayed(this, gapMs);
                        }
                    });
                }
            };
            audioHandler.post(pulse);
            if (fadeIn) startFadeIn(token);
            long timeoutMs = limitRings > 0 ? limitRings * (15_000L + gapMs) + 2_000L
                    : (continuous || configuredRings == 0 ? 60_000L : 14_000L);
            autoStopRingtone = new Runnable() {
                @Override public void run() {
                    synchronized (AlarmAudioEngine.class) {
                        if (autoStopRingtone == this) stopRinging();
                    }
                }
            };
            mainHandler.postDelayed(autoStopRingtone, timeoutMs);
        } catch (Exception e) {
            Log.w(TAG, "playNativeAlarmSound failed for " + kind + "/" + soundFamily, e);
        }
        AlarmHaptics.vibrate(app, family);
    }

    private static float fadeCurve(long elapsedMs) {
        float x = Math.min(1f, elapsedMs / (float) FADE_MS);
        return (float) Math.pow(10.0, FADE_FLOOR_DB * (1f - x) / 20.0);
    }

    /** 15 s wake ramp spanning the repeat loop, so wake / movement never start at full volume. */
    private static void startFadeIn(Object token) {
        final long start = SystemClock.uptimeMillis();
        audioHandler.post(new Runnable() {
            @Override public void run() {
                synchronized (AUDIO_LOCK) {
                    if (activeSoundToken != token) return;
                    long elapsed = SystemClock.uptimeMillis() - start;
                    fadeGain = fadeCurve(elapsed);
                    applyVolume();
                    if (elapsed < FADE_MS) audioHandler.postDelayed(this, 150L);
                }
            }
        });
    }

    public static synchronized void stopRinging() {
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
            AlarmAudioFocus.abandonAlarmAudioFocus(app);
            try {
                Vibrator vib = (Vibrator) app.getSystemService(Context.VIBRATOR_SERVICE);
                if (vib != null) vib.cancel();
            } catch (Exception e) {
                Log.w(TAG, "vibrator cancel failed", e);
            }
        }
    }

    /** Caller holds AUDIO_LOCK. */
    private static void releaseRingtone() {
        if (activeRingtone == null) return;
        try { activeRingtone.stop(); }
        catch (Exception e) { Log.w(TAG, "ringtone stop failed", e); }
        activeRingtone = null;
    }

    /** Caller holds AUDIO_LOCK. */
    private static void releasePlayer() {
        if (activePlayer == null) return;
        try { activePlayer.release(); }
        catch (Exception e) { Log.w(TAG, "player release failed", e); }
        activePlayer = null;
    }

    /** Runs on audioHandler: prepare() blocks here, never on the main looper. */
    private static void playSoundOnce(Context app, int soundRes, Object token, Runnable onCompleted) {
        MediaPlayer mp = AlarmPlayers.prepareRaw(app, soundRes);
        if (mp == null) {
            Ringtone r = AlarmPlayers.systemAlarmTone(app);
            synchronized (AUDIO_LOCK) {
                if (r != null && activeSoundToken == token) {
                    releaseRingtone();
                    activeRingtone = r;
                    applyVolume();
                    try {
                        if (focusState != FOCUS_PAUSED) r.play();
                    } catch (Exception e) {
                        Log.w(TAG, "system alarm tone play failed", e);
                    }
                }
            }
            audioHandler.postDelayed(() -> {
                synchronized (AUDIO_LOCK) {
                    if (activeSoundToken != token) return;
                    releaseRingtone();
                    if (onCompleted != null) onCompleted.run();
                }
            }, 1400L);
            return;
        }
        mp.setOnCompletionListener(p -> {
            synchronized (AUDIO_LOCK) {
                if (activePlayer != p) return;
                activePlayer = null;
                p.release();
                if (onCompleted != null) onCompleted.run();
            }
        });
        synchronized (AUDIO_LOCK) {
            if (activeSoundToken != token) {
                mp.release();
                return;
            }
            releaseRingtone();
            releasePlayer();
            activePlayer = mp;
            applyVolume();
            try {
                if (focusState != FOCUS_PAUSED) mp.start(); // else onFocusChanged(FULL) starts it
            } catch (Exception e) {
                Log.w(TAG, "player start failed", e);
            }
        }
    }
}
