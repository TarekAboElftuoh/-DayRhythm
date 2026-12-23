package app.dayrhythm.mobile;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** +1 water, next dose and undo on the Now + Prayers widget. Medication names are never drawn. */
final class WidgetHealthRow {
    private WidgetHealthRow() {
    }

    static void bind(Context c, RemoteViews views, WidgetThemeBinder theme, JSONObject snap) {
        boolean fresh = snap != null && !WidgetStore.isStaleDay(snap);
        views.setViewVisibility(R.id.health_row, fresh ? View.VISIBLE : View.GONE);
        if (!fresh) return;

        JSONObject water = snap.optJSONObject("hydration");
        String cups = water == null ? "" : "  ⁦" + (water.optInt("count") + HealthActions.pendingCups(c))
                + "/" + water.optInt("goal") + "⁩";
        WidgetThemeBinder.text(views, R.id.health_water, "⁦+1⁩ ماء" + cups, theme.accent);
        WidgetThemeBinder.background(views, R.id.health_water, theme.aquaPill());
        views.setOnClickPendingIntent(R.id.health_water, broadcast(c, "water", "", 7301));

        JSONObject dose = HealthActions.dose(snap);
        views.setViewVisibility(R.id.health_dose, dose == null ? View.GONE : View.VISIBLE);
        if (dose != null) bindDose(c, views, theme, dose);

        JSONObject undo = HealthActions.undoable(c, snap);
        views.setViewVisibility(R.id.health_undo, undo == null ? View.GONE : View.VISIBLE);
        if (undo == null) return;
        String what = "water".equals(undo.optString("type")) ? "تراجع الماء" : "تراجع الجرعة";
        WidgetThemeBinder.text(views, R.id.health_undo, what, theme.muted);
        WidgetThemeBinder.background(views, R.id.health_undo, theme.pill());
        views.setOnClickPendingIntent(R.id.health_undo, broadcast(c, "undo", undo.optString("ref"), 7302));
    }

    private static void bindDose(Context c, RemoteViews views, WidgetThemeBinder theme, JSONObject dose) {
        String key = dose.optString("occurrenceKey");
        boolean taken = HealthActions.queuedUndo(c, key) == null
                && (dose.optBoolean("taken") || MedicationDose.taken(c, "medication", key)
                        || MedicationDose.taken(c, "medication", key + "__followup"));
        String label = taken ? "الجرعة اتسجلت" : "جرعة " + WidgetThemeBinder.time(dose.optString("time12h"));
        WidgetThemeBinder.text(views, R.id.health_dose, label, taken ? theme.muted : theme.text);
        WidgetThemeBinder.background(views, R.id.health_dose, theme.pill());
        // A taken dose opens the app instead of logging again.
        views.setOnClickPendingIntent(R.id.health_dose, taken
                ? WidgetThemeBinder.openApp(c, "next_dose")
                : PendingIntent.getActivity(c, 7303, HealthActions.confirmIntent(c, key),
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }

    private static PendingIntent broadcast(Context c, String op, String ref, int requestCode) {
        Intent intent = new Intent(c, WidgetActionReceiver.class)
                .setAction(WidgetActionReceiver.ACTION_WIDGET_HEALTH).putExtra(WidgetActionReceiver.EXTRA_OP, op)
                .putExtra(HealthActions.EXTRA_KEY, ref);
        return PendingIntent.getBroadcast(c, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
