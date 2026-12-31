import { clampSunMinutes, SUN_SESSION_MAX_MINUTES, SUN_SESSION_MIN_MINUTES } from '../../engines/sunlight/sunlightSettings';
import type { LifeProfile, SettingsDiffItem, SunlightSettingsPatch } from '../../types/dayrhythm';
import { isAlarmFamily, VIBRATE_FAMILY_CHIPS } from '../vibrateSoundFamilies';
import * as H from './helpers';
import type { SettingsValidationCtx } from './helpers';
import { applyDeviceExtrasSection } from './deviceExtras';

const onOff = (v: boolean) => (v ? 'مفعّل' : 'متوقف');
const NAP_LABELS = { nap_25: 'قيلولة 25 د', skip: 'بدون قيلولة', after_work: 'بعد العمل' };
const PAUSE_LABELS = { travel: 'سفر', illness: 'مرض', fasting: 'صيام', rest: 'راحة' };
const SESSION_LABELS = { morning: 'ضوء الشروق', noon: 'شمس الظهيرة', evening: 'شمس العصر' };
const SKIN_LABELS = { fair: 'فاتحة', wheat: 'قمحية', dark: 'داكنة' };
const EXPOSURE_LABELS = { auto: 'تلقائي', face_hands: 'الوجه واليدان', arms_light: 'الذراعان' };
const VIEW_LABELS = { grid: 'شبكة', list: 'قائمة' };

const familyNames = (ids: readonly string[]) =>
  ids.map((id) => VIBRATE_FAMILY_CHIPS.find((c) => c.id === id)?.labelAr ?? id).join('، ') || 'لا شيء';

function addDiff(ctx: SettingsValidationCtx, key: string, labelAr: string, before: string, after: string, alarms = false): void {
  if (before === after) return;
  const item: SettingsDiffItem = { key, labelAr, beforeDisplay: before, afterDisplay: after };
  ctx.diffs.push(item);
  if (alarms) ctx.affectsAlarms = true;
}

function setProfile<K extends keyof LifeProfile>(ctx: SettingsValidationCtx, key: K, value: LifeProfile[K]): void {
  ctx.profilePatch[key] = value;
  Object.assign(ctx.normalizedPatch, { [key]: value });
}

