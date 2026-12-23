using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace DayRhythm.Ai
{
    /// <summary>
    /// Windows native voiceprint alarm gate: Silero VAD + WeSpeaker ResNet34-LM (256-dim, global-mean CMN)
    /// behind a pluggable IAlarmCommandStt. Enforces 0s idle mic teardown and per-sha256(uid) isolation.
    /// </summary>
    internal sealed partial class AlarmVoiceGuard : IDisposable
    {
        internal const string PackId = "voice-owner";
        private const string StatusEvent = "dayrhythm:voiceprint-status";
        private const string RepromptEvent = "dayrhythm:voiceprint-reprompt";
        private const string VadFileName = "silero_vad.onnx";
        private const string SpeakerFileName = "wespeaker_en_voxceleb_resnet34_LM.onnx";
        private const int RequiredEnrollSamples = 6;
        private const int EnrollCaptureTimeoutMs = 6_000;

        private readonly object _sync = new object();
        private readonly Action<string, object> _dispatch;
        private readonly Action<string, AlarmVoiceCommand> _onAlarmCommand;
        private readonly VoiceprintStore _store = new VoiceprintStore();
        private readonly List<float[]> _pendingEnrollSamples = new List<float[]>(RequiredEnrollSamples);

        private IAlarmCommandStt _stt;
        private WinMmMicCapture _mic;
        private Channel<float[]> _frameChannel;
        private CancellationTokenSource _sessionCts;
        private string _activeOccurrenceKey = "";
        private int _repromptCount;
        private bool _isAlertGuardActive;
        private bool _isEnrolling;
        private bool _disposed;

        internal AlarmVoiceGuard(
            Action<string, object> dispatchEvent,
            Action<string, AlarmVoiceCommand> onAlarmCommand,
            IAlarmCommandStt sttProvider = null)
        {
            _dispatch = dispatchEvent;
            _onAlarmCommand = onAlarmCommand;
            _stt = sttProvider ?? new NullAlarmCommandStt();
            _store.SetActiveUid(AiAccount.CurrentUid);
        }

        internal bool IsAlertListening { get { lock (_sync) return _isAlertGuardActive; } }

        internal void OnActiveUidChanged(string uid)
        {
            lock (_sync)
            {
                TeardownMicAndEnginesLocked();
                _pendingEnrollSamples.Clear();
                _store.SetActiveUid(uid ?? "");
            }
        }

        internal bool StartAlertGuard(string occurrenceKey, bool isMedication)
        {
            lock (_sync)
            {
                if (_disposed || _isEnrolling) return false;
                if (_isAlertGuardActive && string.Equals(_activeOccurrenceKey, occurrenceKey, StringComparison.Ordinal))
                    return true;

                TeardownMicAndEnginesLocked();

                string uid = AiAccount.CurrentUid;
                if (string.IsNullOrEmpty(uid)) return false;
                _store.SetActiveUid(uid);
                if (!_store.TryGetActiveEmbedding(uid, out _, out _)) return false;
                if (!TryResolveModelPaths(out string vadPath, out string spkPath)) return false;

                SileroVad vad = null;
                SpeakerGate speaker = null;
                try
                {
                    vad = new SileroVad(vadPath);
                    speaker = new SpeakerGate(spkPath);
                    _sessionCts = new CancellationTokenSource();
                    _frameChannel = Channel.CreateBounded<float[]>(new BoundedChannelOptions(32)
                    {
                        FullMode = BoundedChannelFullMode.DropOldest,
                        SingleReader = true,
                        SingleWriter = false,
                    });
                    _activeOccurrenceKey = occurrenceKey ?? "";
                    _repromptCount = 0;

                    var channel = _frameChannel;
                    var ct = _sessionCts.Token;
                    _mic = new WinMmMicCapture(frame => channel.Writer.TryWrite(frame));
                    if (!_mic.Start())
                    {
                        vad.Dispose();
                        speaker.Dispose();
                        TeardownMicAndEnginesLocked();
                        return false;
                    }

                    _isAlertGuardActive = true;
                    _ = Task.Run(() => RunAlertLoopAsync(channel.Reader, uid, _activeOccurrenceKey, isMedication, vad, speaker, ct));
                    return true;
                }
                catch (Exception ex)
                {
                    Debug.WriteLine("[AlarmVoiceGuard] alert guard start failed: " + ex.Message);
                    try { vad?.Dispose(); } catch { }
                    try { speaker?.Dispose(); } catch { }
                    TeardownMicAndEnginesLocked();
                    return false;
                }
            }
        }

        internal void StopAlertGuard()
        {
            lock (_sync)
            {
                if (_isAlertGuardActive) TeardownMicAndEnginesLocked();
            }
        }

        internal void UnloadPack()
        {
            lock (_sync) TeardownMicAndEnginesLocked();
        }

        private async Task RunAlertLoopAsync(
            ChannelReader<float[]> reader,
            string uid,
            string occurrenceKey,
            bool isMedication,
            SileroVad vad,
            SpeakerGate speaker,
            CancellationToken ct)
        {
            try
            {
                while (await reader.WaitToReadAsync(ct).ConfigureAwait(false))
                {
                    while (reader.TryRead(out float[] frame))
                    {
                        if (ct.IsCancellationRequested) return;
                        float[] utterance = vad.AcceptFrame(frame);
                        if (utterance == null) continue;
                        if (HandleAlertUtterance(utterance, uid, occurrenceKey, isMedication, speaker, ct))
                            return;
                    }
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception ex)
            {
                Debug.WriteLine("[AlarmVoiceGuard] alert loop stopped: " + ex.Message);
            }
            finally
            {
                try { vad.Dispose(); } catch { }
                try { speaker.Dispose(); } catch { }
            }
        }

        private bool HandleAlertUtterance(
            float[] utterance, string uid, string occurrenceKey, bool isMedication, SpeakerGate speaker, CancellationToken ct)
        {
            if (ct.IsCancellationRequested) return false;
            if (!_store.TryGetActiveEmbedding(uid, out float[] ownerEmb, out _)) return false;

            double durationSec = utterance.Length / (double)SileroVad.SampleRate;
            float[] probeEmb = speaker.ExtractEmbedding(utterance);
            var check = SpeakerGate.Evaluate(probeEmb, ownerEmb, durationSec);

            if (check.Decision == SpeakerDecision.SilentReject) return false;

            if (check.Decision == SpeakerDecision.Reprompt)
            {
                bool shouldReprompt = false;
                lock (_sync)
                {
                    if (_isAlertGuardActive && _repromptCount < SpeakerGate.MaxRepromptsPerAlert)
                    {
                        _repromptCount++;
                        shouldReprompt = true;
                    }
                }
                if (shouldReprompt)
                    _dispatch(RepromptEvent, new { occurrenceKey, attempt = _repromptCount });
                return false;
            }

            if (!_stt.IsAvailable) return false;
            AlarmVoiceCommand cmd = _stt.RecognizeCommand(utterance, ct);
            if (cmd == AlarmVoiceCommand.None) return false;
            if (cmd == AlarmVoiceCommand.Done && isMedication) return false;

            StopAlertGuard();
            _onAlarmCommand?.Invoke(occurrenceKey, cmd);
            return true;
        }

        private void TeardownMicAndEnginesLocked()
        {
            _isAlertGuardActive = false;
            _isEnrolling = false;
            _activeOccurrenceKey = "";
            _repromptCount = 0;

            try { _frameChannel?.Writer.TryComplete(); } catch { }
            try { _sessionCts?.Cancel(); } catch { }
            try { _mic?.Stop(); } catch { }
            try { _mic?.Dispose(); } catch { }
            try { _sessionCts?.Dispose(); } catch { }

            _frameChannel = null;
            _mic = null;
            _sessionCts = null;
        }

        public void Dispose()
        {
            lock (_sync)
            {
                if (_disposed) return;
                _disposed = true;
                TeardownMicAndEnginesLocked();
                try { _stt?.Dispose(); } catch { }
                _stt = null;
            }
        }
    }
}
