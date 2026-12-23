import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { getAiAccount, subscribeAiAccount } from '../../../ai/memory/accountScope';
import { aiRequest, aiSend, getAiCaps } from '../../../ai/native/aiBridge';
import { ConfirmFooter } from '../../ui/ConfirmFooter';
import { GlassButton } from '../../ui/GlassButton';
import { AiOnboardingSheet } from './AiOnboardingSheet';
import { HOST_COPY, PACK_CATALOG } from './packCopy';

const VOICE_COMING_SOON = PACK_CATALOG.some((meta) => meta.packId === 'voice-owner' && meta.comingSoon);

const currentUid = () => getAiAccount().uid;

/** Voice and style setup for the signed-in account; all of it resets when the account changes. */
export const VoiceprintCard: React.FC<{ voicePackReady: boolean }> = ({ voicePackReady }) => {
  const uid = useSyncExternalStore(subscribeAiAccount, currentUid, currentUid);
  return <VoiceprintCardBody key={uid} uid={uid} voicePackReady={voicePackReady} />;
};

const VoiceprintCardBody: React.FC<{ uid: string; voicePackReady: boolean }> = ({ uid, voicePackReady }) => {
  const [engine, setEngine] = useState(false);
  const [enrolled, setEnrolled] = useState(false);
  const [open, setOpen] = useState(false);
  // Counts opens: each one mounts a fresh sheet at the first step.
  const [visit, setVisit] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const available = Boolean(uid) && !VOICE_COMING_SOON && voicePackReady && engine;

  useEffect(() => {
    if (VOICE_COMING_SOON) return;
    const controller = new AbortController();
    void getAiCaps({ signal: controller.signal }).then((res) => {
      if (res.ok) setEngine(res.data.engines.voiceprint);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!available || open) return;
    const controller = new AbortController();
    void aiRequest('vp.status', {}, { uid, signal: controller.signal }).then((res) => {
      if (res.ok) setEnrolled(res.data.ready);
    });
    return () => controller.abort();
  }, [available, open, uid]);

  const remove = () => {
    aiSend('vp.clear', {}, { uid });
    setConfirming(false);
    setEnrolled(false);
  };

  return (
    <div className="space-y-2 rounded-xl border border-hairline px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="dr-phone-body text-xs font-semibold text-ink">صوتك وأسلوبك</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {!uid ? 'سجّل دخول بحساب جوجل الأول'
              : VOICE_COMING_SOON ? `بصمة الصوت ${HOST_COPY.comingSoon}`
              : enrolled ? 'بصمة صوتك جاهزة' : 'لسه ما سجلتش صوتك'}
          </p>
        </div>
        <GlassButton size="sm" disabled={!uid} onClick={() => { setVisit((n) => n + 1); setOpen(true); }}>إعداد</GlassButton>
        {available && enrolled && !confirming && (
          <GlassButton size="sm" variant="danger" onClick={() => setConfirming(true)}>حذف البصمة</GlassButton>
        )}
      </div>
      {confirming && (
        <ConfirmFooter
          onCancel={() => setConfirming(false)}
          onConfirm={remove}
          tone="danger"
          labels={{ idle: 'حذف البصمة', pending: HOST_COPY.confirmDeletePending }}
        />
      )}
      {visit > 0 && <AiOnboardingSheet key={visit} open={open} voiceAvailable={available} onClose={() => setOpen(false)} />}
    </div>
  );
};
