package app.dayrhythm.mobile;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pure text/emoji/icon formatting for the live countdown notification and capsule. */
final class LiveStatusText {
    private LiveStatusText() {
    }

    private static final Pattern LEAD_TAG_PATTERN = Pattern.compile(
            "(?:^|\\s)(?:#|\\[)(\\d{1,5})\\s*(ثانية|ث|دقيقة|دقائق|د|ساعة|س|s|m|h)\\]?",
            Pattern.CASE_INSENSITIVE
    );

    static Long parseLeadTagSeconds(String text) {
        if (text == null || text.trim().isEmpty()) return null;
        Matcher matcher = LEAD_TAG_PATTERN.matcher(text);
        if (!matcher.find()) return null;
        try {
            long value = Long.parseLong(matcher.group(1));
            String unit = matcher.group(2).toLowerCase(Locale.ROOT);
            if (unit.startsWith("s") || unit.startsWith("ث")) {
                return value;
            } else if (unit.startsWith("h") || unit.startsWith("س")) {
                return value * 3600L;
            } else {
                return value * 60L;
            }
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean isEmojiBaseCodePoint(int cp) {
        int type = Character.getType(cp);
        return (cp >= 0x1F300 && cp <= 0x1FAFF)
                || (cp >= 0x2600 && cp <= 0x27BF)
                || (cp >= 0x2300 && cp <= 0x23FF)
                || (cp >= 0x1F1E6 && cp <= 0x1F1FF)
                || type == Character.OTHER_SYMBOL;
    }

    private static String emojiGroup(String norm) {
        if ("☀".equals(norm) || "🌞".equals(norm)) return "sun";
        if ("🌅".equals(norm) || "🌄".equals(norm)) return "sunrise";
        if ("🌇".equals(norm) || "🌆".equals(norm)) return "sunset";
        if ("🕌".equals(norm) || "🕋".equals(norm) || "📿".equals(norm)) return "prayer";
        if ("💧".equals(norm) || "💦".equals(norm) || "🥤".equals(norm)) return "water";
        if ("💊".equals(norm) || "💉".equals(norm)) return "med";
        if ("📅".equals(norm) || "📆".equals(norm) || "🗓".equals(norm)) return "cal";
        if ("☑".equals(norm) || "✅".equals(norm) || "✔".equals(norm)) return "check";
        if ("⚡".equals(norm) || "🔋".equals(norm)) return "charge";
        return norm;
    }

    static String sanitizeEmojis(String text, int maxCount) {
        if (text == null || text.isEmpty()) return "";
        StringBuilder out = new StringBuilder(text.length());
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        String lastGroup = "";
        int kept = 0;
        int i = 0;
        int len = text.length();
        while (i < len) {
            int cp = text.codePointAt(i);
            int cc = Character.charCount(cp);
            if (isEmojiBaseCodePoint(cp)) {
                int start = i;
                i += cc;
                while (i < len) {
                    int nextCp = text.codePointAt(i);
                    if (nextCp == 0xFE0F || nextCp == 0xFE0E || (nextCp >= 0x1F3FB && nextCp <= 0x1F3FF) || nextCp == 0x20E3) {
                        i += Character.charCount(nextCp);
                    } else if (nextCp == 0x200D) {
                        i += Character.charCount(nextCp);
                        if (i < len) {
                            int joined = text.codePointAt(i);
                            i += Character.charCount(joined);
                        }
                    } else {
                        break;
                    }
                }
                String cluster = text.substring(start, i);
                if (maxCount > 0 && kept < maxCount) {
                    String norm = cluster.replace("\uFE0F", "");
                    String grp = emojiGroup(norm);
                    if (!seen.contains(norm) && (lastGroup.isEmpty() || !grp.equals(lastGroup))) {
                        seen.add(norm);
                        lastGroup = grp;
                        kept++;
                        out.append(cluster);
                    }
                }
            } else {
                out.append(text, i, i + cc);
                i += cc;
            }
        }
        return out.toString()
                .replaceAll("[^\\S\\r\\n]{2,}", " ")
                .replaceAll("[^\\S\\r\\n]*\\n[^\\S\\r\\n]*", "\n")
                .trim();
    }

    static int resolveEmojiAccentColor(String emoji) {
        String single = sanitizeEmojis(emoji, 1).replace("\uFE0F", "");
        switch (single) {
            case "💧":
            case "💦":
            case "🥤":
                return 0xFF38BDF8;
            case "☀":
            case "🌅":
            case "🌄":
            case "🌞":
            case "🌤":
            case "⛅":
            case "☕":
            case "🌻":
                return 0xFFF59E0B;
            case "🌇":
            case "🌆":
                return 0xFFF97316;
            case "🔴":
            case "🚨":
            case "🔥":
            case "❗":
            case "⏰":
            case "🔔":
                return 0xFFEF4444;
            case "🍅":
            case "⏱":
            case "⏲":
                return 0xFFFB7185;
            case "🕌":
            case "📿":
            case "🕋":
            case "🌙":
            case "🤲":
            case "🌿":
            case "🌱":
            case "🧘":
            case "📖":
                return 0xFF10B981;
            case "🏃":
            case "💪":
            case "🏋":
            case "🚶":
                return 0xFF22C55E;
            case "💊":
            case "🩺":
            case "💉":
                return 0xFFEC4899;
            case "🎯":
            case "💻":
            case "📚":
            case "🧠":
            case "🎧":
            case "⏳":
                return 0xFF3B82F6;
            case "😴":
            case "🛌":
            case "🛏":
            case "🌌":
            case "⭐":
            case "📅":
            case "📆":
            case "🗓":
            case "☑":
            case "✅":
                return 0xFF6366F1;
            case "⚡":
            case "🔋":
                return 0xFF4ADE80;
            default:
                return 0xFF38BDF8;
        }
    }

    static String resolveScheduleEmojiPair(String rawEmoji, String title) {
        String t = title != null ? title : "";
        String lower = t.toLowerCase(Locale.ROOT);
        if (t.contains("الفجر") || lower.contains("fajr")) return "🕌 🌅";
        if (t.contains("الظهر") || lower.contains("dhuhr")) return "🕌 ☀️";
        if (t.contains("العصر") || lower.contains("asr")) return "🕌 🌤️";
        if (t.contains("المغرب") || lower.contains("maghrib")) return "🕌 🌇";
        if (t.contains("العشاء") || lower.contains("isha")) return "🕌 🌙";
        String deduped = sanitizeEmojis(rawEmoji, 2);
        return deduped.isEmpty() ? "📅" : deduped;
    }

    static String formatArabicCountdown(long remainingMs) {
        if (remainingMs <= 0L) return "00";
        long totalSeconds = (remainingMs + 999L) / 1000L;
        long hrs = totalSeconds / 3600L;
        long mins = (totalSeconds % 3600L) / 60L;
        long secs = totalSeconds % 60L;
        if (hrs > 0L) {
            return String.format(Locale.US, "%d:%02d:%02d", hrs, mins, secs);
        }
        if (mins > 0L) {
            return String.format(Locale.US, "%02d:%02d", mins, secs);
        }
        return String.format(Locale.US, "%02d", secs);
    }

    static String formatRtlChip(String emoji, String value) {
        String safeEmoji = sanitizeEmojis(emoji, 1);
        if (safeEmoji.isEmpty()) safeEmoji = "📅";
        String safeValue = value == null ? "" : value.trim();
        if (safeValue.isEmpty()) return "\u2067" + safeEmoji + "\u2069";
        return "\u2067" + safeEmoji + " \u2066" + safeValue + "\u2069\u2069";
    }

    static String formatChipText(String emoji, long remainingMs) {
        return formatRtlChip(emoji, formatArabicCountdown(remainingMs));
    }

    static String cleanDisplayTitle(String title) {
        if (title == null) return "";
        String cleaned = LEAD_TAG_PATTERN.matcher(title).replaceAll("");
        cleaned = cleaned.replaceAll("أذان\\s*-?\\d+\\s*(?:دقيقة|دقائق|د)\\s*·\\s*", "");
        cleaned = cleaned.replaceAll("متبقي\\s+\\d+\\s*(?:دقيقة|دقائق|د)\\b[^·\\n]*", "");
        return cleaned.trim();
    }

    static String extractCleanNote(String rawDesc, String eventTitle, String clockText) {
        if (rawDesc == null || rawDesc.trim().isEmpty()) return "";
        String note = rawDesc.replaceAll("\\s+", " ").trim();
        note = note.replaceAll("متبقي\\s+\\d+\\s*(?:دقيقة|دقائق|د)\\b[^·\\n]*", "").trim();
        if (eventTitle != null && !eventTitle.trim().isEmpty()) {
            note = note.replace(eventTitle.trim(), "").trim();
        }
        if (clockText != null && !clockText.trim().isEmpty()) {
            note = note.replace(clockText.trim(), "").trim();
        }
        note = note.replaceAll("\\d{1,2}:\\d{2}\\s*[صم]?", "").trim();
        note = note.replaceAll("^[\\s·\\-:—–|()]+|[\\s·\\-:—–|()]+$", "").trim();
        if (note.isEmpty() || (eventTitle != null && note.equalsIgnoreCase(eventTitle.trim()))) {
            return "";
        }
        if (note.length() > 80) {
            note = note.substring(0, 77).trim() + "…";
        }
        return sanitizeEmojis(note, 2);
    }

    static int getSmallIconForKind(String kind) {
        if (kind == null) return R.drawable.ic_notif_default;
        switch (kind) {
            case "prayer":
                return R.drawable.ic_notif_prayer;
            case "water":
                return R.drawable.ic_notif_water;
            case "medication":
                return R.drawable.ic_notif_medication;
            case "task":
                return R.drawable.ic_notif_task;
            case "event":
            case "calendar":
                return R.drawable.ic_notif_calendar;
            case "charge":
                return R.drawable.ic_notif_charge;
            default:
                return R.drawable.ic_notif_default;
        }
    }
}
