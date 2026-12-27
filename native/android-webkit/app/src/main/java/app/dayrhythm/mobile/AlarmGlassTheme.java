package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.Window;

/**
 * Glass Dashboard palette for the lock-screen alert card (AMOLED + Sun).
 * Values mirror src/styles/glass.css (.glass-elevated) and theme-sun*.css.
 */
final class AlarmGlassTheme {
    private static final String PREFS = "dayrhythm_theme";
    private static final String KEY_SUN = "theme_chrome_sun";

    final boolean sun;
    final int root, surface, hairline, ink, muted, accentInk;
    final int fieldFill, fieldStroke;

    private AlarmGlassTheme(boolean sun) {
        this.sun = sun;
        root = sun ? 0xFFF3F1EC : 0xFF000000;
        surface = sun ? 0xFFF7FAFB : 0xFF09090B;
        hairline = sun ? 0x1A181A1F : 0x14FFFFFF; // --dr-hairline / rgb(255 255 255 / 8%)
        ink = sun ? 0xFF181A1F : 0xFFFFFFFF;
        muted = sun ? 0xFF4A5058 : 0xFF94B8B2;
        accentInk = sun ? 0xFFFFFFFF : 0xFF000000;
        fieldFill = sun ? 0xFFFFFFFF : 0xFF000000;
        fieldStroke = sun ? 0x1A181A1F : 0x1FFFFFFF;
    }

    static boolean isSun(Context context) {
        return prefs(context).getBoolean(KEY_SUN, false);
    }

    static void saveSun(Context context, boolean sun) {
        prefs(context).edit().putBoolean(KEY_SUN, sun).apply();
    }

    static AlarmGlassTheme load(Context context) {
        return new AlarmGlassTheme(isSun(context));
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Status/nav bars match the card root; light icons only on Sun. */
    void applySystemBars(Window window) {
        window.setStatusBarColor(root);
        window.setNavigationBarColor(root);
        View decor = window.getDecorView();
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        int cur = decor.getSystemUiVisibility();
        decor.setSystemUiVisibility(sun ? cur | flags : cur & ~flags);
    }

    /** Semantic accent: rose for meds, emerald for battery, aqua otherwise (Sun uses legible inks). */
    int accent(String kind) {
        if ("medication".equals(kind)) return sun ? 0xFFC4253B : 0xFFFB7185;
        if ("charge".equals(kind)) return sun ? 0xFF0B6E58 : 0xFF4ADE80;
        return sun ? 0xFF0B6E58 : 0xFF7FFFD4;
    }

    /** Surface + 1dp hairline, with a 1dp top specular rim (glass-peak / sun-rim). */
    LayerDrawable cardBackground(int radiusPx, int onePx) {
        GradientDrawable base = new GradientDrawable();
        base.setColor(surface);
        base.setCornerRadius(radiusPx);
        base.setStroke(onePx, hairline);

        int[] rim = sun
                ? new int[]{0x00FFFFFF, 0xD9FFFFFF, 0xFAFFFFFF, 0x00FFFFFF}
                : new int[]{0x007FFFD4, 0x1F7FFFD4, 0x7A7FFFD4, 0xC7EBFFF9, 0x00EBFFF9};
        GradientDrawable rimLine = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, rim);

        LayerDrawable layers = new LayerDrawable(new Drawable[]{base, rimLine});
        layers.setLayerGravity(1, Gravity.TOP | Gravity.FILL_HORIZONTAL);
        layers.setLayerHeight(1, onePx);
        layers.setLayerInsetLeft(1, radiusPx);
        layers.setLayerInsetRight(1, radiusPx);
        layers.setLayerInsetTop(1, onePx);
        return layers;
    }
}
