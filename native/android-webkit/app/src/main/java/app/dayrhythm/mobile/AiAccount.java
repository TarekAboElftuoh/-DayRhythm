package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

final class AiAccount {
    private static final String KEY_UID = "ai_account_uid";

    private AiAccount() {}

    static void setUid(Context context, String uid) {
        SharedPreferences.Editor editor = context.getSharedPreferences(
                MainActivity.PREFS_NAME, Context.MODE_PRIVATE).edit();
        if (uid.isEmpty()) {
            editor.remove(KEY_UID);
        } else {
            editor.putString(KEY_UID, uid);
        }
        editor.apply();
    }
}
