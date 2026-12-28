<div align="center">

<a href="https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest"><img src="./docs/assets/hero-banner.svg" alt="DayRhythm, إيقاع اليوم: the sun on the horizon under an arc marked with the five daily prayers" width="100%"></a>

<h3>Your day already has a rhythm. This app plans around it.</h3>

DayRhythm builds each day from prayer times, daylight and sleep, then fits your tasks around them.<br>
One React 19 and TypeScript core runs inside two purpose-built shells: Java on Android, C# on Windows. No Electron.

[![Latest release](https://img.shields.io/github/v/release/TarekAboElftuoh/-DayRhythm?style=flat-square&label=release&color=0B6E58)](https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0B6E58?style=flat-square)](LICENSE)
![Android: Java WebView](https://img.shields.io/badge/Android-Java%20WebView-0B6E58?style=flat-square)
![Windows: C# WebView2](https://img.shields.io/badge/Windows-C%23%20WebView2-0B6E58?style=flat-square)
![Stack: React 19, TypeScript, Tailwind](https://img.shields.io/badge/stack-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20Tailwind-0B6E58?style=flat-square)

**[Download for Android (APK)](https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest)** &nbsp;·&nbsp; **[Download for Windows (installer)](https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest)**

<sub>Android 8 or newer. The interface is Arabic, right to left.</sub>

</div>

---

<table align="center">
  <tr>
    <td align="center" width="72%"><img src="./docs/assets/preview-desktop.webp" alt="Desktop layout: prayer strip, current activity, habits and schedule"></td>
    <td align="center" width="28%"><img src="./docs/assets/preview-mobile.webp" alt="Mobile layout: current activity, prayer strip and schedule"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Desktop layout</b> · runs in the Windows WebView2 shell</sub></td>
    <td align="center"><sub><b>Mobile layout</b> · RTL glass at 421×926, sized for the OnePlus 12R</sub></td>
  </tr>
</table>

## What makes it different

Most planners start with an empty grid. DayRhythm starts with the sun: Fajr, sunrise, Maghrib and
your bedtime are in place before you add a single task.

<table>
<tr>
<td width="50%" valign="top">

### 🕌 The sun sets the schedule

- Prayer times are **calculated on the device** from your location and the sun's position.
- A **sleep solver** plans the night around Fajr, then looks for a nap or a morning rest when the
  night runs short.
- **Active Sanctuary** quiets other alerts during prayer, sleep and meetings.
- The **Living Horizon** light on the interface shifts through dawn, day, dusk and night.

</td>
<td width="50%" valign="top">

### 📱 A real Android app underneath

- **Exact alarms** come back after a reboot, even before the phone is unlocked.
- Silence rules follow the **Alert Slider**, with separate vibration settings per alert type.
- A **live notification** counts down to what's next. Five widgets and three quick tiles cover the rest.
- **SQLite** on the device, Predictive Back, and an alarm screen that dims itself in a dark room.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🖥️ A real Windows app too

- The **desktop capsule** floats above your work and remembers which monitor you put it on.
- Alerts can fill the **second screen** and leave the main one alone.
- **Screen Shield** warms and dims the display in stages before bedtime.
- Hidden in the tray, the app tells WebView2 to use less memory while **alert timers keep running**.

</td>
<td width="50%" valign="top">

### 🗓️ One timeline for the whole day

- Drag blocks around. When you fall behind, **Cascade Replan** moves what's left past prayers, sleep
  and fixed events. You see a preview first, and one tap undoes it.
- **Habits** can be postponed, or paused for travel, illness, fasting or rest.
- **Water** targets rise on hot days. **Medication** tracks doses and warns when stock runs low.
- Focus sessions, plus an optional **Gemini** assistant that asks before riskier changes.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 💎 Glass, minus the GPU bill

- The glass is drawn with gradients and hairlines: **no `backdrop-filter`, no WebGL**.
- On Android, the app **asks for a 120 Hz display** while you drag.
- Arabic comes first. Western digits sit in `<bdi>`, so times and counts never flip.
- Two themes: true-black AMOLED, and Sun for daylight.

</td>
<td width="50%" valign="top">

### 🔒 Your day stays yours

- Changes **save on the device first**, so planning works offline.
- Back up to **a file or your own Google Drive**.
- Sign in, and settings and alarms sync through Firestore.
- Records merge one by one: **the newest edit wins**, and deleted items stay deleted.

</td>
</tr>
</table>

## How it works

The engines decide what happens and when. The shells do what a web page can't, like ringing on a
locked phone or floating a capsule over the desktop.

```mermaid
flowchart LR
    subgraph CORE["Shared core"]
        direction TB
        ENG["Engines<br/>prayer · sleep · timeline"]
        UI["React 19 interface<br/>Arabic, right to left"]
        ENG <--> UI
    end

    subgraph SHELLS["Native shells"]
        direction TB
        AND["Android · Java<br/>alarms · widgets · silence"]
        WIN["Windows · C#<br/>capsule · second screen"]
    end

    subgraph DATA["Your data"]
        direction TB
        LOCAL[("On the device<br/>web storage · Android SQLite")]
        BACKUP["Backup<br/>file · Google Drive"]
        SYNC["Account sync<br/>Firestore"]
        LOCAL <--> BACKUP
        LOCAL <--> SYNC
    end

    CORE <-->|"JS bridge"| SHELLS
    CORE <-->|"saves here first"| DATA

    classDef core fill:#0B6E58,stroke:#7FFFD4,color:#FFFFFF
    classDef shell fill:#051414,stroke:#7FFFD4,color:#FFFFFF
    classDef data fill:#F7FAFB,stroke:#0B6E58,color:#181A1F
    class ENG,UI core
    class AND,WIN shell
    class LOCAL,BACKUP,SYNC data
    style CORE fill:transparent,stroke:#0B6E58
    style SHELLS fill:transparent,stroke:#0B6E58
    style DATA fill:transparent,stroke:#0B6E58
```

## Under the hood

<details>
<summary><b>Repository Structure &amp; Tech Stack</b></summary>

<br>

```text
src/                    React interface, app state and sync
src/engines/            Prayer, sleep, timeline, hydration and sunlight logic
src/styles/             Design tokens, glass and Living Horizon light
native/android-webkit/  Android shell (Java, WebView)
native/windows-dotnet/  Windows shell (C#, WebView2)
broker/                 Sync broker (Cloudflare Worker)
server/                 Express API (Gemini and Calendar routes)
```

| Layer | Built with |
|---|---|
| Interface | React 19, TypeScript, Tailwind CSS 4, Framer Motion |
| Android | Java, system WebView, SQLite, `AlarmManager` |
| Windows | C# on .NET 10, WebView2 |
| Cloud (optional) | Firebase, Google Drive, Gemini |
| Tooling | Vite, Vitest, Playwright, pnpm |

The broker in `broker/` relays small changes between devices over a WebSocket. It needs its own
Cloudflare deployment; the app works without it.

Design rules live in [DESIGN.md](DESIGN.md), and the full feature map is in [FEATURES.md](FEATURES.md) (Arabic).

</details>

<details>
<summary><b>Quick Start &amp; Development (<code>pnpm</code>)</b></summary>

<br>

You need Node.js 24 and pnpm 10.

```bash
git clone https://github.com/TarekAboElftuoh/-DayRhythm.git DayRhythm
cd DayRhythm
pnpm install --frozen-lockfile
pnpm dev                  # http://localhost:3000
```

Check your changes:

```bash
pnpm exec tsc --noEmit    # types
pnpm exec vitest run      # tests
```

Gemini and Google sign-in need your own keys. Copy `.env.example` to `.env.local` and fill it in.

</details>

## License

- **Source Code:** Licensed under [Apache-2.0](LICENSE). Redistributions must retain the [NOTICE](NOTICE) file.
- **Name, Logos & Brand Identity:** **All Rights Reserved.** The DayRhythm / إيقاع اليوم name, app logo and icons, hero banner, and the `ta13` personal brand mark are not covered by Apache-2.0. Replace them in any public fork or redistribution.
- **Bundled Audio:** Governed by the licenses in [assets/sounds/LICENSES.md](assets/sounds/LICENSES.md).
