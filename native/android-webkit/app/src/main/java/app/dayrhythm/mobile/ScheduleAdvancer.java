package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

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
        if (body != null && !body.isEmpty()) return body;
        return "المهمة القادمة";
    }

    private static boolean isScheduleKind(String kind) {
        return "prayer".equals(kind) || "event".equals(kind) || "calendar".equals(kind);
    }

    synchronized boolean advanceToNextScheduledEvent() {
        LiveState state = service.state;
        try {
            SharedPreferences prefs = service.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
            String scheduleJson = prefs.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "");
            if (scheduleJson == null || scheduleJson.isEmpty()) return false;

            JSONArray arr = new JSONArray(scheduleJson);
            long nowMs = System.currentTimeMillis();
            JSONObject nextItem = null;
            JSONObject afterItem = null;
            JSONObject nextSchedItem = null;
            JSONObject afterSchedItem = null;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                long triggerAtMs = item.optLong("triggerAtMs", 0L);
                if (triggerAtMs > nowMs + 1000L) {
                    if (nextItem == null) {
                        nextItem = item;
                    } else if (afterItem == null) {
                        afterItem = item;
                    }
                    String k = item.optString("kind", "general");
                    if (isScheduleKind(k)) {
                        if (nextSchedItem == null) {
                            nextSchedItem = item;
                        } else if (afterSchedItem == null) {
                            afterSchedItem = item;
                        }
                    }
                }
            }

            if (nextSchedItem != null) {
                state.schedTargetEpochMs = nextSchedItem.optLong("triggerAtMs", 0L);
                String sRawTitle = nextSchedItem.optString("title", "موعد قادم");
                String sKind = nextSchedItem.optString("kind", "event");
                String sBody = nextSchedItem.optString("body", "");
                state.schedEmoji = resolveScheduleEmojiPair(sanitizeEmojis(sRawTitle, 2), sRawTitle);
                if (state.schedEmoji.isEmpty()) state.schedEmoji = extractEmoji(sRawTitle, sKind);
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
            } else {
                state.schedTargetEpochMs = 0L;
                state.schedEmoji = "📅";
                state.schedTitle = "";
                state.schedStatusLabel = "لا مواعيد مجدولة متبقية";
                state.schedDescription = "";
                state.schedClockLabel = "";
                state.schedNextUpSummary = "";
            }

            if (nextItem != null) {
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
                state.persist();
                service.notifications.refresh();

                service.ticker.restart();
                return true;
            } else {
                state.liveTargetEpochMs = 0L;
                state.liveTitle = "أنجزت جدول اليوم";
                state.liveEmoji = "✅";
                state.liveStatusLabel = "يوم هادئ ومكتمل";
                state.liveKind = "done";
                state.liveDescription = "";
                state.liveClockLabel = "";
                state.liveNextUpSummary = "";
                state.persist();
                service.notifications.refresh();
            }
        } catch (Exception e) {
            Log.w(TAG, "advance schedule failed", e);
        }
        return false;
    }
}
