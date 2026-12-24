package app.dayrhythm.mobile;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

import app.dayrhythm.mobile.AlarmVoiceDecision.Reason;
import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/** Joins what was said with who said it, for one listening session. Runs on the listening thread only. */
final class AlarmVoiceJudge {
    /** «تم» can still grow into «تمام», so an unfinished text must stand still this long. */
    static final long SETTLE_MS = 300;
    /** Longest wait for the end of the word itself, whose sound is needed for the voice check. */
    static final long OPEN_WORD_MS = 900;

    private final AlarmVoiceEngine engine;
    private final byte[] print;
    private final LongSupplier clock;
    private final BooleanSupplier active;
    private final Consumer<String> report, status;
    private final VoiceRing ring = new VoiceRing();
    /** The sound as it was when the recognizer noticed the end of speech. Its final text can come much later. */
    private short[] held;
    private List<String> pending, judged;
    private long since;

    AlarmVoiceJudge(AlarmVoiceEngine engine, byte[] print, LongSupplier clock, BooleanSupplier active,
            Consumer<String> report, Consumer<String> status) {
        this.engine = engine;
        this.print = print;
        this.clock = clock;
        this.active = active;
        this.report = report;
        this.status = status;
    }

    void hear(short[] frame, int n) {
        ring.add(frame, n);
    }

    /** Takes at most one event. Returns a command only when its words and the owner's voice both passed. */
    Command next(AlarmSpeech speech) throws Exception {
        AlarmSpeech.Event event = speech.poll();
        boolean last = false;
        if (event != null) switch (event.kind()) {
            case END_OF_SPEECH -> hold(ring.word());
            case PARTIAL -> {
                if (!event.texts().equals(pending) && !event.texts().equals(judged)) {
                    pending = event.texts();
                    since = clock.getAsLong();
                }
            }
            case FINAL -> {
                last = true;
                if (!event.texts().isEmpty()) pending = event.texts();
            }
        }
        if (last || pending != null && settled()) {
            Command heard = pending == null ? null : judge(pending, last, speech);
            judged = last ? null : pending;
            pending = null;
            if (last) hold(null);
            return heard;
        }
        return null;
    }

    private boolean settled() {
        long waited = clock.getAsLong() - since;
        return waited >= SETTLE_MS && ArabicCommandParser.parse(pending).command() != null
                && (waited >= OPEN_WORD_MS || !ring.open());
    }

    private Command judge(List<String> texts, boolean last, AlarmSpeech speech) throws Exception {
        ArabicCommandParser.Verdict verdict = ArabicCommandParser.parse(texts);
        Command command = verdict.command();
        boolean pipe = speech.path() == AlarmSpeech.Path.PIPE;
        short[] word = null;
        float cosine = Float.NaN;
        Reason reason;
        try {
            if (command == null) {
                reason = verdict.conflict() ? Reason.CONFLICT : Reason.WORD;
            } else if (!pipe) {
                reason = Reason.UNVERIFIED;
            } else {
                word = last && held != null ? held.clone() : ring.word();
                if (word != null) cosine = engine.speaker(word, print, command);
                reason = AlarmVoiceDecision.voice(command, cosine);
            }
            if (!active.getAsBoolean()) return null; // answered meanwhile, so there is nothing left to say
            report.accept(line(texts, command, cosine, speech.mode(), pipe, reason, word));
        } finally {
            if (word != null) Arrays.fill(word, (short) 0);
        }
        if (reason == Reason.MATCH) return command;
        if (AlarmVoiceHub.TEST_MODE) {
            status.accept(reason == Reason.UNVERIFIED ? "اختبار · " + name(command) + " · " + reason.cue()
                    : "لم يُقبل · " + reason.cue());
        }
        return null;
    }

    static String name(Command command) {
        return switch (command) {
            case DONE -> "تم";
            case SNOOZE -> "تأجيل";
            case DISMISS -> "إلغاء";
        };
    }

    /** One logcat line, test mode only. A dash means the check did not run. */
    private static String line(List<String> texts, Command command, float cosine, String mode, boolean pipe,
            Reason reason, short[] word) {
        String heard = String.join("|", texts).replaceAll("[\"\\p{Cntrl}]", " ");
        return String.format(Locale.ROOT, "heard=\"%s\" command=%s speakerCosine=%s mode=%s pipe=%b decision=%s"
                        + " reason=%s wordMs=%s wordRms=%s", heard,
                command == null ? "NONE" : command == Command.DISMISS ? "CANCEL" : command.name(),
                Float.isFinite(cosine) ? String.format(Locale.ROOT, "%.3f", cosine) : "-", mode, pipe,
                reason == Reason.MATCH ? "ACCEPT" : "REJECT", reason.name(),
                word == null ? "-" : word.length / 16,
                word == null ? "-" : Math.round(VoiceFeatures.rms(word, 0, word.length)));
    }

    private void hold(short[] word) {
        if (held != null) Arrays.fill(held, (short) 0);
        held = word;
    }

    void wipe() {
        hold(null);
        ring.wipe();
    }
}
