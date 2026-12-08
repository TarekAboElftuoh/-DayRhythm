package app.dayrhythm.mobile;

import android.content.Context;

/** Per-kind raw sound and pause between rings. */
final class AlarmSoundCatalog {
    private AlarmSoundCatalog() {
    }

    static int postGapMsForKind(String kind) {
        if (kind == null) return 1800;
        switch (kind) {
            case "medication":
                return 1400; // prompt spacing after chime completes
            case "water":
                return 2000;
            case "charge":
                return 2400; // distinct unhurried battery chime pause
            case "prayer":
            case "sleep_suhoor":
                return 1900;
            default:
                return 1800;
        }
    }

    /** Aliased names map straight to their canonical res/raw asset name (dr_<name>). */
    static String canonical(String name) {
        if (name == null || name.isEmpty()) return "general";
        switch (name) {
            case "event":
            case "calendar":
            case "meeting_event":
                return "meeting";
            case "task":
                return "general";
            case "habit":
            case "walk_health":
                return "movement";
            case "focus_work":
                return "focus";
            case "sleep_suhoor":
                return "sleep";
            default:
                return name; // prayer, water, medication, pomodoro, charge, wake, ...
        }
    }

    /** Canonical family: resolved soundFamily first, legacy kind for old alarms that carry none. */
    static String familyFor(String kind, String soundFamily) {
        return canonical(soundFamily != null && !soundFamily.isEmpty() ? soundFamily : kind);
    }

    static int soundResForKind(Context context, String kind, String soundFamily) {
        int id = 0;
        if (soundFamily != null && !soundFamily.isEmpty()) id = rawId(context, canonical(soundFamily));
        if (id == 0) id = rawId(context, canonical(kind));
        return id != 0 ? id : R.raw.dr_general;
    }

    /** getIdentifier ignores the file extension, so dr_x.ogg and dr_x.wav resolve alike. */
    private static int rawId(Context context, String name) {
        return context.getResources().getIdentifier("dr_" + name, "raw", context.getPackageName());
    }
}
