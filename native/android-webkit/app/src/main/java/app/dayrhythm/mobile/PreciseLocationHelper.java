package app.dayrhythm.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

final class PreciseLocationHelper {
    private static final float PRECISE_METERS = 25f;
    private static final float MAX_METERS = 150f;
    private static final long FIX_TIMEOUT_MS = 10_000;
    private static final long REFINE_TIMEOUT_MS = 12_000;
    private static final long REFINE_INTERVAL_MS = 2_000;
    private static final int MAX_UPDATES = 5;

    private final Context context;
    private final Executor worker;
    private final Handler main = new Handler(Looper.getMainLooper());
    private FixRequest active;

    PreciseLocationHelper(Context context, Executor worker) {
        this.context = context;
        this.worker = worker;
    }

    void requestPreciseLocation(Consumer<String> result) {
        main.post(() -> {
            if (active != null) return; // The bridge has one shared location callback.
            String error = permissionError();
            LocationManager manager = context.getSystemService(LocationManager.class);
            if (error == null && Build.VERSION.SDK_INT < 31) error = "UNSUPPORTED";
            if (error == null && manager == null) error = "LOCATION_UNAVAILABLE";
            if (error != null) {
                result.accept(locationJson(null, error));
                return;
            }
            active = new FixRequest(manager, result);
            active.start();
        });
    }

    private String permissionError() {
        if (context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED) return null;
        return context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED ? "APPROXIMATE_ONLY" : "PERMISSION_DENIED";
    }

    private final class FixRequest {
        private final LocationManager manager;
        private final Consumer<String> result;
        private final CancellationSignal oneShot = new CancellationSignal();
        private final LocationListener listener = this::onUpdate;
        private final Runnable fixTimeout = this::refine;
        private final Runnable refineTimeout = () -> finish(null);
        private long freshSinceNanos;
        private Location best;
        private int updates;
        private boolean refining;

        FixRequest(LocationManager manager, Consumer<String> result) {
            this.manager = manager;
            this.result = result;
        }

        @SuppressLint("MissingPermission") // Checked before starting and again before delivery.
        void start() {
            try {
                String provider = enabledProvider(LocationManager.FUSED_PROVIDER, LocationManager.GPS_PROVIDER);
                if (provider == null) {
                    finish("LOCATION_UNAVAILABLE");
                    return;
                }
                LocationRequest request = new LocationRequest.Builder(0)
                        .setQuality(LocationRequest.QUALITY_HIGH_ACCURACY)
                        .setDurationMillis(FIX_TIMEOUT_MS).build();
                // The framework can return a recent cached fix. Accept only fixes made during this request.
                freshSinceNanos = SystemClock.elapsedRealtimeNanos();
                main.postDelayed(fixTimeout, FIX_TIMEOUT_MS);
                manager.getCurrentLocation(provider, request, oneShot, main::post, fix -> {
                    if (active != this || refining) return;
                    if (remember(fix)) finish(null);
                    else refine();
                });
            } catch (SecurityException e) {
                finish("PERMISSION_DENIED");
            } catch (IllegalArgumentException e) {
                refine();
            }
        }

        @SuppressLint("MissingPermission")
        private void refine() {
            if (active != this || refining) return;
            refining = true;
            main.removeCallbacks(fixTimeout);
            oneShot.cancel();
            try {
                String provider = enabledProvider(LocationManager.GPS_PROVIDER, LocationManager.FUSED_PROVIDER);
                if (provider == null) {
                    finish(null);
                    return;
                }
                LocationRequest request = new LocationRequest.Builder(REFINE_INTERVAL_MS)
                        .setQuality(LocationRequest.QUALITY_HIGH_ACCURACY)
                        .setMinUpdateIntervalMillis(REFINE_INTERVAL_MS)
                        .setDurationMillis(REFINE_TIMEOUT_MS).setMaxUpdates(MAX_UPDATES).build();
                freshSinceNanos = SystemClock.elapsedRealtimeNanos();
                main.postDelayed(refineTimeout, REFINE_TIMEOUT_MS);
                manager.requestLocationUpdates(provider, request, main::post, listener);
            } catch (SecurityException e) {
                finish("PERMISSION_DENIED");
            } catch (IllegalArgumentException e) {
                finish(null);
            }
        }

