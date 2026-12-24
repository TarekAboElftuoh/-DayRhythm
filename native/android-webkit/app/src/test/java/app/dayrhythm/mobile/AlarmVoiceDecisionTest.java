package app.dayrhythm.mobile;

import org.junit.Test;

import app.dayrhythm.mobile.AlarmVoiceDecision.Reason;
import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

public class AlarmVoiceDecisionTest {
    @Test public void onlyTheOwnersVoicePasses() {
        for (Command command : Command.values()) {
            assertEquals(Reason.MATCH, AlarmVoiceDecision.voice(command, 0.8f));
            assertEquals(Reason.SPEAKER, AlarmVoiceDecision.voice(command, 0.49f));
            assertEquals(Reason.SPEAKER, AlarmVoiceDecision.voice(command, -1f));
        }
    }

    @Test public void dismissIsTheStrictest() {
        assertEquals(Reason.MATCH, AlarmVoiceDecision.voice(Command.DONE, 0.55f));
        assertEquals(Reason.MATCH, AlarmVoiceDecision.voice(Command.SNOOZE, 0.55f));
        assertEquals(Reason.SPEAKER, AlarmVoiceDecision.voice(Command.DISMISS, 0.55f));
    }

    @Test public void aMissingScoreNeverPasses() {
        for (float bad : new float[]{Float.NaN, Float.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY})
            assertEquals(Reason.NO_VOICE, AlarmVoiceDecision.voice(Command.DONE, bad));
    }

    @Test public void everyRefusalHasItsOwnArabicCue() {
        java.util.Set<String> cues = new java.util.HashSet<>();
        for (Reason reason : Reason.values()) assertTrue(reason.name(), cues.add(reason.cue()));
        assertEquals("", Reason.MATCH.cue());
    }
}
