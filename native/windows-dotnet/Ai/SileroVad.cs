using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace DayRhythm.Ai
{
    /// <summary>
    /// Silero VAD ONNX runner sharing the app's single Microsoft.ML.OnnxRuntime instance.
    /// Supports both Silero VAD v5 (input/state/sr) and v4 (input/h/c/sr) graph signatures.
    /// </summary>
    internal sealed class SileroVad : IDisposable
    {
        internal const int SampleRate = 16_000;
        internal const int FrameSamples = 512;
        private const float SpeechThreshold = 0.50f;
        private const int MinSpeechFrames = 8;      // ~256 ms
        private const int SilenceHangoverFrames = 14; // ~448 ms
        private const int MaxUtteranceSamples = SampleRate * 5; // 5 s cap

        private readonly InferenceSession _session;
        private readonly bool _isV5;
        private readonly float[] _stateV5;
        private readonly float[] _hV4;
        private readonly float[] _cV4;
        private readonly List<float> _utterance = new List<float>(SampleRate * 2);

        private bool _inSpeech;
        private int _speechFrames;
        private int _silenceFrames;
        private bool _disposed;

        internal SileroVad(string onnxPath)
        {
            using var opts = new SessionOptions
            {
                InterOpNumThreads = 1,
                IntraOpNumThreads = 1,
                GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
            };
            _session = new InferenceSession(onnxPath, opts);
            _isV5 = _session.InputMetadata.ContainsKey("state");
            if (_isV5)
            {
                _stateV5 = new float[2 * 1 * 128];
            }
            else
            {
                _hV4 = new float[2 * 1 * 64];
                _cV4 = new float[2 * 1 * 64];
            }
        }

        internal void Reset()
        {
            if (_stateV5 != null) Array.Clear(_stateV5, 0, _stateV5.Length);
            if (_hV4 != null) Array.Clear(_hV4, 0, _hV4.Length);
            if (_cV4 != null) Array.Clear(_cV4, 0, _cV4.Length);
            _utterance.Clear();
            _inSpeech = false;
            _speechFrames = 0;
            _silenceFrames = 0;
        }

        /// <summary>
        /// Feeds one 512-sample (32 ms) 16 kHz frame. Returns a finalized speech utterance when
        /// speech ends (or hits the 5 s cap), otherwise null.
        /// </summary>
        internal float[] AcceptFrame(float[] frame512)
        {
            if (_disposed || frame512 == null || frame512.Length != FrameSamples) return null;

            float prob = InferProbability(frame512);
            if (prob >= SpeechThreshold)
            {
                _inSpeech = true;
                _speechFrames++;
                _silenceFrames = 0;
                _utterance.AddRange(frame512);
                if (_utterance.Count >= MaxUtteranceSamples)
                {
                    return FinalizeUtterance();
                }
                return null;
            }

            if (!_inSpeech) return null;

            _utterance.AddRange(frame512);
            _silenceFrames++;
            if (_silenceFrames >= SilenceHangoverFrames)
            {
                return FinalizeUtterance();
            }
            return null;
        }

        private float[] FinalizeUtterance()
        {
            float[] result = _speechFrames >= MinSpeechFrames ? _utterance.ToArray() : null;
            _utterance.Clear();
            _inSpeech = false;
            _speechFrames = 0;
            _silenceFrames = 0;
            return result;
        }

        private float InferProbability(float[] frame512)
        {
            var inputTensor = new DenseTensor<float>(frame512, new[] { 1, FrameSamples });
            var srTensor = new DenseTensor<long>(new[] { (long)SampleRate }, _isV5 ? Array.Empty<int>() : new[] { 1 });

            var inputs = new List<NamedOnnxValue>(4)
            {
                NamedOnnxValue.CreateFromTensor("input", inputTensor),
                NamedOnnxValue.CreateFromTensor("sr", srTensor),
            };

            if (_isV5)
            {
                inputs.Add(NamedOnnxValue.CreateFromTensor("state", new DenseTensor<float>(_stateV5, new[] { 2, 1, 128 })));
            }
            else
            {
                inputs.Add(NamedOnnxValue.CreateFromTensor("h", new DenseTensor<float>(_hV4, new[] { 2, 1, 64 })));
                inputs.Add(NamedOnnxValue.CreateFromTensor("c", new DenseTensor<float>(_cV4, new[] { 2, 1, 64 })));
            }

            using var outputs = _session.Run(inputs);
            float prob = 0f;
            foreach (var item in outputs)
            {
                if (item.Name == "output")
                {
                    prob = item.AsTensor<float>().FirstOrDefault();
                }
                else if (_isV5 && item.Name == "stateN")
                {
                    CopyTensor(item.AsTensor<float>(), _stateV5);
                }
                else if (!_isV5 && item.Name == "hn")
                {
                    CopyTensor(item.AsTensor<float>(), _hV4);
                }
                else if (!_isV5 && item.Name == "cn")
                {
                    CopyTensor(item.AsTensor<float>(), _cV4);
                }
            }
            return prob;
        }

        private static void CopyTensor(Tensor<float> src, float[] dst)
        {
            int i = 0;
            foreach (float v in src)
            {
                if (i >= dst.Length) break;
                dst[i++] = v;
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _session.Dispose();
        }
    }
}
