package app.dayrhythm.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Paint;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

/** Dark/Sun palette bound at runtime (independent of OS dark mode) plus shared widget helpers. */
final class WidgetThemeBinder {
    final boolean sun;
    final int text;
    final int muted;
    final int accent;
    final int hairline;
    final int dim;
    final int dimMuted;
    final int line;
    final int amber;
    final int warnText;
    final int mint;
    final int node;

    WidgetThemeBinder(boolean sun) {
        this.sun = sun;
        text = sun ? 0xFF0B0D10 : 0xFFEEF1F4;
        muted = sun ? 0xFF5A6672 : 0xFF8A929A;
        accent = sun ? 0xFF0A7A61 : 0xFF7FFFD4;
        hairline = sun ? 0xFFD4DCE3 : 0x1FFFFFFF;
        dim = sun ? 0x660B0D10 : 0x66EEF1F4;
        dimMuted = sun ? 0x665A6672 : 0x4D8A929A;
        line = sun ? 0xFFCBD5E1 : 0x1FFFFFFF;
        amber = sun ? 0xFFD97706 : 0xFFFBBF24;
        warnText = sun ? 0xFFB45309 : 0xFFFBBF24;
        mint = sun ? 0xFF059669 : 0xFF6EE7B7;
        node = sun ? 0xFF94A3B8 : 0xFF52525B;
    }

    int card() {
        return sun ? R.drawable.widget_card_sun : R.drawable.widget_card_dark;
    }

    int rowCard(boolean active) {
        if (active) return sun ? R.drawable.widget_row_card_active_sun : R.drawable.widget_row_card_active_dark;
        return sun ? R.drawable.widget_row_card_sun : R.drawable.widget_row_card_dark;
    }

    int squircle(boolean active) {
        if (active) return sun ? R.drawable.widget_squircle_active_sun : R.drawable.widget_squircle_active_dark;
        return sun ? R.drawable.widget_squircle_sun : R.drawable.widget_squircle_dark;
    }

    int pill() {
        return sun ? R.drawable.widget_pill_sun : R.drawable.widget_pill_dark;
    }

    int warnPill() {
        return sun ? R.drawable.widget_pill_warn_sun : R.drawable.widget_pill_warn_dark;
    }

    int aquaPill() {
        return sun ? R.drawable.widget_pill_aqua_sun : R.drawable.widget_pill_aqua_dark;
    }

    int glowPill() {
        return sun ? R.drawable.widget_pill_glow_sun : R.drawable.widget_pill_glow_dark;
    }

    int primaryBtn() {
        return sun ? R.drawable.widget_btn_primary_sun : R.drawable.widget_btn_primary_dark;
    }

    int hero() {
        return sun ? R.drawable.widget_hero_sun : R.drawable.widget_hero_dark;
    }

    int dock() {
        return sun ? R.drawable.widget_dock_sun : R.drawable.widget_dock_dark;
    }

    int divider() {
        return sun ? R.drawable.widget_divider_sun : R.drawable.widget_divider_dark;
    }

    int moon() {
        return sun ? R.drawable.ic_widget_moon_sun : R.drawable.ic_widget_moon_dark;
    }

    int addIcon() {
        return sun ? R.drawable.ic_widget_add_sun : R.drawable.ic_widget_add_dark;
    }

    int checkIcon(boolean done) {
        if (done) return sun ? R.drawable.ic_widget_check_on_sun : R.drawable.ic_widget_check_on_dark;
        return sun ? R.drawable.ic_widget_check_off_sun : R.drawable.ic_widget_check_off_dark;
    }

    int prio(String p) {
        if ("high".equals(p)) return sun ? 0xFFE11D48 : 0xFFF43F5E;
        if ("medium".equals(p) || "med".equals(p)) return amber;
        return sun ? 0xFF94A3B8 : 0xFF71717A;
    }

    int node(String kind, boolean now, boolean done) {
        if (now) return accent;
        if (done) return dimMuted;
        if ("prayer".equals(kind)) return amber;
        if ("habit".equals(kind)) return mint;
        return node;
    }

    void bindCardAndShimmer(RemoteViews views) {
        background(views, R.id.widget_root, card());
        views.setViewVisibility(R.id.widget_shimmer_dark, sun ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_shimmer_sun, sun ? View.VISIBLE : View.GONE);
    }

    void chrome(RemoteViews views) {
        bindCardAndShimmer(views);
        views.setInt(R.id.widget_accent, "setColorFilter", accent);
    }

    static boolean narrowerThan(AppWidgetManager manager, int widgetId, int widthDp) {
        int minWidth = manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        return minWidth > 0 && minWidth < widthDp;
    }

    static String toggleDescription(String title, boolean done) {
        return (done ? "مكتملة — اضغط لإلغاء الإكمال: " : "غير مكتملة — اضغط للإكمال: ") + title;
    }

    void progress(RemoteViews views, int viewId, int done, int total) {
        views.setImageViewResource(viewId, sun ? R.drawable.widget_progress_sun : R.drawable.widget_progress_dark);
        int level = total <= 0 ? 0 : Math.max(0, Math.min(10000, (done * 10000) / total));
        views.setInt(viewId, "setImageLevel", level);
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
        return "\u2066" + time12h.substring(0, split) + "\u2069 " + time12h.substring(split + 1);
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

    /** The floating quick overlay with its input focused, over the home screen. */
    static PendingIntent quickAdd(Context c) {
        Intent intent = new Intent(c, QuickOverlayActivity.class)
                .putExtra(QuickOverlayActivity.EXTRA_MODE, "type")
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 7104, intent,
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
