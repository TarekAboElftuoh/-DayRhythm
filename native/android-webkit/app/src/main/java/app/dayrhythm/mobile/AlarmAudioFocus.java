package app.dayrhythm.mobile;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;

/** Alarm-stream audio focus held while an alert rings. */
final class AlarmAudioFocus {
    private AlarmAudioFocus() {
    }

    private static AudioFocusRequest activeFocusRequest = null;
    private static final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        // Alarm audio takes priority; if transient loss occurs, alarm stream handles focus
    };

    static void requestAlarmAudioFocus(Context context) {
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
                                    .setOnAudioFocusChangeListener(focusChangeListener, AlarmAudioEngine.mainHandler);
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

    static void abandonAlarmAudioFocus(Context context) {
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
}
