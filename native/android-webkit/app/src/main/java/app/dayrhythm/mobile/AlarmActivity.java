package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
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

/** High-visibility lock-screen alert card. */
public class AlarmActivity extends Activity {
    public static final String ACTION_CLOSE_ALARM_UI = "app.dayrhythm.mobile.ACTION_CLOSE_ALARM_UI";
    public static volatile AlarmActivity activeInstance = null;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private long startedAtMs = 0L;
    private TextView elapsedView = null;
    private boolean resumed;
    private final Runnable autoTimeoutRunnable = () -> {
        if (!isFinishing()) {
            ReminderAlarmReceiver.stopRinging();
            finish();
        }
    };
    private AlarmScreenViewBuilder cardScreen = null;
    private PowerManager.WakeLock activityWakeLock = null;
    private final AlarmFlipController flipController = new AlarmFlipController(this, handler, this::sendSnoozeAction);
    private final AlarmVoiceGuard voiceGuard = new AlarmVoiceGuard(this, action -> {
        switch (action) {
            case DONE -> sendDoneAction();
            case SNOOZE -> sendSnoozeAction(5);
            case DISMISS -> sendDismissAction();
        }
    });

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        flipController.start();
        voiceGuard.start();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && resumed && !isFinishing()) voiceGuard.start();
        else voiceGuard.stop();
    }

    void stopAlarmVoice() { voiceGuard.stop(); }

    @Override
    protected void onPause() {
        resumed = false;
        voiceGuard.stop();
        flipController.stop();
        super.onPause();
    }

    @Override
    public void finish() {
        voiceGuard.stop();
        flipController.stop();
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

        handler.postDelayed(autoTimeoutRunnable, 60_000L);
        AlarmGlassTheme.load(this).applySystemBars(getWindow());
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
        root.setOnLongClickListener(view -> resumed && voiceGuard.probe());
        setContentView(root);
        AmbientLight.dimIfDark(this);
        handler.post(elapsedRunnable);
        IntentFilter f = new IntentFilter(ACTION_CLOSE_ALARM_UI);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(closeReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(closeReceiver, f);
        }
    }

    private void sendDoneAction() {
        voiceGuard.stop();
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
            voiceGuard.stop();
            ReminderAlarmReceiver.stopRinging();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        voiceGuard.stop();
        super.onNewIntent(intent);
        setIntent(intent);
        recreate();
    }

    @Override
    protected void onDestroy() {
        voiceGuard.stop();
        flipController.stop();
        if (activeInstance == this) activeInstance = null;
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
