export interface EventDetailsPatch {
  title: string;
  description?: string;
}

export interface EventEditSavePlanInput {
  editable: boolean;
  seedTitle: string;
  title: string;
  seedDescription: string;
  description: string;
  seedStartMin: number;
  startMin: number;
  seedDurationMin: number;
  durationMin: number;
}

export interface EventEditSavePlan {
  canSave: boolean;
  detailsPatch: EventDetailsPatch | null;
  saveTime: boolean;
  timeScope: 'today';
  closeOnly: boolean;
}

export type EventEditSaveOutcome = 'saved' | 'closed' | 'aborted' | 'invalid';

/**
 * Plans event edit persistence order:
 * 1) If details changed and editable -> save details first (untouched description stays undefined).
 * 2) If time or duration changed -> save time ('today').
 * 3) Otherwise -> close only.
 */
export function planEventEditSave(input: EventEditSavePlanInput): EventEditSavePlan {
  const trimmedTitle = input.title.trim();
  if (input.editable && !trimmedTitle) {
    return { canSave: false, detailsPatch: null, saveTime: false, timeScope: 'today', closeOnly: false };
  }
  const titleChanged = input.editable && trimmedTitle !== input.seedTitle.trim();
  const descriptionChanged = input.editable && input.description !== input.seedDescription;
  const detailsPatch: EventDetailsPatch | null =
    titleChanged || descriptionChanged
      ? { title: trimmedTitle, description: descriptionChanged ? input.description : undefined }
      : null;
  const saveTime = input.startMin !== input.seedStartMin || input.durationMin !== input.seedDurationMin;
  return {
    canSave: true,
    detailsPatch,
    saveTime,
    timeScope: 'today',
    closeOnly: !detailsPatch && !saveTime,
  };
}

/** Runs a save plan in strict order; aborts and stays open if details save fails. */
export async function executeEventEditSavePlan(
  plan: EventEditSavePlan,
  handlers: {
    saveDetails?: (patch: EventDetailsPatch) => Promise<boolean>;
    saveTime: (scope: 'today') => Promise<void> | void;
    onClose: () => void;
  }
): Promise<EventEditSaveOutcome> {
  if (!plan.canSave) return 'invalid';
  if (plan.detailsPatch) {
    if (!handlers.saveDetails) return 'aborted';
    const ok = await handlers.saveDetails(plan.detailsPatch);
    if (!ok) return 'aborted';
  }
  if (plan.saveTime) {
    await handlers.saveTime(plan.timeScope);
    return 'saved';
  }
  handlers.onClose();
  return plan.detailsPatch ? 'saved' : 'closed';
}
