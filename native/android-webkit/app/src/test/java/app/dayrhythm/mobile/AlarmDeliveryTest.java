package app.dayrhythm.mobile;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class AlarmDeliveryTest {
    private final List<String> calls = new ArrayList<>();

    @Test public void deniedNotificationStillArmsAndRings() {
        AlarmDelivery.deliver(false, () -> { throw new SecurityException(); },
                () -> calls.add("armed"), () -> calls.add("rang"), (step, error) -> calls.add(step));
        assertEquals(List.of("notification", "armed", "rang"), calls);
    }

    @Test public void failedRepeatCannotSuppressSound() {
        AlarmDelivery.deliver(false, () -> calls.add("posted"), () -> { throw new IllegalStateException(); },
                () -> calls.add("rang"), (step, error) -> calls.add(step));
        assertEquals(List.of("posted", "auto-snooze", "rang"), calls);
    }

    @Test public void deniedSilentAlertStaysSilent() {
        AlarmDelivery.deliver(true, () -> { throw new SecurityException(); },
                () -> calls.add("armed"), () -> calls.add("rang"), (step, error) -> calls.add(step));
        assertEquals(List.of("notification"), calls);
    }
}
