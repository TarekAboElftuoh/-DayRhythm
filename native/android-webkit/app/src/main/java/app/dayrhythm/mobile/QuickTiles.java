package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import org.json.JSONObject;

/** Quick Settings tiles. A locked phone asks to be unlocked first; no private text is ever shown. */
public abstract class QuickTiles extends TileService {
    /** Queues this tile's action and returns false when nothing could be stored. */
    abstract boolean act();

    CharSequence hint() {
        return "";
    }

    @Override
    public void onStartListening() {
        show(hint());
    }

    @Override
    public void onClick() {
        Runnable run = () -> show(act() ? "تم" : "تعذّر");
        if (isLocked()) unlockAndRun(run);
        else run.run();
    }

    private void show(CharSequence subtitle) {
        Tile tile = getQsTile();
        if (tile == null) return;
        tile.setState(Tile.STATE_INACTIVE);
        if (Build.VERSION.SDK_INT >= 29) tile.setSubtitle(subtitle);
        tile.updateTile();
    }

    /** Focus and quiet take effect in the app, so a closed app is opened to apply them now. */
    @SuppressLint("StartActivityAndCollapseDeprecated")
    @SuppressWarnings("deprecation")
    boolean toggle(String kind) {
        if (!QuickActions.toggle(this, kind, "qs_tile")) return false;
        if (MainActivity.activeInstance != null) return true;
        Intent app = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 7201, app, PendingIntent.FLAG_IMMUTABLE));
        } else {
            startActivityAndCollapse(app);
        }
        return true;
    }

    public static final class Focus extends QuickTiles {
        @Override boolean act() {
            return toggle("focus_toggle");
        }
    }

    public static final class Quiet extends QuickTiles {
        @Override boolean act() {
            return toggle("quiet_toggle");
        }
    }

    public static final class Water extends QuickTiles {
        @Override boolean act() {
            return QuickActions.water(this, "qs_tile", null, 1) != null;
        }

        @Override CharSequence hint() {
            JSONObject snap = WidgetStore.snapshot(this);
            JSONObject h = snap == null || WidgetStore.isStaleDay(snap) ? null : snap.optJSONObject("hydration");
            if (h == null) return "";
            return "⁦" + (h.optInt("count") + HealthActions.pendingCups(this)) + "/" + h.optInt("goal") + "⁩";
        }
    }
}
