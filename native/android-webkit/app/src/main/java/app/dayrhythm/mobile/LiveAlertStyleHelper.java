package app.dayrhythm.mobile;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.Icon;

/** Emoji accent color palette, bitmap smallIcon rendering, and icon mapping for Live Alerts. */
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

    static Icon createEmojiSmallIcon(Context context, String emoji) {
        String single = LiveStatusText.sanitizeEmojis(emoji, 1);
        if (single.isEmpty()) {
            return Icon.createWithResource(context, R.drawable.ic_notif_default);
        }
        try {
            final int size = 72;
            Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bmp);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            paint.setTextAlign(Paint.Align.CENTER);
            float textSize = 54f;
            paint.setTextSize(textSize);
            float measured = paint.measureText(single);
            if (measured > 62f && measured > 0f) {
                paint.setTextSize(textSize * (62f / measured));
            }
            Paint.FontMetrics fm = paint.getFontMetrics();
            float centerY = (size / 2f) - ((fm.ascent + fm.descent) / 2f);
            canvas.drawText(single, size / 2f, centerY, paint);
            return Icon.createWithBitmap(bmp);
        } catch (Throwable t) {
            return Icon.createWithResource(context, R.drawable.ic_notif_default);
        }
    }
}
