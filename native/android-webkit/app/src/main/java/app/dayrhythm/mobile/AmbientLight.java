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

final class AmbientLight {
    private AmbientLight() {
    }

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
}
