package app.dayrhythm.mobile;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class NativeLifecycleTest {
    @Test
    public void rendererIsKilledOnlyAfterASustainedHang() {
        RenderGuard.Hang hang = new RenderGuard.Hang();
        assertFalse(hang.lasted(1_000L));
        assertFalse(hang.lasted(6_000L));
        assertTrue(hang.lasted(11_000L));

        hang.clear(); // the page answered again
        assertFalse(hang.lasted(12_000L));
        assertFalse(hang.lasted(120_000L)); // an old report is not part of this hang
    }
}
