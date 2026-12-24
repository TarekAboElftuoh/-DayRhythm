package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

/** Every refusal has a code, and only a failed microphone is tried again. */
public class VoiceExitTest {
    private long now = 1000;
    private VoiceExit rule;
    private final AtomicBoolean action = new AtomicBoolean();
    private final List<String> lines = new ArrayList<>();
    private final List<Long> waits = new ArrayList<>();
    private final Deque<Mic> made = new ArrayDeque<>();
    private int released;
    private Runnable onWait = () -> {};

    private static final class Mic implements AlarmMicSource {
        final boolean starts, silenced;
        boolean opened, closed;
        Mic(boolean starts, boolean silenced) { this.starts = starts; this.silenced = silenced; }
        public boolean start() { opened = true; return starts; }
        public int read(short[] out) { return -1; }
        public boolean silenced() { return silenced; }
        public void close() { closed = true; }
    }

    private final AlarmVoiceSession session = new AlarmVoiceSession(9, 1000, action, () -> now,
            command -> rule, lines::add, () -> released++);

    /** goodAt is the first attempt that opens. Its first read then breaks, which is a microphone failure too. */
    private Command hear(int goodAt, boolean silenced) throws Exception {
        return session.hear(() -> {
            made.add(new Mic(silenced || made.size() + 1 >= goodAt, silenced));
            return made.getLast();
        }, new FakeSpeech(), null, null, low -> {}, ms -> { waits.add(ms); now += ms; onWait.run(); });
    }

    private void assertAllClosed() {
        for (Mic mic : made) assertTrue(mic.closed);
        assertFalse(session.active());
        assertEquals(1, released);
    }

    private static VoiceExit reason(String kind, String title, String body, boolean muted, boolean vibrate) {
        AlertIdentity id = new AlertIdentity("key", "id", kind, "");
        assertFalse(VoiceAlertGate.allowed(id, title, body, "", "", muted, f -> vibrate, null));
        return VoiceAlertGate.reason(id, title, body, "", "", muted, f -> vibrate);
    }

    @Test public void retriesAboutTwoSecondsThenSaysWhy() throws Exception {
        assertNull(hear(99, false));
        assertEquals(Arrays.asList(100L, 200L, 400L, 400L, 400L, 400L), waits);
        assertEquals(7, made.size());
        assertEquals(VoiceExit.MIC_START, session.exit());
        assertEquals(List.of(VoiceExit.MIC_START.line()), lines);
        assertAllClosed();
        session.stop();
        assertEquals("a later stop keeps the reason", 1, lines.size());
        assertEquals(VoiceExit.MIC_START, session.exit());
    }

    @Test public void lateMicrophoneOpens() throws Exception {
        assertNull(hear(3, false));
        assertFalse(made.isEmpty());
        assertTrue(lines.contains("سامعك"));
        assertEquals(VoiceExit.MIC_READ, session.exit());
        assertAllClosed();
    }

    @Test public void silencedMicrophoneIsRetriedToo() throws Exception {
        assertNull(hear(1, true));
        assertEquals(7, made.size());
        assertEquals(VoiceExit.MIC_SILENCED, session.exit());
        assertFalse(lines.contains("سامعك"));
        assertAllClosed();
    }

    @Test public void frozenClockStillGivesUp() throws Exception {
        assertNull(session.hear(() -> { made.add(new Mic(false, false)); return made.getLast(); },
                new FakeSpeech(), null, null, low -> {}, ms -> {}));
        assertEquals(8, made.size());
        assertAllClosed();
    }

    @Test public void rulesAndPermissionAreNeverRetried() throws Exception {
        for (VoiceExit why : VoiceExit.values()) {
            boolean mic = why.name().startsWith("MIC_");
            assertEquals(why.name(), mic, why.retryable());
        }
        rule = VoiceExit.MEDICINE;
        assertNull(hear(1, false));
        assertEquals(1, made.size());
        assertFalse(made.getLast().opened);
        assertTrue(waits.isEmpty());
        assertEquals(VoiceExit.MEDICINE, session.exit());
        assertAllClosed();
    }

    @Test public void ruleChangeDuringBackoffStopsBeforeTheNextOpen() throws Exception {
        onWait = () -> rule = VoiceExit.IN_CALL;
        assertNull(hear(2, false));
        assertEquals(2, made.size());
        assertFalse(made.getLast().opened);
        assertEquals(VoiceExit.IN_CALL, session.exit());
        assertAllClosed();
    }

    @Test public void answeringDuringBackoffStopsRetries() throws Exception {
        onWait = () -> action.set(true);
        assertNull(hear(2, false));
        assertEquals(1, made.size());
        assertEquals(VoiceExit.CLOSED, session.exit());
        assertEquals(List.of(""), lines);
        assertAllClosed();
    }

