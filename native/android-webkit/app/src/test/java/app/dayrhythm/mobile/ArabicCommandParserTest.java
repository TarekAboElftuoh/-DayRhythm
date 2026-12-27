package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.*;

public class ArabicCommandParserTest {
    private static ArabicCommandParser.Verdict parse(String... texts) {
        return ArabicCommandParser.parse(Arrays.asList(texts));
    }

    private static void assertAll(VoiceCommand command, String... texts) {
        for (String text : texts) assertEquals(text, new ArabicCommandParser.Verdict(command, false), parse(text));
    }

    @Test public void normalizesSpellingVariants() {
        assertEquals("الغاء", ArabicCommandParser.normalize(" إِلْغَاء! "));
        assertEquals("تاجيل", ArabicCommandParser.normalize("تأجيـــل."));
        assertEquals("استني", ArabicCommandParser.normalize("إستنّى؟"));
        assertEquals("اا", ArabicCommandParser.normalize("آٱ"));
        assertEquals("جرعه", ArabicCommandParser.normalize("جرعة"));
        assertEquals("", ArabicCommandParser.normalize(null));
    }

    @Test public void hearsEveryIntendedWord() {
        assertAll(VoiceCommand.DONE, "تم", "تمّ", "تَمَّ.", "تمت", "خلصت", "خلاص");
        assertAll(VoiceCommand.DISMISS, "إلغاء", "الغاء", "ألغي", "إلغى", "إلغا", "الغا", "كنسل");
        assertAll(VoiceCommand.SNOOZE, "تأجيل", "تاجيل", "أجّل", "اجل", "أجّلها", "استنى", "استني");
    }

    @Test public void allowsRepeatsAndSmallTalkAround() {
        assertAll(VoiceCommand.DONE, "تم تم", "خلاص تم", "طيب خلاص");
        assertAll(VoiceCommand.DISMISS, "ألغي المنبه", "ايوه إلغاء");
        assertAll(VoiceCommand.SNOOZE, "استنى كده");
    }

    @Test public void rejectsOtherSpeech() {
        assertAll(null, "تمام", "تمر", "يتم", "اتم", "الغابة", "خلاصة", "مؤجل", "راجل", "اجلس", "صباح الخير", "", "…");
        assertAll(null, "تم افتتاح المحل", "من أجل", "انا خلاص هنام", "لسه ما خلصت", "مش تم", "لا إلغاء",
                "تم تم تم تم تم", "المنبه");
        assertEquals(ArabicCommandParser.NONE, ArabicCommandParser.parse(null));
        assertEquals(ArabicCommandParser.NONE, ArabicCommandParser.parse(List.of()));
        assertEquals(ArabicCommandParser.NONE, parse((String) null));
    }

    @Test public void rejectsTwoCommandsTogether() {
        assertEquals(ArabicCommandParser.CONFLICT, parse("تم إلغاء"));
        assertEquals(ArabicCommandParser.CONFLICT, parse("خلاص أجلها"));
        assertEquals("inside a longer sentence too", ArabicCommandParser.CONFLICT, parse("تم إلغاء الحجز بتاع بكره"));
        assertEquals("between alternatives", ArabicCommandParser.CONFLICT, parse("الغي", "اجل"));
        assertEquals(ArabicCommandParser.CONFLICT, parse("تم", "تم الغاء"));
    }

    @Test public void aMisheardSingleWordMayUseTheOtherAlternatives() {
        assertEquals(VoiceCommand.DONE, parse("ثم", "تم", "طعم").command());
        assertEquals(ArabicCommandParser.NONE, parse("تمام", "تم"));
        assertEquals(ArabicCommandParser.NONE, parse("اجلس", "اجل"));
        assertEquals("a sentence may not", ArabicCommandParser.NONE, parse("ما تم", "تم"));
        assertEquals(VoiceCommand.DONE, parse(" ", "تم").command());
    }
}