function applyProfileExtras(ctx: SettingsValidationCtx): void {
  const { sanitizedRaw: raw, currentProfile: cur } = ctx;
  if (raw.enableWakeAlarm !== undefined) {
    const v = raw.enableWakeAlarm;
    if (typeof v !== 'boolean') ctx.errors.push('منبه الاستيقاظ يجب أن يكون true أو false.');
    else {
      setProfile(ctx, 'enableWakeAlarm', v);
      addDiff(ctx, 'enableWakeAlarm', 'منبه الاستيقاظ', onOff(cur.enableWakeAlarm ?? true), onOff(v), true);
    }
  }
  if (raw.workDayNapPolicy !== undefined) {
    const v = raw.workDayNapPolicy;
    if (v !== 'nap_25' && v !== 'skip' && v !== 'after_work') ctx.errors.push('سياسة قيلولة العمل غير صالحة.');
    else {
      setProfile(ctx, 'workDayNapPolicy', v);
      addDiff(ctx, 'workDayNapPolicy', 'قيلولة أيام العمل', NAP_LABELS[cur.workDayNapPolicy ?? 'nap_25'], NAP_LABELS[v], true);
    }
  }
  if (raw.sunnahNapMin !== undefined) {
    const v = raw.sunnahNapMin;
    if (v !== 0 && v !== 20) ctx.errors.push('قيلولة السنة تكون 0 أو 20 دقيقة.');
    else {
      setProfile(ctx, 'sunnahNapMin', v);
      addDiff(ctx, 'sunnahNapMin', 'قيلولة السنة', `${cur.sunnahNapMin ?? 0} د`, `${v} د`, true);
    }
  }
  if (raw.habitPause !== undefined) {
    const describe = (p: LifeProfile['habitPause']) => (p ? `${PAUSE_LABELS[p.kind]} ${p.startDate} – ${p.endDate}` : 'لا يوجد');
    const v = raw.habitPause;
    let next: LifeProfile['habitPause'] | undefined;
    if (v === null || (H.isPlainRecord(v) && v.kind === 'none')) next = null;
    else if (H.isPlainRecord(v)) {
      const { kind, startDate, endDate } = v;
      if ((kind === 'travel' || kind === 'illness' || kind === 'fasting' || kind === 'rest')
        && typeof startDate === 'string' && typeof endDate === 'string'
        && H.isValidIsoDate(startDate) && H.isValidIsoDate(endDate) && startDate <= endDate) next = { kind, startDate, endDate };
    }
    if (next === undefined) ctx.errors.push('إيقاف العادات يحتاج نوعاً وتاريخ بداية ونهاية صحيحين.');
    else {
      setProfile(ctx, 'habitPause', next);
      addDiff(ctx, 'habitPause', 'إيقاف العادات', describe(cur.habitPause), describe(next), true);
    }
  }
  if (raw.ringPauseSeconds !== undefined) {
    const v = raw.ringPauseSeconds;
    if (!H.isFiniteNumber(v) || v < 1 || v > 6) ctx.errors.push('الفاصل بين الرنات من 1 إلى 6 ثوانٍ.');
    else {
      const next = Math.round(v * 2) / 2;
      setProfile(ctx, 'ringPauseSeconds', next);
      addDiff(ctx, 'ringPauseSeconds', 'الفاصل بين الرنات', `${cur.ringPauseSeconds ?? 2} ث`, `${next} ث`, true);
    }
  }
  if (raw.vibrateSoundFamilies !== undefined) {
    const v = raw.vibrateSoundFamilies;
    if (!Array.isArray(v) || !v.every(isAlarmFamily)) ctx.errors.push('قائمة أصوات وضع الاهتزاز غير صالحة.');
    else {
      // Family selection replaces the whole list. Preserve the user's prayer choices.
      const protectedFamily = (id: string) => ['fajr', 'prayer', 'adhan'].includes(id);
      const current = cur.vibrateSoundFamilies ?? ['wake', 'fajr'] as const;
      const next = [...new Set([...v.filter((id) => !protectedFamily(id)), ...current.filter(protectedFamily)])];
      setProfile(ctx, 'vibrateSoundFamilies', next);
      addDiff(ctx, 'vibrateSoundFamilies', 'أصوات وضع الاهتزاز', familyNames(cur.vibrateSoundFamilies ?? ['wake', 'fajr']), familyNames(next), true);
    }
  }
}

