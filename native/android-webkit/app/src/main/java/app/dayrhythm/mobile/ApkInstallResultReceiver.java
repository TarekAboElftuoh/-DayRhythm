package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;

/** Receives PackageInstaller session results for ApkSelfUpdater (not exported). */
public class ApkInstallResultReceiver extends BroadcastReceiver {
    private static final int NOTIF_CONFIRM_ID = 2003;

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_SUCCESS) return; // process is replaced by the new APK
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                    : intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) askUser(context, confirm);
            return;
        }
        Toast.makeText(context, "فشل تثبيت التحديث (" + status + ")", Toast.LENGTH_LONG).show();
    }

    /** Foreground: open the system confirm dialog. Background (Android 14+ blocks it): notification. */
    private static void askUser(Context context, Intent confirm) {
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (MainActivity.isInForeground) {
            context.startActivity(confirm);
            return;
        }
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        UpdateCheckWorker.ensureUpdateChannel(context);
        PendingIntent pi = PendingIntent.getActivity(context, 3, confirm,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(context, UpdateCheckWorker.CHANNEL_UPDATES)
                .setContentTitle("اضغط لإكمال تحديث إيقاع اليوم")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        nm.notify(NOTIF_CONFIRM_ID, n);
    }
}
