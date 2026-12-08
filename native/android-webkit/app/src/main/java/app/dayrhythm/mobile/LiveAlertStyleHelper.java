package app.dayrhythm.mobile;

/** Emoji accent color palette and notification icon mapping for Live Alerts and status cards. */
final class LiveAlertStyleHelper {
    private LiveAlertStyleHelper() {
    }

    static int resolveEmojiAccentColor(String emoji) {
        String single = LiveStatusText.sanitizeEmojis(emoji, 1).replace("\uFE0F", "");
        switch (single) {
            case "💧":
            case "💦":
            case "🥤":
            case "🫖":
            case "🍵":
                return 0xFF38BDF8;
            case "🧪":
            case "🔬":
            case "🧬":
            case "⚗":
                return 0xFF06B6D4;
            case "☀":
            case "🌅":
            case "🌄":
            case "🌞":
            case "🌤":
            case "⛅":
            case "☕":
            case "🌻":
                return 0xFFF59E0B;
            case "🌇":
            case "🌆":
                return 0xFFF97316;
            case "🔴":
            case "🚨":
            case "🔥":
            case "❗":
            case "⏰":
            case "🔔":
            case "📢":
                return 0xFFEF4444;
            case "🍅":
            case "⏱":
            case "⏲":
                return 0xFFFB7185;
            case "🕌":
            case "📿":
            case "🕋":
            case "🌙":
            case "🤲":
            case "🌿":
            case "🌱":
            case "🧘":
            case "📖":
            case "🧹":
            case "🪥":
                return 0xFF10B981;
            case "🏃":
            case "💪":
            case "🏋":
            case "🚶":
            case "🚴":
                return 0xFF22C55E;
            case "💊":
            case "🩺":
            case "💉":
            case "🩹":
                return 0xFFEC4899;
            case "🎯":
            case "💻":
            case "📚":
            case "🧠":
            case "🎧":
            case "⏳":
            case "📝":
            case "✍":
                return 0xFF3B82F6;
            case "😴":
            case "🛌":
            case "🛏":
            case "🌌":
            case "⭐":
            case "📅":
            case "📆":
            case "🗓":
            case "☑":
            case "✅":
            case "✔":
                return 0xFF6366F1;
            case "⚡":
            case "🔋":
            case "🔌":
                return 0xFF4ADE80;
            default:
                return 0xFF38BDF8;
        }
    }

    static int getSmallIconForKind(String kind) {
        if (kind == null) return R.drawable.ic_notif_default;
        switch (kind) {
            case "prayer":
                return R.drawable.ic_notif_prayer;
            case "water":
                return R.drawable.ic_notif_water;
            case "medication":
                return R.drawable.ic_notif_medication;
            case "task":
            case "habit":
                return R.drawable.ic_notif_task;
            case "event":
            case "calendar":
                return R.drawable.ic_notif_calendar;
            case "charge":
                return R.drawable.ic_notif_charge;
            default:
                return R.drawable.ic_notif_default;
        }
    }
}
