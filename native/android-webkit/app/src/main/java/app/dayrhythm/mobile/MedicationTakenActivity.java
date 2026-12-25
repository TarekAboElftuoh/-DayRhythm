package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Toast;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Direct immutable notification target. Never launches the WebView or dismisses keyguard. */
public final class MedicationTakenActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        long tap = System.currentTimeMillis();
        super.onCreate(state);
        if (state == null && HealthActions.ACTION_WIDGET_DOSE.equals(getIntent().getAction())) {
            fromWidget(tap);
            return;
        }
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
        long safe = NativeMedRuleStore.safeTime(context, id.medicationId, MedicationDose.safeTime(fusion));
        Runnable record = () -> {
            synchronized (ExactAlarmScheduler.class) {
                if (!current(context, code, id, tap)
                        || !QuickActionProcessor.recordDose(context, id, dose, tap)) {
                    unavailable(context);
                    return;
                }
                NativeMedRuleStore.taken(context, id.medicationId, id.occurrenceKey, tap);
            }
            if (host != null) host.finish();
        };
        if (!MedicationDose.requiresConfirmation(tap, safe)) {
            record.run();
            return;
        }
        if (host == null) {
            // Old broadcast actions cannot launch activities from a notification.
            unavailable(context);
            return;
        }
        confirmEarly(host, safe, record);
    }

    private static void confirmEarly(Activity host, long safe, Runnable record) {
        String warning = "هذا أبكر من الوقت الآمن المحدد للجرعة (" +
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

    /** A widget / overlay tap: no ringing alert, so the snapshot's dose is the authority. */
    private void fromWidget(long tap) {
        JSONObject dose = HealthActions.dose(WidgetStore.snapshot(this));
        if (dose == null || !dose.optString("occurrenceKey")
                .equals(getIntent().getStringExtra(HealthActions.EXTRA_KEY))) {
            unavailable(this);
            return;
        }
        String medId = dose.optString("medicationId", dose.optString("medId"));
        long safe = NativeMedRuleStore.safeTime(this, medId,
                Math.max(dose.optLong(MedicationDose.SAFE), getIntent().getLongExtra(HealthActions.EXTRA_SAFE, 0)));
        Runnable record = () -> {
            if (!HealthActions.record(this, dose, tap)) unavailable(this);
            else {
                NativeMedRuleStore.taken(this, medId, dose.optString("occurrenceKey"), tap);
                finish();
            }
        };
        if (MedicationDose.requiresConfirmation(tap, safe)) confirmEarly(this, safe, record);
        else record.run();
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
