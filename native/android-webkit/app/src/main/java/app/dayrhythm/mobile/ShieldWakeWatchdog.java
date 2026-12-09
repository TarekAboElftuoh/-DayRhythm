package app.dayrhythm.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;

/** Re-evaluates the shield on screen-on/unlock, so a wake alarm lost to the OS cannot leave it stuck. */
final class ShieldWakeWatchdog extends BroadcastReceiver {
    private boolean registered;

    void register(Context context) {
        if (registered) return;
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        try {
            context.registerReceiver(this, filter);
            registered = true;
        } catch (RuntimeException ignored) {
            // Alarms still cover the wake reset; never take the foreground service down for this.
        }
    }

    void unregister(Context context) {
        if (!registered) return;
        context.unregisterReceiver(this);
        registered = false;
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        ScreenShieldScheduler.rearmFromCache(context.getApplicationContext());
    }
}
