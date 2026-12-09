# Arabic RTL rules (DayRhythm)

Where this file differs from the passes in SKILL.md, this file wins. The Override Block in SKILL.md still wins over both.

Adapted from unslop `rtl.md` by Damir Sokolovsky ([@heydamir](https://github.com/heydamir/unslop)), CC BY 4.0. Arabic only.

## Direction

- Root is `<html lang="ar" dir="rtl">` (already set in `index.html`). Do not remove.
- Logical properties everywhere: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`, `rounded-s-*`, `inset-inline-*`, `border-s`.
- Hard `left`, `right`, `ml-*`, `mr-*`, `pl-*`, `pr-*`, `text-left`, `text-right` are bugs unless the element is a deliberate LTR axis.
- Never mirror a whole container with `scaleX(-1)`: it mirrors text.
- Progress bars, steppers and fills grow from the inline start (right in RTL) unless the control is a deliberate LTR axis.

### Deliberate LTR axes in DayRhythm

- `TimeScrubber.tsx` and `CreateEventTimePicker.tsx` set `dir="ltr"` on the time track: time reads left to right. Their `left-0` fills are consistent with that. Do not convert. If the user wants an RTL time axis, that is a product decision, not a polish fix.
- Clock digits and times stay LTR via `<bdi dir="ltr">`.

## Icons

- Mirror direction icons only: back, forward, chevrons, next, undo, redo, reply, sidebar toggle. Use `[dir="rtl"] .icon-directional { transform: scaleX(-1) }` on the icon, or the opposite icon.
- Do not mirror: clock, check, search, play, pause, media controls, phone, downward arrows, logos.

## Mixed text

- Latin words, numbers, emails, URLs, code inside Arabic copy: wrap in `<bdi>`.
- Signed numbers and changes (`+12%`, `-3`): `<bdi dir="ltr">`.
- User-typed names and titles: `<bdi>`. Put `dir="auto"` on inline elements only, never on cells or blocks.
- Email, URL, phone and code inputs: `dir="ltr"` with `text-align: end`.

## Numbers

- One digit system on the whole screen: Western `latn` (0-9). This matches the mono clock, times and Hijri dates already in the app.
- Format dates through `Intl.DateTimeFormat('ar-EG', { ..., numberingSystem: 'latn' })` or `'ar-EG-u-nu-latn'`. Never hand-build strings.
- Hard-coded Arabic-Indic digits (`٢٤`) become Western.
- `tabular-nums` on every figure. Figures in a column align to the end edge.
- 12-hour clock with Arabic period labels, 5-minute grid.

## Type

- Letter spacing on Arabic is always 0, including display text. Any tracking breaks joined letters.
- No Arabic italic, no fake bold. Use real weights (400, 500, 600).
- No uppercase or tracked-label treatment on Arabic: no `uppercase`, no `tracking-*`.
- Arabic looks smaller than Latin at the same size: body 15-17px, captions >= 13px. Latin captions >= 11px.
- Line height: body 1.6-1.8, headings 1.3-1.4. No `leading-none` on Arabic text. Latin-only figures may use `leading-none`.
- No justified short UI text, no tatweel.
- Current families: Cairo (Arabic), Plus Jakarta Sans (Latin), JetBrains Mono (figures). A move to IBM Plex Sans Arabic + IBM Plex Sans + Plex Mono is a suggestion that needs user approval. Do not swap on your own.

## Copy

- Arabic punctuation: `،` `؛` `؟`. No space before, one space after. Quotes `«»`, chosen once.
- No exclamation marks, no greeting headlines, no trailing period on labels and buttons.
- Short labels: `بحث`, not a sentence.
- One register, Modern Standard Arabic. No translated-from-English word order.
- No Arabic hype words. Say what the thing does.
- No English fallback strings inside Arabic screens unless gated by the language switch.

## Scripture and prayer text

- Quranic text, adhkar and prayer names are copied exactly from a verified source, never rewritten or shortened.
- No gradient, glow, outline or animation on scripture.
- Prayer names keep the app's existing strings. Never touch `adhanMinutes` or `prayerDurations`.

## Safe areas and mobile

- Viewport target 421x926. Keep a 28px edge gesture guard on both inline edges.
- Touch targets >= 44x44px. Keep Predictive Back and safe-area insets.
- No heavy `backdrop-filter`.
