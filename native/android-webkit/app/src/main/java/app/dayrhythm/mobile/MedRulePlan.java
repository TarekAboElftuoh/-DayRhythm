package app.dayrhythm.mobile;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Pure date math for doses the web page has not planned yet. No Android or JSON types, so it runs in JVM tests. */
final class MedRulePlan {
    static final int HORIZON_DAYS = 7;
    static final String DATE = "{date}";
    /** Matches the fasting dates the page names ahead. */
    private static final int LOOK_AHEAD_DAYS = 60;
    /** An alert may still be ringing or snoozed this long after it fired. */
    private static final long RINGING_MS = 60L * 60_000;
    private static final long LATE_MS = 1_000L;
    /** Fired doses stay long enough that a sibling dose never looks superseded while they still ring. */
    private static final long KEEP_FIRED_MS = 48L * 60 * 60_000;

    private MedRulePlan() {}

    /** One daily dose. idTemplate and keyTemplate carry {date}, so native ids equal the page's own. */
    record Dose(LocalTime time, String idTemplate, String keyTemplate, String body, String doseTime24, boolean muted) {}

    /** days: 0=Sunday..6=Saturday, empty means every day. Null dates are open. pausedUntil is the first active day. */
    record Rule(String medId, String name, String title, boolean active, Set<Integer> days, LocalDate start,
            LocalDate end, LocalDate pausedUntil, List<Dose> doses, List<Dose> fastDoses) {
        boolean dueOn(LocalDate date) {
            return active && (days.isEmpty() || days.contains(date.getDayOfWeek().getValue() % 7))
                    && (start == null || !date.isBefore(start)) && (end == null || !date.isAfter(end))
                    && (pausedUntil == null || !date.isBefore(pausedUntil));
        }
    }

    record Planned(String id, String key, String medId, String title, String body, String doseTime24,
            boolean muted, long at) {}

    /** What the merge needs to know about one cached alarm. */
    record Slot(String id, String medId, boolean medication, long at) {}

    /** Doses after coveredThrough, up to and including today + 7. The page owns every earlier date. */
    static List<Planned> plan(List<Rule> rules, Set<LocalDate> fasting, LocalDate coveredThrough, ZoneId zone, long nowMs) {
        List<Planned> out = new ArrayList<>();
        LocalDate today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate();
        for (LocalDate date = first(coveredThrough, today); !date.isAfter(today.plusDays(HORIZON_DAYS)); date = date.plusDays(1)) {
            for (Rule rule : rules) out.addAll(dosesOn(rule, fasting, date, zone, nowMs));
        }
        return out;
    }

    /**
     * The next due date of every medicine with nothing ahead (paused, not started, or skipped through a long
     * fast). Only a fired alarm renews the rest, so a gap longer than a week would otherwise end the chain.
     */
    static List<Planned> afterGap(List<Rule> rules, Set<LocalDate> fasting, LocalDate coveredThrough, ZoneId zone,
            long nowMs, Set<String> medsAhead) {
        List<Planned> out = new ArrayList<>();
        LocalDate today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate();
        for (Rule rule : rules) {
            if (medsAhead.contains(rule.medId())) continue;
            List<Planned> next = List.of();
            for (LocalDate date = first(coveredThrough, today); next.isEmpty()
                    && !date.isAfter(today.plusDays(LOOK_AHEAD_DAYS)); date = date.plusDays(1)) {
                next = dosesOn(rule, fasting, date, zone, nowMs);
            }
            out.addAll(next);
        }
        return out;
    }

    private static LocalDate first(LocalDate coveredThrough, LocalDate today) {
        return coveredThrough.isBefore(today) ? today : coveredThrough.plusDays(1);
    }

    private static List<Planned> dosesOn(Rule rule, Set<LocalDate> fasting, LocalDate date, ZoneId zone, long nowMs) {
        List<Planned> out = new ArrayList<>();
        if (!rule.dueOn(date)) return out;
        for (Dose dose : fasting.contains(date) ? rule.fastDoses() : rule.doses()) {
            long at = date.atTime(dose.time()).atZone(zone).toInstant().toEpochMilli();
            if (at <= nowMs + LATE_MS) continue;
            out.add(new Planned(dose.idTemplate().replace(DATE, date.toString()),
                    dose.keyTemplate().replace(DATE, date.toString()), rule.medId(), rule.title(),
                    dose.body(), dose.doseTime24(), dose.muted(), at));
        }
        return out;
    }

    /** Planned doses the cache does not hold yet, by alarm id and by (medicine, time). */
    static List<Planned> missing(List<Slot> cached, List<Planned> planned) {
        Set<String> ids = new HashSet<>();
        Set<String> times = new HashSet<>();
        for (Slot slot : cached) {
            ids.add(slot.id());
            if (slot.medication()) times.add(slot.medId() + "|" + slot.at());
        }
        List<Planned> out = new ArrayList<>();
        for (Planned dose : planned) {
            // Two doses of one medicine may be moved to the same minute by a fast: both are due, so only
            // the cache can rule a time out.
            if (!times.contains(dose.medId() + "|" + dose.at()) && ids.add(dose.id())) out.add(dose);
        }
        return out;
    }

    /** Indexes kept under the alarm cap: doses ahead, doses just fired, other alarms ahead, other fired. */
    static Set<Integer> keep(List<Slot> slots, long nowMs, int max) {
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < slots.size(); i++) {
            if (slots.get(i).at() > nowMs - KEEP_FIRED_MS) order.add(i);
        }
        order.sort(Comparator.<Integer>comparingInt(i -> rank(slots.get(i), nowMs))
                .thenComparingLong(i -> slots.get(i).at()));
        return new HashSet<>(order.subList(0, Math.min(max, order.size())));
    }

    private static int rank(Slot slot, long nowMs) {
        boolean ahead = slot.at() > nowMs;
        if (slot.medication()) return ahead ? 0 : 1;
        if (slot.id().startsWith("renewal_") && ahead) return 1;
        // Dropping a fired alarm from the schedule closes its alert.
        if (!ahead && slot.at() > nowMs - RINGING_MS) return 1;
        return ahead ? 2 : 3;
    }

    /**
     * Last date a batch plans completely. It spans its own day + 7, but a full batch may have lost the end
     * of its last dose date. Without its own day, only the dates it holds doses for count.
     */
    static LocalDate covered(LocalDate batchDay, LocalDate lastDose, boolean full) {
        LocalDate end = batchDay == null ? null : batchDay.plusDays(HORIZON_DAYS);
        if (lastDose == null || (end != null && !full)) return end;
        LocalDate held = full ? lastDose.minusDays(1) : lastDose;
        return end == null || held.isBefore(end) ? held : end;
    }

    /** Rebased alarms follow the phone after it changes zone; until then the page's own zone applies. */
    static ZoneId zone(ZoneId rules, ZoneId phoneAtSync, ZoneId phoneNow) {
        return phoneNow.equals(phoneAtSync) ? rules : phoneNow;
    }
}
