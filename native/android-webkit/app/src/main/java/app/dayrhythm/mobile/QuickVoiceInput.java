package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;

/** In-overlay speech capture with live partials; the system recognizer dialog is the fallback. */
final class QuickVoiceInput implements RecognitionListener {
    static final int REQ_PERMISSION = 8801;
    static final int REQ_INTENT = 8802;

    interface Sink {
        /** Listening feedback; empty hides it. */
        void voiceStatus(String text);

        void voiceResult(String text);
    }

    private final Activity activity;
    private final Sink sink;
    private SpeechRecognizer recognizer;
    private String lang = "ar-EG";

    QuickVoiceInput(Activity activity, Sink sink) {
        this.activity = activity;
        this.sink = sink;
    }

    void start(String requested) {
        if (requested != null && !requested.isEmpty()) lang = requested;
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            fallback();
        } else if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERMISSION);
        } else {
            listen();
        }
    }

    void onPermission(int[] grantResults) {
        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) listen();
        else fallback();
    }

    void onIntentResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null) return;
        deliver(data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS));
    }

    void stop() {
        if (recognizer == null) return;
        recognizer.destroy();
        recognizer = null;
        sink.voiceStatus("");
    }

    private void listen() {
        stop();
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(activity);
            recognizer.setRecognitionListener(this);
            recognizer.startListening(request().putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
            sink.voiceStatus("أسمعك…");
        } catch (Exception e) {
            fallback();
        }
    }

    private Intent request() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }

    private void fallback() {
        stop();
        try {
            activity.startActivityForResult(request(), REQ_INTENT);
        } catch (ActivityNotFoundException e) {
            sink.voiceStatus("الإدخال الصوتي مش متاح على الجهاز ده.");
        }
    }

    private void deliver(ArrayList<String> results) {
        if (results != null && !results.isEmpty()) sink.voiceResult(results.get(0));
    }

    @Override
    public void onPartialResults(Bundle partial) {
        ArrayList<String> words = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (words != null && !words.isEmpty() && !words.get(0).isEmpty()) sink.voiceStatus(words.get(0));
    }

    @Override
    public void onResults(Bundle results) {
        stop();
        deliver(results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION));
    }

    @Override
    public void onError(int error) {
        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            stop();
            sink.voiceStatus("ما سمعتش — اضغط المايك تاني");
        } else {
            fallback();
        }
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
    }

    @Override
    public void onBeginningOfSpeech() {
    }

    @Override
    public void onRmsChanged(float rmsdB) {
    }

    @Override
    public void onBufferReceived(byte[] buffer) {
    }

    @Override
    public void onEndOfSpeech() {
    }

    @Override
    public void onEvent(int eventType, Bundle params) {
    }
}
