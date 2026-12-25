package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

import static app.dayrhythm.mobile.LiveStatusText.emojiPrefixOnly;
import static app.dayrhythm.mobile.LiveStatusText.itemName;
import static app.dayrhythm.mobile.LiveStatusText.resolveScheduleEmojiPair;
import static app.dayrhythm.mobile.LiveStatusText.sanitizeEmojis;

/** Moves the live countdown to the next entry of the cached alarm schedule. */
final class ScheduleAdvancer {
    private static final String TAG = DayRhythmSyncService.TAG;

    private final DayRhythmSyncService service;

    ScheduleAdvancer(DayRhythmSyncService service) {
        this.service = service;
    }

    private static String extractEmoji(String text, String kind) {
        if (text != null && !text.trim().isEmpty()) {
            String trimmed = text.trim();
            int codePoint = trimmed.codePointAt(0);
            int type = Character.getType(codePoint);
            if (type == Character.SURROGATE || type == Character.OTHER_SYMBOL || type == Character.MATH_SYMBOL ||
                    (codePoint >= 0x1F300 && codePoint <= 0x1FAFF) || (codePoint >= 0x2600 && codePoint <= 0x27BF)) {
                int charCount = Character.charCount(codePoint);
                return trimmed.substring(0, charCount);
            }
        }
        if (kind == null) return "📅";
        switch (kind) {
            case "prayer": return "🕌";
            case "water": return "💧";
            case "medication": return "💊";
            case "task": return "☑️";
            case "event":
            case "calendar": return "📅";
            case "charge": return "🔋";
            default: return "📅";
        }
    }

    private static String cleanEmojiPrefix(String title) {
        if (title == null) return "";
        String trimmed = title.trim();
        if (trimmed.isEmpty()) return "";
        int codePoint = trimmed.codePointAt(0);
        int type = Character.getType(codePoint);
        if (type == Character.SURROGATE || type == Character.OTHER_SYMBOL || type == Character.MATH_SYMBOL ||
                (codePoint >= 0x1F300 && codePoint <= 0x1FAFF) || (codePoint >= 0x2600 && codePoint <= 0x27BF)) {
            int charCount = Character.charCount(codePoint);
            return trimmed.substring(charCount).trim();
        }
        return trimmed;
    }

    private static String getStatusLabelForKind(String kind, String body) {
        if ("prayer".equals(kind)) return "أذان الصلاة";
        if ("water".equals(kind)) return "موعد شرب الماء";
        if ("medication".equals(kind)) return "موعد جرعة الدواء";
        if ("task".equals(kind)) return "مهمة مجدولة";
        if ("event".equals(kind) || "calendar".equals(kind)) return "موعد في التقويم";
        if ("habit".equals(kind)) return "عادة · ";
        if (body != null && !body.isEmpty()) return body;
        return "المهمة القادمة";
    }

    private static boolean isScheduleKind(String kind) {
        return "prayer".equals(kind) || "event".equals(kind) || "calendar".equals(kind) || "habit".equals(kind);
    }

    synchronized boolean advanceToNextScheduledEvent() {
        return updateFromCache(false);
    }

    synchronized void reconcileStatusPush() {
        updateFromCache(true);
    }

    private static long triggerAt(JSONObject item) {
        return item.optLong("triggerAtMs", 0L);
    }

    private static boolean shouldUseCached(JSONObject item, long currentTarget, long nowMs) {
        return item != null && (currentTarget <= nowMs + 1_000L || triggerAt(item) < currentTarget);
    }

    private static String occurrenceKey(JSONObject item) {
        return item.isNull("occurrenceKey") ? "" : item.optString("occurrenceKey", "");
    }

    static boolean matchesOccurrence(JSONObject item, String key, String alarmId) {
        String itemKey = occurrenceKey(item);
        if (key != null && !key.isEmpty() && !itemKey.isEmpty()) return key.equals(itemKey);
        return alarmId != null && !alarmId.isEmpty() && alarmId.equals(item.optString("id", ""));
    }

    private static boolean isNextOccurrence(JSONObject item, JSONObject primary) {
        String name = itemName(primary.optString("title", ""));
        return item != primary && !matchesOccurrence(item, occurrenceKey(primary), primary.optString("id", ""))
                && (name.isEmpty() || !name.equalsIgnoreCase(itemName(item.optString("title", ""))));
    }

    /** The web layer's "open the app to renew" reminder: it rings, but is not a schedule item. */
    private static boolean isRenewal(JSONObject item) {
        return item.optBoolean("renewalMarker") || item.optString("id").startsWith("renewal_");
    }

    /** A cache cannot prove completion, even while its refresh reminder is pending. */
    static String[] idleCard(boolean renewalPending) {
        return new String[] {"none", "🔄", "افتح التطبيق لتحديث تنبيهات اليوم",
                renewalPending ? "حان وقت تجديد التنبيهات" : "انتهت التنبيهات المحفوظة"};
    }

