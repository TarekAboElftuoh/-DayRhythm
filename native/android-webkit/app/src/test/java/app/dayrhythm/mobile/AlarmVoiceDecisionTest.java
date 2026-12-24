package app.dayrhythm.mobile;

import org.junit.Test;

import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.DISMISS;
import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.DONE;
import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.SNOOZE;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class AlarmVoiceDecisionTest {
    private static AlarmVoiceEngine.Command accept(AlarmVoiceEngine.Command best, float command,
                                                   float runnerUp, float speaker) {
        return AlarmVoiceDecision.accept(new AlarmVoiceEngine.Score(best, command, runnerUp, speaker));
    }

    @Test public void acceptsAClearScore() {
        for (AlarmVoiceEngine.Command c : AlarmVoiceEngine.Command.values()) {
            assertEquals(c, accept(c, 0.92f, 0.5f, 0.8f));
        }
    }

    @Test public void needsSpeakerWordAndMarginEachOnItsOwn() {
        assertNull(accept(DONE, 0.92f, 0.5f, 0.3f));
        assertNull(accept(DONE, 0.6f, 0.2f, 0.8f));
        assertNull(accept(SNOOZE, 0.92f, 0.86f, 0.8f));
    }

    @Test public void dismissIsTheStrictest() {
        assertEquals(DONE, accept(DONE, 0.76f, 0.5f, 0.8f));
        assertNull(accept(DISMISS, 0.76f, 0.5f, 0.8f));
        assertNull(accept(DISMISS, 0.92f, 0.76f, 0.8f));
        assertNull(accept(DISMISS, 0.92f, 0.5f, 0.55f));
    }

    private static AlarmVoiceDecision.Reason why(float command, float runnerUp, float speaker) {
        return AlarmVoiceDecision.reason(new AlarmVoiceEngine.Score(DONE, command, runnerUp, speaker));
    }

    @Test public void namesTheFirstFailedCheck() {
        assertEquals(AlarmVoiceDecision.Reason.NO_WORD, AlarmVoiceDecision.reason(null));
        assertEquals(AlarmVoiceDecision.Reason.WORD, why(0.6f, 0.2f, 0.1f));
        assertEquals(AlarmVoiceDecision.Reason.MARGIN, why(0.9f, 0.85f, 0.1f));
        assertEquals(AlarmVoiceDecision.Reason.SPEAKER, why(0.9f, 0.2f, 0.49f));
        assertEquals(AlarmVoiceDecision.Reason.MATCH, why(0.9f, 0.2f, 0.5f));
    }

    @Test public void aRejectedClipReportsItsNumbersAndAReason() {
        AlarmVoiceClip far = AlarmVoiceClip.of(new short[16_000], 40,
                new AlarmVoiceEngine.Score(DONE, 0.9f, 0.25f, 0.3f), AlarmVoiceDecision.Reason.SPEAKER);
        assertEquals("clip ms=1000 rms=0 floor=40 bestWord=DONE bestScore=0.900 runnerUpScore=0.250 margin=0.650"
                + " speakerCosine=0.300 decision=REJECT reason=SPEAKER", far.line());
        assertEquals("لم يُقبل · مش مطابق لبصمتك", far.cue());
        AlarmVoiceClip ring = AlarmVoiceClip.of(new short[1600], 40, null, AlarmVoiceDecision.Reason.NOT_SPEECH);
        assertEquals("clip ms=100 rms=0 floor=40 bestWord=- bestScore=- runnerUpScore=- margin=- speakerCosine=-"
                + " decision=REJECT reason=NOT_SPEECH", ring.line());
        assertEquals("a misjudged word must not vanish silently", "لم يُقبل · صوت مش كلام", ring.cue());
        assertEquals("", AlarmVoiceClip.of(new short[1600], 40, null, AlarmVoiceDecision.Reason.MATCH).cue());
    }

    @Test public void rejectsMissingAndNonFiniteScores() {
        assertNull(AlarmVoiceDecision.accept(null));
        assertNull(accept(null, 0.92f, 0.5f, 0.8f));
        for (float bad : new float[] {Float.NaN, Float.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY}) {
            assertNull(accept(DONE, bad, 0.5f, 0.8f));
            assertNull(accept(DONE, 0.92f, bad, 0.8f));
            assertNull(accept(DONE, 0.92f, 0.5f, bad));
        }
    }
}
