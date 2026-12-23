package app.dayrhythm.mobile;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

import app.dayrhythm.mobile.AlarmVoiceEngines.ModelState;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/** The speaker model on disk: downloaded once, checked against its pinned hash, then used offline. */
final class VoiceModelStore {
    /** 3D-Speaker CAM++ zh/en, Apache-2.0, full precision. */
    static final String SHA256 = "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b";
    private static final long BYTES = 28_281_165L;
    private static final String URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
            + "speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx";
    private static final long SPARE_BYTES = 20L * 1024 * 1024;

    interface Source {
        InputStream open() throws IOException;
    }

    private final File file, part;
    private final long bytes;
    private final String sha256;
    private final Source source;
    private final List<IntConsumer> progress = new ArrayList<>();
    private final List<Consumer<ModelState>> done = new ArrayList<>();
    private boolean downloading, failed;

    VoiceModelStore(File directory) {
        this(directory, BYTES, SHA256, Web::open);
    }

    VoiceModelStore(File directory, long bytes, String sha256, Source source) {
        file = new File(directory, "voice-speaker-" + sha256.substring(0, 12) + ".onnx");
        part = new File(directory, file.getName() + ".part");
        this.bytes = bytes;
        this.sha256 = sha256;
        this.source = source;
    }

    /** Cheap enough for the UI thread: it checks the size, and verifiedFile() checks the content. */
    synchronized ModelState state() {
        if (downloading) return ModelState.DOWNLOADING;
        if (file.length() == bytes) return ModelState.READY;
        return failed ? ModelState.ERROR : ModelState.MISSING;
    }

    /**
     * The model after a full hash check, or null. Always call this before a native open: a crash while
     * native code reads a damaged model would take the ringing alarm down with it.
     */
    File verifiedFile() {
        if (state() != ModelState.READY) return null;
        if (intact()) return file;
        synchronized (this) {
            if (downloading) return null;
            file.delete();
            failed = true;
        }
        return null;
    }

    /** Joins a running download instead of starting another. Callbacks run on the worker. */
    void download(Executor worker, IntConsumer onProgress, Consumer<ModelState> onDone) {
        synchronized (this) {
            progress.add(onProgress);
            done.add(onDone);
            if (downloading) return;
            downloading = true;
        }
        try {
            worker.execute(this::run);
        } catch (RuntimeException rejected) {
            settle(false);
        }
    }

    private void run() {
        boolean ready = false;
        try {
            ready = file.length() == bytes && intact();
            if (!ready) {
                fetch();
                ready = true;
            }
        } catch (IOException | NoSuchAlgorithmException | RuntimeException offlineOrDamaged) {
            // Reported as ERROR. The user can tap again.
        } finally {
            part.delete();
            settle(ready);
        }
    }

    private void settle(boolean ready) {
        List<Consumer<ModelState>> waiting;
        synchronized (this) {
            downloading = false;
            failed = !ready;
            waiting = new ArrayList<>(done);
            done.clear();
            progress.clear();
        }
        for (Consumer<ModelState> callback : waiting) callback.accept(ready ? ModelState.READY : ModelState.ERROR);
    }

    private void fetch() throws IOException, NoSuchAlgorithmException {
        File directory = file.getParentFile();
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("no folder");
        if (directory.getUsableSpace() < bytes + SPARE_BYTES) throw new IOException("no space");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long total = 0;
        int shown = -1;
        try (InputStream in = source.open(); FileOutputStream out = new FileOutputStream(part)) {
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) != -1; ) {
                total += n;
                if (total > bytes) throw new IOException("too long");
                digest.update(buffer, 0, n);
                out.write(buffer, 0, n);
                int percent = (int) (total * 100 / bytes);
                if (percent != shown) report(shown = percent);
            }
            out.getFD().sync();
        }
        if (total != bytes || !hex(digest).equals(sha256)) throw new IOException("damaged");
        Files.move(part.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    private void report(int percent) {
        List<IntConsumer> listeners;
        synchronized (this) {
            listeners = new ArrayList<>(progress);
        }
        for (IntConsumer listener : listeners) listener.accept(percent);
    }

    private boolean intact() {
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) != -1; ) digest.update(buffer, 0, n);
            return hex(digest).equals(sha256);
        } catch (IOException | NoSuchAlgorithmException unreadable) {
            return false;
        }
    }

    private static String hex(MessageDigest digest) {
        StringBuilder out = new StringBuilder();
        for (byte b : digest.digest()) out.append(String.format(Locale.ROOT, "%02x", b));
        return out.toString();
    }

    /** HTTPS on every hop, including the redirect to the release storage. */
    private static final class Web {
        private static final OkHttpClient HTTP = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(45, TimeUnit.SECONDS)
                .followSslRedirects(false)
                .build();

        static InputStream open() throws IOException {
            Response response = HTTP.newCall(new Request.Builder().url(URL).build()).execute();
            if (response.code() == 200 && response.body() != null) return response.body().byteStream();
            response.close();
            throw new IOException("http " + response.code());
        }
    }
}
