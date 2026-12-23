package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.TextUtils;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/** Phase 0 lock-screen microphone spike probe: pure Android AudioRecord, zero SDKs/models. */
final class VoiceMicSpikeProbe {
    interface StatusListener { void onStatus(String statusLine); }

    private static final int SAMPLE_RATE = 16_000;
    private static final int FRAME_SAMPLES = 320; // 20 ms
    private static final long UI_UPDATE_MS = 180L;
    private static final long ZERO_PCM_WARN_MS = 1_000L;

    private final Context appContext;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final StatusListener listener;
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicInteger sessionGen = new AtomicInteger(0);
    private Thread worker = null;

    VoiceMicSpikeProbe(Context context, StatusListener listener) {
        this.appContext = context.getApplicationContext();
        this.listener = listener;
    }

    static TextView attachStatusView(Activity a, TextView anchor, int color) {
        if (anchor == null || !(anchor.getParent() instanceof LinearLayout)) return null;
        LinearLayout parent = (LinearLayout) anchor.getParent();
        TextView tv = AlarmCardParts.text(a, "", color, 11, false);
        tv.setSingleLine(true);
        tv.setEllipsize(TextUtils.TruncateAt.END);
        parent.addView(tv, parent.indexOfChild(anchor) + 1, AlarmCardParts.wrap(AlarmCardParts.dp(a, 4)));
        return tv;
    }

    synchronized void start(Intent intent) {
        stop();
        int gen = sessionGen.incrementAndGet();
        if (intent == null) return;
        Intent snapshot = new Intent(intent);
        long fired = VoiceAlertGate.eligibleFireTime(appContext, snapshot, null);
        long remaining = VoiceAlertGate.remainingMs(fired, System.currentTimeMillis());
        if (remaining == 0) {
            postStatus(gen, "المايك: مغلق");
            return;
        }
        long deadline = SystemClock.elapsedRealtime() + remaining;
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            postStatus(gen, "المايك: بدون إذن (RECORD_AUDIO)");
            return;
        }
        running.set(true);
        Thread t = new Thread(() -> captureLoop(gen, snapshot, fired, deadline), "DRVoiceMicSpike");
        t.setDaemon(true);
        worker = t;
        t.start();
    }

    synchronized void stop() {
        running.set(false);
        sessionGen.incrementAndGet();
        Thread t = worker;
        worker = null;
        if (t != null) t.interrupt();
    }

    private boolean active(int gen, long deadline) {
        return running.get() && sessionGen.get() == gen && SystemClock.elapsedRealtime() < deadline;
    }

    private void captureLoop(int gen, Intent snapshot, long fired, long deadline) {
        AudioRecord record = null;
        AcousticEchoCanceler aec = null;
        short[] pcm = new short[FRAME_SAMPLES];
        try {
            int minBuf = AudioRecord.getMinBufferSize(
                    SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minBuf <= 0) { postStatus(gen, "المايك: مرفوض (minBuf=" + minBuf + ")"); return; }
            record = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minBuf, FRAME_SAMPLES * 8));
            if (record.getState() != AudioRecord.STATE_INITIALIZED) {
                postStatus(gen, "المايك: مرفوض (STATE_UNINITIALIZED)"); return;
            }
            boolean aecOn = false;
            if (AcousticEchoCanceler.isAvailable()) {
                try {
                    aec = AcousticEchoCanceler.create(record.getAudioSessionId());
                    if (aec != null) { aec.setEnabled(true); aecOn = aec.getEnabled(); }
                } catch (Exception ignored) { aecOn = false; }
            }
            if (VoiceAlertGate.eligibleFireTime(appContext, snapshot, null) != fired || !active(gen, deadline)) return;
            record.startRecording();
            if (record.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                postStatus(gen, "المايك: مرفوض (NOT_RECORDING)"); return;
            }
            String aecTag = aecOn ? "AEC" : "بدون AEC";
            postStatus(gen, "المايك: نشط (" + aecTag + ") • جاري القياس...");
            readFrames(gen, record, pcm, aecTag, snapshot, fired, deadline);
        } catch (SecurityException se) {
            postStatus(gen, "المايك: مرفوض (SecurityException)");
        } catch (Exception e) {
            postStatus(gen, "المايك: خطأ (" + e.getClass().getSimpleName() + ")");
        } finally {
            Arrays.fill(pcm, (short) 0);
            if (aec != null) { try { aec.release(); } catch (Exception ignored) {} }
            if (record != null) {
                try {
                    if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) record.stop();
                } catch (Exception ignored) {}
                try { record.release(); } catch (Exception ignored) {}
            }
        }
    }

    private void readFrames(int gen, AudioRecord record, short[] pcm, String aecTag,
            Intent snapshot, long fired, long deadline) {
        long lastUiMs = 0L;
        long zeroSinceMs = 0L;
        long nextCheck = SystemClock.elapsedRealtime() + UI_UPDATE_MS;
        while (active(gen, deadline) && !Thread.currentThread().isInterrupted()) {
            if (SystemClock.elapsedRealtime() >= nextCheck) {
                if (VoiceAlertGate.eligibleFireTime(appContext, snapshot, null) != fired || !active(gen, deadline)) break;
                nextCheck = SystemClock.elapsedRealtime() + UI_UPDATE_MS;
            }
            int n = Build.VERSION.SDK_INT >= 23
                    ? record.read(pcm, 0, pcm.length, AudioRecord.READ_NON_BLOCKING)
                    : record.read(pcm, 0, pcm.length);
            if (n < 0) { postStatus(gen, "المايك: خطأ (read=" + n + ")"); break; }
            if (n == 0) {
                try { Thread.sleep(15L); } catch (InterruptedException ie) { break; }
                continue;
            }
            double sumSq = 0.0;
            int peak = 0;
            for (int i = 0; i < n; i++) {
                int s = pcm[i];
                sumSq += (double) s * s;
                int abs = Math.abs(s);
                if (abs > peak) peak = abs;
            }
            long now = SystemClock.elapsedRealtime();
            zeroSinceMs = peak == 0 ? (zeroSinceMs == 0L ? now : zeroSinceMs) : 0L;
            if (now - lastUiMs >= UI_UPDATE_MS) {
                lastUiMs = now;
                if (zeroSinceMs > 0L && now - zeroSinceMs >= ZERO_PCM_WARN_MS) {
                    postStatus(gen, "المايك: نشط (" + aecTag + ") • صامت (0 PCM)");
                } else {
                    double rms = Math.sqrt(sumSq / n);
                    double db = rms > 0.0 ? Math.max(-60.0, 20.0 * Math.log10(rms / 32768.0)) : -60.0;
                    postStatus(gen, String.format(Locale.US, "المايك: نشط (%s) • %d dB [%s]",
                            aecTag, Math.round(db), levelBar(db)));
                }
            }
        }
        postStatus(gen, "المايك: مغلق");
    }

    private void postStatus(int gen, String line) {
        if (listener == null) return;
        mainHandler.post(() -> { if (sessionGen.get() == gen) listener.onStatus(line); });
    }

    private static String levelBar(double db) {
        int filled = (int) Math.max(0, Math.min(5, Math.round((db + 60.0) / 11.0)));
        StringBuilder sb = new StringBuilder(5);
        for (int i = 0; i < 5; i++) sb.append(i < filled ? '█' : '░');
        return sb.toString();
    }
}
