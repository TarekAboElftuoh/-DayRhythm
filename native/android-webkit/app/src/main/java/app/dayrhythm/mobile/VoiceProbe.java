package app.dayrhythm.mobile;

import android.util.Log;
import java.util.Arrays;
import java.util.function.BooleanSupplier;

/** Explicit one-shot lock-screen probe. Only level and silencing counts leave memory. */
final class VoiceProbe {
    private static final int WINDOWS_PER_SECOND = 31;

    private VoiceProbe() {}

    static void measure(AlarmMicCapture mic, BooleanSupplier active, BooleanSupplier duck) {
        short[] window = new short[AlarmVoiceModels.Vad.WINDOW];
        try {
            for (int second = 0; second < 7; second++) {
                if (second == 1 && !duck.getAsBoolean()) return;
                double energy = 0;
                int peak = 0, silenced = 0;
                for (int i = 0; i < WINDOWS_PER_SECOND; i++) {
                    if (!mic.readWindow(window, active)) return;
                    if (mic.silenced()) silenced++;
                    for (int sample : window) {
                        energy += (double) sample * sample;
                        peak = Math.max(peak, Math.abs(sample));
                    }
                }
                int rms = (int) Math.round(Math.sqrt(energy / (WINDOWS_PER_SECOND * window.length)));
                Log.i("DRVoiceProbe", "second=" + second + " ducked=" + (second > 0)
                        + " rms=" + rms + " peak=" + peak + " silencedWindows=" + silenced);
            }
        } finally {
            Arrays.fill(window, (short) 0);
        }
    }
}
