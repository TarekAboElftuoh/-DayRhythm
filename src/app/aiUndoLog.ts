import { loadTasks } from '../components/dashboard/dayTaskStore';
import { loadSavedHabits } from '../utils/appHelpers/storage';
import { isAiAccount, type AiAccountScope } from '../ai/memory/accountScope';
import type {
  CalendarActionProposal, CalendarExecutionResult, CreativeActivityActionProposal, CreativeExecutionResult,
  DayTask, HabitActionProposal, HabitExecutionResult, MedicationActionProposal, MedicationExecutionResult,
  TaskActionProposal, TaskExecutionResult,
} from '../types/dayrhythm';
import type { HydrationActionProposal } from '../types/rhythm/aiActions';
import type { MedicationDoseActionProposal } from '../types/rhythm/integrations';

/**
 * One-tap undo for a confirmed Gemini card. It keeps inverse *data*, never executors, so the undo
 * always runs against the current app state. In memory only: a reload drops it.
 * Rows with no safe inverse are counted, never guessed.
 */
interface Inverses {
  calendar: CalendarActionProposal;
  task: TaskActionProposal;
  medication: MedicationActionProposal | MedicationDoseActionProposal;
  creative: CreativeActivityActionProposal;
  habit: HabitActionProposal;
  water: HydrationActionProposal;
}
type Kind = keyof Inverses;
/** One undoable row: the inverse calls that revert it. `still` is false once the user changed it by hand. */
type Step = { [K in Kind]: { kind: K; actions: Inverses[K][]; day?: string; still?: () => boolean } }[Kind];

export interface UndoEntry {
  account: AiAccountScope;
  steps: Step[];
  total: number;
  undone: number;
  state: 'ready' | 'running' | 'done';
  error?: string;
}

export interface UndoExecutors {
  calendar: (actions: CalendarActionProposal[]) => Promise<{ results: CalendarExecutionResult[]; queued?: boolean }>;
  task: (actions: TaskActionProposal[]) => Promise<unknown>;
  medication: (actions: Inverses['medication'][]) => Promise<unknown>;
  creative: (actions: CreativeActivityActionProposal[]) => Promise<unknown>;
  habit?: (actions: HabitActionProposal[]) => Promise<unknown>;
  water?: (actions: HydrationActionProposal[]) => void | Promise<void>;
}

/** Shared by confirm and undo: one write batch per account at a time. */
export const busyAccounts = new WeakSet<AiAccountScope>();

const entries = new Map<string, UndoEntry>();
const listeners = new Set<() => void>();
let executors: UndoExecutors | undefined;

/** Matches no name or title, so an inverse can only hit its target by id. */
const BY_ID_ONLY = '\u0001';
const today = () => new Date().toDateString();

