/**
 * Gemini action registry — single source of truth for tool declarations and proposal dispatch.
 *
 * Adding a feature = one `registerAction()` call: the Gemini `functionDeclarations`
 * and the function-call → PendingProposal mapping both derive from this list.
 */
import type { PendingProposal } from '../types/dayrhythm';
import { GEMINI_CORE_TOOLS } from '../services/gemini/toolsCore';
import { GEMINI_SETTINGS_TOOLS } from '../services/gemini/toolsSettings';
import { GEMINI_RUNTIME_TOOLS } from '../services/gemini/toolsRuntime';
import { sanitizeAlarmAction } from './actions/alarm';
import { sanitizeFocusAction } from './actions/focus';
import { sanitizeHydrationAction } from './actions/hydration';
import { sanitizeRitualAction } from './actions/ritual';
import { sanitizeShieldAction } from './actions/shield';
import { sanitizeMedicationProposal } from '../services/geminiSanitizer/medicationProposal';
import { READ_TOOLS, type ReadToolContext } from './readTools';
import { droppedNoteAr, normalizeActions, type ActionKind } from './normalizeActions';

export type ActionRiskLevel = 'read' | 'auto' | 'confirm';

export interface RegistryFunctionCall {
  name?: string;
  args?: Record<string, unknown>;
}

export interface ProposalMapContext {
  fallbackDateIso: string;
}

export interface ActionDefinition {
  /** Gemini function name. */
  id: string;
  /** Gemini parameter schema (OBJECT). */
  schema: Record<string, unknown>;
  description: string;
  /** read = no side effects; auto = runs without UI confirm; confirm = needs user approval card. */
  riskLevel: ActionRiskLevel;
  /** Settings/profile actions are merged + validated by settingsPatchValidator, not mapped here. */
  kind?: 'proposal' | 'settings';
  /** Proposal mapper: all calls to this action in one response → proposal fragment. */
  toProposal?: (calls: RegistryFunctionCall[], ctx: ProposalMapContext) => Partial<PendingProposal>;
  /** Executor for read actions. */
  handler?: (args: Record<string, unknown>, context: ReadToolContext) => unknown | Promise<unknown>;
}

type ToolDecl = { name: string; description: string; parameters: Record<string, unknown> };

const registry = new Map<string, ActionDefinition>();

export function registerAction(def: ActionDefinition): void {
  registry.set(def.id, def);
}

export function getRegisteredActions(): ActionDefinition[] {
  return [...registry.values()];
}

export function getAction(id: string): ActionDefinition | undefined {
  return registry.get(id);
}

/** Gemini `tools` payload generated from the registry. */
export function buildChatTools(includeRead = true): Array<{ functionDeclarations: ToolDecl[] }> {
  return [
    {
      functionDeclarations: getRegisteredActions().filter((a) => includeRead || a.riskLevel !== 'read').map((a) => ({
        name: a.id,
        description: a.description,
        parameters: a.schema,
      })),
    },
  ];
}

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

function firstSummary(calls: RegistryFunctionCall[]): string | undefined {
  const s = calls[0]?.args?.summaryAr;
  return typeof s === 'string' && s ? s : undefined;
}

/** A mapper's fragment, plus how many of its items were refused. */
type Fragment = Partial<PendingProposal> & { dropped?: number };

/** Concatenate `argKey` arrays across calls into `proposalKey` (empty → omitted). */
function listMapper<K extends keyof PendingProposal>(
  argKey: string,
  proposalKey: K,
  kind: ActionKind,
  transform?: (item: Record<string, unknown>, ctx: ProposalMapContext) => unknown
): NonNullable<ActionDefinition['toProposal']> {
  return (calls, ctx) => {
    const { items, dropped } = normalizeActions(kind, calls.flatMap((c) => asArray<unknown>(c.args?.[argKey])));
    const mapped = transform ? items.map((i) => transform(i, ctx)) : items;
    return {
      summaryAr: firstSummary(calls),
      ...(mapped.length > 0 ? { [proposalKey]: mapped } : {}),
      ...(dropped ? { dropped } : {}),
    } as Fragment;
  };
}

/** Relative alerts (`startInMinutes`) carry their own time; other creates default to today. */
const fillCalendarDate = (act: Record<string, unknown>, ctx: ProposalMapContext) =>
  act.operation === 'create' && !act.dateIso && typeof act.startInMinutes !== 'number'
    ? { ...act, dateIso: ctx.fallbackDateIso }
    : act;

function seed(
  id: string,
  decls: ReadonlyArray<unknown>,
  extra: Pick<ActionDefinition, 'riskLevel'> & Partial<ActionDefinition>
): void {
  const d = (decls as ToolDecl[]).find((t) => t.name === id);
  if (!d) return;
  registerAction({ id, description: d.description, schema: d.parameters, kind: 'proposal', ...extra });
}

/** The executor stores this value as is, so only whole minutes up to the form's 48 hours (or null to clear) pass. */
function dropBadDoseInterval<T extends { minimumDoseIntervalMinutes?: unknown }>(action: T): T {
  const value = action.minimumDoseIntervalMinutes;
  if (value === undefined || value === null) return action;
  // The stored sanitizer ignores 0 and keeps the old interval; null clears it.
  if (value === 0) return { ...action, minimumDoseIntervalMinutes: null };
  if (typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2880) return action;
  const { minimumDoseIntervalMinutes: _dropped, ...rest } = action;
  return rest as T;
}

