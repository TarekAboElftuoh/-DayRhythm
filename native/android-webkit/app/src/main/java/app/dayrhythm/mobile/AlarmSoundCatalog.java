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

    /** Resolved soundFamily first (dr_<family>); legacy kind map only for old alarms that carry no family. */
    static int soundResForKind(Context context, String kind, String soundFamily) {
        int id = 0;
        if (soundFamily != null && !soundFamily.isEmpty()) {
            id = context.getResources().getIdentifier("dr_" + soundFamily, "raw", context.getPackageName());
        }
        if (id == 0) {
            String name;
            if (kind == null) {
                name = "general";
            } else {
                switch (kind) {
                    case "event":
                    case "calendar":
                    case "meeting_event":
                        name = "meeting";
                        break;
                    case "task":
                        name = "general";
                        break;
                    case "habit":
                    case "walk_health":
                        name = "movement";
                        break;
                    case "focus_work":
                        name = "focus";
                        break;
                    case "sleep_suhoor":
                        name = "sleep";
                        break;
                    default:
                        name = kind; // prayer, water, medication, pomodoro, charge, ...
                }
            }
            id = context.getResources().getIdentifier("dr_" + name, "raw", context.getPackageName());
        }
        return id != 0 ? id : R.raw.dr_general;
    }
}
