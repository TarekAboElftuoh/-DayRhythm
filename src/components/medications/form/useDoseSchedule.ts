import { useState } from 'react';
import { haptic } from '../../../services/hapticBridge';
import type { MedDoseAnchor } from '../../../types/dayrhythm';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { resolveDragTarget, resolveRelease, t24ToMin } from '../../dashboard/medLockedAnchors';
import type { MedConflict, PrayerSide } from './ConflictPill';
import {
  addFixedDose, addLinkedDose, doseMinute, linkDose, LINK_OFFSET, minLinkOffset, moveDose, nudgeDose, removeDoseAt, shiftAll, unlinkDose, type Doses,
} from './doseEdits';
import { buildPreset, detectPreset, every8Start, isPrayerRef, spreadThree, type MedPresetId, type PrayerDoseRef } from './medPresets';
import type { MedDraftForm } from './useMedDraft';

const EVERY8 = 'every8:start';
const SPREAD = 'every8:spread';

/** Preset, selected dose and every edit of the dose times. The times themselves live in the draft. */
export function useDoseSchedule(form: MedDraftForm) {
  const { draft, locked, anchorCtx: ctx } = form;
  const env = { ctx, locked };
  const [preset, setPreset] = useState<MedPresetId | null>(() => detectPreset(draft));
  const [picking, setPicking] = useState(preset === null);
  const [selected, setSelected] = useState<number | null>(null);
  const [prayerEdge, setPrayerEdge] = useState<MedDoseAnchor['edge']>(() => Object.values(draft.doseAnchors)[0]?.edge ?? 'after');
  const every8 = preset === 'every8';

  const edit = (change: (doses: Doses) => Doses) => {
    form.updateDraft((previous) => {
      const { times24, doseAnchors } = change(previous);
      return { ...previous, times24, doseAnchors };
    });
  };

  const choosePreset = (id: MedPresetId) => {
    haptic('tick');
    setPicking(false);
    setSelected(null);
    if (id === preset && draft.times24.length) return;
    setPreset(id);
    if (id === 'prayers') setPrayerEdge('after');
    edit((doses) => buildPreset(id, doses, env));
  };

  const togglePrayer = (ref: PrayerDoseRef) => {
    haptic('tick');
    setSelected(null);
    edit((doses) => {
      const index = doses.times24.findIndex((key) => doses.doseAnchors[key]?.ref === ref);
      return index >= 0 ? removeDoseAt(doses, index) : addLinkedDose(doses, { ref, edge: prayerEdge, offsetMin: LINK_OFFSET }, ctx);
    });
  };

  const changePrayerEdge = (edge: MedDoseAnchor['edge']) => {
    haptic('tick');
    setPrayerEdge(edge);
    edit((doses) => doses.times24.reduce((all, key, i) => {
      const anchor = all.doseAnchors[key];
      return anchor && isPrayerRef(anchor.ref)
        ? linkDose(all, i, { ...anchor, edge, offsetMin: Math.max(anchor.offsetMin, minLinkOffset(anchor.ref, edge, ctx)) }, ctx) : all;
    }, doses));
  };

  const minuteAt = (index: number) => doseMinute(draft, index, ctx);
  const isLinked = (index: number) => Boolean(draft.doseAnchors[draft.times24[index]]);

  /** While dragging: a fixed dose stops at prayers and sleep. The 8-hour doses move together and may warn instead. */
  const resolveDrag = (index: number, prev: number, next: number) => {
    if (isLinked(index)) return prev;
    return every8 ? next : resolveDragTarget(prev, next, locked);
  };
  const dragTo = (index: number, min: number) => {
    haptic('tick');
    edit((doses) => (every8 ? shiftAll(doses, min - doseMinute(doses, index, ctx)) : moveDose(doses, index, min, ctx)));
  };
  const release = (index: number, min: number) => {
    if (every8 || isLinked(index)) return;
    const snapped = resolveRelease(min, locked);
    if (snapped !== min) dragTo(index, snapped);
  };

  const conflicts: MedConflict[] = every8 ? every8Conflicts(form.conflicts, every8Start(locked)) : [...form.conflicts];
  const applyFix = (id: string, side?: PrayerSide) => {
    haptic('click');
    setSelected(null);
    const start = every8Start(locked);
    if (id === EVERY8 && start !== null) edit(() => buildPreset('every8', draft, env));
    else if (id === SPREAD) { setPreset('custom'); edit(() => spreadThree(env)); }
    else form.applySuggestion(id, side);
  };

  return {
    preset, picking, selected, prayerEdge, conflicts, minuteAt, isLinked, resolveDrag, dragTo, release, applyFix,
    choosePreset, togglePrayer, changePrayerEdge, select: setSelected,
    openPicker: () => { setPicking(true); setSelected(null); },
    nudge: (index: number, delta: number) => {
      haptic('tick');
      edit((doses) => (every8 ? shiftAll(doses, delta) : nudgeDose(doses, index, delta, env)));
    },
    link: (index: number, anchor: MedDoseAnchor) => { haptic('tick'); edit((doses) => linkDose(doses, index, anchor, ctx)); },
    unlink: (index: number) => {
      haptic('tick');
      // A prayer or sleep preset with a fixed time in it is a custom schedule.
      if (preset === 'prayers' || preset === 'sleep') setPreset('custom');
      edit((doses) => unlinkDose(doses, index, env));
    },
    remove: (index: number) => { haptic('tick'); setSelected(null); edit((doses) => removeDoseAt(doses, index)); },
    add: () => { haptic('click'); setSelected(draft.times24.length); edit((doses) => addFixedDose(doses, env)); },
  };
}
export type DoseSchedule = ReturnType<typeof useDoseSchedule>;

/** Moving one dose would break the 8 hours, so the fix moves all three, or spreads them when no start fits the night. */
function every8Conflicts(conflicts: readonly MedConflict[], start: number | null): MedConflict[] {
  const locked = conflicts.find((c) => c.kind === 'locked');
  const soft = conflicts.filter((c) => c.kind === 'soft').map((c) => ({ ...c, suggestion: undefined }));
  if (!locked) return soft;
  const base = { ...locked, prayerChoices: undefined, suggestion: undefined };
  return [start === null
    ? { ...base, id: SPREAD, message: `${locked.message} · لا توجد 3 مواعيد مستيقظة بفاصل 8 ساعات`, action: 'وزّعها على يومك' }
    : { ...base, id: EVERY8, suggestion: formatMinutes12h(start), action: 'ابدأ' }, ...soft];
}

/** Order on screen and in the footer: by the time it rings. */
export const byMinute = (schedule: Pick<DoseSchedule, 'minuteAt'>, times24: readonly string[]): number[] =>
  times24.map((_, i) => i).sort((a, b) => schedule.minuteAt(a) - schedule.minuteAt(b) || (t24ToMin(times24[a]) ?? 0) - (t24ToMin(times24[b]) ?? 0));
