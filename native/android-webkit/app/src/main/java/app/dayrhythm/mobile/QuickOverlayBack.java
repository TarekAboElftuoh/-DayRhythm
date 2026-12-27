package app.dayrhythm.mobile;

import android.app.Activity;
import android.os.Build;
import android.view.View;
import android.window.BackEvent;
import android.window.OnBackAnimationCallback;
import android.window.OnBackInvokedDispatcher;

/**
 * Predictive Back: on API 34+ the sheet follows the gesture. API 33 takes a plain callback, and the
 * activity's onBackPressed covers whatever the platform does not route to one.
 */
final class QuickOverlayBack {
    private QuickOverlayBack() {
    }

    static void register(Activity activity, View stage, Runnable dismiss) {
        if (Build.VERSION.SDK_INT >= 34) Api34.register(activity, stage, dismiss);
        else if (Build.VERSION.SDK_INT >= 33) Api33.register(activity, dismiss);
    }

    // Nested so older devices never load classes that name newer framework types.
    private static final class Api33 {
        static void register(Activity activity, Runnable dismiss) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, dismiss::run);
        }
    }

    private static final class Api34 {
        static void register(Activity activity, View stage, Runnable dismiss) {
            float drop = 32 * activity.getResources().getDisplayMetrics().density;
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackAnimationCallback() {
                        @Override
                        public void onBackStarted(BackEvent event) {
                            stage.setPivotX(stage.getWidth() / 2f);
                            stage.setPivotY(stage.getHeight());
                        }

                        @Override
                        public void onBackProgressed(BackEvent event) {
                            float progress = event.getProgress();
                            stage.setScaleX(1f - 0.06f * progress);
                            stage.setScaleY(1f - 0.06f * progress);
                            stage.setTranslationY(drop * progress);
                        }

                        @Override
                        public void onBackCancelled() {
                            stage.animate().scaleX(1f).scaleY(1f).translationY(0f).setDuration(160).start();
                        }

                        @Override
                        public void onBackInvoked() {
                            dismiss.run();
                        }
                    });
        }
    }
}
