package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** Expected values were printed by the removed C++ dr_lamport_wins for the same inputs. */
public class LamportOrderTest {
    private static void check(boolean wins, long localSeq, String local, long incomingSeq, String incoming) {
        assertEquals(localSeq + "/" + local + " <- " + incomingSeq + "/" + incoming,
                wins, LocalSqliteStore.lamportWins(localSeq, local, incomingSeq, incoming));
    }

    @Test public void higherSeqWinsAsUnsigned() {
        check(true, 10, "a", 11, "a");
        check(false, 11, "a", 10, "z");
        check(true, 1, "a", -1L, "a");
        check(false, -1L, "a", 1, "a");
    }

    @Test public void equalSeqNeedsAGreaterClientId() {
        check(false, 10, "b", 10, "a");
        check(true, 10, "a", 10, "b");
        check(false, 10, "a", 10, "a");
        check(true, 10, "ab", 10, "abc");
        check(false, 10, "abc", 10, "ab");
        check(true, 10, "Z", 10, "a");
    }

    @Test public void missingClientIdCountsAsEmpty() {
        check(true, 10, null, 10, "a");
        check(false, 10, "a", 10, null);
        check(false, 10, null, 10, null);
        check(true, 10, "m", 10, "null");
        check(false, 10, "z", 10, null);
    }
}
