package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;

import org.json.JSONObject;

final class AmbientLight implements SensorEventListener {
    /** Below this a bedroom is effectively dark. */
    static final float DARK_LUX = 10f;
    private static final long SAMPLE_TIMEOUT_MS = 1_500L;

    interface Lux {
        void onLux(float lux);
    }

    /** One reading, then unregister; no sensor or no reading within the timeout means no callback. */
    static void sample(Context context, Lux result) {
        SensorManager manager = context.getApplicationContext().getSystemService(SensorManager.class);
        Sensor light = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_LIGHT);
        if (light == null) return;
        Handler main = new Handler(Looper.getMainLooper());
        SensorEventListener once = new SensorEventListener() {
            private boolean done;

            @Override public void onSensorChanged(SensorEvent event) {
                if (done || event.values.length == 0) return;
                done = true;
                manager.unregisterListener(this);
                result.onLux(event.values[0]);
            }

            @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        if (!manager.registerListener(once, light, SensorManager.SENSOR_DELAY_NORMAL, main)) {
            manager.unregisterListener(once);
            return;
        }
        main.postDelayed(() -> manager.unregisterListener(once), SAMPLE_TIMEOUT_MS);
    }

    /** The alarm screen in a dark room: lower this window's backlight only. */
    static void dimIfDark(Activity screen) {
        sample(screen, lux -> {
            if (lux >= DARK_LUX || screen.isFinishing() || screen.isDestroyed()) return;
            WindowManager.LayoutParams attributes = screen.getWindow().getAttributes();
            attributes.screenBrightness = 0.15f;
            screen.getWindow().setAttributes(attributes);
        });
    }

    private final MainActivity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private SensorManager sensors;
    private String pendingTheme, emittedTheme;
    private final Runnable publish;
    AmbientLight(MainActivity activity) {
        this.activity = activity;
        publish = () -> {
            if (activity.webView() == null) return;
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
