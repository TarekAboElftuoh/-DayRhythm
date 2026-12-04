package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.LiveStatusText.parseLeadTagSeconds;

/** Self-rescheduling tick that redraws the countdown notification and the live capsule. */
final class LiveCountdownTicker implements Runnable {
    private final DayRhythmSyncService service;

    LiveCountdownTicker(DayRhythmSyncService service) {
        this.service = service;
    }

    void stop() {
        service.handler.removeCallbacks(this);
    }

    void restart() {
        service.handler.removeCallbacks(this);
        service.handler.post(this);
    }

    @Override
    public void run() {
        if (service.isDestroyed) return;
        service.notifications.refresh();
        service.capsule.refresh();

        LiveState state = service.state;
        if (state.liveTargetEpochMs > 0L) {
            long now = System.currentTimeMillis();
            long remainingMs = state.liveTargetEpochMs - now;
            Long explicitTagSec = parseLeadTagSeconds(state.liveTitle);
            if (explicitTagSec == null) {
                explicitTagSec = parseLeadTagSeconds(state.liveStatusLabel);
            }

            if (explicitTagSec != null && remainingMs > explicitTagSec * 1000L) {
                // Tagged event: sleep until entering tag window (max 10 min checks)
                long waitMs = (remainingMs - explicitTagSec * 1000L) + 50L;
                service.handler.postDelayed(this, Math.max(1000L, Math.min(waitMs, 600_000L)));
            } else if (remainingMs > 60_000L && (state.liveAlertsEnabled || state.persistentCountdownEnabled)) {
                // SystemUI Chronometer draws live seconds at 0% CPU.
                // Wake strictly on minute boundary OR exact entry into the Live Alert lead window.
                long timeToNextMin = (remainingMs % 60_000L);
                if (timeToNextMin <= 250L) timeToNextMin = 60_000L;
                long timeToSixtySec = remainingMs - 60_000L + 50L;
                long leadWindowMs = state.getEffectiveLeadWindowMs();
                long timeToLeadEdge = (!state.liveAlertsAlwaysOn && state.liveAlertsEnabled && remainingMs > leadWindowMs)
                        ? (remainingMs - leadWindowMs + 80L)
                        : Long.MAX_VALUE;
                long nextWake = Math.min(Math.min(timeToNextMin, timeToSixtySec), timeToLeadEdge);
                service.handler.postDelayed(this, Math.max(1000L, nextWake));
            } else if (remainingMs > 0L && remainingMs <= 60_000L && (state.liveAlertsEnabled || state.persistentCountdownEnabled)) {
                // Final 60s: update every 1s smoothly (60 -> 59 -> ... -> 1 -> 0) aligned to whole-second boundaries.
                long modMs = remainingMs % 1000L;
                long nextWake = (modMs >= 140L) ? modMs + 25L : (modMs + 1025L);
                nextWake = Math.min(nextWake, remainingMs + 40L);
                service.handler.postDelayed(this, Math.max(250L, nextWake));
            } else if (remainingMs <= 0L) {
                // Just reached 0: advance to next scheduled event
                boolean advanced = service.schedule.advanceToNextScheduledEvent();
                if (!advanced) {
                    service.handler.postDelayed(this, 60_000L);
                }
            }
        }
    }
}
