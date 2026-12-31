import React from 'react';
import { BatteryLow, Bell } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { NoticeBanner } from '../ui/NoticeBanner';
import type { DashboardController } from './useDashboardController';
import { ChargeCompleteBanner } from './ChargeCompleteBanner';
import { SanctuaryStrip } from './SanctuaryStrip';
import { SilentInboxCard } from './SilentInboxCard';
import { UndoPill } from '../ui/UndoPill';
import { useTr } from '../../engines/i18nLive';

export const PriorityAlertsStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const tr = useTr();
  const {
    lastDeletedBlock, shakeUndoSecondsLeft, onTriggerShakeUndo, onLogWaterCup, batteryGuard,
    activeAudioAlert, hasPersistentAlert, onAcknowledgeAudioAlert, lastDeletedWorkspaceItem,
    onUndoWorkspaceDelete, onDismissWorkspaceUndo,
  } = d;
  const audioAlert = activeAudioAlert && !hasPersistentAlert ? activeAudioAlert : null;
  return (
    <>
      <NoticeBanner
        tone={audioAlert?.isContinuous ? 'warning' : 'info'} show={audioAlert !== null}
        className="flex flex-wrap items-center justify-between gap-3"
      >
      {audioAlert && (<>
          <div className="flex items-center gap-2 text-sm">
            <Bell size={16} strokeWidth={1.5} className="shrink-0 text-[var(--dr-warning)]" aria-hidden="true" />
            {audioAlert.title && <bdi className="min-w-0 break-words">{audioAlert.title}</bdi>}
            <span className="text-[13px] font-medium text-[var(--text-muted)]">
              {audioAlert.category === 'water'
                ? tr('تأكيد شرب الكوب', 'Confirm your cup')
                : audioAlert.isContinuous
                  ? tr('رنين نشط', 'Ringing')
                  : tr('تنبيه', 'Alert')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {audioAlert.category === 'water' ? (
              <>
                <GlassButton
                  variant="primary" size="sm"
                  onClick={() => {
                    onLogWaterCup();
                    onAcknowledgeAudioAlert();
                  }}
                >
                  {tr('شربت الكوب', 'I drank it')}
                </GlassButton>
                <GlassButton
                  variant="ghost" size="sm"
                  onClick={onAcknowledgeAudioAlert}
                >
                  {tr('لاحقًا', 'Later')}
                </GlassButton>
              </>
            ) : (
              <GlassButton
                variant={audioAlert.isContinuous ? 'danger' : 'ghost'} size="sm"
                onClick={onAcknowledgeAudioAlert}
              >
                {audioAlert.isContinuous ? tr('إيقاف الرنين', 'Stop ringing') : tr('إغلاق', 'Close')}
              </GlassButton>
            )}
          </div>
      </>)}
      </NoticeBanner>

      <ChargeCompleteBanner d={d} />

      <NoticeBanner tone="danger" show={batteryGuard.bedtimeGuardTriggered} className="flex items-center gap-2 text-[var(--dr-danger)]">
        <BatteryLow size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
        <span>{tr('بطارية الهاتف', 'Phone battery')} <bdi dir="ltr">{batteryGuard.levelPct}%</bdi> · {tr('اشحنه قبل النوم', 'charge it before sleep')}</span>
      </NoticeBanner>

      <UndoPill
        id={lastDeletedWorkspaceItem?.opId ?? null}
        label={lastDeletedWorkspaceItem ? tr(`حُذف «${lastDeletedWorkspaceItem.title}»`, `Deleted “${lastDeletedWorkspaceItem.title}”`) : ''}
        onUndo={() => void onUndoWorkspaceDelete()}
        onExpire={onDismissWorkspaceUndo}
      />
      <UndoPill
        id={lastDeletedBlock && shakeUndoSecondsLeft > 0 ? lastDeletedBlock.id : null}
        label={lastDeletedBlock ? tr(`حُذف «${lastDeletedBlock.categoryAr}»`, `Deleted “${lastDeletedBlock.categoryAr}”`) : ''}
        emoji={lastDeletedBlock?.emojiPair}
        onUndo={onTriggerShakeUndo}
      />

      <SanctuaryStrip d={d} />
      <SilentInboxCard d={d} />
    </>
  );
};
