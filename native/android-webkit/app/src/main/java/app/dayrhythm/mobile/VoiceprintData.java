package app.dayrhythm.mobile;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/** What one enrollment keeps: per command, the owner's average voice and the templates of the word. */
final class VoiceprintData {
    static final int CLIPS = 5;
    private static final int MAGIC = 0x44525632; // "DRV2": normalized features with deltas
    private static final int MAX_FRAMES = 1000;

    final Map<Command, float[]> speaker = new EnumMap<>(Command.class);
    final Map<Command, List<float[][]>> templates = new EnumMap<>(Command.class);

    byte[] encode() {
        int size = 2 * Integer.BYTES;
        for (Command command : Command.values()) {
            size += speaker.get(command).length * Float.BYTES;
            for (float[][] word : templates.get(command)) {
                size += Integer.BYTES + word.length * VoiceFeatures.COEFFICIENTS * Float.BYTES;
            }
        }
        ByteBuffer out = ByteBuffer.allocate(size);
        out.putInt(MAGIC).putInt(speaker.get(Command.DONE).length);
        for (Command command : Command.values()) {
            for (float value : speaker.get(command)) out.putFloat(value);
            for (float[][] word : templates.get(command)) {
                out.putInt(word.length);
                for (float[] frame : word) for (float value : frame) out.putFloat(value);
            }
        }
        return out.array();
    }

    /** Null unless every byte is accounted for and every number is finite. */
    static VoiceprintData decode(byte[] bytes, int dimensions) {
        if (bytes == null || bytes.length < 2 * Integer.BYTES || dimensions <= 0) return null;
        ByteBuffer in = ByteBuffer.wrap(bytes);
        if (in.getInt() != MAGIC || in.getInt() != dimensions) return null;
        VoiceprintData out = new VoiceprintData();
        for (Command command : Command.values()) {
            float[] voice = floats(in, dimensions);
            if (voice == null) return out.discard();
            out.speaker.put(command, voice);
            List<float[][]> words = new ArrayList<>();
            out.templates.put(command, words);
            for (int clip = 0; clip < CLIPS; clip++) {
                int frames = in.remaining() < Integer.BYTES ? 0 : in.getInt();
                if (frames < 1 || frames > MAX_FRAMES) return out.discard();
                float[][] word = new float[frames][];
                for (int t = 0; t < frames; t++) {
                    word[t] = floats(in, VoiceFeatures.COEFFICIENTS);
                    if (word[t] == null) return out.discard();
                }
                words.add(word);
            }
        }
        return in.hasRemaining() ? out.discard() : out;
    }

    private static float[] floats(ByteBuffer in, int count) {
        if (in.remaining() < (long) count * Float.BYTES) return null;
        float[] out = new float[count];
        for (int i = 0; i < count; i++) {
            out[i] = in.getFloat();
            if (!Float.isFinite(out[i])) return null;
        }
        return out;
    }

    private VoiceprintData discard() {
        wipe();
        return null;
    }

    void wipe() {
        for (float[] voice : speaker.values()) Arrays.fill(voice, 0);
        for (List<float[][]> words : templates.values()) words.forEach(VoiceprintData::wipe);
    }

    static void wipe(float[][] word) {
        if (word != null) for (float[] frame : word) if (frame != null) Arrays.fill(frame, 0);
    }
}