    private boolean updateFromCache(boolean statusPush) {
        LiveState state = service.state;
        try {
            SharedPreferences prefs = service.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
            String scheduleJson = prefs.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "");
            if (scheduleJson == null || scheduleJson.isEmpty()) return false;

            JSONArray arr = new JSONArray(scheduleJson);
            long nowMs = System.currentTimeMillis();
            List<JSONObject> upcoming = new ArrayList<>();
            JSONObject nextSchedItem = null;
            JSONObject afterSchedItem = null;

            boolean renewalPending = false;
            boolean truncated = false;
            boolean pageItemsLeft = false; // doses renewed natively say nothing about prayers or events
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                truncated |= item != null && item.optBoolean("batchTruncated");
                if (item == null || triggerAt(item) <= nowMs + 1_000L) continue;
                if (isRenewal(item)) {
                    renewalPending = true;
                    continue;
                }
                upcoming.add(item);
                pageItemsLeft |= !item.optBoolean(NativeMedRuleStore.RENEWED);
            }
            upcoming.sort(Comparator.comparingLong(ScheduleAdvancer::triggerAt));
            JSONObject nextItem = upcoming.isEmpty() ? null : upcoming.get(0);
            JSONObject afterItem = null;
            for (JSONObject item : upcoming) {
                if (afterItem == null && isNextOccurrence(item, nextItem)) afterItem = item;
                if (afterSchedItem == null && isScheduleKind(item.optString("kind"))) {
                    if (nextSchedItem == null) nextSchedItem = item;
                    else if (isNextOccurrence(item, nextSchedItem)) afterSchedItem = item;
                }
                if (afterItem != null && afterSchedItem != null) break;
            }

            if (nextSchedItem != null && (!statusPush || shouldUseCached(nextSchedItem, state.schedTargetEpochMs, nowMs))) {
                state.schedTargetEpochMs = nextSchedItem.optLong("triggerAtMs", 0L);
                String sRawTitle = nextSchedItem.optString("title", "موعد قادم");
                String sKind = nextSchedItem.optString("kind", "event");
                String sBody = nextSchedItem.optString("body", "");
                state.schedEmoji = resolveScheduleEmojiPair(sanitizeEmojis(emojiPrefixOnly(sRawTitle), 2), sRawTitle);
                if (state.schedEmoji.isEmpty() || "📅".equals(state.schedEmoji)) state.schedEmoji = extractEmoji(sRawTitle, sKind);
                state.schedTitle = sanitizeEmojis(cleanEmojiPrefix(sRawTitle), 2);
                state.schedStatusLabel = sanitizeEmojis(getStatusLabelForKind(sKind, sBody), 2);
                state.schedDescription = sanitizeEmojis(sBody != null ? sBody.trim() : "", 2);
                state.schedClockLabel = new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date(state.schedTargetEpochMs));
                if (afterSchedItem != null) {
                    long st2 = afterSchedItem.optLong("triggerAtMs", 0L);
                    String stitle2 = afterSchedItem.optString("title", "").trim();
                    String sclock2 = st2 > 0L ? new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date(st2)) : "";
                    state.schedNextUpSummary = sanitizeEmojis(!stitle2.isEmpty() ? (stitle2 + (sclock2.isEmpty() ? "" : " (" + sclock2 + ")")) : "", 2);
                } else {
                    state.schedNextUpSummary = "";
                }
            } else if (!statusPush || (!pageItemsLeft && state.schedTargetEpochMs <= nowMs)) {
                state.schedTargetEpochMs = 0L;
                state.schedEmoji = "📅";
                state.schedTitle = "";
                state.schedStatusLabel = !pageItemsLeft || truncated ? idleCard(renewalPending)[2] : "لا مواعيد مجدولة متبقية";
                state.schedDescription = "";
                state.schedClockLabel = "";
                state.schedNextUpSummary = "";
            }

            if (nextItem != null && (!statusPush || shouldUseCached(nextItem, state.liveTargetEpochMs, nowMs))) {
                state.liveTargetEpochMs = nextItem.optLong("triggerAtMs", 0L);
                String rawTitle = nextItem.optString("title", "المهمة القادمة");
                String kind = nextItem.optString("kind", "general");
                String body = nextItem.optString("body", "");

                state.liveKind = kind;
                state.liveEmoji = sanitizeEmojis(extractEmoji(rawTitle, kind), 1);
                if (state.liveEmoji.isEmpty()) state.liveEmoji = "📅";
                state.liveTitle = sanitizeEmojis(cleanEmojiPrefix(rawTitle), 2);
                state.liveStatusLabel = sanitizeEmojis(getStatusLabelForKind(kind, body), 2);
                state.liveDescription = sanitizeEmojis(body != null ? body.trim() : "", 2);
                state.liveClockLabel = new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date(state.liveTargetEpochMs));
                if (afterItem != null) {
                    long t2 = afterItem.optLong("triggerAtMs", 0L);
                    String title2 = afterItem.optString("title", "").trim();
                    String clock2 = t2 > 0L ? new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date(t2)) : "";
                    state.liveNextUpSummary = sanitizeEmojis(!title2.isEmpty() ? (title2 + (clock2.isEmpty() ? "" : " (" + clock2 + ")")) : "", 2);
                } else {
                    state.liveNextUpSummary = "";
                }
            } else if (!statusPush || (nextItem == null && state.liveTargetEpochMs <= nowMs)) {
                state.liveTargetEpochMs = 0L;
                String[] idle = idleCard(renewalPending);
                state.liveKind = idle[0];
                state.liveEmoji = idle[1];
                state.liveTitle = idle[2];
                state.liveStatusLabel = idle[3];
                state.liveDescription = "";
                state.liveClockLabel = "";
                state.liveNextUpSummary = "";
            }
            if (!statusPush) {
                state.persist();
                service.notifications.refresh();
                service.ticker.restart();
            }
            return nextItem != null;
        } catch (Exception e) {
            Log.w(TAG, "advance schedule failed", e);
        }
        return false;
    }
}
