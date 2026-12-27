package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class AlarmVoiceAudioTest {
    private static final float DUCK = AlarmVoiceAudio.DUCK_GAIN;
    private final AlarmVoiceAudio.State state = new AlarmVoiceAudio.State();

    @Test public void duckLowersOnlyItsOwnAlertAndNeverSilencesIt() {
        assertTrue(DUCK > 0 && DUCK < 1);
        state.begin(7);
        assertEquals(1f, state.gain(7, 1000), 0f);
        assertEquals(1000, state.duck(7, 2000, 1000));
        assertEquals(DUCK, state.gain(7, 1999), 0f);
        assertEquals(1f, state.gain(8, 1999), 0f);
        assertEquals(1f, state.gain(-1, 1999), 0f);
    }

    @Test public void duckExpiresByItselfWithinTwoAndAHalfSeconds() {
        state.begin(7);
        assertEquals(1000, state.duck(7, 2000, 1000));
        assertEquals(1f, state.gain(7, 2000), 0f);
        assertEquals(2500, state.duck(7, Long.MAX_VALUE, 5000));
        assertEquals(DUCK, state.gain(7, 7499), 0f);
        assertEquals(1f, state.gain(7, 7500), 0f);
        assertEquals(0, state.duck(7, 100, 9000));
    }

    @Test public void theRecognizerCanLowerTheAlarmButNotSilenceIt() {
        int brief = android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT;
        assertEquals(AlarmAudioEngine.FOCUS_DUCKED, AlarmAudioFocus.stateFor(brief, true));
        assertEquals(AlarmAudioEngine.FOCUS_PAUSED, AlarmAudioFocus.stateFor(brief, false));
        assertEquals(AlarmAudioEngine.FOCUS_PAUSED,
                AlarmAudioFocus.stateFor(android.media.AudioManager.AUDIOFOCUS_LOSS, true));
        assertEquals(AlarmAudioEngine.FOCUS_FULL,
                AlarmAudioFocus.stateFor(android.media.AudioManager.AUDIOFOCUS_GAIN, true));
        assertFalse(state.listening());
        state.begin(7);
        assertTrue(state.listening());
        state.end(7);
        assertFalse(state.listening());
    }

    @Test public void duckIsIgnoredWithoutALiveSession() {
        assertEquals(0, state.duck(7, 2000, 1000));
        assertEquals(0, state.duck(-1, 2000, 1000));
        state.begin(7);
        assertEquals(0, state.duck(8, 2000, 1000));
        state.duck(7, 2000, 1000);
        state.end(7);
        assertEquals(1f, state.gain(7, 1500), 0f);
        assertEquals(0, state.duck(7, 2000, 1500));
        assertEquals(1f, state.gain(7, 1600), 0f);
    }

    @Test public void stoppingTheRingDropsTheDuckButTheSessionCanDuckAgain() {
        state.begin(7);
        state.duck(7, 2000, 1000);
        state.ringStopped();
        assertEquals(1f, state.gain(7, 1500), 0f);
        assertEquals(500, state.duck(7, 2000, 1500));
    }

    @Test public void focusOutlivesTheRingOnlyForItsLiveSession() {
        assertFalse(state.keepFocus(7));
        assertFalse(state.keepFocus(-1));
        state.begin(7);
        assertFalse(state.keepFocus(8));
        assertTrue(state.keepFocus(7));
        assertFalse("another alert's end", state.end(8));
        assertTrue("held focus is given up once", state.end(7));
        assertFalse(state.end(7));
    }

    @Test public void endingWhileTheRingPlaysLeavesItsFocusAlone() {
        state.begin(7);
        assertFalse(state.end(7));
        state.begin(7);
        state.keepFocus(7);
        state.ringStopped(); // a new ring took over the focus
        assertFalse(state.end(7));
    }
}
