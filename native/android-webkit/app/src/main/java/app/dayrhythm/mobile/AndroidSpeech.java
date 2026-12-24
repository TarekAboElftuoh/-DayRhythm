package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.function.Consumer;

import app.dayrhythm.mobile.SpeechRetry.Rung;

/** Android's recognizer in Egyptian Arabic. It lives on the main thread; the listening thread only feeds and polls. */
final class AndroidSpeech implements AlarmSpeech {
    /** Some recognizers wait for the end of the audio before the final text, so a pause this long ends it. */
    private static final long PAUSE_ENDS_MS = 1200;

    private final Context app;
    private final Consumer<String> report;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Queue<Event> events = new ConcurrentLinkedQueue<>();
    /** Null before Android 13, where a recognizer cannot be given our audio. */
    private final SpeechPipe pipe;
    private final SpeechRetry retry;
    private volatile Rung rung;
    private volatile boolean closed;
    /** The last failure, short enough for the status line. */
    private volatile String problem = "";
    /** Names the running utterance, so late callbacks of an older one are ignored. */
    private volatile int turn;
    // Main thread only from here.
    private SpeechRecognizer recognizer;
    private boolean started, direct, ready, progressed;
    private long startedAt;
    private final Runnable finishAudio;

    AndroidSpeech(Context app, Consumer<String> report) {
        this.app = app;
        this.report = report;
        pipe = Build.VERSION.SDK_INT >= 33 ? new SpeechPipe() : null;
        finishAudio = () -> { if (pipe != null) pipe.finish(); };
        boolean onDevice = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(app);
        boolean standard = SpeechRecognizer.isRecognitionAvailable(app);
        report.accept("onDeviceAvail=" + onDevice + " stdAvail=" + standard);
        rung = SpeechRetry.first(onDevice, standard, pipe != null);
        if (rung == Rung.OUT) problem = "unavailable";
        retry = new SpeechRetry(rung);
    }

    @Override public void start(boolean ownMic) {
        main.post(() -> {
            if (closed || rung == Rung.OUT || (ownMic ? direct : started)) return;
            started = true;
            if (ownMic) {
                direct = true;
                retry.direct();
                rung = Rung.DIRECT;
                turn++;
                if (pipe != null) pipe.end();
                release();
            }
            if (rung.path == Path.PIPE || direct) begin();
        });
    }

    @Override public Path path() { return rung.path; }

    @Override public String mode() {
        return rung == Rung.DEVICE_PIPE ? "ON_DEVICE" : "STANDARD";
    }

    @Override public String problem() { return problem; }

    @Override public void feed(short[] pcm, int n) {
        if (pipe == null || rung.path != Path.PIPE) return;
        int current = turn;
        if (!pipe.feed(pcm, n)) main.post(() -> ended(current, SpeechRetry.STALLED));
    }

    @Override public Event poll() { return events.poll(); }

    @Override public void close() {
        closed = true;
        if (pipe != null) pipe.close();
        main.post(() -> {
            main.removeCallbacks(finishAudio);
            release();
            events.clear();
        });
    }

    private void begin() {
        if (closed) return;
        int current = ++turn;
        startedAt = SystemClock.elapsedRealtime();
        ready = progressed = false;
        try {
            if (recognizer == null) {
                recognizer = rung == Rung.DEVICE_PIPE && Build.VERSION.SDK_INT >= 31
                        ? SpeechRecognizer.createOnDeviceSpeechRecognizer(app) : SpeechRecognizer.createSpeechRecognizer(app);
            }
            recognizer.setRecognitionListener(new Listener(current));
            recognizer.startListening(request());
        } catch (Exception | LinkageError refused) {
            // Posted, because a failure here must also wait for its backoff.
            main.post(() -> ended(current, SpeechRecognizer.ERROR_CLIENT));
        }
    }

