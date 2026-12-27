package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;

import java.util.ArrayList;

/** The system dictation dialog returns text only. */
final class QuickVoiceInput {
    static final int REQ_INTENT = 8802;

    interface Sink {
        /** An empty message hides the status. */
        void voiceStatus(String text);

        void voiceResult(String text);
    }

    private final Activity activity;
    private final Sink sink;
    private String lang = "ar-EG";

    QuickVoiceInput(Activity activity, Sink sink) {
        this.activity = activity;
        this.sink = sink;
    }

    void start(String requested) {
        if (requested != null && !requested.isEmpty()) lang = requested;
        sink.voiceStatus("");
        try {
            activity.startActivityForResult(request(), REQ_INTENT);
        } catch (ActivityNotFoundException | SecurityException e) {
            sink.voiceStatus("الإدخال الصوتي مش متاح على الجهاز ده.");
        }
    }

    void onIntentResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null) return;
        deliver(data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS));
    }

    private Intent request() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }

    private void deliver(ArrayList<String> results) {
        String text = results == null || results.isEmpty() ? null : results.get(0);
        if (text == null || text.trim().isEmpty()) sink.voiceStatus("مسمعتش حاجة — جرّب تاني.");
        else sink.voiceResult(text);
    }
}
