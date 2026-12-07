package app.dayrhythm.mobile;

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
        if (state.liveTargetEpochMs <= 0L) return;

        long remainingMs = state.liveTargetEpochMs - System.currentTimeMillis();
        if (remainingMs <= 0L) {
            service.schedule.advanceToNextScheduledEvent();
            return;
        }
        if (!state.liveAlertsEnabled && !state.persistentCountdownEnabled) return;

        // Refresh displayed seconds on whole-second boundaries.
        long modMs = remainingMs % 1000L;
        long nextWake = (modMs >= 140L) ? modMs + 25L : (modMs + 1025L);
        nextWake = Math.min(nextWake, remainingMs + 40L);
        service.handler.postDelayed(this, Math.max(250L, nextWake));
    }
}
