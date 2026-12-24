package app.dayrhythm.mobile;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import java.util.List;
import java.util.Map;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicReference;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

public class VoiceEnrollmentTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    private static final class Inputs implements VoiceEnrollment.Inputs, AlarmVoiceEngine {
        boolean fail;
        int closed;
        byte[] print;
        public boolean available() { return true; }
        public AlarmVoiceEngine engine() { return this; }
        public String modelId() { return "test"; }
        public float speaker(short[] pcm, byte[] data, Command command) { throw new AssertionError(); }
        public void close() {}
        public byte[] enroll(Map<Command, List<short[]>> clips) {
            for (Command c : Command.values()) assertEquals(5, clips.get(c).size());
            if (fail) throw new IllegalArgumentException();
            print = new byte[]{9, 1};
            return print;
        }
        public AlarmMicSource newMic() {
            return new AlarmMicSource() {
                int frames;
                boolean released;
                public boolean start() { return true; }
                public boolean silenced() { return false; }
                public void close() { if (!released) closed++; released = true; }
                public int read(short[] frame) {
                    if (frames > 45) return -1;
                    for (int i = 0; i < frame.length; i++)
                        frame[i] = (short) (frames < 20 ? (i / 40 % 2 == 0 ? 1600 : -1600) : 0);
                    frames++;
                    return frame.length;
                }
            };
        }
    }

    @Test public void recordSaveRetryAndDeleteWithEncryptedStore() throws Exception {
        SecretKey key = KeyGenerator.getInstance("AES").generateKey();
        VoiceprintStore store = new VoiceprintStore(folder.getRoot(), () -> "owner", new VoiceprintStore.Keys() {
            public SecretKey get(String alias, boolean create) { return key; }
            public void delete(String alias) {}
        });
        assertTrue(store.save("test", new byte[]{4}));
        Inputs inputs = new Inputs();
        ArrayDeque<Runnable> work = new ArrayDeque<>();
        AtomicReference<String> error = new AtomicReference<>();
        VoiceEnrollment controller = new VoiceEnrollment(inputs, work::add, Runnable::run, error::set);
        controller.start(store);
        for (Command word : Command.values()) {
            for (int i = 1; i <= 5; i++) {
                controller.record(word);
                work.remove().run();
                assertNull(error.get());
                assertEquals("idle", controller.phase());
                assertEquals(i, controller.count(word));
            }
        }
        assertEquals(15, inputs.closed);
        inputs.fail = true;
        controller.finish();
        assertEquals("saving", controller.phase());
        work.remove().run();
        assertEquals("failed", error.get());
        assertArrayEquals(new byte[]{4}, store.load("test"));
        inputs.fail = false;
        controller.finish();
        while (!work.isEmpty()) work.remove().run();
        assertNull(error.get());
        assertEquals(0, controller.count(Command.DONE));
        assertArrayEquals(new byte[]{0, 0}, inputs.print);
        assertArrayEquals(new byte[]{9, 1}, store.load("test"));
        assertTrue(store.delete());
        assertNull(store.load("test"));
    }

    @Test public void fivePerWordInOrderAndWipe() {
        VoiceEnrollment.Samples samples = new VoiceEnrollment.Samples();
        assertFalse(samples.add(Command.DISMISS, new short[]{1}));
        short[][] clips = new short[15][1];
        int index = 0;
        for (Command word : Command.values()) {
            for (int i = 0; i < 5; i++) {
                assertEquals(word, samples.next());
                clips[index][0] = 999;
                assertTrue(samples.add(word, clips[index++]));
                assertEquals(i + 1, samples.count(word));
            }
            assertFalse(samples.add(word, new short[]{1}));
        }
        assertNull(samples.next());
        samples.wipe();
        assertEquals(Command.DONE, samples.next());
        for (short[] clip : clips) assertEquals(0, clip[0]);
    }

    @Test public void cannotSaveEarlyOrRecordTwiceAndCancelInvalidatesQueuedCapture() {
        ArrayDeque<Runnable> work = new ArrayDeque<>();
        AtomicReference<String> error = new AtomicReference<>();
        VoiceEnrollment controller = new VoiceEnrollment((VoiceEnrollment.Inputs) null, work::add, Runnable::run, error::set);
        controller.record(Command.DONE);
        assertEquals("failed", error.get());
        controller.start(null);
        assertNull(error.get());
        controller.finish();
        assertEquals("failed", error.get());
        controller.record(Command.DONE);
        assertEquals("recording", controller.phase());
        controller.record(Command.DONE);
        assertEquals(1, work.size());
        controller.cancel();
        assertEquals("idle", controller.phase());
        controller.start(null);
        while (!work.isEmpty()) work.remove().run();
        assertNull(error.get());
        assertEquals(0, controller.count(Command.DONE));
    }

    @Test public void acceptsFiveNaturalTakesAndRefusesAnotherWord() {
        for (double[][] word : new double[][][]{VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS}) {
            for (double gain : new double[]{0.15, 1}) {
                List<short[]> takes = new java.util.ArrayList<>();
                for (int i = 0; i < 5; i++) {
                    short[] take = take(word, 0.9 + 0.05 * i, gain, 126 + 2 * i, i);
                    assertNull("take " + i + " x" + gain, VoiceEnrollment.quality(take, takes));
                    takes.add(take);
                }
                short[] other = take(VoiceTestAudio.OTHER, 1, gain, 130, 9);
                assertEquals("mismatch", VoiceEnrollment.quality(other, takes));
                String line = VoiceEnrollment.numbers(other, takes, Command.DONE, "mismatch");
                assertTrue(line, line.matches("enroll word=DONE ms=\\d+ rms=\\d+ tail=\\d+ nearest=[\\d.]+ result=mismatch"));
            }
        }
    }

    private static short[] take(double[][] word, double tempo, double gain, double pitch, long seed) {
        return VoiceTestAudio.join(VoiceTestAudio.noise(200, 20, seed + 50),
                VoiceTestAudio.word(word, tempo, gain, pitch, seed), VoiceTestAudio.noise(300, 20, seed + 70));
    }

    @Test public void rejectShortClippedAndNoisySamples() {
        short[] clip = new short[12000];
        assertEquals("too_short", VoiceEnrollment.quality(clip, Collections.emptyList()));
        Arrays.fill(clip, Short.MIN_VALUE);
        assertEquals("clipped", VoiceEnrollment.quality(clip, Collections.emptyList()));
        for (int i = 0; i < clip.length; i++) clip[i] = (short) (i / 40 % 2 == 0 ? 1000 : -1000);
        assertEquals("too_noisy", VoiceEnrollment.quality(clip, Collections.emptyList()));
        short[] whistle = new short[12000];
        for (int i = 0; i < 7200; i++) whistle[i] = (short) (i / 4 % 2 == 0 ? 1000 : -1000);
        assertEquals("a 2 kHz tone is not a word", "too_noisy", VoiceEnrollment.quality(whistle, Collections.emptyList()));
        Arrays.fill(clip, 7200, clip.length, (short) 0);
        assertNull(VoiceEnrollment.quality(clip, Collections.singletonList(clip)));
    }
}
