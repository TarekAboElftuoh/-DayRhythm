import React from 'react';
import { BatteryLow, Bell } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { NoticeBanner } from '../ui/NoticeBanner';
import type { DashboardController } from './useDashboardController';
import { ChargeCompleteBanner } from './ChargeCompleteBanner';
import { SanctuaryStrip } from './SanctuaryStrip';
import { SilentInboxCard } from './SilentInboxCard';
import { UndoPill } from '../ui/UndoPill';

export const PriorityAlertsStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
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
                ? 'تأكيد شرب الكوب'
                : audioAlert.isContinuous
                  ? 'رنين نشط'
                  : 'تنبيه'}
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
                  شربت الكوب
                </GlassButton>
                <GlassButton
                  variant="ghost" size="sm"
                  onClick={onAcknowledgeAudioAlert}
                >
                  لاحقًا
                </GlassButton>
              </>
            ) : (
              <GlassButton
                variant={audioAlert.isContinuous ? 'danger' : 'ghost'} size="sm"
                onClick={onAcknowledgeAudioAlert}
              >
                {audioAlert.isContinuous ? 'إيقاف الرنين' : 'إغلاق'}
              </GlassButton>
            )}
          </div>
      </>)}
      </NoticeBanner>

      {!hasPersistentAlert && <ChargeCompleteBanner d={d} />}

      <NoticeBanner tone="danger" show={batteryGuard.bedtimeGuardTriggered} className="flex items-center gap-2 text-[var(--dr-danger)]">
        <BatteryLow size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
        <span>بطارية الهاتف <bdi dir="ltr">{batteryGuard.levelPct}%</bdi> · اشحنه قبل النوم</span>
      </NoticeBanner>

      <UndoPill
        id={lastDeletedWorkspaceItem?.opId ?? null}
        label={lastDeletedWorkspaceItem ? `حُذف «${lastDeletedWorkspaceItem.title}»` : ''}
        onUndo={() => void onUndoWorkspaceDelete()}
        onExpire={onDismissWorkspaceUndo}
      />
      <UndoPill
        id={lastDeletedBlock && shakeUndoSecondsLeft > 0 ? lastDeletedBlock.id : null}
        label={lastDeletedBlock ? `حُذف «${lastDeletedBlock.categoryAr}»` : ''}
        emoji={lastDeletedBlock?.emojiPair}
        onUndo={onTriggerShakeUndo}
      />

      <SanctuaryStrip d={d} />
      <SilentInboxCard d={d} />
    </>
  );
};
