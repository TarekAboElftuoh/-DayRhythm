package app.dayrhythm.mobile;

import org.junit.After;
import org.junit.Test;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

public class AlarmVoiceSessionTest {
    private final AtomicBoolean action = new AtomicBoolean();
    private long now = 1000;
    private String kind = "water", title = "اشرب مياه", line;
    private boolean silent, vibrate;
    private int dispatched;
    private final Mic mic = new Mic();

    private final class Mic implements AlarmMicSource {
        boolean opened, closed, call;
        int frames;
        public boolean start() { opened = true; return true; }
        public boolean silenced() { return call; }
        public void close() { closed = true; }
        public int read(short[] frame) {
            if (frames > 35) return -1;
            for (int i = 0; i < frame.length; i++)
                frame[i] = (short) (frames < 16 ? (i / 40 % 2 == 0 ? 1600 : -1600) : 0);
            frames++;
            now += 20;
            return frame.length;
        }
    }

    private boolean allowed(String command) {
        return VoiceAlertGate.allowed(new AlertIdentity("key", "id", kind, ""), title, "", "", "",
                silent, family -> vibrate, command);
    }

    private AlarmVoiceSession session() {
        return new AlarmVoiceSession(9, 1000, action, () -> now,
                command -> allowed(command) ? null : VoiceExit.KIND, text -> line = text, () -> {});
    }

    private Command listen(AlarmVoiceSession session, FakeSpeech speech, float cosine) throws Exception {
        return session.listen(speech, new AlarmVoiceJudge(FakeSpeech.voice(cosine), new byte[]{1}, () -> now,
                session::active, session.report, text -> line = text), low -> {});
    }

    @After public void close() { AlarmVoiceHub.stop(-1); }

    @Test public void waterDoneClosesBeforeDispatch() throws Exception {
        AlarmVoiceSession session = session();
        assertTrue(session.open(mic));
        Command result = listen(session, FakeSpeech.partial("تم"), 0.8f);
        assertEquals(Command.DONE, result);
        session.commit(result, false, c -> {
            assertTrue(mic.closed);
            AlarmVoiceHub.Request request = AlarmVoiceHub.request(c, 36L, 5);
            assertEquals(ReminderAlarmReceiver.ACTION_MARK_DONE, request.action());
            assertEquals("w_nat_10", request.waterOpId());
            assertNull(request.snoozeMinutes());
            dispatched++;
        });
        assertEquals(1, dispatched);
        assertFalse(action.compareAndSet(false, true));
    }

    @Test public void snoozeAndDismissUseButtonPayloads() {
        AlarmVoiceHub.Request snooze = AlarmVoiceHub.request(Command.SNOOZE, now, 15);
        assertEquals(ReminderAlarmReceiver.ACTION_SNOOZE, snooze.action());
        assertEquals(Integer.valueOf(15), snooze.snoozeMinutes());
        assertNull(snooze.waterOpId());
        AlarmVoiceHub.Request dismiss = AlarmVoiceHub.request(Command.DISMISS, now, 15);
        assertEquals(ReminderAlarmReceiver.ACTION_DISMISS, dismiss.action());
        assertNull(dismiss.snoozeMinutes());
        assertNull(dismiss.waterOpId());
    }

    @Test public void sectionFivePreviewLeavesManualActions() {
        assertTrue(AlarmVoiceHub.TEST_MODE);
        AlarmVoiceSession session = session();
        assertTrue(session.open(mic));
        session.commit(Command.DISMISS, AlarmVoiceHub.TEST_MODE, c -> fail());
        assertTrue(mic.closed);
        assertTrue(line.contains("إلغاء"));
        assertFalse(action.get());
    }

    @Test public void aRejectedVoiceSaysWhyAndKeepsListening() throws Exception {
        AlarmVoiceSession session = session();
        java.util.List<String> logged = new java.util.ArrayList<>();
        session.report = logged::add;
        assertTrue(session.open(mic));
        assertNull(listen(session, FakeSpeech.partial("تم"), 0.3f));
        assertEquals("لم يُقبل · الصوت مش مطابق لبصمتك", line);
        assertTrue(session.active());
        assertFalse(action.get());
        assertEquals(1, logged.size());
        assertTrue(logged.get(0), logged.get(0).contains("decision=REJECT reason=SPEAKER"));
    }

