package app.dayrhythm.mobile;

import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

final class AmbientLight implements SensorEventListener {
    private final MainActivity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private SensorManager sensors;
    private String pendingTheme, emittedTheme;
    private final Runnable publish;
    AmbientLight(MainActivity activity) {
        this.activity = activity;
        publish = () -> {
            emittedTheme = pendingTheme;
            activity.webView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:ambient-theme',{detail:"
                            + JSONObject.quote(emittedTheme) + "}));", null);
        };
    }
    void start() {
        sensors = activity.getSystemService(SensorManager.class);
        Sensor light = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_LIGHT);
        if (light != null) sensors.registerListener(this, light, SensorManager.SENSOR_DELAY_NORMAL, handler);
    }

    void stop() {
        if (sensors != null) sensors.unregisterListener(this);
        sensors = null;
        pendingTheme = null;
        handler.removeCallbacks(publish);
    }

    @Override public void onSensorChanged(SensorEvent event) {
        if (sensors == null) return;
        float lux = event.values[0];
        String theme = lux > 12_000f ? "sun" : lux < 800f ? "dark" : null;
        if (java.util.Objects.equals(theme, pendingTheme)) return;
        handler.removeCallbacks(publish);
        pendingTheme = theme;
        if (theme != null && !theme.equals(emittedTheme)) handler.postDelayed(publish, 3_000L);
    }
    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}
}
