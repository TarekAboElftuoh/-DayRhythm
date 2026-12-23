/** Turns decoded microphone audio into the 16 kHz mono samples the voiceprint reads. */
export const WAV_SAMPLE_RATE = 16000;

export function resampleLinear(input: Float32Array, fromRate: number, toRate = WAV_SAMPLE_RATE): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const output = new Float32Array(Math.round((input.length * toRate) / fromRate));
  const step = fromRate / toRate;
  for (let i = 0; i < output.length; i++) {
    const at = i * step;
    const low = Math.min(Math.floor(at), input.length - 1);
    const high = Math.min(low + 1, input.length - 1);
    output[i] = input[low] + (input[high] - input[low]) * (at - low);
  }
  return output;
}

export function mixToMono(buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData'>): Float32Array {
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

export function peakLevel(samples: Float32Array): number {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}
