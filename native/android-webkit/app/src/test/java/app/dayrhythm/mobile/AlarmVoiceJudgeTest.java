package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import app.dayrhythm.mobile.AlarmSpeech.Kind;
import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

/** Words from the recognizer plus the voice in our own buffer, on a virtual clock. */
public class AlarmVoiceJudgeTest {
    private long now;
    private float cosine = 0.8f;
    private boolean active = true;
    private final List<String> logged = new ArrayList<>(), shown = new ArrayList<>();
    private final List<Integer> checked = new ArrayList<>();
    private final FakeSpeech speech = new FakeSpeech();
    private final AlarmVoiceJudge judge = new AlarmVoiceJudge(new AlarmVoiceEngine() {
        public String modelId() { return "test"; }
        public byte[] enroll(Map<Command, List<short[]>> samples) { throw new AssertionError(); }
        public float speaker(short[] pcm, byte[] print, Command command) {
            checked.add(pcm.length / 16);
            return cosine;
        }
        public void close() {}
    }, new byte[]{1}, () -> now, () -> active, logged::add, shown::add);

    private Command play(short[] pcm) throws Exception {
        short[] frame = new short[320];
        Command heard = null;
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

    private Command say(Kind kind, String... texts) throws Exception {
        assertNull(play(VoiceTestAudio.join(room(1000), word(), room(200))));
        speech.say(kind, texts);
        return play(room(400));
    }

    @Test public void aSteadyPartialIsEnough() throws Exception {
        assertEquals(Command.DONE, say(Kind.PARTIAL, "تم"));
        assertEquals(1, checked.size());
        assertTrue("the word with its margins: " + checked, checked.get(0) >= 500 && checked.get(0) <= 1000);
        assertTrue(logged.get(0), logged.get(0).startsWith("heard=\"تم\" command=DONE speakerCosine=0.800"
                + " mode=ON_DEVICE pipe=true decision=ACCEPT reason=MATCH"));
        assertTrue(shown.isEmpty());
    }

    @Test public void aGrowingPartialIsNotACommandYet() throws Exception {
        assertNull(play(VoiceTestAudio.join(room(1000), word())));
        speech.say(Kind.PARTIAL, "تم");
        assertNull(play(room(200)));
        speech.say(Kind.PARTIAL, "تمام").say(Kind.FINAL, "تمام");
        assertNull(play(room(1000)));
        assertTrue(checked.isEmpty());
        assertEquals(List.of("لم يُقبل · كلام مش من الأوامر"), shown);
        assertTrue(logged.get(0), logged.get(0).contains("command=NONE speakerCosine=- "));
    }

    @Test public void aFinalTextActsAtOnceAndAnEmptyOneClosesThePartial() throws Exception {
        assertEquals(Command.DISMISS, say(Kind.FINAL, "إلغاء"));
        assertTrue(logged.get(0), logged.get(0).contains("command=CANCEL"));
        speech.say(Kind.PARTIAL, "استنى").say(Kind.FINAL);
        long before = now;
        assertEquals(Command.SNOOZE, play(room(400)));
        assertEquals(40, now - before);
    }

    @Test public void anotherVoiceIsRefusedWithItsOwnReason() throws Exception {
        cosine = 0.3f;
        assertNull(say(Kind.PARTIAL, "تم"));
        assertEquals(List.of("لم يُقبل · الصوت مش مطابق لبصمتك"), shown);
        assertTrue(logged.get(0), logged.get(0).contains("speakerCosine=0.300 mode=ON_DEVICE pipe=true decision=REJECT reason=SPEAKER"));
    }

    @Test public void aWordWithoutSoundIsRefused() throws Exception {
        play(room(2500));
        speech.say(Kind.FINAL, "تم");
        assertNull(play(room(100)));
        assertTrue(checked.isEmpty());
        assertEquals(List.of("لم يُقبل · الصوت قصير أو واطي"), shown);
    }

    @Test public void aLateFinalStillFindsTheWordHeldAtTheEndOfSpeech() throws Exception {
        assertNull(play(VoiceTestAudio.join(room(1000), word(), room(300))));
        speech.say(Kind.END_OF_SPEECH);
        assertNull(play(room(4000)));
        speech.say(Kind.FINAL, "تم");
        assertEquals(Command.DONE, play(room(100)));
    }

    @Test public void conflictingWordsAreRefusedWithoutAVoiceCheck() throws Exception {
        assertNull(say(Kind.FINAL, "تم إلغاء"));
        assertTrue(checked.isEmpty());
        assertEquals(List.of("لم يُقبل · أمرين مختلفين مع بعض"), shown);
    }

    @Test public void withoutOurAudioNothingIsEverAccepted() throws Exception {
        speech.path = AlarmSpeech.Path.DIRECT;
        assertNull(say(Kind.FINAL, "تم"));
        assertTrue(checked.isEmpty());
        assertEquals(List.of("اختبار · تم · البصمة ما اتفحصتش"), shown);
        assertTrue(logged.get(0), logged.get(0).contains("pipe=false decision=REJECT reason=UNVERIFIED"));
    }

    @Test public void anAnswerDuringTheCheckSaysNothing() throws Exception {
        active = false;
        assertNull(say(Kind.FINAL, "تم"));
        assertTrue(shown.isEmpty() && logged.isEmpty());
    }

    @Test public void theBufferFindsTheNewestVoice() {
        VoiceRing ring = new VoiceRing();
        assertNull(ring.word());
        short[] all = VoiceTestAudio.join(room(1000), word(), room(500), VoiceTestAudio.noise(60, 4000, 2), room(200));
        ring.add(all, all.length);
        assertTrue(ring.open() || ring.word() != null);
        int ms = ring.word().length / 16;
        assertTrue("the click after the word is skipped: " + ms, ms >= 500 && ms <= 1100);
    }
}
