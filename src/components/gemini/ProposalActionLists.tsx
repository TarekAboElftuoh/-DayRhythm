import React from 'react';
import { Calendar, SquareCheckBig, Palette, Pill, Sparkles } from 'lucide-react';
import { ARABIC_WEEKDAYS, DYNAMIC_HABIT_ANCHOR_LABELS, MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { HabitAnchorLabel } from '../habits/HabitAnchorLabel';
import { prayerOffsetMagnet } from '../../engines/rhythm/habitPrayerOffset';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { FluentEmoji } from '../FluentEmoji';
import type { AppLanguage, PersistedChatMessage } from '../../types/dayrhythm';
import { TimeText } from '../ui/TimeText';
import { ProposalRuntimeLists, RUNTIME_ROWS, TaskDetails } from './ProposalRuntimeLists';
import { ProposalLine, ProposalRow } from './ProposalConfirmParts';
import type { ProposalSelection } from './proposalSelection';
import { runtimeActionKeys } from '../../services/geminiSanitizer/proposalPayload';

const DELETE_TONE = 'text-rose-400 sun:text-rose-600 font-bold';

type PendingProposal = NonNullable<PersistedChatMessage['pendingProposal']>;

export const ProposalActionLists: React.FC<{
  proposal: PendingProposal;
  language: AppLanguage;
  selection?: ProposalSelection;
}> = ({ proposal, language, selection }) => (
  <>
    {proposal.actions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.actions.map((act, idx) => (
          <ProposalRow key={`cal-${idx}`} className="py-1.5" list="actions" index={idx} selection={selection}>
            <ProposalLine
              icon={<Calendar strokeWidth={1.75} className="w-3.5 h-3.5 text-[var(--dr-aqua)]" aria-hidden="true" />}
              detailClass={act.operation === 'delete' ? DELETE_TONE : undefined}
              detail={act.operation === 'delete' ? (
                'حذف من التقويم'
              ) : act.operation === 'update' || act.operation === 'shift' ? (
                <>
                  تعديل
                  {act.dateIso ? <> <bdi dir="ltr">{act.dateIso}</bdi></> : null}
                  {' · '}
                  <TimeText value={formatTime24To12h(act.startTime24, language)} />
                </>
              ) : (
                <>
                  <TimeText value={formatTime24To12h(act.startTime24 ?? '09:00', language)} /> (<bdi dir="ltr">{act.durationMinutes ?? 30}</bdi> د)
                </>
              )}
            >
              <bdi>{act.title}</bdi>
            </ProposalLine>
          </ProposalRow>
        ))}
      </ul>
    )}

    {proposal.medicationActions && proposal.medicationActions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.medicationActions.map((mAct, idx) => {
          const doseTimes = mAct.times24 && mAct.times24.length > 0 ? mAct.times24 : mAct.time24 ? [mAct.time24] : [];
          const daysLabel =
            mAct.daysOfWeek && mAct.daysOfWeek.length > 0
              ? mAct.daysOfWeek.map((d) => ARABIC_WEEKDAYS.find((w) => w.id === d)?.shortAr ?? '').filter(Boolean).join('، ')
              : '';
          const interval = mAct.operation === 'add' || mAct.operation === 'update' ? mAct.minimumDoseIntervalMinutes : undefined;
          return (
            <ProposalRow key={`med-${idx}`} className="py-1.5" list="medicationActions" index={idx} selection={selection}>
              <ProposalLine
                icon={<Pill strokeWidth={1.75} className="w-3.5 h-3.5 text-[var(--dr-success)]" aria-hidden="true" />}
                detailClass={mAct.operation === 'remove' ? DELETE_TONE : 'text-[var(--dr-success)]'}
                detail={<>
                  {mAct.operation === 'remove' ? (
                    'حذف نهائي'
                  ) : mAct.operation === 'mark_taken' ? (
                    'تم التناول'
                  ) : doseTimes.length > 0 ? (
                    doseTimes.map((t24, i) => (
                      <React.Fragment key={`${t24}-${i}`}>
                        {i > 0 && ' · '}
                        <TimeText value={formatTime24To12h(t24, language)} />
                      </React.Fragment>
                    ))
                  ) : interval === undefined ? (
                    'دون موعد ثابت'
                  ) : null}
                  {interval !== undefined && (
                    <>
                      {doseTimes.length > 0 && ' · '}
                      {interval ? <>فاصل <bdi dir="ltr">{interval}</bdi> د</> : 'بدون فاصل'}
                    </>
                  )}
                </>}
              >
                <bdi>{mAct.name}</bdi>
                {daysLabel ? <span className="text-xs text-[var(--text-muted)] ms-1">({daysLabel})</span> : null}
              </ProposalLine>
            </ProposalRow>
          );
        })}
      </ul>
    )}

    {proposal.creativeActions && proposal.creativeActions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.creativeActions.map((cAct, idx) => (
          <ProposalRow key={`cr-${idx}`} className="py-1.5" list="creativeActions" index={idx} selection={selection}>
            <ProposalLine
              icon={cAct.emoji ? (
                <FluentEmoji emoji={cAct.emoji} size={14} />
              ) : (
                <Palette strokeWidth={1.75} className="w-3.5 h-3.5 text-cyan-300 sun:text-cyan-700" aria-hidden="true" />
              )}
              detailClass={cAct.operation === 'remove' ? DELETE_TONE : 'text-cyan-300 sun:text-cyan-700'}
              detail={cAct.operation === 'remove' ? 'حذف نشاط' : (
                <><bdi dir="ltr">{cAct.goalCount ?? cAct.weeklyGoalSessions ?? 3}×</bdi> · <bdi dir="ltr">{cAct.sessionMinutes ?? 30}</bdi> د</>
              )}
            >
              <bdi>{cAct.name}</bdi>
            </ProposalLine>
          </ProposalRow>
        ))}
      </ul>
    )}

    {proposal.habitActions && proposal.habitActions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.habitActions.map((hAct, idx) => {
          const anchorMeta = hAct.anchor ? DYNAMIC_HABIT_ANCHOR_LABELS[hAct.anchor] : null;
          const link = hAct.magnet ?? prayerOffsetMagnet(hAct.anchor, hAct.anchorOffsetMin);
          const opLabel =
            hAct.operation === 'remove'
              ? 'حذف عادة'
              : hAct.operation === 'pause'
                ? 'إيقاف مؤقت (مستقبلية)'
                : hAct.operation === 'activate'
                  ? 'تفعيل عادة'
                  : hAct.operation === 'toggle_today'
                    ? 'تحديث إنجاز اليوم'
                    : hAct.operation === 'update'
                      ? 'تعديل عادة'
                      : hAct.status === 'planned'
                        ? 'إضافة مستقبلية'
                        : 'إضافة حالية';
          return (
            <ProposalRow key={`hab-${idx}`} className="py-1.5" list="habitActions" index={idx} selection={selection}>
              <ProposalLine
                icon={anchorMeta?.emoji ? (
                  <FluentEmoji emoji={anchorMeta.emoji} size={14} />
                ) : (
                  <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5 text-[var(--dr-aqua)]" aria-hidden="true" />
                )}
                detailClass={hAct.operation === 'remove' ? DELETE_TONE : undefined}
                detail={<>{opLabel}{hAct.durationMin ? <> · <bdi dir="ltr">{hAct.durationMin}</bdi> د</> : null}</>}
              >
                <bdi>{hAct.title}</bdi>
                  {anchorMeta ? <span className="text-[var(--text-muted)] font-normal"> · {link ? <HabitAnchorLabel link={link} /> : anchorMeta.labelAr}</span> : null}
              </ProposalLine>
            </ProposalRow>
          );
        })}
      </ul>
    )}

    {proposal.taskActions && proposal.taskActions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.taskActions.map((tAct, idx) => (
          <ProposalRow key={`task-${idx}`} className="py-1.5 space-y-0.5" list="taskActions" index={idx} selection={selection}>
            <ProposalLine
              icon={<SquareCheckBig strokeWidth={1.75} className="w-3.5 h-3.5 text-indigo-300 sun:text-indigo-700" aria-hidden="true" />}
              detailClass={tAct.operation === 'delete' ? DELETE_TONE : 'text-indigo-300 sun:text-indigo-700'}
              detail={tAct.operation === 'delete' ? 'حذف مهمة' : tAct.operation === 'complete' ? 'تحديد كمكتملة' : tAct.operation === 'reopen' ? 'إعادة فتح' : tAct.operation === 'update' ? 'تعديل مهمة' : 'إضافة مهمة'}
            >
              <bdi>{tAct.title}</bdi>
            </ProposalLine>
            <TaskDetails task={tAct} language={language} />
          </ProposalRow>
        ))}
      </ul>
    )}

    {proposal.memoryActions && proposal.memoryActions.length > 0 && (
      <ul className="divide-y divide-hairline text-xs">
        {proposal.memoryActions.map((memAct, idx) => (
          <ProposalRow key={`mem-${idx}`} className="py-1.5 space-y-0.5" list="memoryActions" index={idx} selection={selection}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-purple-300 sun:text-purple-700">
                {memAct.operation === 'remove' ? 'حذف من الذاكرة الدائمة' : 'حفظ في الذاكرة الدائمة'}
              </span>
              <span className="text-[var(--text-muted)]">{MEMORY_CATEGORY_LABELS[memAct.category] ?? 'قواعد عامة'}</span>
            </div>
            <div className="text-ink break-words">{memAct.ruleText}</div>
          </ProposalRow>
        ))}
      </ul>
    )}

    {!selection ? <ProposalRuntimeLists proposal={proposal} /> : runtimeActionKeys.map((key) => {
      const { icon, row } = RUNTIME_ROWS[key];
      const items: unknown[] = proposal[key] ?? [];
      return items.length === 0 ? null : (
        <ul key={key} className="divide-y divide-hairline text-xs">
          {items.map((item, idx) => {
            const { title, detail } = row(item as never);
            return (
              <ProposalRow key={`${key}-${idx}`} className="py-1.5" list={key} index={idx} selection={selection}>
                <ProposalLine icon={icon} detail={detail}>{title}</ProposalLine>
              </ProposalRow>
            );
          })}
        </ul>
      );
    })}
  </>
);
