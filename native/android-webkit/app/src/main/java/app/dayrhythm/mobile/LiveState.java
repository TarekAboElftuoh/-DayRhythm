package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import static app.dayrhythm.mobile.LiveStatusText.parseLeadTagSeconds;
import static app.dayrhythm.mobile.LiveStatusText.sanitizeEmojis;

/** Live countdown + fixed-schedule state shown by the service, persisted across restarts. */
final class LiveState {
    private static final String TAG = DayRhythmSyncService.TAG;
    static final String PREFS_LIVE = "dayrhythm_live_state_prefs";

    // Intent extras of ACTION_UPDATE_LIVE_STATUS; the same strings are the SharedPreferences keys.
    static final String EXTRA_LIVE_EMOJI = "live_emoji";
    static final String EXTRA_LIVE_TITLE = "live_title";
    static final String EXTRA_LIVE_STATUS_LABEL = "live_status_label";
    static final String EXTRA_LIVE_KIND = "live_kind";
    static final String EXTRA_LIVE_TARGET_MS = "live_target_ms";
    static final String EXTRA_LIVE_ALERTS_ENABLED = "live_alerts_enabled";
    static final String EXTRA_LIVE_LEAD_MINUTES = "live_lead_minutes";
    static final String EXTRA_LIVE_ALWAYS_ON = "live_always_on";
    static final String EXTRA_LIVE_SHOW_CHARGING = "live_show_charging";
    static final String EXTRA_PERSISTENT_NOTIF_ENABLED = "persistent_notif_enabled";
    static final String EXTRA_LIVE_DESC = "live_description";
    static final String EXTRA_LIVE_CLOCK_LABEL = "live_clock_label";
    static final String EXTRA_LIVE_NEXT_UP = "live_next_up";
    static final String EXTRA_LIVE_HYDRATION = "live_hydration";
    static final String EXTRA_SCHED_EMOJI = "sched_emoji";
    static final String EXTRA_SCHED_TITLE = "sched_title";
    static final String EXTRA_SCHED_STATUS_LABEL = "sched_status_label";
    static final String EXTRA_SCHED_DESC = "sched_description";
    static final String EXTRA_SCHED_CLOCK_LABEL = "sched_clock_label";
    static final String EXTRA_SCHED_TARGET_MS = "sched_target_ms";
    static final String EXTRA_SCHED_NEXT_UP = "sched_next_up";

    private final Context context;

    String liveEmoji = "📅";
    String liveTitle = "";
    String liveStatusLabel = "المهمة القادمة";
    String liveKind = "general";
    long liveTargetEpochMs = 0L;
    boolean liveAlertsEnabled = true;
    int liveAlertsLeadMinutes = 10;
    boolean liveAlertsAlwaysOn = false;
    boolean liveAlertsShowCharging = true;
    boolean persistentCountdownEnabled = true;
    String liveDescription = "";
    String liveClockLabel = "";
    String liveNextUpSummary = "";
    String liveHydrationSummary = "";
    String schedEmoji = "📅";
    String schedTitle = "";
    String schedStatusLabel = "لا مواعيد مجدولة متبقية";
    String schedDescription = "";
    String schedClockLabel = "";
    long schedTargetEpochMs = 0L;
    String schedNextUpSummary = "";
    /** Connection status line; not persisted. */
    String syncSubtitle = "مزامنة لحظية نشطة 24/7";

    LiveState(Context context) {
        this.context = context;
    }

    long getEffectiveLeadWindowMs() {
        Long tagSeconds = parseLeadTagSeconds(liveTitle);
        if (tagSeconds == null) {
            tagSeconds = parseLeadTagSeconds(liveStatusLabel);
        }
        if (tagSeconds != null && tagSeconds > 0) {
            return tagSeconds * 1000L;
        }
        return Math.max(1, liveAlertsLeadMinutes) * 60_000L;
    }

