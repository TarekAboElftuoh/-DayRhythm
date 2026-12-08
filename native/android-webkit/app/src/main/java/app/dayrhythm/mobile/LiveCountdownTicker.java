package app.dayrhythm.mobile;

/** Refreshes countdown notifications on minute (1s during Live Alert countdown) boundaries and state transitions. */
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
        LiveState state = service.state;
        long nowMs = System.currentTimeMillis();
        if ((state.liveTargetEpochMs > 0L && state.liveTargetEpochMs <= nowMs)
                || (state.schedTargetEpochMs > 0L && state.schedTargetEpochMs <= nowMs)) {
            service.schedule.advanceToNextScheduledEvent();
            // Schedule advancement may have queued an immediate restart.
            stop();
            nowMs = System.currentTimeMillis();
        }

        service.notifications.refresh();
        service.capsule.refresh();
        if (!state.liveAlertsEnabled && !state.persistentCountdownEnabled) return;

        long liveRemainingMs = state.liveTargetEpochMs - nowMs;
        long schedRemainingMs = state.schedTargetEpochMs - nowMs;
        long nextWake = Math.min(nextMinuteOrTarget(liveRemainingMs), nextMinuteOrTarget(schedRemainingMs));
        boolean inLead = state.liveAlertsEnabled && liveRemainingMs > 0L
                && (state.liveAlertsAlwaysOn || liveRemainingMs <= state.getEffectiveLeadWindowMs());
        if (inLead) nextWake = Math.min(nextWake, 1L + (liveRemainingMs - 1L) % 1000L);
        if (state.liveAlertsEnabled && !state.liveAlertsAlwaysOn) {
            long untilLeadWindow = liveRemainingMs - state.getEffectiveLeadWindowMs();
            if (untilLeadWindow > 0L) nextWake = Math.min(nextWake, untilLeadWindow);
        }
        if (nextWake != Long.MAX_VALUE) {
            service.handler.postDelayed(this, Math.max(250L, nowMs + nextWake - System.currentTimeMillis()));
        }
    }

    private static long nextMinuteOrTarget(long remainingMs) {
        if (remainingMs <= 0L) return Long.MAX_VALUE;
        return 1L + (remainingMs - 1L) % 60_000L;
    }
}
