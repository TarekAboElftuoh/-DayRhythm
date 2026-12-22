import { getAiAccount, isAiAccount, subscribeAiAccount } from '../ai/memory/accountScope';
import { clearUndoOffer, offerUndo, readUndoOffer } from '../components/ui/undoStore';
import type { AppControllerModel } from './useAppController';

type WaterSource = Pick<AppControllerModel, 'hydrationHistoryRef' | 'handleLogWaterCup' | 'handleToggleWaterSlot'>;

subscribeAiAccount(() => {
  if (readUndoOffer()?.id.startsWith('w_ai_')) clearUndoOffer();
});

export function logTierZeroWater(source: WaterSource): boolean {
  const account = getAiAccount();
  const waterOpId = `w_ai_${crypto.randomUUID()}`;
  if (source.handleLogWaterCup({ waterOpId, requirePersistence: true }) !== true) return false;
  offerUndo({
    id: waterOpId,
    label: 'تم تسجيل كوباية مية',
    emoji: '💧',
    onUndo: () => {
      if (!isAiAccount(account)) return;
      const day = source.hydrationHistoryRef.current.at(-1);
      const index = day?.slotOpIds?.indexOf(waterOpId) ?? -1;
      if (index >= 0 && day?.slots[index]) source.handleToggleWaterSlot(index);
    },
  });
  return true;
}
