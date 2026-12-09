const DAY_MIN = 1440;
const STEP = 5;

function wrapMinute(min: number): number {
  return ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;
}

export function createAwakeTrackScale(wakeMin: number, bedtimeMin: number, awakeShare = 0.84) {
  const awakeMinutes = wrapMinute(bedtimeMin - wakeMin);
  if (!Number.isFinite(awakeMinutes) || awakeMinutes === 0) {
    throw new RangeError('Wake and bedtime must be distinct finite times');
  }
  if (!(awakeShare > 0 && awakeShare < 1)) {
    throw new RangeError('Awake share must be between 0 and 1');
  }

  const sleepMinutes = DAY_MIN - awakeMinutes;
  const sleepShare = 1 - awakeShare;

  function offsetToPos(offset: number): number {
    if (offset <= awakeMinutes) return (offset / awakeMinutes) * awakeShare;
    return awakeShare + ((offset - awakeMinutes) / sleepMinutes) * sleepShare;
  }

  function toPos(min: number): number {
    return offsetToPos(wrapMinute(min - wakeMin));
  }

  function fromPos(frac: number): number {
    const position = Math.max(0, Math.min(1, frac));
    const offset = position <= awakeShare
      ? (position / awakeShare) * awakeMinutes
      : awakeMinutes + ((position - awakeShare) / sleepShare) * sleepMinutes;
    return wrapMinute(Math.round((wakeMin + offset) / STEP) * STEP);
  }

  function mapInterval(startMin: number, endMin: number): Array<{ startFrac: number; endFrac: number }> {
    const elapsed = endMin - startMin;
    if (elapsed >= DAY_MIN) return [{ startFrac: 0, endFrac: 1 }];

    const duration = wrapMinute(elapsed);
    if (duration === 0) return [];

    const start = wrapMinute(startMin - wakeMin);
    const end = start + duration;
    const startFrac = offsetToPos(start);
    if (end <= DAY_MIN) return [{ startFrac, endFrac: offsetToPos(end) }];

    return [
      { startFrac, endFrac: 1 },
      { startFrac: 0, endFrac: offsetToPos(end - DAY_MIN) },
    ];
  }

  return { toPos, fromPos, sleepStartFrac: awakeShare, mapInterval };
}
