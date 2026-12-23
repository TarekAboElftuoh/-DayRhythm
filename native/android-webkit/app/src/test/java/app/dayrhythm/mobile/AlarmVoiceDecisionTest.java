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
