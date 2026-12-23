using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace DayRhythm.Ai
{
    internal enum SpeakerDecision
    {
        SilentReject = 0,
        Reprompt = 1,
        Accept = 2,
    }

    internal readonly struct SpeakerCheckResult
    {
        internal SpeakerDecision Decision { get; init; }
        internal float Similarity { get; init; }
        internal double DurationSeconds { get; init; }
    }

    internal readonly struct SampleQualityResult
    {
        internal bool Accepted { get; init; }
        internal float QualityScore { get; init; }
        internal string ErrorCode { get; init; }
    }

    /// <summary>
    /// WeSpeaker ResNet34-LM (256-dim, global-mean CMN) speaker embedding and calibrated
    /// dual-threshold owner gate sharing the app's single Microsoft.ML.OnnxRuntime instance.
    /// </summary>
    internal sealed class SpeakerGate : IDisposable
    {
        internal const int EmbeddingDim = 256;
        internal const double ShortSpeechBoundarySec = 1.0;
        internal const float AcceptShortThreshold = 0.68f; // < 1.0s
        internal const float AcceptLongThreshold = 0.58f;  // >= 1.0s
        internal const float RepromptFloor = 0.50f;        // 0.50-0.67 re-prompt; < 0.50 silent reject
        internal const float EnrollAgreementThreshold = 0.55f;
        internal const int MaxRepromptsPerAlert = 2;

        private const double MinEnrollDurationSec = 0.45;
        private const float MinRmsEnergy = 0.008f;
        private const float MaxClipRatio = 0.05f;

        private readonly InferenceSession _session;
        private readonly string _inputName;
        private bool _disposed;

        internal SpeakerGate(string onnxPath)
        {
            using var opts = new SessionOptions
            {
                InterOpNumThreads = 1,
                IntraOpNumThreads = Math.Clamp(Environment.ProcessorCount / 2, 1, 2),
                GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
            };
            _session = new InferenceSession(onnxPath, opts);
            _inputName = _session.InputMetadata.Keys.FirstOrDefault() ?? "feats";
        }

        internal float[] ExtractEmbedding(ReadOnlySpan<float> pcm16k)
        {
            if (_disposed) throw new ObjectDisposedException(nameof(SpeakerGate));
            float[] feats = FbankExtractor.ExtractWithGlobalCmn(pcm16k, out int numFrames);
            if (numFrames <= 0) return null;

            var tensor = new DenseTensor<float>(feats, new[] { 1, numFrames, FbankExtractor.NumMelBins });
            var inputs = new List<NamedOnnxValue>(1)
            {
                NamedOnnxValue.CreateFromTensor(_inputName, tensor),
            };

            using var outputs = _session.Run(inputs);
            var outTensor = outputs.First().AsTensor<float>();
            var raw = new float[EmbeddingDim];
            int idx = 0;
            foreach (float v in outTensor)
            {
                if (idx >= EmbeddingDim) break;
                raw[idx++] = v;
            }
            if (idx != EmbeddingDim) return null;
            return L2Normalize(raw);
        }

        internal static SpeakerCheckResult Evaluate(float[] probeEmbedding, float[] ownerEmbedding, double durationSec)
        {
            if (probeEmbedding == null || ownerEmbedding == null
                || probeEmbedding.Length != EmbeddingDim || ownerEmbedding.Length != EmbeddingDim)
            {
                return new SpeakerCheckResult { Decision = SpeakerDecision.SilentReject, Similarity = 0f, DurationSeconds = durationSec };
            }

            float sim = CosineSimilarityUnit(probeEmbedding, ownerEmbedding);
            float acceptThreshold = durationSec < ShortSpeechBoundarySec ? AcceptShortThreshold : AcceptLongThreshold;

            SpeakerDecision decision;
            if (sim >= acceptThreshold)
                decision = SpeakerDecision.Accept;
            else if (sim >= RepromptFloor)
                decision = SpeakerDecision.Reprompt;
            else
                decision = SpeakerDecision.SilentReject;

            return new SpeakerCheckResult
            {
                Decision = decision,
                Similarity = sim,
                DurationSeconds = durationSec,
            };
        }

        internal static SampleQualityResult EvaluateEnrollSample(ReadOnlySpan<float> pcm16k)
        {
            double durationSec = pcm16k.Length / (double)FbankExtractor.SampleRate;
            if (durationSec < MinEnrollDurationSec)
                return new SampleQualityResult { Accepted = false, QualityScore = 0f, ErrorCode = "too_short" };

            double sumSq = 0.0;
            int clipped = 0;
            for (int i = 0; i < pcm16k.Length; i++)
            {
                float s = pcm16k[i];
                sumSq += s * s;
                if (Math.Abs(s) >= 0.98f) clipped++;
            }

            float rms = (float)Math.Sqrt(sumSq / pcm16k.Length);
            float clipRatio = (float)clipped / pcm16k.Length;
            if (rms < MinRmsEnergy)
                return new SampleQualityResult { Accepted = false, QualityScore = 0.2f, ErrorCode = "too_quiet" };
            if (clipRatio > MaxClipRatio)
                return new SampleQualityResult { Accepted = false, QualityScore = 0.3f, ErrorCode = "clipping" };

            float score = Math.Clamp(rms * 8f, 0.4f, 1.0f) * (1f - clipRatio);
            return new SampleQualityResult { Accepted = true, QualityScore = score, ErrorCode = null };
        }

        internal static bool AgreesWithPriorSamples(float[] candidate, IReadOnlyList<float[]> priorSamples)
        {
            if (candidate == null || candidate.Length != EmbeddingDim) return false;
            if (priorSamples == null || priorSamples.Count == 0) return true;
            float[] centroid = ComputeCentroid(priorSamples);
            return centroid != null && CosineSimilarityUnit(candidate, centroid) >= EnrollAgreementThreshold;
        }

        internal static float[] ComputeCentroid(IReadOnlyList<float[]> samples)
        {
            if (samples == null || samples.Count == 0) return null;
            var sum = new double[EmbeddingDim];
            int valid = 0;
            for (int s = 0; s < samples.Count; s++)
            {
                float[] v = samples[s];
                if (v == null || v.Length != EmbeddingDim) continue;
                valid++;
                for (int i = 0; i < EmbeddingDim; i++) sum[i] += v[i];
            }
            if (valid == 0) return null;
            var avg = new float[EmbeddingDim];
            for (int i = 0; i < EmbeddingDim; i++) avg[i] = (float)(sum[i] / valid);
            return L2Normalize(avg);
        }

        internal static float CosineSimilarityUnit(float[] a, float[] b)
        {
            double dot = 0.0;
            for (int i = 0; i < EmbeddingDim; i++) dot += (double)a[i] * b[i];
            return (float)Math.Clamp(dot, -1.0, 1.0);
        }

        internal static float[] L2Normalize(float[] vec)
        {
            double normSq = 0.0;
            for (int i = 0; i < vec.Length; i++) normSq += (double)vec[i] * vec[i];
            double norm = Math.Sqrt(normSq);
            if (norm <= 1e-12) return vec;
            var unit = new float[vec.Length];
            for (int i = 0; i < vec.Length; i++) unit[i] = (float)(vec[i] / norm);
            return unit;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _session.Dispose();
        }
    }
}