export const bindUndoExecutors = (next: UndoExecutors) => { executors = next; };
export const getUndoEntry = (msgId: string) => entries.get(msgId);
export function subscribeUndo(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function clearUndoLog() { entries.clear(); }

function put(msgId: string, entry: UndoEntry) {
  entries.set(msgId, entry);
  listeners.forEach((l) => l());
}

export function recordUndo(msgId: string, account: AiAccountScope, total: number, steps: Step[] = []) {
  const prev = entries.get(msgId);
  const base = prev && prev.account === account && prev.state !== 'done'
    ? prev : { account, steps: [], total: 0, undone: 0 };
  put(msgId, { ...base, state: 'ready', total: base.total + total, steps: [...base.steps, ...steps] });
}

/** Rows as they are now: call before the executor writes. */
export const snapshotTasks = (): Map<string, DayTask> =>
  new Map(loadTasks().filter((t) => !t.deleted).map((t) => [t.id, t]));

export function taskSteps(results: TaskExecutionResult[] = [], before: Map<string, DayTask>): Step[] {
  return results.flatMap(({ id, operation, title }): Step[] => {
    if (!id) return [];
    if (operation === 'create') return [{ kind: 'task', actions: [{ operation: 'delete', taskId: id, title: BY_ID_ONLY }] }];
    const prev = before.get(id);
    // Ticking a repeating task (on complete, or on restoring a done one) spawns the next instance.
    if (!prev || (prev.recurrence && (operation === 'complete' || operation === 'reopen'))) return [];
    return [{ kind: 'task', actions: [{ operation: 'create', title: prev.title || title, restore: prev }] }];
  });
}

export function calendarSteps(actions: CalendarActionProposal[], results: CalendarExecutionResult[] = []): Step[] {
  return results.flatMap(({ id, operation, title }): Step[] => {
    if (!id || operation !== 'create') return [];
    const calendarId = actions.find((a) => a.operation === 'create' && a.title === title)?.calendarId;
    return [{ kind: 'calendar', actions: [{ operation: 'delete', eventId: id, calendarId, title }] }];
  });
}

type DoseAct = Inverses['medication'] & { operation: 'mark_taken' | 'skip_dose' };
const DOSE_STATUS = { mark_taken: 'taken', skip_dose: 'skipped' } as const;

export function medicationSteps(
  actions: MedicationActionProposal[], results: MedicationExecutionResult[] = []
): Step[] {
  const doseActs = (actions as Inverses['medication'][])
    .filter((a): a is DoseAct => a.operation === 'mark_taken' || a.operation === 'skip_dose');
  const doses = results.filter((r) => r.status === 'taken' || r.status === 'skipped');
  const added = results.filter((r) => r.status === 'added').map(({ id }): Step => (
    { kind: 'medication', actions: [{ operation: 'remove', name: BY_ID_ONLY, medicationId: id }] }
  ));
  return added.concat([...new Set(doses.map((r) => r.id))].flatMap((id): Step[] => {
    const rows = doses.filter((r) => r.id === id);
    const acts = doseActs.filter((a) => a.medicationId === id || (!a.medicationId && a.name.trim() === rows[0].name.trim()));
    // A no-op row returns no result, so pairs are only trusted when every row of this med answered.
    if (acts.length !== rows.length || acts.some((a, i) => DOSE_STATUS[a.operation] !== rows[i].status)) return [];
    return acts.flatMap((act): Step[] => {
      const times = 'times24' in act && act.times24?.length ? act.times24 : act.time24 ? [act.time24] : [];
      if (times.length !== 1) return [];
      const dateIso = 'dateIso' in act ? act.dateIso : undefined;
      return [{
        kind: 'medication', day: today(),
        actions: [{ operation: 'undo_dose', name: rows[0].name, medicationId: id, time24: times[0], dateIso }],
      }];
    });
  }));
}

export function creativeSteps(results: CreativeExecutionResult[] = []): Step[] {
  return results.filter((r) => r.status === 'added').map(({ id }) => (
    { kind: 'creative', actions: [{ operation: 'remove', activityId: id, name: BY_ID_ONLY }] }
  ));
}

export const snapshotHabits = (): Map<string, string[]> =>
  new Map(loadSavedHabits().map((h) => [h.id, h.completedDates]));

export function habitSteps(results: HabitExecutionResult[] = [], before: Map<string, string[]> = new Map()): Step[] {
  return results.flatMap(({ id, title, operation, status }): Step[] => {
    if (!id) return [];
    if (operation === 'add') return [{ kind: 'habit', actions: [{ operation: 'remove', habitId: id, title: BY_ID_ONLY }] }];
    const old = before.get(id);
    if (operation !== 'toggle_today' || !old) return [];
    // A toggle flips whatever is there now: run it only while the card's tick (or untick) still stands.
    const still = () => {
      const now = snapshotHabits().get(id);
      if (!now) return false;
      const added = now.some((d) => !old.includes(d));
      return status === 'completed' ? added : !added && now.length < old.length;
    };
    return [{ kind: 'habit', day: today(), still, actions: [{ operation: 'toggle_today', habitId: id, title }] }];
  });
}

export function waterSteps(actions: HydrationActionProposal[]): Step[] {
  return actions.flatMap((a): Step[] => (a.operation === 'add_cups' && !a.dateIso
    ? [{ kind: 'water', day: today(), actions: Array.from({ length: a.cups }, () => ({ operation: 'undo_last' as const })) }]
    : []));
}

/** Returns how many rows really changed; an executor can no-op without throwing. */
async function revert(kind: Kind, actions: unknown[], run: UndoExecutors): Promise<number> {
  if (kind === 'calendar') {
    const res = await run.calendar(actions as CalendarActionProposal[]);
    if (!res.queued && res.results.length < actions.length) throw new Error('تعذر التراجع عن حدث التقويم');
  } else if (kind === 'task') {
    // A task already deleted by hand needs no second delete.
    const live = snapshotTasks();
    const pending = (actions as TaskActionProposal[]).filter((a) => a.operation !== 'delete' || live.has(a.taskId ?? ''));
    if (pending.length) await run.task(pending);
  } else {
    const execute = run[kind] as ((items: unknown[]) => unknown) | undefined;
    if (!execute) throw new Error('التراجع غير متاح');
    const results = await execute(actions);
    // Creative results fill inside a state updater, so only medication and habit counts are trusted.
    if ((kind === 'medication' || kind === 'habit') && Array.isArray(results)) return results.length;
  }
  return actions.length;
}

/** Idempotent: the entry is claimed before the first await; a failure keeps only the unfinished rows. */
export async function runUndo(msgId: string): Promise<void> {
  const entry = entries.get(msgId);
  const run = executors;
  if (!run || entry?.state !== 'ready' || !entry.steps.length) return;
  const { account } = entry;
  if (!isAiAccount(account) || busyAccounts.has(account)) return;
  busyAccounts.add(account);
  put(msgId, { ...entry, state: 'running', error: undefined });
  const steps = [...entry.steps];
  const failed: Step[] = [];
  let undone = entry.undone;
  let error: string | undefined;
  try {
    while (steps.length) {
      account.signal.throwIfAborted();
      // Newest first, one executor call per run of the same kind.
      const { kind } = steps[steps.length - 1];
      let from = steps.length - 1;
      while (from > 0 && steps[from - 1].kind === kind) from -= 1;
      const batch = steps.splice(from);
      // Dose, cup and habit ticks are "today" writes: after midnight they would hit the wrong day.
      const group = batch.slice().reverse().filter((s) => (!s.day || s.day === today()) && (s.still?.() ?? true));
      if (!group.length) continue;
      try {
        const actions = group.flatMap((s): unknown[] => s.actions);
        const reverted = await revert(kind, actions, run);
        // A water row is several cup calls; every other row is one call.
        undone += reverted === actions.length ? group.length : Math.min(reverted, group.length);
      } catch (err: unknown) {
        // One kind failing must not strand the older rows.
        failed.unshift(...batch);
        error = err instanceof Error ? err.message : 'تعذر التراجع';
      }
    }
  } catch (err: unknown) {
    error = err instanceof Error ? err.message : 'تعذر التراجع';
  } finally {
    busyAccounts.delete(account);
    const left = [...steps, ...failed];
    put(msgId, { ...entry, steps: left, undone, error, state: left.length ? 'ready' : 'done' });
  }
}
