import type React from 'react';

/** Writes a 24h "HH:mm" value into the three fields of a 12h time picker. */
export function applyTime24To12hPicker(
  time24: string,
  setHour12: React.Dispatch<React.SetStateAction<number>>,
  setMinute: React.Dispatch<React.SetStateAction<string>>,
  setPeriod: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>
): void {
  const match = time24.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return;
  const h24 = Number(match[1]);
  const min = Number(match[2]);
  setPeriod(h24 >= 12 ? 'PM' : 'AM');
  setHour12(h24 % 12 === 0 ? 12 : h24 % 12);
  setMinute(min === 0 ? '' : String(min).padStart(2, '0'));
}
