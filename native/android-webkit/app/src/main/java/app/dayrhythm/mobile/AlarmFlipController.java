package app.dayrhythm.mobile;

import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;

import java.util.function.IntConsumer;

final class AlarmFlipController implements SensorEventListener {
    private final AlarmActivity activity;
    private final Handler handler;
    private final IntConsumer snooze;
    private SensorManager sensors;
    private boolean flipArmed, covered, wasFlat;

    AlarmFlipController(AlarmActivity activity, Handler handler, IntConsumer snooze) {
        this.activity = activity;
        this.handler = handler;
        this.snooze = snooze;
    }

    void start() {
        if (!AlarmAudioEngine.isRingingFor(notificationId())) return;
        sensors = activity.getSystemService(SensorManager.class);
        if (sensors == null) return;
        listenFor(Sensor.TYPE_PROXIMITY);
        listenFor(Sensor.TYPE_ACCELEROMETER);
    }

    private void listenFor(int type) {
        Sensor sensor = sensors.getDefaultSensor(type);
        if (sensor != null) sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME, handler);
    }

    private int notificationId() {
        return activity.getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (sensors == null || activity.isFinishing()) return;
        int notifId = notificationId();
        if (!AlarmAudioEngine.isRingingFor(notifId)) {
            stop();
            return;
        }
        if (event.sensor.getType() == Sensor.TYPE_PROXIMITY) {
            covered = event.values[0] < event.sensor.getMaximumRange();
            return;
        }

        float x = event.values[0], y = event.values[1], z = event.values[2];
        float gravity = SensorManager.GRAVITY_EARTH;
        float magnitude = (float) Math.sqrt(x * x + y * y + z * z);
        if (flipArmed && z < -0.85f * magnitude && z < -0.75f * gravity) {
            int minutes = activity.getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MIN, 5);
            snooze.accept(minutes);
            return;
        }
        boolean tiltedUp = wasFlat && z >= 0f && z < 0.7f * gravity;
        boolean acceleratedUp = magnitude > gravity + 1.35f && z >= 0f;
        if (flipArmed && !covered && (tiltedUp || acceleratedUp)) {
            AlarmAudioEngine.lowerVolumeForLift(notifId);
        }
        flipArmed |= z > -0.5f * gravity;
        wasFlat |= Math.abs(z) > 0.9f * gravity;
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    void stop() {
        if (sensors != null) sensors.unregisterListener(this);
        sensors = null;
        flipArmed = covered = wasFlat = false;
    }
}
