package app.dayrhythm.mobile;

import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebView;
import java.util.function.Supplier;

/**
 * Forwards Android 11+ IME visibility changes to the WebView so bottom navigation
 * hides reliably even under adjustResize where innerHeight and visualViewport shrink together.
 */
final class ImeVisibilityHelper {
    private ImeVisibilityHelper() {}

    static void attach(View root, Supplier<WebView> webViewSupplier) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || root == null) return;
        final boolean[] lastOpen = { false };
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            boolean imeVisible = insets.isVisible(WindowInsets.Type.ime());
            if (imeVisible != lastOpen[0]) {
                lastOpen[0] = imeVisible;
                WebView wv = webViewSupplier.get();
                if (wv != null) {
                    String js = "window.dispatchEvent(new CustomEvent('dayrhythm:ime-changed',{detail:{open:"
                            + imeVisible + "}}));";
                    wv.post(() -> {
                        try {
                            wv.evaluateJavascript(js, null);
                        } catch (Exception ignored) {
                        }
                    });
                }
            }
            return v.onApplyWindowInsets(insets);
        });
    }
}
