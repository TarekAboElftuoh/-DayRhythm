package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public class AlarmWorkTest {
    @Test public void keepsTheOrderAndSurvivesAFailedChange() throws InterruptedException {
        List<Integer> ran = new CopyOnWriteArrayList<>();
        CountDownLatch done = new CountDownLatch(1);
        AlarmWork.run(() -> ran.add(1));
        AlarmWork.run(() -> { throw new IllegalStateException("bad batch"); });
        AlarmWork.run(() -> ran.add(2));
        AlarmWork.run(done::countDown);
        assertTrue(done.await(5, TimeUnit.SECONDS));
        assertEquals(List.of(1, 2), ran);
    }
}
