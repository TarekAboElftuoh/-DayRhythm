package app.dayrhythm.mobile;

import android.annotation.TargetApi;
import android.os.ParcelFileDescriptor;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;

import java.io.FileInputStream;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.function.Predicate;

/**
 * Feeds microphone frames to the recognizer, one pipe per utterance. Frames that arrive between two utterances
 * wait here, so a word said during a restart is not lost. Writing never blocks. Thread safe.
 */
@TargetApi(33)
final class SpeechPipe {
    /** Frames waiting for a reader. Pure Java. */
    static final class Backlog {
        /** 2 s of PCM16, on top of the 2 s that the system's own pipe holds. */
        static final int MAX_BYTES = 2 * VoiceFeatures.SAMPLE_RATE * Short.BYTES;
        private final ArrayDeque<byte[]> waiting = new ArrayDeque<>();
        private int bytes;

        void add(short[] pcm, int n) {
            byte[] frame = new byte[n * Short.BYTES];
            for (int i = 0; i < n; i++) {
                frame[2 * i] = (byte) pcm[i];
                frame[2 * i + 1] = (byte) (pcm[i] >> 8);
            }
            waiting.add(frame);
            bytes += frame.length;
        }

        /** Hands frames over in order until one is refused. */
        void drain(Predicate<byte[]> taken) {
            while (!waiting.isEmpty() && taken.test(waiting.peek())) drop();
        }

        boolean full() {
            return bytes > MAX_BYTES;
        }

        /** Forgets the oldest frames beyond the limit. */
        void trim() {
            while (full()) drop();
        }

        void clear() {
            while (!waiting.isEmpty()) drop();
        }

        private void drop() {
            byte[] frame = waiting.remove();
            bytes -= frame.length;
            Arrays.fill(frame, (byte) 0);
        }
    }

    private final Backlog backlog = new Backlog();
    /** Our copy of the read end stays open until end(): startListening passes it on later, from another call. */
    private ParcelFileDescriptor read, write;
    private boolean closed;
    private int accepted;

    /** A fresh pipe, already holding the frames that waited. The caller must not close it. */
    synchronized ParcelFileDescriptor open() throws IOException, ErrnoException {
        end();
        if (closed) throw new IOException("closed");
        ParcelFileDescriptor[] ends = ParcelFileDescriptor.createPipe();
        read = ends[0];
        write = ends[1];
        accepted = 0;
        Os.fcntlInt(write.getFileDescriptor(), OsConstants.F_SETFL, OsConstants.O_NONBLOCK);
        backlog.drain(this::offer);
        return read;
    }

    /** False when the recognizer has stopped taking audio. The waiting frames are then dropped. */
    synchronized boolean feed(short[] pcm, int n) {
        if (closed) return true;
        backlog.add(pcm, n);
        if (read == null) { // between two utterances
            backlog.trim();
            return true;
        }
        if (write != null) backlog.drain(this::offer);
        if (!backlog.full()) return true;
        backlog.clear();
        return false;
    }

    /** One 20 ms frame is far below PIPE_BUF, so it goes in whole or not at all. */
    private boolean offer(byte[] frame) {
        try {
            accepted += Os.write(write.getFileDescriptor(), frame, 0, frame.length);
            return true;
        } catch (ErrnoException | IOException full) {
            return false; // EAGAIN. Any other failure looks the same and ends as a stall.
        }
    }

    /** True when at least half a second went in and every byte still lies there: nobody reads this pipe. */
    synchronized boolean untouched() {
        if (read == null || accepted < VoiceFeatures.SAMPLE_RATE) return false;
        try {
            // Only asks how much is waiting. The stream does not own the descriptor, so it is not closed.
            return new FileInputStream(read.getFileDescriptor()).available() >= accepted;
        } catch (IOException unknown) {
            return false;
        }
    }

    /** End of audio: some recognizers give their final text only then. New frames wait for the next pipe. */
    synchronized void finish() {
        close(write);
        write = null;
    }

    synchronized void end() {
        finish();
        close(read);
        read = null;
    }

    synchronized void close() {
        closed = true;
        end();
        backlog.clear();
    }

    private static void close(ParcelFileDescriptor end) {
        try {
            if (end != null) end.close();
        } catch (IOException ignored) {
            // Nothing left to free.
        }
    }
}
