package app.dayrhythm.mobile;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.widget.Toast;

import java.io.File;
import java.util.Arrays;
import java.util.function.Consumer;

final class AlarmVoiceGuard {
    private static final int MAX_REPROMPTS = 2;
    private static volatile AlarmVoiceCommand.Factory recognizer;
    private final AlarmActivity card;
    private final Consumer<AlarmVoiceCommand.Action> action;
    private volatile Session session;
    private boolean probeUsed;

    AlarmVoiceGuard(AlarmActivity card, Consumer<AlarmVoiceCommand.Action> action) {
        this.card = card;
        this.action = action;
    }

    /** Call only after P6 device acceptance and local command-model validation. */
    static void installVerifiedRecognizer(AlarmVoiceCommand.Factory factory) {
        recognizer = factory;
    }

    static boolean isSupported() {
        return Build.VERSION.SDK_INT >= 29 && LocalAiWorker.isArm64() && recognizer != null;
    }

    void start() {
        AlarmVoiceCommand.Factory factory = recognizer;
        if (!isSupported() || factory == null || session != null) return;
        String uid = AiAccount.getUid(card);
        if (!uid.isEmpty()) launch(uid, factory);
    }

    boolean probe() {
        if (Build.VERSION.SDK_INT < 29 || probeUsed || session != null) return false;
        if (!launch(AiAccount.getUid(card), null)) return false;
        probeUsed = true;
        return true;
    }

    private boolean launch(String uid, AlarmVoiceCommand.Factory factory) {
        int id = card.getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
        if (!card.hasWindowFocus() || !lockedAndRinging(id)
                || card.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        Session next = new Session(uid, id);
        session = next;
        new Thread(() -> run(next, factory), "DayRhythm alarm voice").start();
        return true;
    }

    void stop() {
        Session previous = session;
        session = null;
        if (previous != null) previous.closeCapture();
    }

    static void stopOnAccountChange() {
        AlarmActivity card = AlarmActivity.activeInstance;
        if (card != null) card.stopAlarmVoice();
    }

    private boolean lockedAndRinging(int id) {
        KeyguardManager keyguard = card.getSystemService(KeyguardManager.class);
        return keyguard != null && keyguard.isKeyguardLocked() && AlarmAudioEngine.isRingingFor(id);
    }

    private boolean valid(Session expected) {
        return card == AlarmActivity.activeInstance && expected == session && lockedAndRinging(expected.id)
                && AlarmAudioFocus.voiceMayListen() && expected.uid.equals(AiAccount.getUid(card));
    }

    private void run(Session current, AlarmVoiceCommand.Factory factory) {
        AlarmVoiceCommand.Action accepted = null;
        try {
            if (factory == null) {
                if (current.startCapture()) VoiceProbe.measure(current.mic, () -> valid(current), current::duck);
            } else {
                accepted = listen(current, factory);
            }
        } catch (Exception | LinkageError ignored) {
            // The alarm and its touch actions stay available on a capture or inference failure.
        } finally {
            current.closeCapture();
            AlarmVoiceCommand.Action result = accepted;
            card.runOnUiThread(() -> {
                if (session != current) return;
                boolean apply = result != null && valid(current) && card.hasWindowFocus() && !card.isFinishing();
                session = null;
                if (apply) action.accept(result);
            });
        }
    }

    private AlarmVoiceCommand.Action listen(Session current, AlarmVoiceCommand.Factory factory) throws Exception {
        float[] owner = VoiceprintStore.load(card, current.uid);
        if (owner == null) return null;
        short[] window = new short[AlarmVoiceModels.Vad.WINDOW];
        AlarmSpeechSegment speech = new AlarmSpeechSegment();
        try {
            File models = AlarmVoiceModels.verifiedDirectory(card);
            if (models == null || !valid(current)) return null;
            try (AlarmVoiceModels.Vad vad = new AlarmVoiceModels.Vad(models);
                 AlarmVoiceModels.Speaker speaker = new AlarmVoiceModels.Speaker(models);
                 AlarmVoiceCommand stt = factory.open()) {
                if (stt == null || !current.startCapture()) return null;
                if (!current.duck()) return null;
                int reprompts = 0;
                long deadline = SystemClock.elapsedRealtime() + 60_000;
                while (SystemClock.elapsedRealtime() < deadline
                        && current.mic.readWindow(window, () -> valid(current))) {
                    if (current.mic.silenced()) break;
                    short[] utterance = speech.push(window, vad.probability(window));
                    if (utterance == null) continue;
                    try {
                        if (!valid(current)) break;
                        float[] vector = speaker.embed(utterance);
                        SpeakerGate.Decision decision;
                        try {
                            decision = SpeakerGate.decide(owner, vector, utterance.length);
                        } finally {
                            SpeakerGate.wipe(vector);
                        }
                        if (decision == SpeakerGate.Decision.ACCEPT && valid(current)) {
                            AlarmVoiceCommand.Action recognized = stt.recognize(utterance);
                            if (recognized != null) {
                                current.closeCapture();
                                return recognized;
                            }
                        } else if (decision == SpeakerGate.Decision.REPROMPT && reprompts < MAX_REPROMPTS) {
                            reprompts++;
                            card.runOnUiThread(() -> {
                                if (valid(current) && card.hasWindowFocus()) {
                                    Toast.makeText(card, "قول الأمر مرة تانية", Toast.LENGTH_SHORT).show();
                                }
                            });
                        }
                    } finally {
                        Arrays.fill(utterance, (short) 0);
                    }
                }
                return null;
            }
        } finally {
            speech.reset();
            Arrays.fill(window, (short) 0);
            SpeakerGate.wipe(owner);
        }
    }

    private final class Session {
        final String uid;
        final int id;
        final AlarmMicCapture mic = new AlarmMicCapture();

        Session(String uid, int id) {
            this.uid = uid;
            this.id = id;
        }

        synchronized boolean startCapture() {
            return valid(this) && mic.start();
        }

        synchronized boolean duck() {
            return valid(this) && AlarmAudioFocus.duckForVoice(this, id);
        }

        synchronized void closeCapture() {
            try {
                mic.close();
            } catch (RuntimeException ignored) {
                // Still return focus to the alarm if the recorder was revoked.
            } finally {
                AlarmAudioFocus.endVoiceDuck(this);
            }
        }
    }
}
