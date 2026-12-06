package app.dayrhythm.mobile;

import android.content.Context;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

import androidx.annotation.Keep;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

@Keep
public final class HardwareChargeLimitService extends IHardwareChargeLimit.Stub {
    static final int SHELL_UID = 2000;
    private static final String ENABLED = "regular_charge_protection_switch_state";
    private static final String LEVEL = "regular_charge_protection_open_power_level";
    private final int appUid;

    public HardwareChargeLimitService(Context context) {
        appUid = context.getApplicationInfo().uid;
    }

    @Override
    public synchronized Bundle readLimit() {
        enforceCaller();
        try {
            return readSettings();
        } catch (IOException | InterruptedException e) {
            return error(e);
        }
    }

    @Override
    public synchronized Bundle applyLimit(int percent) {
        enforceCaller();
        if (!isSupportedPercent(percent)) throw new IllegalArgumentException("Invalid charge limit: " + percent);
        try {
            Bundle before = readSettings();
            if (before.getInt("percent") != percent) settings("put", LEVEL, Integer.toString(percent));
            if (!before.getBoolean("enabled")) settings("put", ENABLED, "1");
            Bundle after = readSettings();
            if (!after.getBoolean("enabled") || after.getInt("percent") != percent) {
                throw new IOException("Read-back mismatch: enabled=" + after.getBoolean("enabled")
                        + ", percent=" + after.getInt("percent") + ", expected=" + percent);
            }
            return after;
        } catch (IOException | InterruptedException e) {
            return error(e);
        }
    }

    static boolean isSupportedPercent(int percent) {
        return percent >= 80 && percent <= 100 && percent % 5 == 0;
    }

    private void enforceCaller() {
        if (Process.myUid() != SHELL_UID || Binder.getCallingUid() != appUid) {
            throw new SecurityException("Charge limit requires the authorized app and Shizuku shell UID 2000");
        }
    }

    private static Bundle readSettings() throws IOException, InterruptedException {
        String enabled = settings("get", ENABLED);
        String level = settings("get", LEVEL);
        int percent;
        try {
            percent = Integer.parseInt(level);
        } catch (NumberFormatException e) {
            throw new IOException(LEVEL + " returned " + level, e);
        }
        if ((!enabled.equals("0") && !enabled.equals("1")) || !isSupportedPercent(percent)) {
            throw new IOException("Unexpected OxygenOS settings: " + ENABLED + "=" + enabled + ", " + LEVEL + "=" + level);
        }
        Bundle result = new Bundle();
        result.putBoolean("enabled", enabled.equals("1"));
        result.putInt("percent", percent);
        return result;
    }

    private static String settings(String operation, String key, String... value)
            throws IOException, InterruptedException {
        String[] command = {"/system/bin/settings", "--user", "current", operation, "system", key};
        if (value.length > 0) {
            command = java.util.Arrays.copyOf(command, command.length + 1);
            command[command.length - 1] = value[0];
        }
        java.lang.Process process = new ProcessBuilder(command).redirectErrorStream(true).start();
        try {
            if (!process.waitFor(4, TimeUnit.SECONDS)) throw new IOException(operation + " " + key + " timed out");
            byte[] buffer = new byte[1024];
            int size = process.getInputStream().read(buffer);
            String output = size < 0 ? "" : new String(buffer, 0, size, StandardCharsets.UTF_8).trim();
            if (process.exitValue() != 0 || (operation.equals("put") && !output.isEmpty())) {
                throw new IOException(operation + " " + key + " exited " + process.exitValue() + ": " + output);
            }
            return output;
        } finally {
            process.destroyForcibly();
        }
    }

    private static Bundle error(Exception e) {
        if (e instanceof InterruptedException) Thread.currentThread().interrupt();
        Bundle result = new Bundle();
        result.putString("reason", e.toString());
        return result;
    }

    @Override
    public void destroy() {
        if (Binder.getCallingUid() != appUid && Binder.getCallingUid() != SHELL_UID) {
            throw new SecurityException("Unauthorized service shutdown");
        }
        System.exit(0);
    }
}
