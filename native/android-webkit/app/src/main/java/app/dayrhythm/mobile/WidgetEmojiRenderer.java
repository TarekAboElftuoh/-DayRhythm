package app.dayrhythm.mobile;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.LruCache;
import android.view.View;
import android.widget.RemoteViews;

import java.io.IOException;
import java.io.InputStream;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/** Draws the app's bundled Fluent 3D emojis into widget ImageViews, resolved like the WebView does. */
final class WidgetEmojiRenderer {
    private static final Pattern KEY = Pattern.compile("^[0-9a-f]{4,6}(-[0-9a-f]{4,6})*$");
    private static final int CACHE_BYTES = 4 * 1024 * 1024;
    private static final LruCache<String, Bitmap> CACHE = new LruCache<String, Bitmap>(CACHE_BYTES) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return value.getByteCount();
        }
    };
    private static final Set<String> MISSING = ConcurrentHashMap.newKeySet();

    private WidgetEmojiRenderer() {
    }

    /**
     * Shows the image for {@code key}, or the {@code text} emoji in {@code textId} (0 when the row has
     * no emoji TextView). Sets both ways because list rows are recycled. True if the image is shown.
     */
    static boolean bind(Context ctx, RemoteViews views, int imgId, int textId, String key, String text,
                        int dp, boolean dim) {
        Bitmap bitmap = load(ctx, key, Math.round(dp * ctx.getResources().getDisplayMetrics().density));
        boolean shown = bitmap != null;
        views.setViewVisibility(imgId, shown ? View.VISIBLE : View.GONE);
        if (shown) {
            views.setImageViewBitmap(imgId, bitmap);
            views.setInt(imgId, "setImageAlpha", dim ? 102 : 255);
        }
        if (textId != 0) {
            views.setViewVisibility(textId, shown ? View.GONE : View.VISIBLE);
            views.setTextViewText(textId, shown ? "" : text);
        }
        return shown;
    }

    /** The row title without its emoji prefix when the image is shown, with it otherwise. */
    static String title(boolean imageShown, String emoji, String title) {
        if (emoji.isEmpty()) return title;
        boolean prefixed = title.startsWith(emoji);
        if (imageShown) return prefixed ? title.substring(emoji.length()).trim() : title;
        return prefixed ? title : emoji + " " + title;
    }

    private static Bitmap load(Context ctx, String key, int px) {
        if (key == null || px <= 0 || !KEY.matcher(key).matches() || MISSING.contains(key)) return null;
        String cacheKey = key + "@" + px;
        Bitmap cached = CACHE.get(cacheKey);
        if (cached != null) return cached;
        String path = "fluent-3d/" + key + ".png";
        try {
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            decode(ctx, path, options);
            int sample = 1;
            while (Math.min(options.outWidth, options.outHeight) / (sample * 2) >= px) sample *= 2;
            options.inJustDecodeBounds = false;
            options.inSampleSize = sample;
            Bitmap source = decode(ctx, path, options);
            if (source == null) {
                MISSING.add(key);
                return null;
            }
            Bitmap scaled = Bitmap.createScaledBitmap(source, px, px, true);
            CACHE.put(cacheKey, scaled);
            return scaled;
        } catch (IOException e) {
            MISSING.add(key);
            return null;
        }
    }

    private static Bitmap decode(Context ctx, String path, BitmapFactory.Options options) throws IOException {
        try (InputStream stream = SpaAssetLoader.tryOpenOtaOrAsset(ctx, path)) {
            if (stream == null) throw new IOException("missing " + path);
            return BitmapFactory.decodeStream(stream, null, options);
        }
    }
}
