package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Direct immutable notification target. Never launches the WebView or dismisses keyguard. */
public final class MedicationTakenActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        long tap = System.currentTimeMillis();
        super.onCreate(state);
        if (state != null || !ACTION_MARK_DONE.equals(getIntent().getAction())) {
            finish();
            return;
        }
        handle(this, getIntent(), tap);
    }

    static void handle(Context context, Intent intent, long tap) {
        Activity host = context instanceof Activity ? (Activity) context : null;
        int code = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
        String fusion = intent.getStringExtra(EXTRA_FUSION);
        String dose = intent.getStringExtra(EXTRA_DOSE_TIME);
        AlertIdentity id = new AlertIdentity(MedicationDose.actionKey(fusion), intent.getStringExtra(EXTRA_ALARM_ID),
                intent.getStringExtra(EXTRA_KIND), intent.getStringExtra(EXTRA_MED_ID));
        if (!current(context, code, id, tap) || !MedicationDose.validDoseTime(dose)) {
            unavailable(context);
            return;
        }
        long safe = MedicationDose.safeTime(fusion);
        Runnable record = () -> {
            synchronized (ExactAlarmScheduler.class) {
                if (!current(context, code, id, tap)
                        || !QuickActionProcessor.recordDose(context, id, dose, tap)) {
                    unavailable(context);
                    return;
                }
            }
            if (host != null) host.finish();
        };
        if (!requiresConfirmation(tap, safe)) {
            record.run();
            return;
        }
        if (host == null) {
            // Old broadcast actions cannot launch activities from a notification.
            unavailable(context);
            return;
        }
        String warning = safe == 0 ? "تعذّر التحقق من وقت الجرعة الآمن."
                : "هذا أبكر من الوقت الآمن المحدد للجرعة (" +
                new SimpleDateFormat("dd/MM hh:mm a", new Locale("ar")).format(new Date(safe)) + ").";
        new AlertDialog.Builder(host)
                .setTitle("تأكيد تسجيل الجرعة")
                .setMessage(warning + "\nهل أخذت الجرعة بالفعل؟")
                .setPositiveButton("نعم، أخذتها", (dialog, which) -> record.run())
                .setNegativeButton("إلغاء", null)
                .setOnDismissListener(dialog -> {
                    if (host instanceof MedicationTakenActivity) host.finish();
                }).show();
    }

    static boolean requiresConfirmation(long tap, long safe) {
        return safe <= 0 || tap < safe;
    }

    private static void unavailable(Context context) {
        Toast.makeText(context, "لم تُسجّل الجرعة. افتح التطبيق للتحقق منها.", Toast.LENGTH_LONG).show();
        if (context instanceof MedicationTakenActivity) ((Activity) context).finish();
    }

    private static boolean current(Context context, int code, AlertIdentity id, long tap) {
        if (MedicationDose.epoch(tap) == 0 || tap > System.currentTimeMillis()
                || !"medication".equals(id.kind) || !MedicationDose.validId(id.occurrenceKey)
                || !MedicationDose.validId(id.alertId) || code <= 0
                || (!id.medicationId.isEmpty() && !MedicationDose.validId(id.medicationId))
                || MedicationDose.taken(context, id.kind, id.occurrenceKey)) return false;
        for (ActiveAlertStore.Entry e : ActiveAlertStore.all(context)) {
            if (code == e.notifId && id.kind.equals(e.identity.kind) && id.alertId.equals(e.identity.alertId)
                    && id.occurrenceKey.equals(e.identity.occurrenceKey)
                    && id.medicationId.equals(e.identity.medicationId) && e.firedAtMs <= tap) return true;
        }
        return false;
    }
}
