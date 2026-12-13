/**
 * Next item for a horizontal roving-focus row, or null when the key is not ours.
 * In RTL the right arrow moves toward the start.
 */
export function nextRovingIndex(key: string, index: number, count: number, rtl: boolean): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowLeft':
    case 'ArrowRight': {
      const step = (key === 'ArrowRight') === rtl ? -1 : 1;
      return (index + step + count) % count;
    }
    default:
      return null;
  }
}
