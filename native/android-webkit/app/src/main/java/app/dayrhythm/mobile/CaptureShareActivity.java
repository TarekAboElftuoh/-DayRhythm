package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Toast;

/**
 * Share sheet and text-selection capture. Exported, so the text is untrusted: it is only ever cleaned,
 * truncated and queued as data. No window, no result, and MainActivity is never started.
 */
public final class CaptureShareActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null) capture(getIntent());
        finish();
    }

    private void capture(Intent intent) {
        CharSequence text = null;
        try {
            String action = intent == null ? null : intent.getAction();
            if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
                text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            } else if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
                text = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            }
        } catch (RuntimeException malformed) {
            text = null;
        }
        boolean saved = QuickActions.capture(this, text, "share");
        Toast.makeText(this, saved ? "اتحفظت في المهام" : "مقدرتش أحفظ النص", Toast.LENGTH_SHORT).show();
    }
}