function applySunlight(ctx: SettingsValidationCtx): void {
  const raw = ctx.sanitizedRaw.sunlightSettings;
  if (raw === undefined) return;
  const bad = () => ctx.errors.push('إعدادات الشمس غير صالحة.');
  if (!H.isPlainRecord(raw)) return void bad();
  const cur = ctx.context?.sunlightSettings;
  const out: SunlightSettingsPatch = {};
  const diff = (key: string, label: string, before: string, after: string) =>
    addDiff(ctx, `sunlightSettings.${key}`, label, before, after, true);
  if (raw.enabled !== undefined) {
    if (typeof raw.enabled !== 'boolean') return void bad();
    out.enabled = raw.enabled;
    diff('enabled', 'تنبيهات الشمس', cur ? onOff(cur.enabled) : '—', onOff(raw.enabled));
  }
  if (raw.leadMinutes !== undefined) {
    const v = raw.leadMinutes;
    if (!H.isFiniteNumber(v) || v < 0 || v > 15) return void bad();
    out.leadMinutes = Math.round(v);
    diff('leadMinutes', 'تنبيه الشمس المسبق', cur ? `${cur.leadMinutes} د` : '—', `${out.leadMinutes} د`);
  }
  if (raw.skinTone !== undefined) {
    const v = raw.skinTone;
    if (v !== 'fair' && v !== 'wheat' && v !== 'dark') return void bad();
    out.skinTone = v;
    diff('skinTone', 'لون البشرة', cur ? SKIN_LABELS[cur.skinTone] : '—', SKIN_LABELS[v]);
  }
  if (raw.exposureMode !== undefined) {
    const v = raw.exposureMode;
    if (v !== 'auto' && v !== 'face_hands' && v !== 'arms_light') return void bad();
    out.exposureMode = v;
    diff('exposureMode', 'نمط التعرض', cur ? EXPOSURE_LABELS[cur.exposureMode] : '—', EXPOSURE_LABELS[v]);
  }
  if (raw.sessions !== undefined) {
    if (!H.isPlainRecord(raw.sessions)) return void bad();
    for (const id of ['morning', 'noon', 'evening'] as const) {
      const s = raw.sessions[id];
      if (s === undefined) continue;
      if (!H.isPlainRecord(s)) return void bad();
      const next: NonNullable<SunlightSettingsPatch['sessions']>[typeof id] = {};
      const was = cur?.sessions[id];
      for (const flag of ['enabled', 'autoDuration'] as const) {
        const v = s[flag];
        if (v === undefined) continue;
        if (typeof v !== 'boolean') return void bad();
        next[flag] = v;
        const label = flag === 'enabled' ? SESSION_LABELS[id] : `${SESSION_LABELS[id]}: مدة تلقائية`;
        diff(`${id}.${flag}`, label, was ? onOff(was[flag]) : '—', onOff(v));
      }
      const minutes = s.customMinutes;
      if (minutes !== undefined) {
        if (!H.isFiniteNumber(minutes) || minutes < 1 || minutes > 60) return void bad();
        next.customMinutes = clampSunMinutes(id, minutes);
        if (next.customMinutes !== Math.round(minutes)) {
          ctx.warnings.push(`تم ضبط ${SESSION_LABELS[id]} إلى ${next.customMinutes} د (النطاق ${SUN_SESSION_MIN_MINUTES}–${SUN_SESSION_MAX_MINUTES[id]}).`);
        }
        diff(`${id}.customMinutes`, `${SESSION_LABELS[id]}: المدة`, was ? `${was.customMinutes} د` : '—', `${next.customMinutes} د`);
      }
      out.sessions = { ...out.sessions, [id]: next };
    }
  }
  if (Object.keys(out).length === 0) return;
  ctx.sunlightPatchOut = out;
  ctx.normalizedPatch.sunlightSettings = out;
}

function applyTimeline(ctx: SettingsValidationCtx): void {
  const { timelineView, showSystemEvents } = ctx.sanitizedRaw;
  const cur = ctx.context?.timeline;
  if (timelineView !== undefined) {
    if (timelineView !== 'grid' && timelineView !== 'list') ctx.errors.push('عرض الجدول يكون grid أو list.');
    else {
      ctx.timelinePatchOut = { ...ctx.timelinePatchOut, timelineView };
      ctx.normalizedPatch.timelineView = timelineView;
      addDiff(ctx, 'timelineView', 'عرض الجدول', cur ? VIEW_LABELS[cur.timelineView] : '—', VIEW_LABELS[timelineView]);
    }
  }
  if (showSystemEvents !== undefined) {
    if (typeof showSystemEvents !== 'boolean') ctx.errors.push('إظهار أحداث النظام يكون true أو false.');
    else {
      ctx.timelinePatchOut = { ...ctx.timelinePatchOut, showSystemEvents };
      ctx.normalizedPatch.showSystemEvents = showSystemEvents;
      addDiff(ctx, 'showSystemEvents', 'أحداث النظام في الجدول', cur ? onOff(cur.showSystemEvents) : '—', onOff(showSystemEvents));
    }
  }
}

export function applyRhythmExtrasSection(ctx: SettingsValidationCtx): void {
  applyProfileExtras(ctx);
  applySunlight(ctx);
  applyTimeline(ctx);
  applyDeviceExtrasSection(ctx);
}
