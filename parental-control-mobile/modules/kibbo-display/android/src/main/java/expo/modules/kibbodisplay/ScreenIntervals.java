package expo.modules.kibbodisplay;

import android.app.usage.UsageEvents.Event;

/** Integrate unlocked, interactive intervals within the phone's local day. */
final class ScreenIntervals {
    private final long now;
    private long cursor, total;
    private boolean interactive, unlocked, observed;

    ScreenIntervals(long midnight, long now) {
        this.cursor = midnight;
        this.now = now;
    }

    private void advance(long timestamp) {
        long next = Math.min(now, Math.max(cursor, timestamp));
        if (interactive && unlocked) total += next - cursor;
        cursor = next;
    }

    void event(int type, long timestamp) {
        switch (type) {
            case Event.SCREEN_INTERACTIVE:
                advance(timestamp);
                interactive = true;
                break;
            case Event.SCREEN_NON_INTERACTIVE:
                advance(timestamp);
                interactive = false;
                break;
            case Event.KEYGUARD_SHOWN:
                advance(timestamp);
                unlocked = false;
                observed = true;
                break;
            case Event.KEYGUARD_HIDDEN:
                advance(timestamp);
                unlocked = interactive = observed = true;
                break;
            case Event.DEVICE_SHUTDOWN:
            case Event.DEVICE_STARTUP:
                advance(timestamp);
                unlocked = interactive = false;
                break;
            default: break;
        }
    }

    int minutes() {
        advance(now);
        return observed ? (int)(total / 60000) : -1;
    }
}
