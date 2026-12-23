using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace DayRhythm.Ai
{
    internal sealed partial class AlarmVoiceGuard
    {
        internal void RequestStatus(string uid)
        {
            string activeUid = ResolveEffectiveUid(uid);
            if (string.IsNullOrEmpty(activeUid))
            {
                EmitStatus("", 0, false, null, "signed_out");
                return;
            }
            _store.SetActiveUid(activeUid);
            bool ready = _store.HasReadyVoiceprint(activeUid);
            int count = ready ? _store.GetEnrolledCount(activeUid) : GetPendingEnrollCount();
            EmitStatus(activeUid, count, ready, null, null);
        }

        internal void CancelEnrollment(string uid)
        {
            string activeUid = ResolveEffectiveUid(uid);
            lock (_sync)
            {
                if (_isEnrolling) TeardownMicAndEnginesLocked();
                _pendingEnrollSamples.Clear();
            }
            bool ready = !string.IsNullOrEmpty(activeUid) && _store.HasReadyVoiceprint(activeUid);
            EmitStatus(activeUid, ready ? _store.GetEnrolledCount(activeUid) : 0, ready, null, null);
        }

        internal void ClearVoiceprint(string uid)
        {
            string activeUid = ResolveEffectiveUid(uid);
            lock (_sync)
            {
                TeardownMicAndEnginesLocked();
                _pendingEnrollSamples.Clear();
                if (!string.IsNullOrEmpty(activeUid)) _store.Delete(activeUid);
            }
            EmitStatus(activeUid, 0, false, null, null);
        }

        internal void StartEnrollSample(string uid, int sampleIdx)
        {
            string activeUid = ResolveEffectiveUid(uid);
            if (string.IsNullOrEmpty(activeUid))
            {
                EmitStatus("", 0, false, null, "signed_out");
                return;
            }
            if (!TryResolveModelPaths(out string vadPath, out string spkPath))
            {
                EmitStatus(activeUid, GetPendingEnrollCount(), _store.HasReadyVoiceprint(activeUid), null, "pack_not_ready");
                return;
            }
            _ = Task.Run(() => CaptureAndEnrollAsync(activeUid, sampleIdx, vadPath, spkPath));
        }

        private async Task CaptureAndEnrollAsync(string uid, int sampleIdx, string vadPath, string spkPath)
        {
            Channel<float[]> channel;
            SileroVad vad;
            SpeakerGate speaker;
            CancellationToken ct;

            lock (_sync)
            {
                if (_disposed) return;
                TeardownMicAndEnginesLocked();
                if (sampleIdx <= 0) _pendingEnrollSamples.Clear();
                _store.SetActiveUid(uid);

                vad = null;
                speaker = null;
                try
                {
                    vad = new SileroVad(vadPath);
                    speaker = new SpeakerGate(spkPath);
                    _sessionCts = new CancellationTokenSource(EnrollCaptureTimeoutMs);
                    _frameChannel = Channel.CreateBounded<float[]>(new BoundedChannelOptions(32)
                    {
                        FullMode = BoundedChannelFullMode.DropOldest,
                        SingleReader = true,
                        SingleWriter = false,
                    });
                    channel = _frameChannel;
                    ct = _sessionCts.Token;
                    _isEnrolling = true;

                    _mic = new WinMmMicCapture(frame => channel.Writer.TryWrite(frame));
                    if (!_mic.Start())
                    {
                        vad.Dispose();
                        speaker.Dispose();
                        TeardownMicAndEnginesLocked();
                        EmitStatus(uid, _pendingEnrollSamples.Count, false, null, "mic_unavailable");
                        return;
                    }
                }
                catch
                {
                    try { vad?.Dispose(); } catch { }
                    try { speaker?.Dispose(); } catch { }
                    TeardownMicAndEnginesLocked();
                    EmitStatus(uid, _pendingEnrollSamples.Count, false, null, "engine_unavailable");
                    return;
                }
            }

            try
            {
                float[] utterance = await ReadFirstUtteranceAsync(channel.Reader, vad, ct).ConfigureAwait(false);
                FinalizeEnrollSample(uid, utterance, speaker);
            }
            finally
            {
                try { vad.Dispose(); } catch { }
                try { speaker.Dispose(); } catch { }
            }
        }

        private static async Task<float[]> ReadFirstUtteranceAsync(
            ChannelReader<float[]> reader, SileroVad vad, CancellationToken ct)
        {
            try
            {
                while (await reader.WaitToReadAsync(ct).ConfigureAwait(false))
                {
                    while (reader.TryRead(out float[] frame))
                    {
                        if (ct.IsCancellationRequested) return null;
                        float[] seg = vad.AcceptFrame(frame);
                        if (seg != null) return seg;
                    }
                }
            }
            catch (OperationCanceledException) { }
            return null;
        }

        private void FinalizeEnrollSample(string uid, float[] utterance, SpeakerGate speaker)
        {
            lock (_sync)
            {
                try
                {
                    if (!_isEnrolling) return;
                    if (utterance == null)
                    {
                        EmitStatus(uid, _pendingEnrollSamples.Count, false, null, "timeout");
                        return;
                    }
                    var quality = SpeakerGate.EvaluateEnrollSample(utterance);
                    if (!quality.Accepted)
                    {
                        EmitStatus(uid, _pendingEnrollSamples.Count, false, quality.QualityScore, quality.ErrorCode);
                        return;
                    }
                    float[] emb = speaker.ExtractEmbedding(utterance);
                    if (emb == null || !SpeakerGate.AgreesWithPriorSamples(emb, _pendingEnrollSamples))
                    {
                        EmitStatus(uid, _pendingEnrollSamples.Count, false, quality.QualityScore, "voice_mismatch");
                        return;
                    }
                    _pendingEnrollSamples.Add(emb);
                    if (_pendingEnrollSamples.Count >= RequiredEnrollSamples)
                    {
                        float[] centroid = SpeakerGate.ComputeCentroid(_pendingEnrollSamples);
                        int total = _pendingEnrollSamples.Count;
                        bool saved = _store.Save(uid, centroid, total);
                        _pendingEnrollSamples.Clear();
                        EmitStatus(uid, saved ? total : 0, saved, quality.QualityScore, saved ? null : "save_failed");
                    }
                    else
                    {
                        EmitStatus(uid, _pendingEnrollSamples.Count, false, quality.QualityScore, null);
                    }
                }
                finally
                {
                    TeardownMicAndEnginesLocked();
                }
            }
        }

        private int GetPendingEnrollCount() { lock (_sync) return _pendingEnrollSamples.Count; }

        private static string ResolveEffectiveUid(string requestedUid) =>
            !string.IsNullOrEmpty(AiAccount.CurrentUid) ? AiAccount.CurrentUid : (requestedUid ?? "");

        private void EmitStatus(string uid, int enrolledCount, bool ready, float? sampleQuality, string error) =>
            _dispatch(StatusEvent, new { uid, enrolledCount, ready, sampleQuality, error });

        private static bool TryResolveModelPaths(out string vadPath, out string spkPath)
        {
            vadPath = "";
            spkPath = "";
            var pack = AiPackManifest.Load().Find(PackId);
            if (pack == null) return false;

            var vadFile = pack.Files.FirstOrDefault(f => string.Equals(f.Name, VadFileName, StringComparison.OrdinalIgnoreCase));
            var spkFile = pack.Files.FirstOrDefault(f => string.Equals(f.Name, SpeakerFileName, StringComparison.OrdinalIgnoreCase));
            if (vadFile == null || spkFile == null) return false;

            string vp = AiPackStore.FinalFile(pack, vadFile);
            string sp = AiPackStore.FinalFile(pack, spkFile);
            if (!File.Exists(vp) || !File.Exists(sp)) return false;

            vadPath = vp;
            spkPath = sp;
            return true;
        }
    }
}
