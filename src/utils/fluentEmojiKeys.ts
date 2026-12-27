/** Bundled 112 Fluent 3D emoji asset keys (lowercase hex codepoints). */
export const FLUENT_3D_KEY_LIST = [
  '1f303', '1f305', '1f307', '1f30c', '1f30d', '1f310', '1f315', '1f319', '1f321', '1f324',
  '1f326', '1f327', '1f32b', '1f331', '1f334', '1f33f', '1f345', '1f34b', '1f34f', '1f372',
  '1f373', '1f375', '1f37d', '1f389', '1f399', '1f3a7', '1f3a8', '1f3ae', '1f3af', '1f3c3', '1f3cb',
  '1f3e5', '1f3ee', '1f48a', '1f4a1', '1f4a7', '1f4aa', '1f4ac', '1f4bb', '1f4bc', '1f4be', '1f4c5',
  '1f4c8', '1f4cd', '1f4d6', '1f4da', '1f4de', '1f4e6', '1f4f1', '1f4f3', '1f4f4', '1f4fa',
  '1f504', '1f507', '1f508', '1f50a', '1f50b', '1f50c', '1f50e', '1f510', '1f514', '1f515',
  '1f517', '1f525', '1f534', '1f54a', '1f54c', '1f5d1', '1f5d3', '1f60c', '1f634', '1f6b6',
  '1f6bf', '1f6cb', '1f6cc', '1f6cf', '1f6e0', '1f7e2', '1f91d', '1f932', '1f957', '1f963',
  '1f9b7', '1f9e0', '1f9f9', '1f9fc', '1fa7a', '1fa9f', '1faa5', '2194', '21a9', '23ed',
  '23f0', '23f1', '23f3', '2600', '2601', '2611', '2615', '2696', '2699', '26a0',
  '26a1', '26c8', '26d4', '2702', '2705', '2708', '270f', '2728', '2744', '2b50',
] as const;

export const FLUENT_3D_KEYS: ReadonlySet<string> = new Set<string>(FLUENT_3D_KEY_LIST);

/** Converts a hex codepoint key like "1f54c" into its Unicode emoji glyph. */
export function keyToEmoji(key: string): string {
  const cps = key.split('-').map((hex) => Number.parseInt(hex, 16)).filter((n) => Number.isFinite(n));
  return cps.length > 0 ? String.fromCodePoint(...cps) : '';
}

/** All 112 bundled emoji glyphs for prompts and picker constraints. */
export const BUNDLED_FLUENT_EMOJIS: readonly string[] = FLUENT_3D_KEY_LIST.map(keyToEmoji);