    private Intent request() throws Exception {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        if (SpeechRetry.offlineOnly(rung)) intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        if (Build.VERSION.SDK_INT >= 33) {
            // A hint only: alone, a word as short as «تم» is easily written as another one.
            intent.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS,
                    new ArrayList<>(List.of("تم", "تأجيل", "إلغاء")));
            if (rung.path == Path.PIPE) {
                intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe.open())
                        .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                        .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                        .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, VoiceFeatures.SAMPLE_RATE);
            }
        }
        return intent;
    }

    /** Every utterance ends here once, with a result, an error or a stall. */
    private void ended(int which, int reason) {
        if (closed || which != turn) return;
        // It heard speech, or was ready for seconds, without reading our audio: it listens to something else.
        boolean ignored = rung.path == Path.PIPE && pipe.untouched()
                && (progressed || ready && reason == SpeechRetry.STALLED);
        int code = ignored ? SpeechRetry.IGNORED
                : reason == SpeechRetry.STALLED && !ready ? SpeechRetry.UNBOUND : reason;
        int waiting = ++turn;
        main.removeCallbacks(finishAudio);
        if (pipe != null) pipe.end();
        events.add(new Event(Kind.FINAL, List.of()));
        long lasted = SystemClock.elapsedRealtime() - startedAt;
        SpeechRetry.Next next = retry.after(code, lasted, progressed);
        boolean clean = code == SpeechRetry.RESULTS || code == SpeechRecognizer.ERROR_NO_MATCH
                || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        if (!clean) problem = "err=" + code; // before rung: the listening thread reads it once it sees OUT
        if (code != SpeechRetry.RESULTS) {
            report.accept("recognizer errorCode=" + code + " ms=" + lasted + " heardSpeech=" + progressed
                    + " from=" + rung + " next=" + next.rung());
        }
        if (!clean || next.rung() != rung) release();
        rung = next.rung();
        // Direct listening waits for start(true), after our own microphone was released.
        if (rung.path == Path.PIPE || rung == Rung.DIRECT && direct) {
            main.postDelayed(() -> { if (waiting == turn) begin(); }, next.delayMs());
        }
    }

    private void release() {
        SpeechRecognizer old = recognizer;
        recognizer = null;
        try {
            if (old != null) old.destroy();
        } catch (RuntimeException ignored) {
            // The service is already gone.
        }
    }

    private final class Listener implements RecognitionListener {
        private final int mine;
        private List<String> last = List.of();

        Listener(int mine) {
            this.mine = mine;
        }

        private boolean stale() { return closed || mine != turn; }

        private List<String> texts(Bundle bundle) {
            List<String> texts = bundle == null ? null
                    : bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            List<String> clean = new ArrayList<>();
            if (texts != null) for (String text : texts) if (text != null && !text.trim().isEmpty()) clean.add(text);
            return clean;
        }

        @Override public void onReadyForSpeech(Bundle params) {
            if (!stale()) ready = true;
        }

        @Override public void onBeginningOfSpeech() {
            if (!stale()) progressed = true;
        }

        @Override public void onEndOfSpeech() {
            if (!stale()) events.add(new Event(Kind.END_OF_SPEECH, List.of()));
        }

        @Override public void onPartialResults(Bundle partial) {
            List<String> texts = texts(partial);
            if (stale() || texts.isEmpty() || texts.equals(last)) return;
            last = texts;
            progressed = true;
            events.add(new Event(Kind.PARTIAL, texts));
            main.removeCallbacks(finishAudio);
            main.postDelayed(finishAudio, PAUSE_ENDS_MS);
        }

        @Override public void onResults(Bundle results) {
            if (stale()) return;
            List<String> texts = texts(results);
            if (!texts.isEmpty()) {
                progressed = true;
                events.add(new Event(Kind.FINAL, texts));
            }
            ended(mine, SpeechRetry.RESULTS);
        }

        @Override public void onError(int error) { ended(mine, error); }

        @Override public void onRmsChanged(float rms) {}  @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEvent(int type, Bundle params) {}
    }
}
