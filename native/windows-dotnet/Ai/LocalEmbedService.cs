using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace DayRhythm.Ai
{
    internal sealed class LocalEmbedService : IDisposable
    {
        internal const string PackId = "router-e5";
        private const string ResultEvent = "dayrhythm:local-embed-result";
        private const int MaxTokens = 512;
        private const int PadTokenId = 1;
        private const int IdleUnloadMs = 600_000;

        private readonly Action<string, object> _dispatch;
        private readonly SemaphoreSlim _gate = new SemaphoreSlim(1, 1);
        private readonly Timer _idleTimer;

        private InferenceSession _session;
        private IntPtr _tokenizer = IntPtr.Zero;
        private string _loadedVersion = "";
        private bool _hasTokenTypeIds;
        private bool _disposed;

        internal LocalEmbedService(Action<string, object> dispatchEvent)
        {
            _dispatch = dispatchEvent;
            _idleTimer = new Timer(_ => Unload(), null, Timeout.Infinite, Timeout.Infinite);
        }

        internal void Embed(string reqId, string[] texts, string kind)
        {
            if (_disposed)
            {
                EmitError(reqId, 0, "engine_unavailable");
                return;
            }
            string safeReqId = reqId ?? "";
            string[] safeTexts = texts ?? Array.Empty<string>();
            string prefix = string.Equals(kind, "passage", StringComparison.OrdinalIgnoreCase) ? "passage: " : "query: ";
            _ = Task.Run(() => RunEmbedAsync(safeReqId, safeTexts, prefix));
        }

        internal void Unload()
        {
            if (!_gate.Wait(5000)) return;
            try
            {
                _idleTimer.Change(Timeout.Infinite, Timeout.Infinite);
                UnloadLocked();
            }
            finally
            {
                _gate.Release();
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _idleTimer.Dispose();
            if (_gate.Wait(3000))
            {
                try { UnloadLocked(); }
                finally { _gate.Release(); }
            }
            _gate.Dispose();
        }

        private async Task RunEmbedAsync(string reqId, string[] texts, string prefix)
        {
            var sw = Stopwatch.StartNew();
            if (texts.Length == 0)
            {
                _dispatch(ResultEvent, new { reqId, vectors = Array.Empty<float[]>(), latencyMs = 0L });
                return;
            }

            await _gate.WaitAsync().ConfigureAwait(false);
            try
            {
                if (_disposed) { EmitError(reqId, sw.ElapsedMilliseconds, "engine_unavailable"); return; }
                string loadErr = EnsureLoadedLocked();
                if (loadErr != null) { EmitError(reqId, sw.ElapsedMilliseconds, loadErr); return; }

                var vectors = new float[texts.Length][];
                for (int i = 0; i < texts.Length; i++)
                {
                    vectors[i] = EmbedOneLocked(prefix + (texts[i] ?? ""));
                }

                TouchIdleTimer();
                _dispatch(ResultEvent, new { reqId, vectors, latencyMs = sw.ElapsedMilliseconds });
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[LocalEmbedService] embed failed: " + ex.Message);
                EmitError(reqId, sw.ElapsedMilliseconds, "embed_failed");
            }
            finally
            {
                _gate.Release();
            }
        }

        private string EnsureLoadedLocked()
        {
            if (!NativeCore.IsTokenizerAvailable()) return "engine_unavailable";
            var manifest = AiPackManifest.Load();
            var pack = manifest.Find(PackId);
            if (pack == null || !AiPackStore.IsReadyWithRequired(manifest, pack)) return "pack_not_ready";
            if (_session != null && _tokenizer != IntPtr.Zero && _loadedVersion == pack.Version) return null;

            UnloadLocked();
            var onnxFile = pack.Files.FirstOrDefault(f => f.Name.EndsWith(".onnx", StringComparison.OrdinalIgnoreCase));
            var spFile = pack.Files.FirstOrDefault(f => f.Name.EndsWith(".model", StringComparison.OrdinalIgnoreCase));
            if (onnxFile == null || spFile == null) return "pack_not_ready";

            string onnxPath = AiPackStore.FinalFile(pack, onnxFile);
            string spPath = AiPackStore.FinalFile(pack, spFile);
            if (!File.Exists(onnxPath) || !File.Exists(spPath)) return "pack_not_ready";

            IntPtr tok = NativeCore.LoadTokenizer(spPath);
            if (tok == IntPtr.Zero) return "tokenizer_load_failed";

            try
            {
                using var opts = new SessionOptions
                {
                    InterOpNumThreads = 1,
                    IntraOpNumThreads = Math.Clamp(Environment.ProcessorCount / 2, 1, 4),
                    GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
                };
                _session = new InferenceSession(onnxPath, opts);
                _hasTokenTypeIds = _session.InputMetadata.ContainsKey("token_type_ids");
                _tokenizer = tok;
                _loadedVersion = pack.Version;
                return null;
            }
            catch (Exception ex)
            {
                NativeCore.FreeTokenizer(tok);
                Debug.WriteLine("[LocalEmbedService] ORT load failed: " + ex.Message);
                return "engine_unavailable";
            }
        }

        private float[] EmbedOneLocked(string text)
        {
            int[] ids = NativeCore.Tokenize(_tokenizer, text, MaxTokens);
            if (ids == null || ids.Length == 0) throw new InvalidOperationException("Tokenization failed");

            int seqLen = ids.Length;
            var inputIds = new long[seqLen];
            var attentionMask = new long[seqLen];
            for (int i = 0; i < seqLen; i++)
            {
                inputIds[i] = ids[i];
                attentionMask[i] = ids[i] == PadTokenId ? 0L : 1L;
            }

            var dims = new[] { 1, seqLen };
            var inputs = new List<NamedOnnxValue>(3)
            {
                NamedOnnxValue.CreateFromTensor("input_ids", new DenseTensor<long>(inputIds, dims)),
                NamedOnnxValue.CreateFromTensor("attention_mask", new DenseTensor<long>(attentionMask, dims)),
            };
            if (_hasTokenTypeIds)
                inputs.Add(NamedOnnxValue.CreateFromTensor("token_type_ids", new DenseTensor<long>(new long[seqLen], dims)));

            using var results = _session.Run(inputs);
            var tensor = results.First().AsTensor<float>();
            return MeanPoolAndL2Normalize(tensor, attentionMask, seqLen);
        }

        private static float[] MeanPoolAndL2Normalize(Tensor<float> output, long[] mask, int seqLen)
        {
            var dims = output.Dimensions;
            int hiddenSize = dims.Length == 3 ? dims[2] : dims[dims.Length - 1];
            var sum = new double[hiddenSize];

            if (dims.Length == 3)
            {
                int tokens = Math.Min(seqLen, dims[1]);
                double count = 0.0;
                for (int t = 0; t < tokens; t++)
                {
                    if (mask[t] == 0L) continue;
                    count += 1.0;
                    for (int h = 0; h < hiddenSize; h++) sum[h] += output[0, t, h];
                }
                if (count > 0.0)
                    for (int h = 0; h < hiddenSize; h++) sum[h] /= count;
            }
            else
            {
                for (int h = 0; h < hiddenSize; h++) sum[h] = output[0, h];
            }

            double normSq = 0.0;
            for (int h = 0; h < hiddenSize; h++) normSq += sum[h] * sum[h];
            double norm = Math.Sqrt(normSq);
            var vec = new float[hiddenSize];
            if (norm > 1e-12)
                for (int h = 0; h < hiddenSize; h++) vec[h] = (float)(sum[h] / norm);
            return vec;
        }

        private void UnloadLocked()
        {
            try { _session?.Dispose(); } catch { }
            _session = null;
            if (_tokenizer != IntPtr.Zero) { NativeCore.FreeTokenizer(_tokenizer); _tokenizer = IntPtr.Zero; }
            _loadedVersion = "";
            _hasTokenTypeIds = false;
        }

        private void TouchIdleTimer()
        {
            if (!_disposed) _idleTimer.Change(IdleUnloadMs, Timeout.Infinite);
        }

        private void EmitError(string reqId, long latencyMs, string error) =>
            _dispatch(ResultEvent, new { reqId, vectors = Array.Empty<float[]>(), latencyMs, error });
    }
}