    void restore() {
        try {
            SharedPreferences sp = context.getSharedPreferences(PREFS_LIVE, Context.MODE_PRIVATE);
            liveEmoji = sp.getString(EXTRA_LIVE_EMOJI, "📅");
            liveTitle = sp.getString(EXTRA_LIVE_TITLE, "");
            liveStatusLabel = sp.getString(EXTRA_LIVE_STATUS_LABEL, "المهمة القادمة");
            liveKind = sp.getString(EXTRA_LIVE_KIND, "general");
            liveTargetEpochMs = sp.getLong(EXTRA_LIVE_TARGET_MS, 0L);
            liveAlertsEnabled = sp.getBoolean(EXTRA_LIVE_ALERTS_ENABLED, true);
            liveAlertsLeadMinutes = sp.getInt(EXTRA_LIVE_LEAD_MINUTES, 10);
            liveAlertsAlwaysOn = sp.getBoolean(EXTRA_LIVE_ALWAYS_ON, false);
            liveAlertsShowCharging = sp.getBoolean(EXTRA_LIVE_SHOW_CHARGING, true);
            persistentCountdownEnabled = sp.getBoolean(EXTRA_PERSISTENT_NOTIF_ENABLED, true);
            liveDescription = sp.getString(EXTRA_LIVE_DESC, "");
            liveClockLabel = sp.getString(EXTRA_LIVE_CLOCK_LABEL, "");
            liveNextUpSummary = sp.getString(EXTRA_LIVE_NEXT_UP, "");
            liveHydrationSummary = sp.getString(EXTRA_LIVE_HYDRATION, "");
            schedEmoji = sp.getString(EXTRA_SCHED_EMOJI, "📅");
            schedTitle = sp.getString(EXTRA_SCHED_TITLE, "");
            schedStatusLabel = sp.getString(EXTRA_SCHED_STATUS_LABEL, "لا مواعيد مجدولة متبقية");
            schedDescription = sp.getString(EXTRA_SCHED_DESC, "");
            schedClockLabel = sp.getString(EXTRA_SCHED_CLOCK_LABEL, "");
            schedTargetEpochMs = sp.getLong(EXTRA_SCHED_TARGET_MS, 0L);
            schedNextUpSummary = sp.getString(EXTRA_SCHED_NEXT_UP, "");
        } catch (Exception e) {
            Log.w(TAG, "restore live state failed", e);
        }
    }

    void persist() {
        try {
            context.getSharedPreferences(PREFS_LIVE, Context.MODE_PRIVATE).edit()
                    .putString(EXTRA_LIVE_EMOJI, liveEmoji)
                    .putString(EXTRA_LIVE_TITLE, liveTitle)
                    .putString(EXTRA_LIVE_STATUS_LABEL, liveStatusLabel)
                    .putString(EXTRA_LIVE_KIND, liveKind)
                    .putLong(EXTRA_LIVE_TARGET_MS, liveTargetEpochMs)
                    .putBoolean(EXTRA_LIVE_ALERTS_ENABLED, liveAlertsEnabled)
                    .putInt(EXTRA_LIVE_LEAD_MINUTES, liveAlertsLeadMinutes)
                    .putBoolean(EXTRA_LIVE_ALWAYS_ON, liveAlertsAlwaysOn)
                    .putBoolean(EXTRA_LIVE_SHOW_CHARGING, liveAlertsShowCharging)
                    .putBoolean(EXTRA_PERSISTENT_NOTIF_ENABLED, persistentCountdownEnabled)
                    .putString(EXTRA_LIVE_DESC, liveDescription)
                    .putString(EXTRA_LIVE_CLOCK_LABEL, liveClockLabel)
                    .putString(EXTRA_LIVE_NEXT_UP, liveNextUpSummary)
                    .putString(EXTRA_LIVE_HYDRATION, liveHydrationSummary)
                    .putString(EXTRA_SCHED_EMOJI, schedEmoji)
                    .putString(EXTRA_SCHED_TITLE, schedTitle)
                    .putString(EXTRA_SCHED_STATUS_LABEL, schedStatusLabel)
                    .putString(EXTRA_SCHED_DESC, schedDescription)
                    .putString(EXTRA_SCHED_CLOCK_LABEL, schedClockLabel)
                    .putLong(EXTRA_SCHED_TARGET_MS, schedTargetEpochMs)
                    .putString(EXTRA_SCHED_NEXT_UP, schedNextUpSummary)
                    .apply();
        } catch (Exception e) {
            Log.w(TAG, "persist live state failed", e);
        }
    }

