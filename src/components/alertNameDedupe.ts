/**
 * One item name per alert. Mirrors native AlertNames.java so web, Android and Windows agree.
 * The key drops emoji/bidi marks, "(clock)" and "· 6:00 م" tails, "التالي:/الآن:/منبه/جرعة" tags and punctuation.
 */
const INVISIBLE = /[⁦-⁩‎‏️‍]/g;
const CLOCK_TAIL = /\s*(?:\([^)]*\)|[·\-–—|]?\s*\d{1,2}:\d{2}\s*(?:[صم]|[ap]\.?m\.?)?)\s*$/iu;
const LEAD_TAG = /^(?:(?:التالي|الآن|الان|موعد الجرعة|تذكير متابعة)\s*:\s*|(?:منبه|جرعة)\s+)/u;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

export function alertNameKey(text: string | undefined | null): string {
  let s = (text ?? '').replace(INVISIBLE, '').trim();
  for (let i = 0; i < 3; i += 1) {
    const next = s.replace(CLOCK_TAIL, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(LEAD_TAG, '');
    if (next === s) break;
    s = next;
  }
  return s.replace(NON_WORD, ' ').trim().toLowerCase();
}

/** True when two alert strings name the same item (so only one should be drawn). */
export function sameAlertName(a: string | undefined | null, b: string | undefined | null): boolean {
  const ka = alertNameKey(a);
  return ka !== '' && ka === alertNameKey(b);
}

/** Chip/label vs title: equal, or one whole-word phrase sits inside the other ("منبه الاستيقاظ" in "منبه الاستيقاظ والسحور"). */
export function labelRepeatsTitle(label: string | undefined | null, title: string | undefined | null): boolean {
  const kl = alertNameKey(label);
  const kt = alertNameKey(title);
  if (!kl || !kt) return false;
  return kl === kt || ` ${kt} `.includes(` ${kl} `) || ` ${kl} `.includes(` ${kt} `);
}

/** "المشي — المشي" -> "المشي": every separated part names the same item. */
export function collapseRepeatedTitle(title: string): string {
  const parts = title.split(/\s*[—–·|:]\s*|\s+-\s+/u).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title;
  const key = alertNameKey(parts[0]);
  return key && parts.every((p) => alertNameKey(p) === key) ? parts[0] : title;
}

const REST_AFTER_ECHO = /^\s*(?:\([^)]*\d{1,2}:\d{2}[^)]*\))?[\s·\-–—:،,]*/u;

/**
 * Body without the item name again: drops lines that only restate the title (even with "· 6:00 م"),
 * and cuts a leading "<title> (6:00 م) — " echo while keeping the extra detail after it.
 */
export function dedupeAlertBody(body: string | undefined | null, title: string | undefined | null): string {
  const lines = (body ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !sameAlertName(l, title));
  const tokens = alertNameKey(title).split(' ').filter(Boolean);
  if (!lines.length || !tokens.length) return lines.join('\n');
  const tag = '(?:(?:موعد الجرعة|تذكير متابعة)\\s*:\\s*)?';
  const echo = new RegExp(`^[^\\p{L}\\p{N}]*${tag}${tokens.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu');
  for (let i = 0; i < 3; i += 1) {
    const hit = echo.exec(lines[0]);
    if (!hit) break;
    lines[0] = lines[0].slice(hit[0].length).replace(REST_AFTER_ECHO, '').trim();
  }
  return lines.filter(Boolean).join('\n');
}
