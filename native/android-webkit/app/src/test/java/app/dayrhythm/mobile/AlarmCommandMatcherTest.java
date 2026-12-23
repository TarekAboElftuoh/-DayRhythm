package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;

import app.dayrhythm.mobile.AlarmVoiceCommand.Action;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.Parameterized;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

@RunWith(Parameterized.class)
public class AlarmCommandMatcherTest {
    @Parameterized.Parameters(name = "{index}: {0} -> {1}")
    public static List<Object[]> cases() throws IOException {
        List<Object[]> cases = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(Objects.requireNonNull(
                AlarmCommandMatcherTest.class.getResourceAsStream("/alarm-command-cases.txt"),
                "Missing shared alarm command cases"), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isEmpty() || line.startsWith("#")) continue;
                String[] fields = line.split("\\|", 2);
                Action expected = "None".equals(fields[0]) ? null
                        : Action.valueOf(fields[0].toUpperCase(Locale.ROOT));
                cases.add(new Object[] { fields[1], expected });
            }
        }
        cases.add(new Object[] { null, null });
        cases.add(new Object[] { "خلصت، شربتها", Action.DONE });
        cases.add(new Object[] { "X\u0130DONE", null });
        return cases;
    }

    private final String transcript;
    private final Action expected;

    public AlarmCommandMatcherTest(String transcript, Action expected) {
        this.transcript = transcript;
        this.expected = expected;
    }

    @Test
    public void matchesExpectedAction() {
        assertEquals(expected, AlarmCommandMatcher.matchTranscript(transcript));
    }
}
