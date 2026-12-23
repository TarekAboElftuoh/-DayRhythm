package app.dayrhythm.mobile;

import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

import app.dayrhythm.mobile.AlarmVoiceEngines.ModelState;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

public class VoiceModelStoreTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();
    private final byte[] model = new byte[300_000];
    private final List<Integer> progress = new ArrayList<>();
    private final List<ModelState> done = new ArrayList<>();
    private String sha256;
    private byte[] served;
    private int opened;

    @Before public void setUp() throws Exception {
        new Random(1).nextBytes(model);
        served = model;
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(model)) hex.append(String.format("%02x", b));
        sha256 = hex.toString();
    }

    private VoiceModelStore store() {
        return new VoiceModelStore(new File(folder.getRoot(), "models"), model.length, sha256, () -> {
            opened++;
            if (served == null) throw new IOException("offline");
            return new ByteArrayInputStream(served);
        });
    }

    private void download(VoiceModelStore store) {
        store.download(Runnable::run, progress::add, done::add);
    }

    private File onlyFile() {
        File[] files = new File(folder.getRoot(), "models").listFiles();
        assertEquals("no partial file is left", 1, files.length);
        return files[0];
    }

    @Test public void downloadsOnceThenWorksOffline() throws Exception {
        VoiceModelStore store = store();
        assertEquals(ModelState.MISSING, store.state());
        assertNull(store.verifiedFile());
        download(store);
        assertEquals(List.of(ModelState.READY), done);
        assertEquals(100, (int) progress.get(progress.size() - 1));
        assertArrayEquals(model, Files.readAllBytes(store.verifiedFile().toPath()));
        onlyFile();

        served = null;
        VoiceModelStore restarted = store();
        assertEquals(ModelState.READY, restarted.state());
        assertNotNull(restarted.verifiedFile());
        download(restarted);
        assertEquals(List.of(ModelState.READY, ModelState.READY), done);
        assertEquals("no second download", 1, opened);
    }

    @Test public void rejectsWrongShortAndLongFiles() {
        byte[] flipped = model.clone();
        flipped[1234] ^= 1;
        for (byte[] bad : new byte[][] {flipped, Arrays.copyOf(model, 1000), Arrays.copyOf(model, 400_000), {}}) {
            served = bad;
            done.clear();
            VoiceModelStore store = store();
            download(store);
            assertEquals(List.of(ModelState.ERROR), done);
            assertEquals(ModelState.ERROR, store.state());
            assertNull(store.verifiedFile());
            assertEquals(0, new File(folder.getRoot(), "models").listFiles().length);
        }
    }

    @Test public void aFailedDownloadCanBeRetried() {
        VoiceModelStore store = store();
        served = null;
        download(store);
        assertEquals(ModelState.ERROR, store.state());
        served = model;
        download(store);
        assertEquals(List.of(ModelState.ERROR, ModelState.READY), done);
        assertNotNull(store.verifiedFile());
    }

    @Test public void damageOnDiskIsCaughtBeforeUseAndRepaired() throws Exception {
        VoiceModelStore store = store();
        download(store);
        byte[] damaged = model.clone();
        damaged[9] ^= 1;
        Files.write(onlyFile().toPath(), damaged);
        assertEquals("same size, so only the hash can tell", ModelState.READY, store.state());
        assertNull(store.verifiedFile());
        assertEquals(ModelState.ERROR, store.state());
        download(store);
        assertNotNull(store.verifiedFile());
        assertEquals(2, opened);
    }

    @Test public void aSecondCallJoinsTheRunningDownload() {
        VoiceModelStore store = store();
        List<Runnable> queued = new ArrayList<>();
        store.download(queued::add, progress::add, done::add);
        assertEquals(ModelState.DOWNLOADING, store.state());
        assertNull(store.verifiedFile());
        store.download(queued::add, progress::add, done::add);
        assertEquals(1, queued.size());
        assertEquals(List.of(), done);
        queued.get(0).run();
        assertEquals(List.of(ModelState.READY, ModelState.READY), done);
        assertEquals(1, opened);
    }

    @Test public void aRejectedWorkerStillReportsBack() {
        VoiceModelStore store = store();
        store.download(task -> { throw new IllegalStateException("full"); }, progress::add, done::add);
        assertEquals(List.of(ModelState.ERROR), done);
        assertEquals(ModelState.ERROR, store.state());
    }

    @Test public void aBrokenStreamReportsErrorOnce() {
        VoiceModelStore store = new VoiceModelStore(folder.getRoot(), model.length, sha256, () -> new InputStream() {
            private int left = 100_000;
            @Override public int read() throws IOException {
                if (left-- <= 0) throw new IOException("dropped");
                return 0;
            }
        });
        download(store);
        assertEquals(List.of(ModelState.ERROR), done);
        assertEquals(0, folder.getRoot().listFiles().length);
    }
}
