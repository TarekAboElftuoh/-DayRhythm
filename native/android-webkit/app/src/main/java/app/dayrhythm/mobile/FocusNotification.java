package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.core.app.NotificationCompat;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Both notification surfaces share a session revision. A tap invalidates the old buttons. */
final class FocusNotification {
    static final String ACTION = "app.dayrhythm.mobile.FOCUS_ACTION";
    private final Context context;
    private final FocusSession session;
    private final long now;

    FocusNotification(Context context, FocusSession session, long now) {
        this.context = context;
        this.session = session;
        this.now = now;
    }

    static Uri identity(FocusSession session, String action) {
        UUID revision = UUID.nameUUIDFromBytes(session.revision().getBytes(StandardCharsets.UTF_8));
        return Uri.parse("dayrhythm-focus://" + revision + "/" + action);
    }

    private PendingIntent button(String action) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class).setAction(ACTION)
                .setData(identity(session, action)).putExtra("action", action);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private interface Buttons {
        void add(String label, PendingIntent intent);
    }

    private void actions(Buttons buttons) {
        if (session.paused()) buttons.add("استئناف", button(FocusSession.RESUME));
        else buttons.add("إيقاف مؤقت", button(FocusSession.PAUSE));
        if (session.canExtend()) buttons.add("\u2066+5\u2069 د", button(FocusSession.EXTEND));
        buttons.add("تم", button(FocusSession.COMPLETE));
    }

    void addActions(Notification.Builder builder) {
        actions((label, intent) -> builder.addAction(new Notification.Action.Builder(null, label, intent).build()));
    }

    Notification build(NotificationCompat.Builder builder) {
        boolean ticking = !session.paused();
        builder.setSmallIcon(R.drawable.ic_notif_task).setColor(0xFF7FFFD4)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setContentTitle(session.title).setContentText(session.summary(now))
                .setShowWhen(ticking).setUsesChronometer(ticking).setChronometerCountDown(ticking);
        if (ticking) builder.setWhen(session.end);
        actions((label, intent) -> builder.addAction(0, label, intent));
        return builder.build();
    }
}
