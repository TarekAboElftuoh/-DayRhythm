/** When the sun reaches a given height on one civil day, in local hours (unwrapped). */
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
/** The sun drifts under 0.02 degrees an hour, so the estimate settles well below a second after a few passes. */
const PASSES = 4;

const fixAngle = (angle: number): number => ((angle % 360) + 360) % 360;

interface SunPosition {
  /** Declination in radians. */
  decl: number;
  /** Equation of time in hours. */
  eqt: number;
}

/** Low-precision solar position (about 0.01 degrees) for a Julian date. */
function sunPosition(julianDate: number): SunPosition {
  const D = julianDate - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * Math.sin(g * DEG2RAD) + 0.02 * Math.sin(2 * g * DEG2RAD));
  const e = 23.439 - 0.00000036 * D;
  const ra = Math.atan2(Math.cos(e * DEG2RAD) * Math.sin(L * DEG2RAD), Math.cos(L * DEG2RAD)) * RAD2DEG;
  // Kept within half a turn: q and RA pass 360 on different days around the March equinox.
  const eqt = (fixAngle(q - ra + 180) - 180) / 15;
  return { decl: Math.asin(Math.sin(e * DEG2RAD) * Math.sin(L * DEG2RAD)), eqt };
}

export interface SolarDay {
  /** Solar noon. */
  noon: number;
  /**
   * The moment before (-1) or after (+1) noon when the sun is `angle` degrees below the horizon (negative = above).
   * Null when it never gets there. The angle may depend on the declination, as Asr's shadow does.
   */
  at: (side: -1 | 1, angle: number | ((decl: number) => number)) => number | null;
  /** How far below the horizon the sun gets at the midnight before (-1) or after (+1) noon, in degrees. */
  midnightDepression: (side: -1 | 1) => number;
}

/** `julianDay0` is 0h UT of the civil date. The sun is read at each event's own moment, not once for the day. */
export function solarDay(julianDay0: number, lat: number, lng: number, utcOffsetHours: number): SolarDay {
  const sunAt = (localHour: number) => {
    const { decl, eqt } = sunPosition(julianDay0 + (localHour - utcOffsetHours) / 24);
    return { decl, noon: 12 + utcOffsetHours - lng / 15 - eqt };
  };
  let noon = 12 + utcOffsetHours - lng / 15;
  for (let i = 0; i < PASSES; i += 1) noon = sunAt(noon).noon;

  return {
    noon,
    midnightDepression: (side) => 90 - Math.abs(lat + sunAt(noon + side * 12).decl * RAD2DEG),
    at: (side, angle) => {
      let hour = noon;
      let reached = false;
      // Invariant: `hour` is the event time for the sun's position at the previous estimate.
      for (let i = 0; i < PASSES; i += 1) {
        const sun = sunAt(hour);
        const depression = typeof angle === 'number' ? angle : angle(sun.decl);
        const ratio = (-Math.sin(depression * DEG2RAD) - Math.sin(lat * DEG2RAD) * Math.sin(sun.decl)) /
          (Math.cos(lat * DEG2RAD) * Math.cos(sun.decl));
        reached = ratio >= -1 && ratio <= 1;
        hour = sun.noon + (side * Math.acos(Math.min(1, Math.max(-1, ratio))) * RAD2DEG) / 15;
      }
      return reached ? hour : null;
    },
  };
}
