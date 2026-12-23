/** Fixed text of the two-minute onboarding (plan P6.5). */
import type { LearnedCommand } from '../memory/aliasStore';
import type { setStyleTone } from '../memory/styleStore';

export interface EnrollPhrase {
  text: string;
  /** Said from about 1.5 m, so the profile also covers a phone across the room. */
  far?: boolean;
}

export const ENROLL_PHRASES: readonly EnrollPhrase[] = [
  { text: 'يا إيقاع اليوم، تم خلاص' },
  { text: 'إيقاف المنبه دلوقتي' },
  { text: 'تأجيل المنبه عشر دقايق' },
  { text: 'تم خلاص، شربت الميه', far: true },
  { text: 'إيقاف المنبه، صحيت خلاص' },
  { text: 'تأجيل المنبه شوية كمان', far: true },
];

export type StyleTone = Parameters<typeof setStyleTone>[0];

export const TONE_OPTIONS: ReadonlyArray<{ id: StyleTone; label: string }> = [
  { id: 'masri_short', label: 'مصري مختصر' },
  { id: 'masri_warm', label: 'مصري ودود' },
  { id: 'fusha_short', label: 'فصحى مختصرة' },
];

export interface ShortcutSlot {
  id: string;
  action: string;
  hint: string;
  command: LearnedCommand;
}

const confirmed = (args: LearnedCommand['args']): LearnedCommand => ({ tool: 'confirmed_proposal', args });

export const SHORTCUT_SLOTS: readonly ShortcutSlot[] = [
  { id: 'water', action: 'تسجيل كوباية ميه', hint: 'مثال: بلّيت ريقي',
    command: confirmed({ hydrationActions: [{ operation: 'add_cups', cups: 1 }] }) },
  { id: 'undo', action: 'رجوع آخر كوباية', hint: 'مثال: غلطت في الميه',
    command: confirmed({ hydrationActions: [{ operation: 'undo_last' }] }) },
  { id: 'focus', action: 'تركيز 25 دقيقة', hint: 'مثال: يلا شغل',
    command: confirmed({ focusActions: [{ operation: 'start', minutes: 25 }] }) },
  { id: 'shield', action: 'تشغيل الدرع', hint: 'مثال: قفل الدوشة',
    command: confirmed({ shieldActions: [{ operation: 'enable' }] }) },
];
