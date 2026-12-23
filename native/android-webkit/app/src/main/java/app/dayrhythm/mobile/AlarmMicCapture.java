package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Build;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;

/** One-shot live microphone. close() may race start() or read() from another thread and always wins. */
final class AlarmMicCapture implements AlarmMicSource {
    /** The Android half, so the lifecycle can run in plain JVM tests. */
    interface Recorder {
        boolean start();
        int read(short[] out);
        boolean silenced();
        void release();
    }

    private final Supplier<Recorder> opener;
    private final AtomicBoolean used = new AtomicBoolean();
    private volatile boolean closed;
    private Recorder live;

    AlarmMicCapture() {
        this(VoiceRecorder::new);
    }

    AlarmMicCapture(Supplier<Recorder> opener) {
        this.opener = opener;
    }

    @Override public boolean start() {
        if (closed || !used.compareAndSet(false, true)) return false;
        Recorder opened = null;
        boolean recording = false;
        // Opening can be slow, so it runs outside the lock and close() never waits for it.
        try {
            opened = opener.get();
            recording = !closed && opened.start();
        } catch (RuntimeException | LinkageError refused) {
            // Missing permission, a busy microphone or an unsupported format.
        }
        synchronized (this) {
            if (recording && !closed) {
                live = opened;
                return true;
            }
        }
        release(opened);
        return false;
    }

    @Override public synchronized int read(short[] out) {
        if (live == null) return -1;
        try {
            return live.read(out);
        } catch (RuntimeException broken) {
            return -1;
        }
    }

    @Override public synchronized boolean silenced() {
        try {
            return live != null && live.silenced();
        } catch (RuntimeException unknown) {
            return true;
        }
    }

    @Override public void close() {
        closed = true;
        Recorder previous;
        synchronized (this) {
            previous = live;
            live = null;
        }
        release(previous);
    }

    private static void release(Recorder recorder) {
        if (recorder == null) return;
        try {
            recorder.release();
        } catch (RuntimeException ignored) {
            // Nothing left to free.
        }
    }

    private static final class VoiceRecorder implements Recorder {
        private static final int RATE = VoiceFeatures.SAMPLE_RATE;
        private final AudioRecord record;
        private AcousticEchoCanceler echo;

        // Callers check RECORD_AUDIO first. Without it Android leaves the recorder uninitialized.
        @SuppressLint("MissingPermission")
        VoiceRecorder() {
            int channel = AudioFormat.CHANNEL_IN_MONO, format = AudioFormat.ENCODING_PCM_16BIT;
            // One second of room, so scoring a word does not drop the next one.
            int bytes = Math.max(AudioRecord.getMinBufferSize(RATE, channel, format), RATE * Short.BYTES);
            record = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, channel, format, bytes);
        }

        @Override public boolean start() {
            if (record.getState() != AudioRecord.STATE_INITIALIZED) return false;
            try {
                if (AcousticEchoCanceler.isAvailable()) echo = AcousticEchoCanceler.create(record.getAudioSessionId());
                if (echo != null) echo.setEnabled(true);
            } catch (RuntimeException optional) {
                // Listening still works without echo cancellation, only less well during a ring.
            }
            record.startRecording();
            return record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING;
        }

        @Override public int read(short[] out) {
            return record.read(out, 0, out.length, AudioRecord.READ_NON_BLOCKING);
        }

        @Override public boolean silenced() {
            if (Build.VERSION.SDK_INT < 29) return false;
            AudioRecordingConfiguration config = record.getActiveRecordingConfiguration();
            return config != null && config.isClientSilenced();
        }

        @Override public void release() {
            try {
                if (echo != null) echo.release();
            } finally {
                record.release(); // also stops it
            }
        }
    }
}
