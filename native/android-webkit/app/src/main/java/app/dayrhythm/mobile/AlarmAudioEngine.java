package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_RING_GAP_MS;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Loud native alarm audio and vibration: one ringing alert at a time. */
final class AlarmAudioEngine {
    private AlarmAudioEngine() {}

    static final long[] VIBRATION_PATTERN = new long[]{0, 420, 220, 420, 220, 520};

    private static final Object AUDIO_LOCK = new Object();
    private static Ringtone activeRingtone = null;
    static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final Runnable autoStopRingtoneRunnable = AlarmAudioEngine::stopRinging;
    private static volatile Context lastAppContext = null;

    private static Object activeSoundToken = null;
    private static MediaPlayer activePlayer = null;
    private static float playbackGain = 1f;

    private static Runnable pulseRunnable = null;

    /** Notification that owns the current sound / watcher. */
    static volatile int ringingNotifId = -1;

    static boolean isRingingFor(int notifId) {
        synchronized (AUDIO_LOCK) {
            return notifId != -1 && ringingNotifId == notifId && activeSoundToken != null;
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
                        if (activePlayer != null) activePlayer.setVolume(playbackGain, playbackGain);
                        if (activeRingtone != null && Build.VERSION.SDK_INT >= 28) activeRingtone.setVolume(playbackGain);
                        if (playbackGain > 0.25f) mainHandler.postDelayed(this, 40L);
                    }
                }
            }.run();
        }
    }

    /** Rings by the alarm's own sound family, or only vibrates when its silence rule applies. */
    static void ringForAlarm(Context context, int notifId, boolean continuous, String kind, String fusionJson) {
        ringingNotifId = notifId;
        if (QuickActionProcessor.fusionMuted(fusionJson)) {
            stopRinging();
            vibrateOnce(context);
        } else {
            playNativeAlarmSound(context, continuous, kind, QuickActionProcessor.soundFamilyFrom(fusionJson));
        }
    }

    /** Back-compat overload: no category known, falls back to the generic prompt tone. */
    public static void playNativeAlarmSound(Context context, boolean continuous) {
        playNativeAlarmSound(context, continuous, null);
    }

    static void vibrateOnce(Context context) {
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
        lastAppContext = context.getApplicationContext();
        stopRinging();
        try {
            AlarmAudioFocus.requestAlarmAudioFocus(lastAppContext);

            final int soundRes = AlarmSoundCatalog.soundResForKind(context, kind, soundFamily);
            final int postGapMs = AlarmSoundCatalog.postGapMsForKind(kind);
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
                    playSoundOnce(app, soundRes, token, () -> {
                        synchronized (AUDIO_LOCK) {
                            if (activeSoundToken != token) return;
                            played[0]++;
                            if (limitRings > 0 && played[0] >= limitRings) {
                                if (activeRingtone == null) activeSoundToken = null;
                                return;
                            }
                            mainHandler.postDelayed(this, gapMs);
                        }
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
            playbackGain = 1f;
            if (activePlayer != null) {
                try {
                    activePlayer.release();
                } catch (Exception ignored) {
                }
                activePlayer = null;
            }
        }
        if (lastAppContext != null) {
            AlarmAudioFocus.abandonAlarmAudioFocus(lastAppContext);
            try {
                Vibrator vib = (Vibrator) lastAppContext.getSystemService(Context.VIBRATOR_SERVICE);
                if (vib != null) vib.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    private static void playSoundOnce(Context app, int soundRes, Object token, Runnable onCompleted) {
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
                mp = MediaPlayer.create(app, soundRes, alarmAttrs, 0);
                if (mp != null) {
                    //noinspection deprecation
                    mp.setAudioStreamType(AudioManager.STREAM_ALARM);
                }
            }

            if (mp == null) {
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
                        synchronized (AUDIO_LOCK) {
                            if (activeSoundToken != token) return;
                            if (Build.VERSION.SDK_INT >= 28) r.setVolume(playbackGain);
                            r.play();
                            activeRingtone = r;
                        }
                    }
                }
                if (onCompleted != null) mainHandler.postDelayed(onCompleted, 1400L);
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
                if (activePlayer != null) {
                    try {
                        activePlayer.release();
                    } catch (Exception ignored) {
                    }
                }
                activePlayer = mp;
                mp.setVolume(playbackGain, playbackGain);
                mp.start();
            }
        } catch (Exception ignored) {
        }
    }
}