    @Test public void aRecognizerWithItsOwnMicrophoneNeverGivesACommand() throws Exception {
        for (AlarmSpeech.Path then : new AlarmSpeech.Path[]{AlarmSpeech.Path.DIRECT, AlarmSpeech.Path.OUT}) {
            now = 1000;
            AlarmVoiceSession session = session();
            java.util.List<String> logged = new java.util.ArrayList<>();
            session.report = logged::add;
            FakeSpeech speech = new FakeSpeech();
            speech.refuseAfter = 640;
            speech.then = then;
            speech.problem = "err=13";
            Mic own = new Mic();
            assertNull(session.hear(() -> own, speech, FakeSpeech.voice(0.9f), new byte[]{1}, low -> {}, ms -> {
                assertTrue("released before the recognizer opens its own", own.closed);
                if (now == 3000) speech.say(AlarmSpeech.Kind.FINAL, "تم");
                if (now == 3020) assertEquals("اختبار · تم · البصمة ما اتفحصتش", line);
                now += ms;
            }));
            assertEquals("extraAudioSourceFallback=true path=" + then + " speakerCheck=BYPASSED", logged.get(0));
            boolean direct = then == AlarmSpeech.Path.DIRECT;
            assertEquals(direct ? 1 : 0, speech.direct);
            assertEquals(direct ? VoiceExit.UNVERIFIED : VoiceExit.RECOGNIZER, session.exit());
            if (!direct) assertEquals(VoiceExit.RECOGNIZER.line() + " · err=13", line);
            assertTrue("short, because it can pause the ring", now <= 1000 + AlarmVoiceSession.LOW_RING_MS + 100);
            session.commit(Command.DONE, false, c -> fail());
            assertFalse(action.get());
        }
    }

    @Test public void medicineNeverStartsTheRecognizer() throws Exception {
        for (String drug : new String[]{"كونكور", "Panadol", "جرعة الدواء"}) {
            title = drug;
            FakeSpeech speech = FakeSpeech.partial("تم");
            Mic other = new Mic();
            assertNull(session().hear(() -> other, speech, FakeSpeech.voice(0.9f), new byte[]{1}, low -> fail(), ms -> {}));
            assertFalse(other.opened);
            assertEquals(0, speech.piped + speech.direct);
            assertEquals(1, speech.events.size());
        }
    }

    @Test public void turningIntoMedicineStopsDirectListeningToo() throws Exception {
        FakeSpeech speech = new FakeSpeech();
        speech.refuseAfter = 640;
        AlarmVoiceSession session = session();
        assertNull(session.hear(Mic::new, speech, FakeSpeech.voice(0.9f), new byte[]{1}, low -> {}, ms -> {
            now += ms;
            title = "جرعة الدواء";
        }));
        assertEquals(VoiceExit.KIND, session.exit());
        assertTrue(now <= 1600);
    }

    @Test public void tapAndVoiceRace() throws Exception {
        AlarmVoiceSession session = session();
        assertTrue(session.open(mic));
        AtomicInteger wins = new AtomicInteger();
        Thread tap = new Thread(() -> {
            if (action.compareAndSet(false, true)) {
                session.stop();
                wins.incrementAndGet();
            }
        });
        tap.start();
        session.commit(Command.SNOOZE, false, c -> wins.incrementAndGet());
        tap.join();
        assertEquals(1, wins.get());
        assertTrue(mic.closed);
    }

    @Test public void medicationUnknownAndQuietFailBeforeCaptureAndAtDispatch() {
        for (Command command : Command.values()) {
            for (String blocked : new String[]{"medication", "general", "unknown", "title", "mute", "vibrate"}) {
                kind = "water";
                title = "مياه";
                silent = vibrate = false;
                AlarmVoiceSession original = session();
                assertTrue(original.open(new Mic()));
                switch (blocked) {
                    case "title" -> title = "جرعة الدواء";
                    case "mute" -> silent = true;
                    case "vibrate" -> vibrate = true;
                    default -> kind = blocked;
                }
                Mic other = new Mic();
                assertFalse(session().open(other));
                assertFalse(other.opened);
                original.commit(command, false, c -> fail());
                assertFalse(action.get());
                assertFalse(allowed(command.name().toLowerCase(java.util.Locale.ROOT)));
                original.stop();
            }
        }
    }

    @Test public void secondCardAndRemoteDismissInvalidateLateResults() {
        AlarmVoiceSession first = session(), second = session();
        AlarmVoiceHub.replace(first);
        assertTrue(first.open(mic));
        AlarmVoiceHub.replace(second);
        assertTrue(mic.closed);
        first.commit(Command.DONE, false, c -> fail());
        Mic other = new Mic();
        assertTrue(second.open(other));
        AlarmVoiceHub.stop(8);
        assertFalse(other.closed);
        AlarmVoiceHub.stop(9);
        assertTrue(other.closed);
        second.commit(Command.DONE, false, c -> fail());
    }

    @Test public void deadlineFromFireNotLaunch() {
        now = 60999;
        AlarmVoiceSession session = session();
        assertTrue(session.open(mic));
        now++;
        assertFalse(session.active());
        session.commit(Command.DONE, false, c -> fail());
        assertFalse(session().open(new Mic()));
    }

    @Test public void callDuringCaptureRejectsEvenAnAcceptedScore() throws Exception {
        AlarmVoiceSession session = session();
        assertTrue(session.open(mic));
        mic.call = true;
        FakeSpeech speech = FakeSpeech.partial("تم");
        assertNull(session.listen(speech, null, low -> fail()));
        assertEquals("nothing was read or judged", 1, speech.events.size());
        session.commit(Command.SNOOZE, false, c -> fail());
        session.stop();
        assertTrue(mic.closed);
    }
}
