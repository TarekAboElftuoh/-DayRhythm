package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import app.dayrhythm.mobile.AlarmSpeech.Kind;
import static org.junit.Assert.*;

/** Words from the recognizer plus the voice in our own buffer, on a virtual clock. */
public class AlarmVoiceJudgeTest {
    private long now;
    private boolean active = true;
    private final List<String> logged = new ArrayList<>(), shown = new ArrayList<>();
    private final FakeSpeech speech = new FakeSpeech();
    private final AlarmVoiceJudge judge = new AlarmVoiceJudge(() -> now, () -> active, logged::add, shown::add);

    private VoiceCommand play(short[] pcm) throws Exception {
        short[] frame = new short[320];
        VoiceCommand heard = null;
        for (int at = 0; at + 320 <= pcm.length && heard == null; at += 320) {
            System.arraycopy(pcm, at, frame, 0, 320);
            judge.hear(frame, 320);
            now += 20;
            heard = judge.next(speech);
        }
        return heard;
    }

    private static short[] room(int ms) { return VoiceTestAudio.noise(ms, 30, 5); }
    private static short[] word() { return VoiceTestAudio.word(VoiceTestAudio.DONE, 1, 1, 130, 3); }

    private VoiceCommand say(Kind kind, String... texts) throws Exception {
        assertNull(play(VoiceTestAudio.join(room(1000), word(), room(200))));
        speech.say(kind, texts);
        return play(room(400));
    }

    @Test public void aSteadyPartialIsEnough() throws Exception {
        assertEquals(VoiceCommand.DONE, say(Kind.PARTIAL, "تم"));
        assertTrue(logged.get(0), logged.get(0).startsWith("heard=\"تم\" command=DONE"
                + " mode=ON_DEVICE pipe=true decision=ACCEPT reason=MATCH"));
        assertTrue(shown.isEmpty());
    }

    @Test public void aGrowingPartialIsNotACommandYet() throws Exception {
        assertNull(play(VoiceTestAudio.join(room(1000), word())));
        speech.say(Kind.PARTIAL, "تم");
        assertNull(play(room(200)));
        speech.say(Kind.PARTIAL, "تمام").say(Kind.FINAL, "تمام");
        assertNull(play(room(1000)));
        assertEquals(List.of("لم يُقبل · كلام مش من الأوامر"), shown);
        assertTrue(logged.get(0), logged.get(0).contains("command=NONE "));
    }

    @Test public void aFinalTextActsAtOnceAndAnEmptyOneClosesThePartial() throws Exception {
        assertEquals(VoiceCommand.DISMISS, say(Kind.FINAL, "إلغاء"));
        assertTrue(logged.get(0), logged.get(0).contains("command=CANCEL"));
        speech.say(Kind.PARTIAL, "استنى").say(Kind.FINAL);
        long before = now;
        assertEquals(VoiceCommand.SNOOZE, play(room(400)));
        assertEquals(40, now - before);
    }

    @Test public void conflictingWordsAreRefused() throws Exception {
        assertNull(say(Kind.FINAL, "تم إلغاء"));
        assertEquals(List.of("لم يُقبل · أمرين مختلفين مع بعض"), shown);
    }

    @Test public void withoutOurAudioAPartialWaitsTheFullTime() throws Exception {
        speech.path = AlarmSpeech.Path.DIRECT;
        speech.say(Kind.PARTIAL, "تم");
        assertNull(judge.next(speech));
        now = AlarmVoiceJudge.OPEN_WORD_MS - 1;
        assertNull(judge.next(speech));
        now++;
        assertEquals(VoiceCommand.DONE, judge.next(speech));
    }

    @Test public void anAnswerDuringTheCheckSaysNothing() throws Exception {
        active = false;
        assertNull(say(Kind.FINAL, "تم"));
        assertTrue(shown.isEmpty() && logged.isEmpty());
    }

    @Test public void theBufferKnowsAWordIsStillGoingOn() {
        VoiceRing ring = new VoiceRing();
        short[] speaking = VoiceTestAudio.join(room(1000), VoiceTestAudio.noise(200, 3000, 2));
        ring.add(speaking, speaking.length);
        short[] quiet = room(500);
        assertTrue(ring.open());
        ring.add(quiet, quiet.length);
        assertFalse(ring.open());
    }
}
