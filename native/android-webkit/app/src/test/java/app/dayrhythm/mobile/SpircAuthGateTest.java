package app.dayrhythm.mobile;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SpircAuthGateTest {
    private static final String URL = "wss://broker/ws?uid=u1";
    private final SpircAuthGate gate = new SpircAuthGate();

    @Test
    public void onlyAuthCodesStopTheLoop() {
        assertTrue(SpircAuthGate.isAuthFailure(401));
        assertTrue(SpircAuthGate.isAuthFailure(403));
        assertFalse(SpircAuthGate.isAuthFailure(500));
        assertFalse(SpircAuthGate.isAuthFailure(503));
    }

    @Test
    public void aRefusedTokenIsNotSentAgainButANewOneIs() {
        assertTrue(gate.allows(URL, "old"));
        gate.refuse(URL, "old");
        assertTrue(gate.isStopped());
        assertFalse(gate.allows(URL, "old"));
        assertTrue(gate.allows(URL, "new"));
        assertTrue("another account is not blocked", gate.allows("wss://broker/ws?uid=u2", "old"));
    }

    @Test
    public void aMissingTokenStopsUntilOneExists() {
        gate.refuse(URL, null);
        assertFalse(gate.allows(URL, null));
        assertTrue(gate.allows(URL, "minted"));
    }

    @Test
    public void aWorkingConnectionClearsTheStop() {
        gate.refuse(URL, "old");
        gate.open();
        assertFalse(gate.isStopped());
        assertTrue(gate.allows(URL, "old"));
    }
}