    @Test public void brokenEngineIsNamedAndLaterStopsKeepIt() {
        AlarmVoiceEngine broken = new AlarmVoiceEngine() {
            public String modelId() { return "test"; }
            public byte[] enroll(java.util.Map<Command, List<short[]>> samples) { throw new AssertionError(); }
            public float speaker(short[] pcm, byte[] print, Command command) { throw new IllegalStateException("broken"); }
            public void close() {}
        };
        boolean[] closed = new boolean[1];
        AlarmMicSource word = new AlarmMicSource() {
            int frames;
            public boolean start() { return true; }
            public boolean silenced() { return false; }
            public void close() { closed[0] = true; }
            public int read(short[] frame) {
                for (int i = 0; i < frame.length; i++)
                    frame[i] = (short) (frames < 16 ? (i / 40 % 2 == 0 ? 1600 : -1600) : 0);
                return frames++ > 60 ? -1 : frame.length;
            }
        };
        FakeSpeech speech = new FakeSpeech();
        for (int i = 0; i < 18; i++) speech.say(AlarmSpeech.Kind.FINAL); // the word is over by then
        speech.say(AlarmSpeech.Kind.FINAL, "تم");
        assertThrows(IllegalStateException.class,
                () -> session.hear(() -> word, speech, broken, new byte[]{1}, low -> {}, ms -> {}));
        session.stop();
        session.fail(VoiceExit.CLOSED);
        assertEquals(VoiceExit.ERROR, session.exit());
        assertEquals(VoiceExit.ERROR.line(), lines.get(lines.size() - 1));
        assertTrue(closed[0]);
        assertEquals(1, released);
    }

    @Test public void deadlineIsNamed() throws Exception {
        now = 61_000;
        assertNull(hear(1, false));
        assertTrue(made.isEmpty());
        assertEquals(VoiceExit.EXPIRED, session.exit());
    }

    @Test public void everyRuleNamesItsReason() {
        assertEquals(VoiceExit.KIND, reason("general", "موعد", "", false, false));
        assertEquals(VoiceExit.KIND, reason("wake", "موعد", "", false, false));
        assertEquals(VoiceExit.KIND, reason("task", " ", "", false, false));
        assertEquals(VoiceExit.VIBRATE, reason("water", "اشرب مياه", "", false, true));
        assertEquals(VoiceExit.MUTED, reason("water", "اشرب مياه", "", true, false));
    }

    private static boolean voice(String kind, String title, String slider, boolean quietMode, boolean meeting) {
        return VoiceAlertGate.allowed(new AlertIdentity("key", "id", kind, ""), title, "", "", "",
                SilencePolicy.fullMute(slider, meeting), family -> SilencePolicy.vibrates(quietMode, slider, false), null);
    }

    @Test public void sliderStillDecidesTheRing() {
        assertFalse(SilencePolicy.vibrates(false, "normal", false));
        assertTrue(SilencePolicy.vibrates(false, "vibrate_only", false));
        assertFalse(SilencePolicy.vibrates(false, "vibrate_only", true));
        assertTrue(SilencePolicy.fullMute("mute_audio", false));
        assertFalse(SilencePolicy.fullMute("vibrate_only", false));
    }

    @Test public void voiceIgnoresTheSliderButNotQuietTimes() {
        assertTrue(voice("water", "اشرب مياه", SilencePolicy.IGNORE_SLIDER, false, false));
        assertFalse(voice("water", "اشرب مياه", SilencePolicy.IGNORE_SLIDER, true, false));
        assertFalse(voice("water", "اشرب مياه", SilencePolicy.IGNORE_SLIDER, false, true));
    }

    @Test public void medicineStaysBlockedAtEverySliderPosition() {
        for (String slider : new String[]{"normal", "vibrate_only", "mute_audio", SilencePolicy.IGNORE_SLIDER}) {
            assertFalse(slider, voice("medication", "موعد المساء", slider, false, false));
            assertFalse(slider, voice("task", "كونكور", slider, false, false));
            assertFalse(slider, voice("event", "Panadol", slider, false, false));
        }
    }

    @Test public void medicineIsNamedFirstAndStaysBlocked() {
        for (boolean quiet : new boolean[]{false, true}) {
            assertEquals(VoiceExit.MEDICINE, reason("medication", "موعد المساء", "", quiet, quiet));
            assertEquals(VoiceExit.MEDICINE, reason("task", "جرعة الدواء", "", quiet, quiet));
            assertEquals(VoiceExit.MEDICINE, reason("task", "كونكور", "", quiet, quiet));
            assertEquals(VoiceExit.MEDICINE, reason("event", "Panadol", "", quiet, quiet));
            assertEquals(VoiceExit.MEDICINE, reason("task", "موعد", "بنادول", quiet, quiet));
        }
    }

    @Test public void everyRefusalHasAnArabicCueInTestMode() {
        assertTrue(AlarmVoiceHub.TEST_MODE);
        for (VoiceExit why : VoiceExit.values()) {
            boolean quiet = why == VoiceExit.CLOSED || why == VoiceExit.HEARD || why == VoiceExit.BRIDGE;
            assertEquals(why.name(), quiet, why.line().isEmpty());
        }
    }
}
