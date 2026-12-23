package app.dayrhythm.mobile;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.util.Log;

/** Builds alarm-routed players. prepare() blocks, so call these only off the main looper. */
final class AlarmPlayers {
    private AlarmPlayers() {
    }

    private static final String TAG = "DRAlarmAudio";

    /** USAGE_ALARM alone routes to the Alarm volume (no deprecated stream types), so it is heard
     *  when media/ringer is silent; the app's own meeting / prayer quiet modes decide that. */
    static final AudioAttributes ALARM_ATTRS = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setFlags(AudioAttributes.FLAG_AUDIBILITY_ENFORCED)
            .build();

    /** Prepared player for a res/raw sound, or null when it cannot be opened / decoded. */
    static MediaPlayer prepareRaw(Context app, int soundRes) {
        MediaPlayer mp = null;
        try (AssetFileDescriptor afd = app.getResources().openRawResourceFd(soundRes)) {
            mp = new MediaPlayer();
            mp.setWakeMode(app, android.os.PowerManager.PARTIAL_WAKE_LOCK);
            mp.setAudioAttributes(ALARM_ATTRS);
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.prepare();
            return mp;
        } catch (Exception e) {
            Log.w(TAG, "raw sound " + soundRes + " failed, using system alarm tone", e);
            if (mp != null) mp.release();
            return null;
        }
    }

    /** System alarm (else notification) tone with alarm attributes, or null. */
    static Ringtone systemAlarmTone(Context app) {
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            Ringtone r = uri != null ? RingtoneManager.getRingtone(app, uri) : null;
            if (r != null) r.setAudioAttributes(ALARM_ATTRS);
            return r;
        } catch (Exception e) {
            Log.w(TAG, "system alarm tone failed", e);
            return null;
        }
    }
}
