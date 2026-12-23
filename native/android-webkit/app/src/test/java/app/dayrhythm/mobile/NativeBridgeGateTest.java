package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.*;

public class NativeBridgeGateTest {
    @Test public void onlyTheExactKeyOpensTheBridge() {
        Object bridge = new Object();
        String key = NativeBridgeGate.newKey();
        NativeBridgeGate gate = new NativeBridgeGate(key, bridge);
        assertSame(bridge, gate.open(key));
        for (String wrong : new String[]{null, "", "undefined", key.substring(1), key + "0", NativeBridgeGate.newKey()})
            assertNull(gate.open(wrong));
    }

    @Test public void keysAreLongAndNeverRepeat() {
        String key = NativeBridgeGate.newKey();
        assertTrue(key.matches("[0-9a-f]{32}"));
        assertNotEquals(key, NativeBridgeGate.newKey());
    }
}
