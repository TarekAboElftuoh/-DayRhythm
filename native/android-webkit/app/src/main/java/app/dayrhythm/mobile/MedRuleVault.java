package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Device-protected storage is readable before the user unlocks, so the copy of the medication rules kept
 * there has no names, titles or dose notes. The full rules stay in credential storage.
 */
final class MedRuleVault {
    private static final String RULES = "rules_json";

    private MedRuleVault() {}

    static String blank(String json) throws JSONException {
        JSONObject root = new JSONObject(json);
        JSONArray meds = root.getJSONArray("meds");
        for (int i = 0; i < meds.length(); i++) {
            JSONObject med = meds.getJSONObject(i);
            med.put("name", "").put("title", "");
            for (String list : new String[] {"doses", "fastDoses"}) {
                JSONArray doses = med.optJSONArray(list);
                for (int d = 0; doses != null && d < doses.length(); d++) doses.getJSONObject(d).put("body", "");
            }
        }
        return root.toString();
    }

    /** Full rules once unlocked, the blanked copy before that. Moves rules an older version left readable. */
    static String rules(Context context) throws JSONException {
        SharedPreferences device = NativeMedRuleStore.prefs(context);
        String stored = device.getString(RULES, "");
        if (context.isDeviceProtectedStorage() || !DirectBootAlarms.isUnlocked(context)) return stored;
        SharedPreferences vault = NativeMedRuleStore.taps(context);
        String full = vault.getString(RULES, "");
        if (!full.isEmpty()) return full;
        // Strip only after the full copy is safely written.
        if (!stored.isEmpty() && vault.edit().putString(RULES, stored).commit()) {
            device.edit().putString(RULES, blank(stored)).apply();
        }
        return stored;
    }
}
