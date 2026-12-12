import React from 'react';
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type {
  AppLanguage,
  AppSettingsPatch,
  CalendarActionProposal,
  CreativeActivityActionProposal,
  GeoLocation,
  HabitActionProposal,
  LifeProfile,
  MedicationActionProposal,
  MemoryActionProposal,
  PersistedChatMessage,
  SettingsPatchProposal,
  SettingsSnapshotContext,
  TaskActionProposal,
} from '../../types/dayrhythm';
import { formatIsoTo12h } from '../../engines/prayerEngine';
import { cleanDisplayMessageText } from '../../services/geminiClient';
import { ProposalConfirmBlock } from './ProposalConfirmBlock';
import { ChatMessageExtras } from './ChatMessageExtras';
import type { AssistantMode } from './types';

const HAIRLINE = 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]';

export const ChatMessageList: React.FC<{
  mode: AssistantMode;
  visibleMessages: PersistedChatMessage[];
  loading: boolean;
  streamingMsgId: string | null;
  streamStatusText: string;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  threadEndRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  language: AppLanguage;
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  memoriesCount: number;
  needsAuth: boolean;
  userCoords: { lat: number; lng: number };
  executingProposalId: string | null;
  onRetryMessage: (prompt?: string, targetMode?: AssistantMode) => void;
  onConfirmProposal: (
    msgId: string,
    actions: CalendarActionProposal[],
    taskActions: TaskActionProposal[],
    medicationActions: MedicationActionProposal[],
    creativeActions: CreativeActivityActionProposal[],
    profileUpdates?: Partial<LifeProfile>,
    memoryActions?: MemoryActionProposal[],
    appSettings?: AppSettingsPatch,
    settingsPatchProposal?: SettingsPatchProposal,
    habitActions?: HabitActionProposal[]
  ) => void;
  onCancelProposal: (msgId: string) => void;
}> = ({
  mode,
  visibleMessages,
  loading,
  streamingMsgId,
  streamStatusText,
  scrollContainerRef,
  threadEndRef,
  onScroll,
  language,
  activeLocation,
  lifeProfile,
  currentSettingsSnapshot,
  memoriesCount,
  needsAuth,
  userCoords,
  executingProposalId,
  onRetryMessage,
  onConfirmProposal,
  onCancelProposal,
}) => (
  <div
    ref={scrollContainerRef}
    onScroll={onScroll}
    className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 max-sm:px-3 max-sm:py-3 max-sm:space-y-3"
  >
    {visibleMessages.length === 0 && (
      <div className={`rounded-2xl border ${HAIRLINE} bg-black [html.theme-sun_&]:bg-[#ffffff] p-4 text-xs text-[var(--text-muted)] space-y-1.5 leading-relaxed`}>
        <div className="font-bold text-[var(--text-primary)]">
          {mode === 'maps'
            ? '📍 خرائط الأماكن القريبة (محادثة مستقلة)'
            : mode === 'search'
              ? '🔎 بحث الويب المباشر (محادثة مستقلة)'
              : '💬 شات إيقاع اليوم · Gemini'}
        </div>
        <p className="text-[var(--text-muted)]">
          {mode === 'maps'
            ? 'اسأل عن أقرب مسجد، صيدلية، مطعم أو مكان حول موقعك الحالي — ستحصل على المسافات وروابط خرائط Google مباشرة بدون التأثير على شات المهام.'
            : mode === 'search'
              ? 'ابحث عن الطقس، مواقيت الصلاة، المكملات أو أي معلومة حية مع المصادر الموثقة في سجل مستقل تماماً عن شات التقويم.'
              : 'ابدأ محادثة جديدة مع Gemini لإدارة تقويمك، مهامك، علاجاتك ووزنك بسرعة فورية.'}
        </p>
      </div>
    )}

    {visibleMessages.map((m) => {
      const isStreamingThis = streamingMsgId === m.id;
      const displayProposal = m.pendingProposal;
      return (
        <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
          <article
            className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed transition-colors ${
              m.role === 'user'
                ? 'bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)] text-[var(--text-primary)]'
                : m.error
                  ? 'bg-rose-500/10 border border-rose-500/30 text-rose-200 [html.theme-sun_&]:text-rose-700'
                  : `border ${HAIRLINE} bg-black [html.theme-sun_&]:bg-[#ffffff] text-[var(--text-primary)]`
            }`}
          >
            <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)] mb-1.5">
              <span>
                {m.role === 'user'
                  ? 'أنت'
                  : m.mode === 'maps'
                    ? 'خرائط جوجل · Gemini'
                    : m.mode === 'search'
                      ? 'بحث الويب · Gemini'
                      : 'Gemini · إيقاع اليوم'}
              </span>
              {m.createdAtIso && (
                <span className="font-mono-tabular">
                  {formatIsoTo12h(m.createdAtIso, language, {
                    includeDate: false,
                    timeZone: activeLocation.timeZone || lifeProfile.currentTimeZone || 'Africa/Cairo',
                  })}
                </span>
              )}
            </div>

            <div className="whitespace-pre-wrap break-words">
              {cleanDisplayMessageText(m.text)}
              {isStreamingThis && (
                <span className="inline-block w-1.5 h-3.5 align-middle me-1 bg-[var(--dr-aqua)] animate-pulse" aria-hidden="true" />
              )}
            </div>

            {m.error && m.retryPrompt && (
              <div className="mt-2.5 pt-2 border-t border-rose-500/20 flex items-center justify-between gap-2">
                <span className="text-xs text-rose-300/80">يمكنك إعادة إرسال نفس الرسالة مباشرة</span>
                <GlassButton
                  variant="danger"
                  size="sm"
                  disabled={loading}
                  onClick={() => onRetryMessage(m.retryPrompt, m.mode)}
                  className="whitespace-nowrap"
                >
                  <RefreshCw strokeWidth={1.75} className="w-4 h-4" />
                  <span>إعادة المحاولة</span>
                </GlassButton>
              </div>
            )}

            {m.role === 'model' && !m.error && !isStreamingThis && m.id !== 'welcome-1' && (m.latencyMs || m.memoriesAppliedCount !== undefined || m.cached) && (
              <div className={`mt-2 pt-1.5 border-t ${HAIRLINE} flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] font-mono-tabular`}>
                <div className="flex flex-wrap items-center gap-x-2">
                  <span>معتمد على الدستور و {m.memoriesAppliedCount ?? memoriesCount} ذاكرة</span>
                  {m.cached ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--dr-aqua)]">استجابة مؤقتة فورية</span>
                    </>
                  ) : typeof m.latencyMs === 'number' && m.latencyMs > 0 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{(m.latencyMs / 1000).toFixed(1)} ث</span>
                    </>
                  ) : null}
                </div>
                {m.cached && m.retryPrompt && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onRetryMessage(m.retryPrompt, m.mode)}
                    className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] cursor-pointer disabled:opacity-40 transition-colors"
                    title="توليد رد جديد وتجاوز الذاكرة المؤقتة"
                  >
                    <RefreshCw strokeWidth={1.75} className="w-2.5 h-2.5" />
                    <span>تحديث الرد</span>
                  </button>
                )}
              </div>
            )}

            {m.executionLinks && m.executionLinks.length > 0 && (
              <div className={`mt-2.5 pt-2 border-t ${HAIRLINE} flex flex-wrap gap-2`}>
                {m.executionLinks.map((lnk, i) => (
                  <a key={i} href={lnk.htmlLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-[var(--dr-success)] hover:underline">
                    <span>فتح «{lnk.title}» في Google Calendar</span>
                    <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
                  </a>
                ))}
              </div>
            )}

            {displayProposal && (
              <ProposalConfirmBlock
                msgId={m.id}
                proposal={displayProposal}
                lifeProfile={lifeProfile}
                currentSettingsSnapshot={currentSettingsSnapshot}
                needsAuth={needsAuth}
                language={language}
                executingProposalId={executingProposalId}
                onConfirm={onConfirmProposal}
                onCancel={onCancelProposal}
              />
            )}

            <ChatMessageExtras message={m} visibleMessages={visibleMessages} userCoords={userCoords} />
          </article>
        </div>
      );
    })}

    {loading && !streamingMsgId && (
      <div className="flex justify-end">
        <div className={`rounded-2xl border ${HAIRLINE} bg-black [html.theme-sun_&]:bg-[#ffffff] px-4 py-3 text-xs text-[var(--text-muted)] flex items-center gap-2.5`}>
          <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin text-[var(--dr-aqua)]" />
          <span>{streamStatusText || 'جارٍ الرد وفق دستوري وذاكرتي...'}</span>
        </div>
      </div>
    )}

    <div ref={threadEndRef} />
  </div>
);
