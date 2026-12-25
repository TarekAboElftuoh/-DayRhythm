using System;
using System.IO;
using System.Text;
using System.Text.Json;

namespace DayRhythm
{
    internal static class SpircAlertFrames
    {
        internal const uint Upsert = 1, DismissAlarm = 3;
        private const uint BatteryTelemetry = 4, Alarm = 5;
        private static readonly string ClientId = "win_native_" + Guid.NewGuid().ToString("N");

        internal static byte[] Trigger(NativeAlertPayload alert, long now) =>
            Encode(Upsert, "alarm_trigger", now, new
            {
                scope = "alarm_trigger", action = "trigger", clientId = ClientId,
                title = alert.title, body = alert.description, kind = alert.category,
                privacyEmoji = alert.emoji, alert.sourceLabel, alert.snoozeMinutes, alert.soundFamily, alert.muted,
                alertId = alert.id, alert.occurrenceKey, startedAtMs = now,
            });

        internal static byte[] Dismiss(NativeAlertPayload alert, long now) =>
            Encode(DismissAlarm, "alarm_dismiss", now, new
            {
                action = "native_dismiss", clientId = ClientId, dismissedBy = ClientId,
                alertId = alert.id, alert.occurrenceKey, timestampMs = now,
            });

        private static byte[] Encode(uint action, string entityId, long now, object body) =>
            EncodeFrame(action, entityId, ClientId, Guid.NewGuid().ToString("N"), (ulong)now,
                JsonSerializer.SerializeToUtf8Bytes(body));

        // SpircFrame in proto/spirc.proto. Zero numbers and empty strings stay off the wire; deleted is always false.
        internal static byte[] EncodeFrame(uint action, string entityId, string clientId, string opId, ulong now, byte[] payload)
        {
            using var frame = new MemoryStream();
            WriteNumber(frame, 1, 1);
            WriteNumber(frame, 2, action);
            WriteNumber(frame, 3, Alarm);
            WriteBytes(frame, 4, Encoding.UTF8.GetBytes(entityId));
            WriteBytes(frame, 5, Encoding.UTF8.GetBytes(clientId));
            WriteBytes(frame, 6, Encoding.UTF8.GetBytes(opId));
            WriteNumber(frame, 7, now);
            WriteNumber(frame, 8, now);
            WriteBytes(frame, 10, payload);
            return frame.ToArray();
        }

        private static void WriteNumber(Stream stream, uint field, ulong value)
        {
            if (value == 0) return;
            WriteVarint(stream, field << 3);
            WriteVarint(stream, value);
        }

        private static void WriteBytes(Stream stream, uint field, byte[] bytes)
        {
            if (bytes.Length == 0) return;
            WriteVarint(stream, (field << 3) | 2);
            WriteVarint(stream, (ulong)bytes.Length);
            stream.Write(bytes);
        }

        private static void WriteVarint(Stream stream, ulong value)
        {
            while (value >= 128)
            {
                stream.WriteByte((byte)((value & 127) | 128));
                value >>= 7;
            }
            stream.WriteByte((byte)value);
        }

        internal static bool IsPhoneTelemetry(ReadOnlySpan<byte> frame)
        {
            ulong action = 0;
            bool phoneClient = false, phoneBattery = false;
            while (!frame.IsEmpty)
            {
                if (!ReadVarint(ref frame, out ulong tag) || tag <= 7) return false;
                switch (tag & 7)
                {
                    case 0:
                        if (!ReadVarint(ref frame, out ulong value)) return false;
                        if (tag == (2u << 3)) action = value;
                        break;
                    case 2:
                        if (!ReadVarint(ref frame, out ulong length) || length > (ulong)frame.Length) return false;
                        var bytes = frame[..(int)length];
                        if (tag == ((4u << 3) | 2)) phoneBattery = bytes.SequenceEqual("phone_battery"u8);
                        if (tag == ((5u << 3) | 2)) phoneClient = bytes.SequenceEqual("device_mobile_native"u8);
                        frame = frame[(int)length..];
                        break;
                    default:
                        return false;
                }
            }
            return action == BatteryTelemetry && phoneBattery && phoneClient;
        }

        private static bool ReadVarint(ref ReadOnlySpan<byte> bytes, out ulong value)
        {
            value = 0;
            for (int shift = 0; shift <= 63 && !bytes.IsEmpty; shift += 7)
            {
                byte next = bytes[0];
                bytes = bytes[1..];
                if (shift == 63 && next > 1) return false;
                value |= (ulong)(next & 127) << shift;
                if (next < 128) return true;
            }
            return false;
        }
    }
}
