/** Tall current card: move the centred text off the now line when the line would cross it. */
export function alignOffNowLine(heightPx: number, nowOffsetPx: number | undefined): string {
  const crossed = heightPx >= 88 && nowOffsetPx !== undefined && Math.abs(nowOffsetPx - heightPx / 2) < 24;
  if (!crossed) return 'justify-center';
  return nowOffsetPx < heightPx / 2 ? 'justify-end pb-3' : 'justify-start pt-2';
}
