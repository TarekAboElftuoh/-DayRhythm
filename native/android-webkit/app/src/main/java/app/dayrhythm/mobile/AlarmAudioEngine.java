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
    /** Dedicated audio thread: MediaPlayer prepare + ring/fade loops never block the UI looper. */
    private static final HandlerThread audioThread = new HandlerThread("DRAlarmAudio");
    static { audioThread.start(); }
    static final Handler audioHandler = new Handler(audioThread.getLooper());
    private static final Runnable autoStopRingtoneRunnable = AlarmAudioEngine::stopRinging;
    private static volatile Context lastAppContext = null;

    private static Ringtone activeRingtone = null;
    private static Object activeSoundToken = null;
    private static MediaPlayer activePlayer = null;
    private static float playbackGain = 1f, fadeGain = 1f, focusGain = 1f;
    private static int focusState = FOCUS_FULL;

    /** Notification that owns the current sound / watcher. */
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

    /** Called by AlarmAudioFocus on the audio thread: duck, pause, or restore the ringing sound. */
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

    /** Rings by the alarm's own sound family, or only vibrates when its silence rule applies. */
    static void ringForAlarm(Context context, int notifId, boolean continuous, String kind, String fusionJson) {
        ringingNotifId = notifId;
        String family = QuickActionProcessor.soundFamilyFrom(fusionJson);
        if (QuickActionProcessor.fusionMuted(fusionJson)) {
            stopRinging();
            AlarmHaptics.vibrate(context, AlarmSoundCatalog.familyFor(kind, family));
        } else {
            playNativeAlarmSound(context, continuous, kind, family);
        }
    }

    /** Back-compat overload: no category known, falls back to the generic prompt tone. */
    public static void playNativeAlarmSound(Context context, boolean continuous) {
        playNativeAlarmSound(context, continuous, null);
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

    public static void playNativeAlarmSound(Context context, boolean continuous, String kind) {
        playNativeAlarmSound(context, continuous, kind, null);
    }

    public static void playNativeAlarmSound(Context context, boolean continuous, String kind, String soundFamily) {
        if (context == null) return;
        final Context app = context.getApplicationContext();
        lastAppContext = app;
        stopRinging();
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
            // Every kind honors the user's ring count + gap (0 = continuous, absent = caller's flag).
            final int configuredRings = getRingRepeats(app, kind);
            final int limitRings = String.valueOf(soundFamily).matches("sunrise|noon_sun|sunset|sunlight_end") && String.valueOf(kind).matches("event|general") ? 1 : Math.max(0, configuredRings); // sunlight rings once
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
                            if (limitRings > 0 && played[0] >= limitRings) {
                                if (activeRingtone == null) activeSoundToken = null;
                                return;
                            }
                            audioHandler.postDelayed(this, gapMs);
                        }
                    });
                }
            };
            audioHandler.post(pulse);
            if (fadeIn) startFadeIn(token);
            // Max 1 minute continuous audio per alert window before 5-minute snooze/wait cycle
            if (limitRings > 0) {
                // Safety cap only: rings * (assume <=15s sound + gap)
                mainHandler.postDelayed(autoStopRingtoneRunnable, (long) limitRings * (15_000L + gapMs) + 2_000L);
            } else {
                mainHandler.postDelayed(autoStopRingtoneRunnable, continuous || configuredRings == 0 ? 60_000L : 14_000L);
            }
        } catch (Exception e) {
            Log.w(TAG, "playNativeAlarmSound failed for " + kind + "/" + soundFamily, e);
        }
        AlarmHaptics.vibrate(app, family);
    }

    /** Log-taper fade: linear in dB from FADE_FLOOR_DB to 0 dB over FADE_MS, so it sounds even. */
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

    public static void stopRinging() {
        // Do NOT clear RECENT_FIRED_KEYS here: playNativeAlarmSound() calls stopRinging() on every
        // fire, which wiped the dedupe map and let the scheduled + live JS paths both post.
        mainHandler.removeCallbacks(autoStopRingtoneRunnable);
        audioHandler.removeCallbacksAndMessages(null); // pulse, fade, lift and ringtone-completion loops
        synchronized (AUDIO_LOCK) {
            try {
                if (activeRingtone != null && activeRingtone.isPlaying()) activeRingtone.stop();
            } catch (Exception e) {
                Log.w(TAG, "ringtone stop failed", e);
            }
            activeRingtone = null;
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
    private static void releasePlayer() {
        if (activePlayer == null) return;
        try {
            activePlayer.release();
        } catch (Exception e) {
            Log.w(TAG, "player release failed", e);
        }
        activePlayer = null;
    }

    /** Runs on audioHandler: prepare() blocks here, never on the main looper. */
    private static void playSoundOnce(Context app, int soundRes, Object token, Runnable onCompleted) {
        MediaPlayer mp = AlarmPlayers.prepareRaw(app, soundRes);
        if (mp == null) {
            Ringtone r = AlarmPlayers.systemAlarmTone(app);
            synchronized (AUDIO_LOCK) {
                if (r != null && activeSoundToken == token) {
                    activeRingtone = r;
                    applyVolume();
                    try {
                        if (focusState != FOCUS_PAUSED) r.play();
                    } catch (Exception e) {
                        Log.w(TAG, "system alarm tone play failed", e);
                    }
                }
            }
            if (onCompleted != null) audioHandler.postDelayed(onCompleted, 1400L);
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