// Order = summary priority (calendar → tasks → meds → creative → habits → memory).
seed('propose_calendar_actions', GEMINI_CORE_TOOLS, {
  riskLevel: 'confirm',
  toProposal: (calls, ctx) => {
    const frag = listMapper('actions', 'actions', 'calendar', fillCalendarDate)(calls, ctx);
    // `actions` is always present on a PendingProposal, even when empty.
    return { ...frag, actions: frag.actions ?? [] };
  },
});
seed('propose_task_actions', GEMINI_CORE_TOOLS, {
  riskLevel: 'confirm',
  toProposal: listMapper('taskActions', 'taskActions', 'task'),
});
seed('propose_medication_actions', GEMINI_CORE_TOOLS, {
  riskLevel: 'confirm',
  toProposal: (calls) => {
    const { items, dropped } = normalizeActions(
      'medication', calls.flatMap((call) => asArray<unknown>(call.args?.medicationActions)));
    const medicationActions = items
      .map(sanitizeMedicationProposal)
      .filter((action) => action !== null)
      .map(dropBadDoseInterval);
    return {
      summaryAr: firstSummary(calls),
      ...(medicationActions.length ? { medicationActions } : {}),
      dropped: dropped + items.length - medicationActions.length,
    } as Fragment;
  },
});
seed('propose_creative_actions', GEMINI_CORE_TOOLS, {
  riskLevel: 'confirm',
  toProposal: listMapper('creativeActions', 'creativeActions', 'creative'),
});
seed('propose_habit_actions', GEMINI_CORE_TOOLS, {
  riskLevel: 'confirm',
  toProposal: listMapper('habitActions', 'habitActions', 'habit'),
});
/** Runtime tools: drop invalid items; the executors check the rest against live state. */
function seedRuntime(id: string, key: keyof PendingProposal, sanitize: (raw: unknown) => object | null): void {
  seed(id, GEMINI_RUNTIME_TOOLS, {
    riskLevel: 'confirm',
    toProposal: (calls) => {
      const raw = calls.flatMap((c) => asArray<unknown>(c.args?.[key]));
      const items = raw.map(sanitize).filter((item) => item !== null);
      return { summaryAr: firstSummary(calls), ...(items.length ? { [key]: items } : {}), dropped: raw.length - items.length } as Fragment;
    },
  });
}
seedRuntime('propose_hydration_actions', 'hydrationActions', sanitizeHydrationAction);
seedRuntime('propose_focus_actions', 'focusActions', sanitizeFocusAction);
seedRuntime('propose_alarm_actions', 'alarmActions', sanitizeAlarmAction);
seedRuntime('propose_shield_actions', 'shieldActions', sanitizeShieldAction);
seedRuntime('propose_ritual_actions', 'ritualActions', sanitizeRitualAction);
seed('propose_memory_actions', GEMINI_SETTINGS_TOOLS, {
  riskLevel: 'confirm',
  toProposal: listMapper('memoryActions', 'memoryActions', 'memory'),
});
seed('propose_profile_updates', GEMINI_SETTINGS_TOOLS, { riskLevel: 'confirm', kind: 'settings' });
seed('update_app_settings', GEMINI_SETTINGS_TOOLS, { riskLevel: 'confirm', kind: 'settings' });
READ_TOOLS.forEach(registerAction);

/** True when at least one call targets a registered action or the legacy settings alias. */
export function hasRegisteredCall(calls: RegistryFunctionCall[]): boolean {
  return calls.some(({ name }) => {
    const action = name && registry.get(name);
    return name === 'propose_app_settings' || Boolean(action && action.riskLevel !== 'read');
  });
}

/** Dispatch all calls through each action's mapper and merge the fragments. */
export function collectProposalFragments(
  calls: RegistryFunctionCall[],
  ctx: ProposalMapContext
): Partial<PendingProposal> {
  const merged: Record<string, unknown> = {};
  let dropped = 0;
  for (const def of registry.values()) {
    if (!def.toProposal) continue;
    const mine = calls.filter((c) => c.name === def.id);
    if (mine.length === 0) continue;
    const frag = def.toProposal(mine, ctx) as Record<string, unknown>;
    for (const [k, v] of Object.entries(frag)) {
      if (v === undefined) continue;
      if (k === 'dropped') {
        dropped += v as number;
        continue;
      }
      if (k === 'summaryAr') {
        if (!merged.summaryAr) merged.summaryAr = v;
      } else if (Array.isArray(v) && Array.isArray(merged[k])) {
        merged[k] = [...(merged[k] as unknown[]), ...v];
      } else {
        merged[k] = v;
      }
    }
  }
  if (dropped) merged.summaryAr = [merged.summaryAr, droppedNoteAr(dropped)].filter(Boolean).join(' ');
  return merged as Partial<PendingProposal>;
}

export async function runDirectAction(call: RegistryFunctionCall, context: ReadToolContext): Promise<unknown> {
  const def = call.name ? registry.get(call.name) : undefined;
  if (!def?.handler || def.riskLevel !== 'read') return undefined;
  return def.handler(call.args ?? {}, context);
}
