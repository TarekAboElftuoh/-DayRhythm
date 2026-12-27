package app.dayrhythm.mobile;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

import static org.junit.Assert.*;

public class LegacyVoiceprintCleanupTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();
    private final List<String> prefixes = new ArrayList<>();

    @Test public void removesVoiceprintsModelAndKeysOnly() throws Exception {
        File print = folder.newFile("dayrhythm.voiceprint.abc.bin");
        File model = folder.newFile("voice-speaker-53cab20ba8f2.onnx");
        File other = folder.newFile("account.bin");
        assertTrue(LegacyVoiceprintCleanup.purge(folder.getRoot(), prefixes::add));
        assertFalse(print.exists());
        assertFalse(model.exists());
        assertTrue(other.exists());
        assertEquals(List.of("dayrhythm.voiceprint."), prefixes);
    }

    @Test public void aKeystoreFailureStillRemovesFilesAndIsReported() throws Exception {
        File print = folder.newFile("dayrhythm.voiceprint.abc.bin");
        assertFalse(LegacyVoiceprintCleanup.purge(folder.getRoot(), prefix -> { throw new Exception("locked"); }));
        assertFalse(print.exists());
        assertFalse(LegacyVoiceprintCleanup.purge(null, prefixes::add));
    }
}
