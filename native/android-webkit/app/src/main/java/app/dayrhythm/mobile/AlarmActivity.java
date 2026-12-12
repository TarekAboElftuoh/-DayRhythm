package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import java.util.Locale;

/**
 * High-visibility Lock Screen Alert Card tailored for OnePlus 12R (1.5K 19.8:9 ProXDR AMOLED).
 * Replicates the exact visual design of the PC desktop alert card (SecondaryScreenAlert):
 * - AMOLED Pure Black canvas
 * - Breathing aqua / coral pulsing ring around the category emoji
 * - Big primary action button ("شربت كوب ماء" / "أخذت الجرعة" / "تم")
 * - 3-tier Snooze row (5m, 10m, 15m)
 * - Dismiss-only action
 */
public class AlarmActivity extends Activity implements SensorEventListener {
    public static final String ACTION_CLOSE_ALARM_UI = "app.dayrhythm.mobile.ACTION_CLOSE_ALARM_UI";
    public static volatile AlarmActivity activeInstance = null;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long startedAtMs = 0L;
    private TextView elapsedView = null;
    private final Runnable autoTimeoutRunnable = () -> {
        if (!isFinishing()) {
            ReminderAlarmReceiver.stopRinging();
            finish();
        }
    };
    private AlarmScreenViewBuilder cardScreen = null;
    private PowerManager.WakeLock activityWakeLock = null;
    private SensorManager sensors;
    private boolean flipArmed, covered, wasFlat;

    @Override
    protected void onResume() {
        super.onResume();
        if (!AlarmAudioEngine.isRingingFor(notificationId())) return;
        sensors = getSystemService(SensorManager.class);
        if (sensors == null) return;
        listenFor(Sensor.TYPE_PROXIMITY);
        listenFor(Sensor.TYPE_ACCELEROMETER);
    }

    private void listenFor(int type) {
        Sensor sensor = sensors.getDefaultSensor(type);
        if (sensor != null) sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME, handler);
    }

    private int notificationId() {
        return getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (sensors == null || isFinishing()) return;
        int notifId = notificationId();
        if (!AlarmAudioEngine.isRingingFor(notifId)) {
            stopListening();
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
            int minutes = getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MIN, 5);
            sendSnoozeAction(minutes);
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

    private void stopListening() {
        if (sensors != null) sensors.unregisterListener(this);
        sensors = null;
        flipArmed = covered = wasFlat = false;
    }

    @Override
    protected void onPause() {
        stopListening();
        super.onPause();
    }

    @Override
    public void finish() {
        stopListening();
        super.finish();
    }

    private final Runnable elapsedRunnable = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed()) return;
            if (elapsedView != null && startedAtMs > 0L) {
                long sec = Math.max(0L, (System.currentTimeMillis() - startedAtMs) / 1000L);
                long m = sec / 60L;
                long s = sec % 60L;
                String timeStr = String.format(Locale.US, "%02d:%02d", m, s);
                elapsedView.setText("بدأ من " + timeStr);
            }
            handler.postDelayed(this, 1000L);
        }
    };

    private final BroadcastReceiver closeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int target = intent != null ? intent.getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1) : -1;
            int shown = getIntent() != null ? getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1) : -1;
            if (target == -1 || target == shown) finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstance = this;
        setVolumeControlStream(android.media.AudioManager.STREAM_ALARM);

        // Turn on screen and show directly over lock screen without requesting keyguard dismissal or unlocking
        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        );
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                activityWakeLock = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                | PowerManager.ON_AFTER_RELEASE,
                        "DayRhythm:AlarmActivityWakeLock"
                );
                activityWakeLock.acquire(60_000L);
            }
        } catch (Exception ignored) {
        }

        // Auto-close card after 1 minute so ReminderAlarmReceiver can auto-snooze 5 minutes if unacknowledged
        handler.postDelayed(autoTimeoutRunnable, 60_000L);

        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);

        startedAtMs = System.currentTimeMillis();

        cardScreen = new AlarmScreenViewBuilder(this, new AlarmScreenViewBuilder.Actions() {
            @Override
            public void onDone() {
                sendDoneAction();
            }

            @Override
            public void onSnooze(int minutes) {
                sendSnoozeAction(minutes);
            }

            @Override
            public void onDismiss() {
                sendDismissAction();
            }
        });
        View root = cardScreen.build();
        elapsedView = cardScreen.elapsedView;
        setContentView(root);
        AmbientLight.dimIfDark(this);
        // Start live elapsed timer
        handler.post(elapsedRunnable);

        // Register close broadcast listener
        IntentFilter f = new IntentFilter(ACTION_CLOSE_ALARM_UI);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(closeReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(closeReceiver, f);
        }
    }

    private void sendDoneAction() {
        if ("medication".equals(getIntent().getStringExtra(ReminderAlarmReceiver.EXTRA_KIND))) {
            MedicationTakenActivity.handle(this, getIntent(), System.currentTimeMillis());
            return;
        }
        Intent i = actionIntent(ReminderAlarmReceiver.ACTION_MARK_DONE);
        i.putExtra(ReminderAlarmReceiver.EXTRA_WATER_OP_ID, "w_nat_" + Long.toString(System.currentTimeMillis(), 36));
        sendBroadcast(i);
        finish();
    }

    private void sendSnoozeAction(int minutes) {
        if (isFinishing()) return;
        Intent i = actionIntent(ReminderAlarmReceiver.ACTION_SNOOZE);
        i.putExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MIN, minutes);
        sendBroadcast(i);
        finish();
    }

    private void sendDismissAction() {
        sendBroadcast(actionIntent(ReminderAlarmReceiver.ACTION_DISMISS));
        finish();
    }

    private Intent actionIntent(String action) {
        Intent i = new Intent(this, ReminderAlarmReceiver.class);
        i.setAction(action);
        Intent src = getIntent();
        if (src != null) i.putExtras(src);
        return i;
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == KeyEvent.KEYCODE_VOLUME_UP
                || keyCode == KeyEvent.KEYCODE_POWER) {
            // A pocket press only mutes: the alert and its 5-minute repeat stay.
            ReminderAlarmReceiver.stopRinging();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        recreate();
    }

    @Override
    protected void onDestroy() {
        stopListening();
        if (activeInstance == this) {
            activeInstance = null;
        }
        handler.removeCallbacks(elapsedRunnable);
        handler.removeCallbacks(autoTimeoutRunnable);
        if (cardScreen != null) cardScreen.cancelAnimations();
        if (activityWakeLock != null && activityWakeLock.isHeld()) {
            try {
                activityWakeLock.release();
            } catch (Exception ignored) {
            }
            activityWakeLock = null;
        }
        try {
            unregisterReceiver(closeReceiver);
        } catch (Exception ignored) {
        }
        // Keep CloudSignalClient remote dismiss watcher active until alarm is dismissed/silenced
        super.onDestroy();
    }
}
