import React, { useState } from 'react';
import { SHORTCUT_SLOTS, TONE_OPTIONS, type StyleTone } from '../../../ai/onboarding/enrollmentScript';
import { getAiAccount, isAiAccount, type AiAccountScope } from '../../../ai/memory/accountScope';
import { normalizePhrase } from '../../../ai/egyptian/normalize';
import { canSaveAlias, saveAlias } from '../../../ai/memory/aliasStore';
import { getStyleTone, setStyleTone } from '../../../ai/memory/styleStore';
import { chipClass } from '../../lifeProfile/SettingsCard';
import { GlassButton } from '../../ui/GlassButton';

export interface StyleDraft {
  tone?: StyleTone;
  /** Keyed by shortcut slot id. */
  phrases: Record<string, string>;
}

/** Writes the draft once, on finish. Every shortcut is checked before the first write. */
export async function saveStyleDraft(draft: StyleDraft, account: AiAccountScope): Promise<boolean> {
  if (!account.uid || !isAiAccount(account)) return false;
  const picked = SHORTCUT_SLOTS
    .map((slot) => ({ phrase: draft.phrases[slot.id]?.trim() ?? '', command: slot.command }))
    .filter((item) => item.phrase);
  const unique = new Set(picked.map((item) => normalizePhrase(item.phrase)));
  if (unique.size !== picked.length || !picked.every((item) => canSaveAlias(item.phrase, item.command))) return false;
  if (draft.tone) setStyleTone(draft.tone);
  for (const { phrase, command } of picked) {
    if (!isAiAccount(account) || !(await saveAlias(phrase, command, 'user'))) return false;
  }
  return true;
}

/** Step 2. The draft stays in this component, so Back leaves nothing behind. */
export const StyleAliasStep: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [account] = useState(getAiAccount);
  const [draft, setDraft] = useState<StyleDraft>(() => ({ tone: getStyleTone(), phrases: {} }));
  const [state, setState] = useState<'edit' | 'saving' | 'failed'>('edit');

  if (!account.uid) {
    return <p className="text-xs text-[var(--text-muted)]">سجّل دخول بحساب جوجل عشان نحفظ أسلوبك.</p>;
  }

  const finish = async () => {
    setState('saving');
    if (await saveStyleDraft(draft, account)) onDone();
    else setState('failed');
  };

  return (
    <div className="space-y-3">
      <div role="group" aria-label="أسلوب الرد" className="flex flex-wrap gap-2">
        {TONE_OPTIONS.map((tone) => (
          <button
            key={tone.id}
            type="button"
            aria-pressed={draft.tone === tone.id}
            onClick={() => setDraft((d) => ({ ...d, tone: tone.id }))}
            className={`${chipClass(draft.tone === tone.id)} !min-h-[44px]`}
          >
            {tone.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-[var(--text-muted)]">اكتب كلمتك لكل اختصار، أو سيبه فاضي.</p>
      {SHORTCUT_SLOTS.map((slot) => (
        <label key={slot.id} className="block space-y-1">
          <span className="text-xs text-ink">{slot.action}</span>
          <input
            type="text"
            maxLength={96}
            value={draft.phrases[slot.id] ?? ''}
            placeholder={slot.hint}
            onChange={(e) => {
              const value = e.target.value;
              setDraft((d) => ({ ...d, phrases: { ...d.phrases, [slot.id]: value } }));
            }}
            className="w-full min-h-[44px] rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 text-base text-ink"
          />
        </label>
      ))}
      <p className="min-h-[20px] text-xs text-amber-400" role="status">
        {state === 'failed' ? 'في اختصار مكرر أو فيه تاريخ. عدّله وجرّب تاني.' : ''}
      </p>
      <GlassButton variant="primary" onClick={() => void finish()} disabled={state === 'saving'} className="w-full">
        حفظ وإنهاء
      </GlassButton>
    </div>
  );
};
