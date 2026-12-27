package app.dayrhythm.mobile;

import android.content.Context;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.os.SystemClock;
import android.util.Log;

/**
 * The repeat loop of one ring, plus its volume and timing math. Playback state and its lock stay in
 * AlarmAudioEngine. No Android static state here, so the math runs in plain JVM tests.
 */
final class AlarmRingLoop {
    private AlarmRingLoop() {}
    private static final String TAG = "DRAlarmAudio";
    static final float LIFT_FLOOR = 0.25f;
    private static final long FADE_MS = 15_000L;
    private static final float FADE_FLOOR_DB = -36f;

    static void play(Context app, boolean continuous, String kind, String soundFamily, boolean singleRing) {
        final String family = AlarmSoundCatalog.familyFor(kind, soundFamily);
        try {
            AlarmAudioFocus.requestAlarmAudioFocus(app);
            final int soundRes = AlarmSoundCatalog.soundResForKind(app, kind, soundFamily);
            final Object token = new Object();
            final boolean fadeIn = "wake".equals(family) || "movement".equals(family);
            synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                AlarmAudioEngine.activeSoundToken = token;
                AlarmAudioEngine.fadeGain = fadeIn ? fadeCurve(0L) : 1f;
            }
            final int configuredRings = AlarmAudioEngine.getRingRepeats(app, kind);
            final int limitRings = ringLimit(singleRing, configuredRings);
            final int gapMs = AlarmAudioEngine.getRingGapMs(app, AlarmSoundCatalog.postGapMsForKind(kind));
            final int[] played = new int[]{0};
            Runnable pulse = new Runnable() {
                @Override
                public void run() {
                    synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                        if (AlarmAudioEngine.activeSoundToken != token) return; // stopped/replaced meanwhile
                    }
                    playSoundOnce(app, soundRes, token, () -> {
                        synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                            if (AlarmAudioEngine.activeSoundToken != token) return;
                            played[0]++;
                            if (limitRings > 0 && played[0] >= limitRings) AlarmAudioEngine.activeSoundToken = null;
                            else AlarmAudioEngine.audioHandler.postDelayed(this, gapMs);
                        }
                    });
                }
            };
            AlarmAudioEngine.audioHandler.post(pulse);
            if (fadeIn) startFadeIn(token);
            AlarmAudioEngine.scheduleAutoStop(timeoutMs(limitRings, gapMs, continuous, configuredRings));
        } catch (Exception e) {
            Log.w(TAG, "playNativeAlarmSound failed for " + kind + "/" + soundFamily, e);
        }
        AlarmHaptics.vibrate(app, family);
    }

    /** Effective volume = lift gain x wake fade x focus duck. */
    static float effectiveGain(float lift, float fade, float focus) {
        return lift * fade * focus;
    }

    /** One 40 ms step of the lift-the-phone volume drop. */
    static float liftStep(float gain) {
        return Math.max(LIFT_FLOOR, gain - 0.0625f);
    }

    /** 0 = no ring limit. configuredRings is -1 when never configured. */
    static int ringLimit(boolean singleRing, int configuredRings) {
        return singleRing ? 1 : Math.max(0, configuredRings);
    }

    /** Safety stop for the whole repeat loop. */
    static long timeoutMs(int limitRings, int gapMs, boolean continuous, int configuredRings) {
        return limitRings > 0 ? limitRings * (15_000L + gapMs) + 2_000L
                : (continuous || configuredRings == 0 ? 60_000L : 14_000L);
    }

    static float fadeCurve(long elapsedMs) {
        float x = Math.min(1f, elapsedMs / (float) FADE_MS);
        return (float) Math.pow(10.0, FADE_FLOOR_DB * (1f - x) / 20.0);
    }

    /** 15 s wake ramp spanning the repeat loop, so wake / movement never start at full volume. */
    private static void startFadeIn(Object token) {
        final long start = SystemClock.uptimeMillis();
        AlarmAudioEngine.audioHandler.post(new Runnable() {
            @Override public void run() {
                synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                    if (AlarmAudioEngine.activeSoundToken != token) return;
                    long elapsed = SystemClock.uptimeMillis() - start;
                    AlarmAudioEngine.fadeGain = fadeCurve(elapsed);
                    AlarmAudioEngine.applyVolume();
                    if (elapsed < FADE_MS) AlarmAudioEngine.audioHandler.postDelayed(this, 150L);
                }
            }
        });
    }

    /** Runs on AlarmAudioEngine.audioHandler: prepare() blocks here, never on the main looper. */
    private static void playSoundOnce(Context app, int soundRes, Object token, Runnable onCompleted) {
        MediaPlayer mp = AlarmPlayers.prepareRaw(app, soundRes);
        if (mp == null) {
            Ringtone r = AlarmPlayers.systemAlarmTone(app);
            synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                if (r != null && AlarmAudioEngine.activeSoundToken == token) {
                    AlarmAudioEngine.releaseRingtone();
                    AlarmAudioEngine.activeRingtone = r;
                    AlarmAudioEngine.applyVolume();
                    try {
                        if (AlarmAudioEngine.focusState != AlarmAudioEngine.FOCUS_PAUSED) r.play();
                    } catch (Exception e) {
                        Log.w(TAG, "system alarm tone play failed", e);
                    }
                }
            }
            AlarmAudioEngine.audioHandler.postDelayed(() -> {
                synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                    if (AlarmAudioEngine.activeSoundToken != token) return;
                    AlarmAudioEngine.releaseRingtone();
                    if (onCompleted != null) onCompleted.run();
                }
            }, 1400L);
            return;
        }
        mp.setOnCompletionListener(p -> {
            synchronized (AlarmAudioEngine.AUDIO_LOCK) {
                if (AlarmAudioEngine.activePlayer != p) return;
                AlarmAudioEngine.activePlayer = null;
                p.release();
                if (onCompleted != null) onCompleted.run();
            }
        });
        synchronized (AlarmAudioEngine.AUDIO_LOCK) {
            if (AlarmAudioEngine.activeSoundToken != token) {
                mp.release();
                return;
            }
            AlarmAudioEngine.releaseRingtone();
            AlarmAudioEngine.releasePlayer();
            AlarmAudioEngine.activePlayer = mp;
            AlarmAudioEngine.applyVolume();
            try {
                if (AlarmAudioEngine.focusState != AlarmAudioEngine.FOCUS_PAUSED) mp.start(); // else onFocusChanged(FULL) starts it
            } catch (Exception e) {
                Log.w(TAG, "player start failed", e);
            }
        }
    }
}
