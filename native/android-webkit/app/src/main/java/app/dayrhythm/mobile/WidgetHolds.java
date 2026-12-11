package app.dayrhythm.mobile;

import android.content.SharedPreferences;

import java.util.Map;

/** "Just completed" holds, kept in prefs so they survive the process dying between the two stages. */
final class WidgetHolds {
    static final long HOLD_MS = 520L;
    private static final String PREFIX = "hold|";

    private WidgetHolds() {
    }

    static String key(String op, String taskId, String subtaskId, String habitId) {
        if ("toggle_habit".equals(op)) return "habit|" + habitId;
        if ("toggle_subtask".equals(op)) return "subtask|" + taskId + "/" + subtaskId;
        return "task|" + taskId;
    }

    static void put(SharedPreferences prefs, String key, long untilMs) {
        long now = System.currentTimeMillis();
        SharedPreferences.Editor edit = prefs.edit();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            Object until = entry.getValue();
            if (entry.getKey().startsWith(PREFIX) && until instanceof Long && (Long) until <= now) {
                edit.remove(entry.getKey());
            }
        }
        edit.putLong(PREFIX + key, untilMs).apply();
    }

    static boolean active(SharedPreferences prefs, String key) {
        return prefs.getLong(PREFIX + key, 0L) > System.currentTimeMillis();
    }
}
