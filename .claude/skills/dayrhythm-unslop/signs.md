# Signs of slop (DayRhythm)

List each sign found with `file:line`. Fix per SKILL.md. Arabic and RTL only.

Adapted from unslop `signs.md` by Damir Sokolovsky ([@heydamir](https://github.com/heydamir/unslop)), CC BY 4.0.

## Surfaces and color

- Hue gradient on card, button, pill or switch (`glass.css` aqua to black) -> flat `#18181B` plus white 15% hairline
- Aqua glow shadow (`0 0 16px -4px rgba(127,255,212,..)`) -> remove
- Sheen sweep on the primary button -> remove, solid `#7FFFD4` with black text
- Pointer spotlight radial wash (`glass-spotlight`) -> remove
- Teal-tinted surfaces and aqua borders (`rgba(5,20,20,..)`, `rgba(127,255,212,0.18)`) -> `#18181B` and white 15%
- Accent on most text (about 128 uses) -> accent only on primary action, selection, now/next figure, active state
- Nine zinc shades plus teal muted -> primary, secondary, muted
- Many border opacities (`white/6`, `/7`, `/8`, `/10`, `/12`, `/15`, `/20`) -> one hairline value

## Type

- `font-bold` (700) in chrome -> 500 or 600
- `leading-none` on Arabic -> `leading-snug` or looser
- Text at 9-10px -> >= 11px Latin, >= 13px Arabic
- Uppercase or `tracking-*` labels -> sentence case, zero tracking
- Mixed digit systems (`ar-EG` dates next to `latn` times, hard-coded `٢٤`) -> one system, `latn`
- Cairo plus Plus Jakarta on everything -> suggestion only, needs approval

## Icons

- Emoji as chrome icon (🌕 🌙 🔕 💬 🔗 💊 🔔 📌) -> lucide, one size, one stroke
- `✓` glued to a label -> lucide `Check` or none
- Icons in many sizes and colors -> one size, text-role color
- User content emoji (`FluentEmoji emojiPair`) -> keep, it is data

## Spacing

- `gap-1.5`, `px-2.5`, `py-2.5`, `px-3.5`, `p-3.5` -> 4px steps
- Rows in one list with different heights -> one height, one gap
- Touch targets under 44px -> 44px hit area, visual may stay smaller
- One-off `mt-[13px]` style values -> scale step

## Copy

- Hard-coded English in Arabic UI (`'Up Next'`) -> language-gated string
- Exclamation, greeting, trailing period on a label -> plain label
- Latin `,` `?` in Arabic text -> `،` `؟`

## Components

- Every control a full pill (`rounded-full` next to `rounded-xl` with no rule) -> radius by size, nested radius
- Glowing active tab (`glass-pill-active`) -> small surface step plus hairline highlight
- Switch with colored glow when on -> flat accent track
- Duplicated fixed-position toast markup (3 copies) -> structural suggestion in report

## Motion

- `animate-pulse` on non-signature elements (hero dot, jump chip, charging icon) -> static
- `transition-all` -> named properties
- Springs on simple UI, `hover:scale` -> one ease-out curve, tiny press scale
- Animating width, height, top, left -> transform and opacity

## Right to left

- `ml-*`, `mr-*`, `left-*`, `right-*`, `text-left`, `text-right` outside a deliberate LTR axis -> logical properties
- Signed number without `<bdi dir="ltr">` -> wrap
- Direction icon not mirrored, or media icon mirrored -> fix per rtl.md
- Fill growing from the wrong edge on a non-LTR control -> inline start

## Not slop, keep

- `dir="ltr"` time scrubbers (deliberate axis)
- Red-sun habit hitting Maghrib staying silent (intended)
- Semantic status colors `--dr-success`, `--dr-warning`, `--dr-danger`
- The now-line pulse (the signature)
