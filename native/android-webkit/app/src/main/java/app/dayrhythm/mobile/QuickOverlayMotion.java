package app.dayrhythm.mobile;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.FrameLayout;

/** Entry and exit of the quick overlay. The window itself has no animation style. */
final class QuickOverlayMotion {
    private static final long EXIT_MS = 160L;
    /** Matches backgroundDimAmount in Theme.DayRhythm.FloatingOverlay. */
    private static final float DIM = 0.55f;

    private QuickOverlayMotion() {
    }

    /** Slide + fade, then one horizon line crossing in reading direction (right to left). */
    static void enter(FrameLayout sheet, int accent) {
        sheet.setTranslationY(dp(sheet, 48));
        sheet.setAlpha(0f);
        sheet.animate().translationY(0f).alpha(1f).setDuration(280).withLayer().start();
        View line = new View(sheet.getContext());
        line.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0, accent, 0}));
        sheet.addView(line, new FrameLayout.LayoutParams(-1, dp(sheet, 1), Gravity.TOP));
        sheet.post(() -> {
            line.setTranslationX(sheet.getWidth());
            line.animate().translationX(-sheet.getWidth()).setDuration(560).withLayer()
                    .withEndAction(() -> sheet.removeView(line)).start();
        });
    }

    /** Continues from wherever a Back gesture left the stage; the dim fades with it. */
    static void exit(Activity activity, View stage, Runnable end) {
        Window window = activity.getWindow();
        stage.animate().translationY(stage.getTranslationY() + dp(stage, 24)).alpha(0f).setDuration(EXIT_MS)
                .setUpdateListener(a -> window.setDimAmount(DIM * (1f - a.getAnimatedFraction())))
                .withEndAction(end).start();
    }

    /** The widget was tapped again while the overlay was leaving. A cancelled exit runs no end action. */
    static void restore(Activity activity, View stage) {
        stage.animate().cancel();
        activity.getWindow().setDimAmount(DIM);
        stage.animate().setUpdateListener(null).translationY(0f).scaleX(1f).scaleY(1f).alpha(1f)
                .setDuration(EXIT_MS).start();
    }

    private static int dp(View view, int value) {
        return Math.round(value * view.getResources().getDisplayMetrics().density);
    }
}
