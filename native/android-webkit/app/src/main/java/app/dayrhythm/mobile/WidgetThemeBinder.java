package app.dayrhythm.mobile;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Paint;
import android.os.Build;
import android.widget.RemoteViews;

/** Dark/Sun palette bound at runtime (independent of OS dark mode) plus shared widget helpers. */
final class WidgetThemeBinder {
    final boolean sun;
    final int text;
    final int muted;
    final int accent;
    final int hairline;

    WidgetThemeBinder(boolean sun) {
        this.sun = sun;
        text = sun ? 0xFF0B0D10 : 0xFFEEF1F4;
        muted = sun ? 0xFF5A6672 : 0xFF8A929A;
        accent = sun ? 0xFF0A7A61 : 0xFF7FFFD4;
        hairline = sun ? 0xFFD4DCE3 : 0x1FFFFFFF;
    }

    int card() {
        return sun ? R.drawable.widget_card_sun : R.drawable.widget_card_dark;
    }

    int pill() {
        return sun ? R.drawable.widget_pill_sun : R.drawable.widget_pill_dark;
    }

    int aquaPill() {
        return sun ? R.drawable.widget_pill_aqua_sun : R.drawable.widget_pill_aqua_dark;
    }

    int addIcon() {
        return sun ? R.drawable.ic_widget_add_sun : R.drawable.ic_widget_add_dark;
    }

    int checkIcon(boolean done) {
        if (done) return sun ? R.drawable.ic_widget_check_on_sun : R.drawable.ic_widget_check_on_dark;
        return sun ? R.drawable.ic_widget_check_off_sun : R.drawable.ic_widget_check_off_dark;
    }

    static void background(RemoteViews views, int viewId, int drawable) {
        views.setInt(viewId, "setBackgroundResource", drawable);
    }

    static void text(RemoteViews views, int viewId, CharSequence value, int color) {
        views.setTextViewText(viewId, value);
        views.setTextColor(viewId, color);
    }

    /** Set both ways: list rows are recycled. */
    static void strike(RemoteViews views, int viewId, boolean done) {
        int flags = Paint.ANTI_ALIAS_FLAG | (done ? Paint.STRIKE_THRU_TEXT_FLAG : 0);
        views.setInt(viewId, "setPaintFlags", flags);
    }

    /** "05:30 م" with the digits isolated left-to-right inside RTL text. */
    static String time(String time12h) {
        if (time12h == null || time12h.isEmpty()) return "";
        int split = time12h.lastIndexOf(' ');
        if (split < 0 || !Character.isDigit(time12h.charAt(0))) return time12h;
        return "⁦" + time12h.substring(0, split) + "⁩ " + time12h.substring(split + 1);
    }

    /** Opens the app, optionally on a deep link ("add_task", "open_task:ID", ...). */
    static PendingIntent openApp(Context c, String action) {
        Intent intent = new Intent(c, MainActivity.class);
        if (action != null) intent.putExtra(MainActivity.EXTRA_WIDGET_ACTION, action);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // Extras do not distinguish PendingIntents, so the request code has to.
        return PendingIntent.getActivity(c, ("widget:" + action).hashCode(), intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** List-row template. Mutable so each row's fill-in extras reach the (explicit) receiver. */
    static PendingIntent rowTemplate(Context c, int widgetId) {
        Intent intent = new Intent(c, WidgetActionReceiver.class)
                .setAction(WidgetActionReceiver.ACTION_WIDGET_ROW);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
        return PendingIntent.getBroadcast(c, widgetId, intent, flags);
    }
}
