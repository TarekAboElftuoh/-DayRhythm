package app.dayrhythm.mobile;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.util.Log;

/** Alarm-stream audio focus held while an alert rings. */
final class AlarmAudioFocus {
    private AlarmAudioFocus() {
    }

    private static final String TAG = "DRAlarmFocus";
    private static AudioFocusRequest activeFocusRequest = null;
    private static int systemFocus = AlarmAudioEngine.FOCUS_FULL;
    /** A pause that waits for the voice session to end. */
    private static boolean pauseAfterVoice;

    /**
     * Duck on "can duck", pause on any other loss (call, other alarm), restore on regain. While voice listens, a
     * short loss is most likely our own speech recognizer, and it must not silence the alarm. A call ends the
     * session within 150 ms, and the pause then follows.
     */
    static int stateFor(int change, boolean listening) {
        return switch (change) {
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> AlarmAudioEngine.FOCUS_DUCKED;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT ->
                    listening ? AlarmAudioEngine.FOCUS_DUCKED : AlarmAudioEngine.FOCUS_PAUSED;
            case AudioManager.AUDIOFOCUS_LOSS -> AlarmAudioEngine.FOCUS_PAUSED;
            default -> AlarmAudioEngine.FOCUS_FULL;
        };
    }

    private static synchronized void onSystemFocus(int change) {
        switch (change) {
            case AudioManager.AUDIOFOCUS_GAIN, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK,
                    AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, AudioManager.AUDIOFOCUS_LOSS -> {
                systemFocus = stateFor(change, AlarmVoiceAudio.STATE.listening());
                pauseAfterVoice = systemFocus != stateFor(change, false);
            }
            default -> { return; }
        }
        AlarmAudioEngine.onFocusChanged(systemFocus);
    }

    /** Whoever still holds the focus after listening gets the usual pause, until the regain. */
    static synchronized void voiceEnded() {
        if (!pauseAfterVoice) return;
        pauseAfterVoice = false;
        systemFocus = AlarmAudioEngine.FOCUS_PAUSED;
        AlarmAudioEngine.onFocusChanged(systemFocus);
    }

    static synchronized void requestAlarmAudioFocus(Context context) {
        if (context == null) return;
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (activeFocusRequest == null) {
                AudioAttributes alarmAttrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setFlags(AudioAttributes.FLAG_AUDIBILITY_ENFORCED)
                        .build();
                activeFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                        .setAudioAttributes(alarmAttrs)
                        .setAcceptsDelayedFocusGain(false)
                        .setWillPauseWhenDucked(false) // we duck ourselves in the listener
                        .setOnAudioFocusChangeListener(AlarmAudioFocus::onSystemFocus, AlarmAudioEngine.audioHandler)
                        .build();
            }
            int res = am.requestAudioFocus(activeFocusRequest);
            if (res != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) Log.w(TAG, "alarm focus not granted: " + res);
        } catch (Exception e) {
            Log.w(TAG, "requestAudioFocus failed", e);
        }
    }

    static synchronized void abandonAlarmAudioFocus(Context context) {
        systemFocus = AlarmAudioEngine.FOCUS_FULL;
        pauseAfterVoice = false;
        if (context == null || activeFocusRequest == null) return;
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) am.abandonAudioFocusRequest(activeFocusRequest);
        } catch (Exception e) {
            Log.w(TAG, "abandonAudioFocus failed", e);
        }
        activeFocusRequest = null;
    }
}
