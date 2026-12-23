package app.dayrhythm.mobile;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

import static org.junit.Assert.*;

public class VoiceprintStoreTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();
    private String uid = "owner";
    private final Map<String, SecretKey> vault = new HashMap<>();
    private final VoiceprintStore.Keys keys = new VoiceprintStore.Keys() {
        public SecretKey get(String alias, boolean create) throws Exception {
            if (create && !vault.containsKey(alias)) vault.put(alias, KeyGenerator.getInstance("AES").generateKey());
            return vault.get(alias);
        }

        public void delete(String alias) {
            vault.remove(alias);
        }
    };

    private VoiceprintStore store() {
        return new VoiceprintStore(folder.getRoot(), () -> uid, keys);
    }

    private File file() {
        File[] files = folder.getRoot().listFiles();
        assertEquals(1, files.length);
        return files[0];
    }

    @Test public void roundTripOpaqueTemplatesAndReplaceWithFreshIv() throws Exception {
        VoiceprintStore store = store();
        assertEquals(VoiceprintStore.Status.EMPTY, store.status("v1"));
        byte[] templates = new byte[3 * 5 * 1024];
        Arrays.fill(templates, (byte) 42);
        assertTrue(store.save("v1", templates));
        byte[] first = Files.readAllBytes(file().toPath());
        assertFalse(Arrays.equals(templates, Arrays.copyOfRange(first, 13, 13 + templates.length)));
        assertArrayEquals(templates, store().load("v1"));
        assertEquals(VoiceprintStore.Status.ENROLLED, store.status("v1"));
        assertTrue(store.save("v1", templates));
        assertFalse(Arrays.equals(first, Files.readAllBytes(file().toPath())));
        assertNull(store.load("v2"));
        assertEquals(VoiceprintStore.Status.NEEDS_REENROLL, store.status("v2"));
        assertTrue(store.save("v2", new byte[] {7, 8}));
        assertArrayEquals(new byte[] {7, 8}, store.load("v2"));
        assertNull(store.load("v1"));
    }

    @Test public void invalidInputAndWriteFailurePreservePreviousEnrollment() throws Exception {
        VoiceprintStore store = store();
        assertTrue(store.save("v1", new byte[] {5}));
        assertFalse(store.save("v1", new byte[0]));
        assertFalse(store.save("", new byte[] {9}));
        folder.newFolder(file().getName().replace(".bin", ".tmp"));
        assertFalse(store.save("v1", new byte[] {9}));
        assertArrayEquals(new byte[] {5}, store.load("v1"));
    }

    @Test public void corruptionTruncationAndLostKeyFailClosed() throws Exception {
        VoiceprintStore store = store();
        assertTrue(store.save("v1", new byte[] {1, 2, 3}));
        File file = file();
        byte[] original = Files.readAllBytes(file.toPath());
        for (int i : new int[] {0, 1, 13, original.length - 1}) {
            byte[] damaged = original.clone();
            damaged[i] ^= 1;
            Files.write(file.toPath(), damaged);
            assertNull(store.load("v1"));
            assertEquals(VoiceprintStore.Status.NEEDS_REENROLL, store.status("v1"));
        }
        Files.write(file.toPath(), Arrays.copyOf(original, 10));
        assertNull(store.load("v1"));
        Files.write(file.toPath(), original);
        vault.clear();
        assertNull(store.load("v1"));
        assertTrue(vault.isEmpty());
    }

    @Test public void accountSwitchPreventsStaleWritesAndCrossAccountReads() {
        VoiceprintStore first = store();
        assertTrue(first.save("v1", new byte[] {1}));
        uid = "other";
        assertNull(first.load("v1"));
        assertFalse(first.save("v1", new byte[] {2}));
        assertFalse(first.delete());
        assertNull(store().load("v1"));
        assertTrue(store().save("v1", new byte[] {3}));
        assertTrue(store().delete());
        uid = "owner";
        assertArrayEquals(new byte[] {1}, first.load("v1"));
        uid = "";
        assertFalse(store().save("v1", new byte[] {1}));
    }

    @Test public void purgeRemovesEveryAccountAfterTheOwnerLeft() throws Exception {
        VoiceprintStore first = store();
        assertTrue(first.save("v1", new byte[] {1}));
        String name = file().getName();
        uid = "other";
        assertTrue(store().save("v1", new byte[] {2}));
        folder.newFile(name.replace(".bin", ".tmp"));
        File unrelated = folder.newFile("model.bin");
        uid = "";
        assertTrue(VoiceprintStore.purge(folder.getRoot(), keys));
        assertArrayEquals(new File[] {unrelated}, folder.getRoot().listFiles());
        assertTrue(vault.isEmpty());
        uid = "owner";
        assertEquals(VoiceprintStore.Status.EMPTY, store().status("v1"));
        assertTrue(store().save("v1", new byte[] {3}));
        assertArrayEquals(new byte[] {3}, store().load("v1"));
    }

    @Test public void purgeWithAStuckFileStillDestroysItsKey() throws Exception {
        assertTrue(store().save("v1", new byte[] {1}));
        File stuck = folder.newFolder("dayrhythm.voiceprint.v2.stuck.bin");
        assertTrue(new File(stuck, "child").createNewFile());
        assertFalse(VoiceprintStore.purge(folder.getRoot(), keys));
        assertTrue(vault.isEmpty());
        assertArrayEquals(new File[] {stuck}, folder.getRoot().listFiles());
    }

    @Test public void deleteClearsKeyFileAndInterruptedWrite() throws Exception {
        VoiceprintStore store = store();
        assertTrue(store.save("v1", new byte[] {1}));
        folder.newFile(file().getName().replace(".bin", ".tmp"));
        assertTrue(store.delete());
        assertTrue(vault.isEmpty());
        assertEquals(0, folder.getRoot().list().length);
        assertNull(store.load("v1"));
        assertEquals(VoiceprintStore.Status.EMPTY, store.status("v1"));
        assertTrue(store.delete());
    }
}
