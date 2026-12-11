# Arabic RTL Rules (DayRhythm)

Overrides SKILL.md passes; Override Block wins. Adapted from unslop `rtl.md` by Damir Sokolovsky (@heydamir), CC BY 4.0.

- **Direction**: keep `<html lang="ar" dir="rtl">`; logical CSS (`ms/me/ps/pe/start/end/text-start/rounded-s/inset-inline/border-s`); never `scaleX(-1)` a container; fills grow from inline start. Keep `dir="ltr"` axes on `TimeScrubber.tsx` and `CreateEventTimePicker.tsx`.
- **Icons**: mirror directional icons only (back/forward/chevrons/next/undo/redo/reply/sidebar) via `[dir="rtl"] .icon-directional { transform: scaleX(-1) }`. Never mirror clock/check/search/media/phone/down-arrows/logos.
- **Mixed text & Digits**: wrap Latin/numbers/URLs/code/names in `<bdi>` (`<bdi dir="ltr">` for signed numbers/times; `dir="auto"` inline only); LTR inputs get `text-align: end`. Western `latn` only (`Intl.DateTimeFormat('ar-EG', { ..., numberingSystem: 'latn' })`), `tabular-nums`, end-aligned, no Arabic-Indic (`٢٤`).
- **Type, Copy & Scripture**: Ar body 15-17px, captions >=13px (Lat >=11px), line-height 1.6-1.8 body / 1.3-1.4 headings, no justified text or tatweel; Arabic `،` `؛` `؟` `«»`. Exact verified Quranic/adhkar/prayer text with zero glow/gradient/animation.
