package app.dayrhythm.mobile;

/** Who one native alert is, plus the dismissal rule (mirrors web alertMatch.shouldCloseActive). */
final class AlertIdentity {
    final String occurrenceKey;
    final String alertId;
    final String kind;
    final String medicationId;

    AlertIdentity(String occurrenceKey, String alertId, String kind, String medicationId) {
        this.occurrenceKey = occurrenceKey != null ? occurrenceKey : "";
        this.alertId = alertId != null ? alertId : "";
        this.kind = kind != null && !kind.isEmpty() ? kind : "general";
        this.medicationId = medicationId != null ? medicationId : "";
    }

    /** The occurrenceKey, or the alert id for alerts that have none. */
    String ref() {
        return !occurrenceKey.isEmpty() ? occurrenceKey : alertId;
    }

    /** What a dismissal sent to other devices names: water / charge by kind, everything else by ref. */
    String signalAlertId() {
        return "water".equals(kind) || "charge".equals(kind) ? kind : ref();
    }

    /**
     * A keyed signal closes only the exact key. A signal naming this alert's own key/id always closes it.
     * Any other unkeyed signal must not predate the alert, and must name its kind/medication
     * (or name nothing at all, which closes only an alert without a key).
     */
    boolean matches(String signalKey, String signalAlertId, String action, long signalTsMs, long firedAtMs) {
        if (signalKey != null && !signalKey.isEmpty()) return signalKey.equals(ref());
        String named = signalAlertId != null && !"all".equals(signalAlertId) ? signalAlertId : "";
        if (!named.isEmpty() && (named.equals(occurrenceKey) || named.equals(alertId))) return true;
        if (signalTsMs > 0L && signalTsMs < firedAtMs) return false;
        if (named.isEmpty()) {
            if ("water_confirmed".equals(action)) named = "water";
            else if ("unplugged".equals(action)) named = "charge";
            else return occurrenceKey.isEmpty();
        }
        if ("water".equals(named) || "charge".equals(named) || "medication".equals(named)) return named.equals(kind);
        return named.equals(medicationId);
    }
}