    /** Copies the extras of an ACTION_UPDATE_LIVE_STATUS intent into this state. */
    void applyStatusExtras(Intent intent) {
        liveEmoji = sanitizeEmojis(intent.getStringExtra(EXTRA_LIVE_EMOJI), 1);
        if (liveEmoji.isEmpty()) liveEmoji = "📅";
        String rawLiveTitle = intent.getStringExtra(EXTRA_LIVE_TITLE);
        liveTitle = rawLiveTitle != null ? sanitizeEmojis(rawLiveTitle, 2) : "";
        String rawLiveStatus = intent.getStringExtra(EXTRA_LIVE_STATUS_LABEL);
        liveStatusLabel = (rawLiveStatus != null && !rawLiveStatus.trim().isEmpty())
                ? sanitizeEmojis(rawLiveStatus, 2)
                : "المهمة القادمة";
        String incomingKind = intent.getStringExtra(EXTRA_LIVE_KIND);
        if (incomingKind != null && !incomingKind.trim().isEmpty()) {
            liveKind = incomingKind.trim();
        }
        liveTargetEpochMs = intent.getLongExtra(EXTRA_LIVE_TARGET_MS, 0L);
        liveAlertsEnabled = intent.getBooleanExtra(EXTRA_LIVE_ALERTS_ENABLED, true);
        liveAlertsLeadMinutes = Math.max(0, Math.min(60, intent.getIntExtra(EXTRA_LIVE_LEAD_MINUTES, 10)));
        liveAlertsAlwaysOn = intent.getBooleanExtra(EXTRA_LIVE_ALWAYS_ON, false);
        liveAlertsShowCharging = intent.getBooleanExtra(EXTRA_LIVE_SHOW_CHARGING, true);
        persistentCountdownEnabled = intent.getBooleanExtra(EXTRA_PERSISTENT_NOTIF_ENABLED, true);
        String desc = intent.getStringExtra(EXTRA_LIVE_DESC);
        liveDescription = desc != null ? sanitizeEmojis(desc.trim(), 2) : "";
        String clock = intent.getStringExtra(EXTRA_LIVE_CLOCK_LABEL);
        liveClockLabel = clock != null ? clock.trim() : "";
        String nextUp = intent.getStringExtra(EXTRA_LIVE_NEXT_UP);
        liveNextUpSummary = nextUp != null ? sanitizeEmojis(nextUp.trim(), 2) : "";
        liveHydrationSummary = "";

        String sEmoji = sanitizeEmojis(intent.getStringExtra(EXTRA_SCHED_EMOJI), 2);
        schedEmoji = sEmoji.isEmpty() ? "📅" : sEmoji;
        String sTitle = intent.getStringExtra(EXTRA_SCHED_TITLE);
        schedTitle = sTitle != null ? sanitizeEmojis(sTitle.trim(), 2) : "";
        String sStatus = intent.getStringExtra(EXTRA_SCHED_STATUS_LABEL);
        schedStatusLabel = (sStatus != null && !sStatus.trim().isEmpty())
                ? sanitizeEmojis(sStatus.trim(), 2)
                : "لا مواعيد مجدولة متبقية";
        String sDesc = intent.getStringExtra(EXTRA_SCHED_DESC);
        schedDescription = sDesc != null ? sanitizeEmojis(sDesc.trim(), 2) : "";
        String sClock = intent.getStringExtra(EXTRA_SCHED_CLOCK_LABEL);
        schedClockLabel = sClock != null ? sClock.trim() : "";
        schedTargetEpochMs = intent.getLongExtra(EXTRA_SCHED_TARGET_MS, 0L);
        String sNextUp = intent.getStringExtra(EXTRA_SCHED_NEXT_UP);
        schedNextUpSummary = sNextUp != null ? sanitizeEmojis(sNextUp.trim(), 2) : "";
    }
}
