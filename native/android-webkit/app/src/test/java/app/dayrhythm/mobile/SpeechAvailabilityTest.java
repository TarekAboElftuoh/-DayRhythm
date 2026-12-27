package app.dayrhythm.mobile;

import android.speech.SpeechRecognizer;

import org.junit.Test;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilderFactory;

import app.dayrhythm.mobile.SpeechRetry.Rung;
import static org.junit.Assert.*;

public class SpeechAvailabilityTest {
    @Test public void theStandardRecognizerIsEnough() {
        assertEquals(Rung.STANDARD_PIPE, SpeechRetry.first(false, true, true));
        assertEquals(Rung.DIRECT, SpeechRetry.first(false, true, false));
        assertEquals(Rung.DEVICE_PIPE, SpeechRetry.first(true, true, true));
        assertEquals(Rung.OUT, SpeechRetry.first(false, false, true));
    }

    @Test public void aMissingArabicPackLandsOnARecognizerThatMayGoOnline() {
        assertTrue(SpeechRetry.offlineOnly(Rung.DEVICE_PIPE));
        Rung next = new SpeechRetry(Rung.DEVICE_PIPE)
                .after(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE, 20, false).rung();
        assertEquals(Rung.STANDARD_PIPE, next);
        assertFalse(SpeechRetry.offlineOnly(next));
        assertFalse(SpeechRetry.offlineOnly(Rung.DIRECT));
    }

    @Test public void theManifestCanSeeRecognitionServices() throws Exception {
        NodeList actions = DocumentBuilderFactory.newInstance().newDocumentBuilder()
                .parse(new File("src/main/AndroidManifest.xml")).getElementsByTagName("action");
        List<String> queried = new ArrayList<>();
        for (int i = 0; i < actions.getLength(); i++) {
            Element action = (Element) actions.item(i);
            if ("queries".equals(action.getParentNode().getParentNode().getNodeName()))
                queried.add(action.getAttribute("android:name"));
        }
        assertTrue(queried.contains("android.speech.RecognitionService"));
    }
}
