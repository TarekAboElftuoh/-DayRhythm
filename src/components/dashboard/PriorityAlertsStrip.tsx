import React from 'react';
import { BatteryLow, Bell, RotateCcw, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';
import { ChargeCompleteBanner } from './ChargeCompleteBanner';
import { SanctuaryStrip } from './SanctuaryStrip';
import { SilentInboxCard } from './SilentInboxCard';
import { FluentEmoji } from '../FluentEmoji';

export const PriorityAlertsStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    lastDeletedBlock, shakeUndoSecondsLeft, onTriggerShakeUndo, onLogWaterCup, batteryGuard,
    activeAudioAlert, hasPersistentAlert, onAcknowledgeAudioAlert, lastDeletedWorkspaceItem,
    onUndoWorkspaceDelete, onDismissWorkspaceUndo,
  } = d;
  return (
    <>
      {activeAudioAlert && !hasPersistentAlert && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
            activeAudioAlert.isContinuous
              ? 'border-amber-400/50 bg-amber-400/12'
              : 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/10'
          }`}
        >
          <div className="flex items-center gap-2 text-sm">
            <Bell size={16} strokeWidth={1.5} className="shrink-0 text-[var(--dr-warning)]" aria-hidden="true" />
            {activeAudioAlert.title && <bdi className="min-w-0 break-words">{activeAudioAlert.title}</bdi>}
            <span className="text-[13px] font-medium text-[var(--text-muted)]">
              {activeAudioAlert.category === 'water'
                ? 'تأكيد شرب الكوب'
                : activeAudioAlert.isContinuous
                  ? 'رنين نشط'
                  : 'تنبيه'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {activeAudioAlert.category === 'water' ? (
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
                variant={activeAudioAlert.isContinuous ? 'danger' : 'ghost'} size="sm"
                onClick={onAcknowledgeAudioAlert}
              >
                {activeAudioAlert.isContinuous ? 'إيقاف الرنين' : 'إغلاق'}
              </GlassButton>
            )}
          </div>
        </div>
      )}

      {!hasPersistentAlert && <ChargeCompleteBanner d={d} />}

      {batteryGuard.bedtimeGuardTriggered && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-[13px] text-[var(--dr-danger)] flex items-center gap-2">
          <BatteryLow size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span>بطارية الهاتف <bdi dir="ltr">{batteryGuard.levelPct}%</bdi> · اشحنه قبل النوم</span>
        </div>
      )}

      {lastDeletedWorkspaceItem && (
        <div className="rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
            <RotateCcw strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
            <span className="truncate">
              تم حذف «<bdi>{lastDeletedWorkspaceItem.title}</bdi>»
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              variant="primary" size="sm"
              onClick={() => void onUndoWorkspaceDelete()}
            >
              استعادة
            </GlassButton>
            <GlassButton
              variant="ghost" size="icon"
              onClick={onDismissWorkspaceUndo}
              aria-label="إغلاق"
            >
              <X strokeWidth={1.75} className="w-4 h-4" />
            </GlassButton>
          </div>
        </div>
      )}

      {lastDeletedBlock && shakeUndoSecondsLeft > 0 && (
        <div className="rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2">
            <RotateCcw strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span className="text-[var(--text-primary)] font-semibold">
              تم حذف <FluentEmoji emoji={lastDeletedBlock.emojiPair} size={14} className="inline-block align-[-2px] mx-1" /> (<bdi dir="ltr">{shakeUndoSecondsLeft}</bdi> ث)
            </span>
          </div>
          <GlassButton
            variant="primary" size="sm"
            onClick={onTriggerShakeUndo}
          >
            تراجع
          </GlassButton>
        </div>
      )}

      <SanctuaryStrip d={d} />
      <SilentInboxCard d={d} />
    </>
  );
};
