import type { CupStep } from './hydrationRules';

/** Earliest-first yields maximum capacity for ordered, disjoint windows and a fixed gap. */
function cupCapacities(windows: readonly CupStep[][], gap: number, limits?: readonly number[]): number[] {
  let next = -Infinity;
  return windows.map((steps, i) => {
    let count = 0;
    for (const { minute } of steps) {
      if (count === limits?.[i]) break;
      if (minute < next) continue;
      next = minute + gap;
      count++;
    }
    return count;
  });
}

function allocateCups(
  target: number,
  weights: readonly number[],
  capacities: readonly number[],
  overflowOrder: readonly number[],
  reserved: readonly number[] = weights.map(() => 0),
): number[] {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map((weight) => target * weight / totalWeight);
  const desired = shares.map(Math.floor);
  const byRemainder = shares.map((_, i) => i).sort((a, b) => (shares[b] - desired[b]) - (shares[a] - desired[a]));
  for (const i of byRemainder.slice(0, target - desired.reduce((a, b) => a + b, 0))) desired[i]++;

  const counts = desired.map((count, i) => Math.max(reserved[i], Math.min(count, capacities[i])));
  let remaining = target - counts.reduce((a, b) => a + b, 0);
  for (const i of [...overflowOrder].reverse()) {
    const remove = Math.min(Math.max(0, -remaining), counts[i] - reserved[i]);
    counts[i] -= remove;
    remaining += remove;
  }
  for (const i of overflowOrder) {
    const add = Math.min(remaining, capacities[i] - counts[i]);
    counts[i] += add;
    remaining -= add;
  }
  return counts;
}

export function planCupCounts(
  target: number,
  weights: readonly number[],
  windows: readonly CupStep[][],
  gap: number,
  overflowOrder: readonly number[],
  reserved: readonly number[] = weights.map(() => 0),
): number[] {
  const capacity = cupCapacities(windows, gap).map((count, i) => count + reserved[i]);
  const safeTarget = Math.min(target, capacity.reduce((sum, count) => sum + count, 0));
  const independent = windows.map((steps, i) => cupCapacities([steps], gap)[0] + reserved[i]);
  const desired = allocateCups(safeTarget, weights, independent, overflowOrder, reserved);
  const limits = desired.map((count, i) => count - reserved[i]);
  if (cupCapacities(windows, gap, limits).every((count, i) => count === limits[i])) return desired;
  return allocateCups(safeTarget, weights, capacity, overflowOrder, reserved);
}

/** Choose near each cup's proportional position while leaving room for every later cup. */
export function placeCups(windows: readonly CupStep[][], counts: readonly number[], gap: number): number[][] {
  const preferred = windows.map((steps) => steps.filter(({ penalty }) => penalty === 0));
  if (cupCapacities(preferred, gap, counts).every((count, i) => count === counts[i])) windows = preferred;
  const deadlines: number[][] = windows.map(() => []);
  let latest = Infinity;
  for (let i = windows.length - 1; i >= 0; i--) {
    const steps = windows[i];
    let index = steps.length - 1;
    for (let cup = counts[i] - 1; cup >= 0; cup--) {
      while (steps[index].minute > latest) index--;
      const deadline = steps[index--].minute;
      deadlines[i][cup] = deadline;
      latest = deadline - gap;
    }
  }

  let next = -Infinity;
  return windows.map((steps, i) => {
    let index = 0;
    return deadlines[i].map((deadline, cup) => {
      const start = steps[0].minute;
      const span = steps[steps.length - 1].minute - start;
      const target = start + span * (cup + 0.5) / counts[i];
      while (steps[index].minute < next) index++;
      let best = index;
      for (let j = index + 1; j < steps.length && steps[j].minute <= deadline; j++) {
        const priority = steps[j].penalty - steps[best].penalty;
        if (priority < 0 || (priority === 0 && Math.abs(steps[j].minute - target) < Math.abs(steps[best].minute - target))) best = j;
      }
      const minute = steps[best].minute;
      index = best + 1;
      next = minute + gap;
      return minute;
    });
  });
}