        private String enabledProvider(String preferred, String alternate) {
            if (manager.isProviderEnabled(preferred)) return preferred;
            return manager.isProviderEnabled(alternate) ? alternate : null;
        }

        private void onUpdate(Location fix) {
            if (active != this) return;
            updates++;
            if (remember(fix) || updates >= MAX_UPDATES) finish(null);
        }

        private boolean remember(Location fix) {
            if (fix == null || fix.getElapsedRealtimeNanos() < freshSinceNanos || !fix.hasAccuracy()
                    || !(fix.getAccuracy() > 0 && fix.getAccuracy() <= MAX_METERS)
                    || !validCoordinates(fix.getLatitude(), fix.getLongitude())) return false;
            if (best == null || fix.getAccuracy() < best.getAccuracy()) best = fix;
            return fix.getAccuracy() <= PRECISE_METERS;
        }

        private void finish(String error) {
            active = null;
            main.removeCallbacks(fixTimeout);
            main.removeCallbacks(refineTimeout);
            oneShot.cancel();
            if (refining) manager.removeUpdates(listener);
            String denied = permissionError();
            if (denied != null) error = denied;
            if (error == null && best == null) error = "NO_FRESH_FIX";
            result.accept(locationJson(error == null ? best : null, error));
        }
    }

    void reverseGeocode(double lat, double lng, Consumer<String> result) {
        if (!validCoordinates(lat, lng) || !Geocoder.isPresent()) {
            result.accept(geocodeJson(null));
            return;
        }
        Geocoder geocoder = new Geocoder(context, new Locale("ar", "EG"));
        if (Build.VERSION.SDK_INT >= 33) {
            geocoder.getFromLocation(lat, lng, 1, new Geocoder.GeocodeListener() {
                @Override public void onGeocode(List<Address> addresses) {
                    result.accept(geocodeJson(labelFor(addresses)));
                }

                @Override public void onError(String message) {
                    result.accept(geocodeJson(null));
                }
            });
        } else {
            worker.execute(() -> {
                String label = null;
                try {
                    label = labelFor(geocoder.getFromLocation(lat, lng, 1));
                } catch (IOException ignored) {
                }
                result.accept(geocodeJson(label));
            });
        }
    }

    private static String labelFor(List<Address> addresses) {
        if (addresses == null || addresses.isEmpty()) return null;
        Address address = addresses.get(0);
        for (String label : new String[]{address.getSubLocality(), address.getLocality(),
                address.getSubAdminArea(), address.getAdminArea()}) {
            if (label != null && !label.trim().isEmpty()) return label.trim();
        }
        return null;
    }

    private static boolean validCoordinates(double lat, double lng) {
        return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }

    private static String locationJson(Location fix, String error) {
        try {
            return new JSONObject().put("ok", fix != null)
                    .put("lat", fix == null ? JSONObject.NULL : fix.getLatitude())
                    .put("lng", fix == null ? JSONObject.NULL : fix.getLongitude())
                    .put("accuracy", fix == null ? JSONObject.NULL : fix.getAccuracy())
                    .put("timestamp", fix == null ? JSONObject.NULL : fix.getTime())
                    .put("isPrecise", fix != null && fix.getAccuracy() <= PRECISE_METERS)
                    .put("error", error == null ? JSONObject.NULL : error).toString();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String geocodeJson(String label) {
        return label == null ? "{\"ok\":false,\"label\":null}"
                : "{\"ok\":true,\"label\":" + JSONObject.quote(label) + "}";
    }
}
