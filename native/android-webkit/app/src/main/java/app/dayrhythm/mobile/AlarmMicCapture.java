package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Build;
import android.os.SystemClock;

import java.util.Arrays;
import java.util.function.BooleanSupplier;

final class AlarmMicCapture implements AutoCloseable {
    private AudioRecord recorder;
    private AcousticEchoCanceler echo;
    private boolean closed;

    // AlarmVoiceGuard checks permission before starting this one-shot recorder.
    @SuppressLint("MissingPermission")
    synchronized boolean start() {
        if (closed) return false;
        int rate = SpeakerGate.SAMPLE_RATE;
        int channel = AudioFormat.CHANNEL_IN_MONO, format = AudioFormat.ENCODING_PCM_16BIT;
        int size = AudioRecord.getMinBufferSize(rate, channel, format);
        if (size <= 0) return false;
        recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, rate, channel, format,
                Math.max(size, 4 * AlarmVoiceModels.Vad.WINDOW * Short.BYTES));
        if (recorder.getState() != AudioRecord.STATE_INITIALIZED) return false;
        echo = AcousticEchoCanceler.create(recorder.getAudioSessionId());
        if (echo == null || (!echo.getEnabled() && echo.setEnabled(true) != AcousticEchoCanceler.SUCCESS)) return false;
        recorder.startRecording();
        return recorder.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING;
    }

    boolean readWindow(short[] samples, BooleanSupplier active) {
        int offset = 0;
        long deadline = SystemClock.elapsedRealtime() + 500;
        while (offset < samples.length && active.getAsBoolean() && SystemClock.elapsedRealtime() < deadline) {
            int read = read(samples, offset);
            if (read < 0) break;
            if (read == 0) SystemClock.sleep(8);
            offset += read;
        }
        if (offset == samples.length) return true;
        Arrays.fill(samples, (short) 0);
        return false;
    }

    private synchronized int read(short[] samples, int offset) {
        return recorder == null ? -1 : recorder.read(samples, offset, samples.length - offset,
                AudioRecord.READ_NON_BLOCKING);
    }

    synchronized boolean silenced() {
        if (recorder == null || Build.VERSION.SDK_INT < 29) return false;
        AudioRecordingConfiguration config = recorder.getActiveRecordingConfiguration();
        return config != null && config.isClientSilenced();
    }

    @Override public synchronized void close() {
        closed = true;
        try {
            if (recorder != null && recorder.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) {
                recorder.stop();
            }
        } finally {
            try {
                if (echo != null) echo.release();
            } finally {
                echo = null;
                AudioRecord previous = recorder;
                recorder = null;
                if (previous != null) previous.release();
            }
        }
    }
}
