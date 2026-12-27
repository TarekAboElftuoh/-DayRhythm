package app.dayrhythm.mobile;

import android.speech.SpeechRecognizer;

import org.junit.Test;

import app.dayrhythm.mobile.SpeechRetry.Rung;
import static org.junit.Assert.*;

public class SpeechRetryTest {
    private SpeechRetry retry = new SpeechRetry(Rung.DEVICE_PIPE);

    private Rung after(int code, long ms, boolean progressed) {
        return retry.after(code, ms, progressed).rung();
    }

    @Test public void quietAndResultsListenAgainOnTheSameRungForever() {
        for (int i = 0; i < 50; i++) {
            for (int code : new int[]{SpeechRetry.RESULTS, SpeechRecognizer.ERROR_NO_MATCH,
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT}) {
                SpeechRetry.Next next = retry.after(code, 5000, false);
                assertEquals(Rung.DEVICE_PIPE, next.rung());
                assertEquals(150, next.delayMs());
            }
        }
    }

    @Test public void aMissingLanguageKeepsTheVoiceCheck() {
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE, 20, false));
        assertEquals("no direct listening for it", Rung.OUT, after(SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, 20, false));
    }

    @Test public void aRefusedPipeEndsInDirectListening() {
        after(SpeechRecognizer.ERROR_CLIENT, 20, false);
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRecognizer.ERROR_CLIENT, 20, false));
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRecognizer.ERROR_AUDIO, 20, false));
        assertEquals(Rung.DIRECT, after(SpeechRecognizer.ERROR_AUDIO, 20, false));
        for (int i = 0; i < 3; i++) assertEquals(Rung.DIRECT, after(SpeechRecognizer.ERROR_CLIENT, 20, false));
        assertEquals(Rung.OUT, after(SpeechRecognizer.ERROR_CLIENT, 20, false));
    }

    @Test public void anUnreadPipeMovesOnButASlowResultDoesNot() {
        assertEquals(Rung.DEVICE_PIPE, after(SpeechRetry.STALLED, 6000, true));
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRetry.STALLED, 4000, false));
        assertEquals(Rung.DIRECT, after(SpeechRetry.STALLED, 4000, false));
    }

    @Test public void aRecognizerThatNeverReadsOurAudioMovesOnEvenWhenItHearsSpeech() {
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRetry.IGNORED, 3000, true));
        assertEquals(Rung.DIRECT, after(SpeechRetry.IGNORED, 3000, true));
    }

    @Test public void aColdStartGetsASecondChance() {
        assertEquals(Rung.DEVICE_PIPE, after(SpeechRetry.UNBOUND, 4000, false));
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRetry.UNBOUND, 4000, false));
    }

    @Test public void directListeningNeverGoesBackToThePipe() {
        retry.direct();
        for (int code : new int[]{SpeechRetry.RESULTS, SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_CLIENT})
            assertEquals(Rung.DIRECT, after(code, 3000, true));
    }

    @Test public void networkTroubleNeverDropsTheVoiceCheck() {
        retry = new SpeechRetry(Rung.STANDARD_PIPE);
        long previous = 0;
        for (int i = 0; i < 3; i++) {
            SpeechRetry.Next next = retry.after(SpeechRecognizer.ERROR_NETWORK, 50, false);
            assertEquals(Rung.STANDARD_PIPE, next.rung());
            assertTrue("backs off", next.delayMs() > previous);
            previous = next.delayMs();
        }
        assertEquals(Rung.OUT, after(SpeechRecognizer.ERROR_NETWORK, 50, false));
    }

    @Test public void instantNoMatchCannotSpin() {
        assertTrue(retry.after(SpeechRecognizer.ERROR_NO_MATCH, 5, false).delayMs() >= 300);
        assertEquals(Rung.STANDARD_PIPE, after(SpeechRecognizer.ERROR_NO_MATCH, 5, false));
    }

    @Test public void waitingAudioKeepsItsOrderAndItsLimit() {
        SpeechPipe.Backlog backlog = new SpeechPipe.Backlog();
        backlog.add(new short[]{1, -2, 99}, 2);
        backlog.add(new short[]{0x1234}, 1);
        java.util.List<byte[]> sent = new java.util.ArrayList<>();
        backlog.drain(frame -> sent.size() < 1 && sent.add(frame.clone()));
        assertEquals("the refused frame stays", 1, sent.size());
        assertArrayEquals(new byte[]{1, 0, -2, -1}, sent.get(0));
        backlog.drain(frame -> sent.add(frame.clone()));
        assertArrayEquals(new byte[]{0x34, 0x12}, sent.get(1));
        for (int i = 0; i < 101; i++) backlog.add(new short[320], 320);
        assertTrue(backlog.full());
        backlog.trim();
        assertFalse(backlog.full());
        int[] left = new int[1];
        backlog.drain(frame -> { left[0] += frame.length; return true; });
        assertEquals(SpeechPipe.Backlog.MAX_BYTES, left[0]);
    }
}
