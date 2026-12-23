package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

final class AiAccount {
    private static final String KEY_UID = "ai_account_uid";

    private AiAccount() {}

    static String getUid(Context context) {
        return context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_UID, "");
    }

    static synchronized boolean setUid(Context context, String uid) {
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        if (uid.equals(prefs.getString(KEY_UID, ""))) return false;
        SharedPreferences.Editor editor = prefs.edit();
        if (uid.isEmpty()) {
            editor.remove(KEY_UID);
        } else {
            editor.putString(KEY_UID, uid);
        }
        editor.apply();
        return true;
    }
}
