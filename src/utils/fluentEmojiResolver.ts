const FLUENT_3D_ASSETS = import.meta.glob<{ default: string }>(
  '../assets/fluent-3d/*.{png,webp}',
  { eager: true },
);

const assetByKey = new Map<string, string>();
for (const [path, mod] of Object.entries(FLUENT_3D_ASSETS)) {
  const filename = path.split('/').pop()?.replace(/\.(png|webp)$/, '') ?? '';
  if (filename) assetByKey.set(filename, mod.default);
}

const VARIANT_MAP: Record<string, string> = {
  '☀': '☀️',
  '✔': '✅',
  '☑': '☑️',
  '\u{1F5D3}': '\u{1F5D3}️',
  '⚡': '⚡',
  '\u{1F54B}': '\u{1F54C}',
  '\u{1F4FF}': '\u{1F54C}',
  '\u{1F4A6}': '\u{1F4A7}',
  '\u{1F964}': '\u{1F4A7}',
  '\u{1F489}': '\u{1F48A}',
  '\u{1F304}': '\u{1F305}',
  '\u{1F306}': '\u{1F307}',
  '\u{1F31E}': '☀️',
  '\u{1F4C6}': '\u{1F4C5}',
};

/** Removes U+FE0F (VS16) so bare and emoji-presentation forms share one key. */
function stripVariationSelectors(raw: string): string {
  return raw.replace(/️/g, '');
}

/** Lowercase hex codepoints joined by '-', e.g. "2600-fe0f". */
function toCodepointKey(value: string): string {
  return [...value]
    .map((c) => c.codePointAt(0)?.toString(16).toLowerCase())
    .filter(Boolean)
    .join('-');
}

export function resolveFluentEmoji(raw: string): {
  canonical: string;
  assetUrl: string | null;
} {
  if (!raw) return { canonical: '', assetUrl: null };

  const trimmed = raw.trim();
  const stripped = stripVariationSelectors(trimmed);
  const canonical = VARIANT_MAP[stripped] ?? trimmed;

  const asset =
    assetByKey.get(toCodepointKey(canonical)) ??
    assetByKey.get(toCodepointKey(stripVariationSelectors(canonical))) ??
    assetByKey.get(canonical) ??
    assetByKey.get(stripped) ??
    null;

  return { canonical, assetUrl: asset };
}

export function resolveFluentEmojiString(raw: string, maxEmojis = 2): string {
  if (!raw) return '';
  const emojiRe =
    /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;
  let count = 0;
  return raw.replace(emojiRe, (match) => {
    if (count >= maxEmojis) return match;
    count++;
    const { canonical } = resolveFluentEmoji(match);
    return canonical;
  });
}
