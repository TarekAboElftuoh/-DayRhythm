using System;

namespace DayRhythm.Ai
{
    /// <summary>
    /// 80-bin log Mel-filterbank feature extractor with global-mean CMN for WeSpeaker ResNet34-LM.
    /// Matches Kaldi/WeSpeaker defaults: 16 kHz, 25 ms frame (400), 10 ms hop (160), 512-pt FFT,
    /// Povey window, 0.97 pre-emphasis, 20-7600 Hz mel filterbank, per-bin global-mean subtraction.
    /// </summary>
    internal static class FbankExtractor
    {
        internal const int SampleRate = 16_000;
        internal const int NumMelBins = 80;
        private const int FrameLength = 400;
        private const int FrameShift = 160;
        private const int FftSize = 512;
        private const int HalfFft = FftSize / 2 + 1;
        private const float PreEmphasis = 0.97f;
        private const float LowFreqHz = 20f;
        private const float HighFreqHz = 7600f;
        private const float FloorEnergy = 1e-10f;

        private static readonly float[] Window = BuildPoveyWindow(FrameLength);
        private static readonly float[][] MelFilters = BuildMelFilterbank(NumMelBins, FftSize, SampleRate, LowFreqHz, HighFreqHz);

        internal static float[] ExtractWithGlobalCmn(ReadOnlySpan<float> pcm16k, out int numFrames)
        {
            if (pcm16k.Length < FrameLength)
            {
                numFrames = 0;
                return Array.Empty<float>();
            }

            numFrames = 1 + (pcm16k.Length - FrameLength) / FrameShift;
            var features = new float[numFrames * NumMelBins];
            var re = new double[FftSize];
            var im = new double[FftSize];
            var power = new float[HalfFft];
            var mean = new double[NumMelBins];

            for (int f = 0; f < numFrames; f++)
            {
                int offset = f * FrameShift;
                double frameMean = 0.0;
                for (int i = 0; i < FrameLength; i++) frameMean += pcm16k[offset + i];
                frameMean /= FrameLength;

                Array.Clear(re, 0, FftSize);
                Array.Clear(im, 0, FftSize);

                double prev = pcm16k[offset] - frameMean;
                re[0] = (prev - PreEmphasis * prev) * Window[0];
                for (int i = 1; i < FrameLength; i++)
                {
                    double cur = pcm16k[offset + i] - frameMean;
                    re[i] = (cur - PreEmphasis * prev) * Window[i];
                    prev = cur;
                }

                FftRadix2(re, im);

                for (int k = 0; k < HalfFft; k++)
                {
                    power[k] = (float)(re[k] * re[k] + im[k] * im[k]);
                }

                int row = f * NumMelBins;
                for (int m = 0; m < NumMelBins; m++)
                {
                    float[] weights = MelFilters[m];
                    double energy = 0.0;
                    for (int k = 0; k < HalfFft; k++)
                    {
                        float w = weights[k];
                        if (w > 0f) energy += w * power[k];
                    }
                    float logVal = (float)Math.Log(Math.Max(energy, FloorEnergy));
                    features[row + m] = logVal;
                    mean[m] += logVal;
                }
            }

            // Global-mean CMN: subtract per-bin mean across the entire utterance.
            for (int m = 0; m < NumMelBins; m++) mean[m] /= numFrames;
            for (int f = 0; f < numFrames; f++)
            {
                int row = f * NumMelBins;
                for (int m = 0; m < NumMelBins; m++)
                {
                    features[row + m] -= (float)mean[m];
                }
            }

            return features;
        }

        private static float[] BuildPoveyWindow(int length)
        {
            var win = new float[length];
            double denom = length - 1;
            for (int i = 0; i < length; i++)
            {
                double hann = 0.5 - 0.5 * Math.Cos(2.0 * Math.PI * i / denom);
                win[i] = (float)Math.Pow(Math.Max(0.0, hann), 0.85);
            }
            return win;
        }

        private static double HzToMel(double hz) => 1127.0 * Math.Log(1.0 + hz / 700.0);

        private static float[][] BuildMelFilterbank(int numBins, int fftSize, int sampleRate, float lowHz, float highHz)
        {
            double lowMel = HzToMel(lowHz);
            double highMel = HzToMel(highHz);
            double melStep = (highMel - lowMel) / (numBins + 1);
            double binHz = (double)sampleRate / fftSize;

            var bank = new float[numBins][];
            for (int m = 0; m < numBins; m++)
            {
                double left = lowMel + m * melStep;
                double center = lowMel + (m + 1) * melStep;
                double right = lowMel + (m + 2) * melStep;
                var weights = new float[HalfFft];

                for (int k = 0; k < HalfFft; k++)
                {
                    double mel = HzToMel(k * binHz);
                    if (mel > left && mel < center)
                        weights[k] = (float)((mel - left) / (center - left));
                    else if (mel >= center && mel < right)
                        weights[k] = (float)((right - mel) / (right - center));
                }
                bank[m] = weights;
            }
            return bank;
        }

        private static void FftRadix2(double[] re, double[] im)
        {
            int n = re.Length;
            int j = 0;
            for (int i = 1; i < n; i++)
            {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j)
                {
                    (re[i], re[j]) = (re[j], re[i]);
                    (im[i], im[j]) = (im[j], im[i]);
                }
            }

            for (int len = 2; len <= n; len <<= 1)
            {
                double ang = -2.0 * Math.PI / len;
                double wLenRe = Math.Cos(ang);
                double wLenIm = Math.Sin(ang);
                int half = len >> 1;
                for (int i = 0; i < n; i += len)
                {
                    double wRe = 1.0;
                    double wIm = 0.0;
                    for (int k = 0; k < half; k++)
                    {
                        int u = i + k;
                        int v = u + half;
                        double tRe = re[v] * wRe - im[v] * wIm;
                        double tIm = re[v] * wIm + im[v] * wRe;
                        re[v] = re[u] - tRe;
                        im[v] = im[u] - tIm;
                        re[u] += tRe;
                        im[u] += tIm;
                        double nextRe = wRe * wLenRe - wIm * wLenIm;
                        wIm = wRe * wLenIm + wIm * wLenRe;
                        wRe = nextRe;
                    }
                }
            }
        }
    }
}
