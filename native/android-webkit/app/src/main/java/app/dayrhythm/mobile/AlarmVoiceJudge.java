package app.dayrhythm.mobile;

import java.util.List;
import java.util.Locale;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/** Turns recognizer text into one command, for one listening session. Runs on the listening thread only. */
final class AlarmVoiceJudge {
    /** «تم» can still grow into «تمام», so an unfinished text must stand still this long. */
    static final long SETTLE_MS = 300;
    /** Longest wait while the word itself may still be going on. */
    static final long OPEN_WORD_MS = 900;

    private final LongSupplier clock;
    private final BooleanSupplier active;
    private final Consumer<String> report, status;
    private final VoiceRing ring = new VoiceRing();
    private List<String> pending, judged;
    private long since;

    AlarmVoiceJudge(LongSupplier clock, BooleanSupplier active, Consumer<String> report, Consumer<String> status) {
        this.clock = clock;
        this.active = active;
        this.report = report;
        this.status = status;
    }

    void hear(short[] frame, int n) {
        ring.add(frame, n);
    }

    /** Takes at most one event. Returns a command only when the words name exactly one. */
    VoiceCommand next(AlarmSpeech speech) {
        AlarmSpeech.Event event = speech.poll();
        boolean last = false;
        if (event != null) switch (event.kind()) {
            case END_OF_SPEECH -> {}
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
        boolean pipe = speech.path() == AlarmSpeech.Path.PIPE;
        if (last || pending != null && settled(pipe)) {
            VoiceCommand heard = pending == null ? null : judge(pending, speech.mode(), pipe);
            judged = last ? null : pending;
            pending = null;
            return heard;
        }
        return null;
    }

    /** With the recognizer's own microphone there is no sound to watch, so the full wait applies. */
    private boolean settled(boolean pipe) {
        long waited = clock.getAsLong() - since;
        return waited >= SETTLE_MS && ArabicCommandParser.parse(pending).command() != null
                && (waited >= OPEN_WORD_MS || pipe && !ring.open());
    }

    private VoiceCommand judge(List<String> texts, String mode, boolean pipe) {
        if (!active.getAsBoolean()) return null; // answered meanwhile, so there is nothing left to say
        ArabicCommandParser.Verdict verdict = ArabicCommandParser.parse(texts);
        VoiceCommand command = verdict.command();
        report.accept(line(texts, command, mode, pipe, verdict.conflict()));
        if (command == null && AlarmVoiceHub.TEST_MODE) {
            status.accept("لم يُقبل · " + (verdict.conflict() ? "أمرين مختلفين مع بعض" : "كلام مش من الأوامر"));
        }
        return command;
    }

    static String name(VoiceCommand command) {
        return switch (command) {
            case DONE -> "تم";
            case SNOOZE -> "تأجيل";
            case DISMISS -> "إلغاء";
        };
    }

    /** One logcat line, test mode only. */
    private static String line(List<String> texts, VoiceCommand command, String mode, boolean pipe, boolean conflict) {
        String heard = String.join("|", texts).replaceAll("[\"\\p{Cntrl}]", " ");
        return String.format(Locale.ROOT, "heard=\"%s\" command=%s mode=%s pipe=%b decision=%s reason=%s", heard,
                command == null ? "NONE" : command == VoiceCommand.DISMISS ? "CANCEL" : command.name(), mode, pipe,
                command != null ? "ACCEPT" : "REJECT", command != null ? "MATCH" : conflict ? "CONFLICT" : "WORD");
    }

    void wipe() {
        ring.wipe();
    }
}
