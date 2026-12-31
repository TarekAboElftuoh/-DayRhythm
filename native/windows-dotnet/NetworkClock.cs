using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;

namespace DayRhythm
{
    /// <summary>
    /// Minimal SNTP client: how far this PC's clock is from network time (true − local, in ms).
    /// The phone keeps network time on its own; the PC doesn't, so reminders use this correction.
    /// </summary>
    internal static class NetworkClock
    {
        private static readonly string[] Servers = { "time.google.com", "time.windows.com", "pool.ntp.org" };

        public static long? TryGetOffsetMs()
        {
            var offsets = new List<long>();
            foreach (string host in Servers)
            {
                try
                {
                    long? off = Query(host);
                    if (off.HasValue) offsets.Add(off.Value);
                }
                catch
                {
                    // try the next server
                }
            }
            return Pick(offsets);
        }

        /// <summary>The middle answer, so one wrong server cannot move the clock. Of two, the smaller correction.</summary>
        internal static long? Pick(List<long> offsets)
        {
            if (offsets.Count == 0) return null;
            var sorted = new List<long>(offsets);
            sorted.Sort();
            if (sorted.Count == 2) return Math.Abs(sorted[0]) <= Math.Abs(sorted[1]) ? sorted[0] : sorted[1];
            return sorted[sorted.Count / 2];
        }

        /// <summary>A server answer (mode 4, synchronised) to this very request, with a send time.</summary>
        internal static bool IsValidReply(byte[] request, byte[] reply, int length)
        {
            if (length < 48 || (reply[0] & 0x07) != 4) return false;
            if (reply[1] < 1 || reply[1] > 15) return false; // 0 is a "go away" answer
            for (int i = 0; i < 8; i++)
                if (reply[24 + i] != request[40 + i]) return false;
            for (int i = 40; i < 48; i++)
                if (reply[i] != 0) return true;
            return false;
        }

        private static long? Query(string host)
        {
            byte[] req = new byte[48];
            req[0] = 0x1B; // LI=0, VN=3, Mode=3 (client)
            IPAddress[] addrs = Dns.GetHostAddresses(host);
            if (addrs.Length == 0) return null;

            using var sock = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            sock.ReceiveTimeout = 3000;
            sock.SendTimeout = 3000;
            IPAddress v4 = Array.Find(addrs, a => a.AddressFamily == AddressFamily.InterNetwork);
            if (v4 == null) return null;
            sock.Connect(new IPEndPoint(v4, 123));

            DateTime t1 = DateTime.UtcNow;
            WriteTimestamp(req, 40, t1); // the server echoes this back
            sock.Send(req);
            byte[] resp = new byte[48];
            int n = sock.Receive(resp);
            DateTime t4 = DateTime.UtcNow;
            if (!IsValidReply(req, resp, n)) return null;

            DateTime t2 = ReadTimestamp(resp, 32); // server receive
            DateTime t3 = ReadTimestamp(resp, 40); // server transmit
            // Standard NTP offset: ((t2 - t1) + (t3 - t4)) / 2
            double offset = ((t2 - t1).TotalMilliseconds + (t3 - t4).TotalMilliseconds) / 2.0;
            return (long)Math.Round(offset);
        }

        private static readonly DateTime NtpEpoch = new(1900, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        private static void WriteTimestamp(byte[] b, int i, DateTime utc)
        {
            double seconds = (utc - NtpEpoch).TotalSeconds;
            ulong stamp = ((ulong)seconds << 32) | (uint)((seconds - Math.Floor(seconds)) * 0x100000000L);
            for (int k = 0; k < 8; k++) b[i + k] = (byte)(stamp >> (56 - 8 * k));
        }

        private static DateTime ReadTimestamp(byte[] b, int i)
        {
            ulong secs = ((ulong)b[i] << 24) | ((ulong)b[i + 1] << 16) | ((ulong)b[i + 2] << 8) | b[i + 3];
            ulong frac = ((ulong)b[i + 4] << 24) | ((ulong)b[i + 5] << 16) | ((ulong)b[i + 6] << 8) | b[i + 7];
            double ms = secs * 1000.0 + frac * 1000.0 / 0x100000000L;
            return NtpEpoch.AddMilliseconds(ms);
        }
    }
}
