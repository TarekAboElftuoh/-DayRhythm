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
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
/** High-visibility lock-screen alert card. */
public class AlarmActivity extends Activity {
    public static final String ACTION_CLOSE_ALARM_UI = "app.dayrhythm.mobile.ACTION_CLOSE_ALARM_UI";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private long startedAtMs = 0L;
    private TextView elapsedView = null;
    private final Runnable autoTimeoutRunnable = () -> {
        stopVoice();
        if (!isFinishing()) {
            ReminderAlarmReceiver.stopRinging();
            finish();
        }
    };
    private AlarmScreenViewBuilder cardScreen = null;
    private PowerManager.WakeLock activityWakeLock = null;
    private final AlarmFlipController flipController = new AlarmFlipController(this, handler, this::sendSnoozeAction);
    private final AtomicBoolean action = new AtomicBoolean();
    private AlarmVoiceSession session;
    private int generation;
    private TextView micStatusView = null;
    @Override
    protected void onResume() {
        super.onResume();
        flipController.start();
        if (isFinishing() || isDestroyed()) return;
        int token = ++generation;
        session = AlarmVoiceHub.start(this, getIntent(), action, line -> {
            if (token == generation && micStatusView != null) micStatusView.setText(line);
        });
    }

    @Override
    protected void onPause() {
        stopVoice();
        flipController.stop();
        super.onPause();
    }

    @Override
    protected void onStop() { stopVoice(); super.onStop(); }

    @Override
    public void finish() { stopVoice(); flipController.stop(); super.finish(); }

    private void stopVoice() {
        generation++;
        if (session != null) session.stop();
        if (micStatusView != null) micStatusView.setText("");
    }

    private boolean claim() {
        if (isFinishing() || !action.compareAndSet(false, true)) return false;
        ForegroundVoiceHost.handled(this);
        stopVoice();
        return true;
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

        AlarmScreen.handoff(getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1));
        handler.postDelayed(autoTimeoutRunnable, 60_000L);
        AlarmGlassTheme theme = AlarmGlassTheme.load(this);
        theme.applySystemBars(getWindow());
        startedAtMs = System.currentTimeMillis();
        cardScreen = new AlarmScreenViewBuilder(this, new AlarmScreenViewBuilder.Actions() {
            public void onDone() { sendDoneAction(); }
            public void onSnooze(int minutes) { sendSnoozeAction(minutes); }
            public void onDismiss() { sendDismissAction(); }
        });
        View root = cardScreen.build();
        elapsedView = cardScreen.elapsedView;
        if (elapsedView != null && elapsedView.getParent() instanceof LinearLayout parent) {
            micStatusView = AlarmCardParts.text(this, "", theme.muted, 11, false);
            micStatusView.setSingleLine(true);
            parent.addView(micStatusView, parent.indexOfChild(elapsedView) + 1, AlarmCardParts.wrap(AlarmCardParts.dp(this, 4)));
        }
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
        if ("medication".equals(getIntent().getStringExtra(ReminderAlarmReceiver.EXTRA_KIND))) {
            stopVoice();
            MedicationTakenActivity.handle(this, getIntent(), System.currentTimeMillis());
            return;
        }
        if (!claim()) return;
        Intent i = actionIntent(ReminderAlarmReceiver.ACTION_MARK_DONE);
        i.putExtra(ReminderAlarmReceiver.EXTRA_WATER_OP_ID, "w_nat_" + Long.toString(System.currentTimeMillis(), 36));
        sendBroadcast(i);
        finish();
    }

    private void sendSnoozeAction(int minutes) {
        if (!claim()) return;
        Intent i = actionIntent(ReminderAlarmReceiver.ACTION_SNOOZE);
        i.putExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MIN, minutes);
        sendBroadcast(i);
        finish();
    }

    private void sendDismissAction() {
        if (!claim()) return;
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
            stopVoice();
            int id = getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
            AlarmVoiceHub.mute(id, ActiveAlertStore.firedAtMs(this, id));
            ReminderAlarmReceiver.stopRinging();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        int id = intent.getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -1);
        if (id == getIntent().getIntExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, -2)
                && ActiveAlertStore.firedAtMs(this, id) <= startedAtMs) { AlarmScreen.handoff(id); return; }
        stopVoice();
        action.set(true);
        setIntent(intent);
        recreate();
    }

    @Override
    protected void onDestroy() {
        stopVoice();
        flipController.stop();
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
