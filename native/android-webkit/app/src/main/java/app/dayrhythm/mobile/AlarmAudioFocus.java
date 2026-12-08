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

    /** Duck on "can duck", pause on any other loss (call, other alarm), restore on regain. */
    private static final AudioManager.OnAudioFocusChangeListener focusChangeListener = change -> {
        switch (change) {
            case AudioManager.AUDIOFOCUS_GAIN:
                AlarmAudioEngine.onFocusChanged(AlarmAudioEngine.FOCUS_FULL);
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                AlarmAudioEngine.onFocusChanged(AlarmAudioEngine.FOCUS_DUCKED);
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
            case AudioManager.AUDIOFOCUS_LOSS:
                // Pause, don't kill: the ring window's auto-stop still ends it if focus never returns.
                AlarmAudioEngine.onFocusChanged(AlarmAudioEngine.FOCUS_PAUSED);
                break;
            default:
                break;
        }
    };

    static void requestAlarmAudioFocus(Context context) {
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
                        .setOnAudioFocusChangeListener(focusChangeListener, AlarmAudioEngine.audioHandler)
                        .build();
            }
            int res = am.requestAudioFocus(activeFocusRequest);
            if (res != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) Log.w(TAG, "alarm focus not granted: " + res);
        } catch (Exception e) {
            Log.w(TAG, "requestAudioFocus failed", e);
        }
    }

    static void abandonAlarmAudioFocus(Context context) {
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
