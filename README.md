<div align="center">

<a href="https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest"><img src="./docs/assets/hero-banner.svg" alt="DayRhythm, إيقاع اليوم: the sun on the horizon under an arc marked with the five daily prayers" width="100%"></a>

<h3>Your day already has a rhythm. This app plans around it.</h3>

DayRhythm builds each day from prayer times, daylight and sleep, then fits your tasks around them.<br>
One React 19 and TypeScript core runs inside two purpose-built shells: Java on Android, C# on Windows. No Electron.

<a href="https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest/download/DayRhythm-OnePlus12R.apk"><img src="https://img.shields.io/badge/Download_for_Android-0B6E58?style=for-the-badge&logo=android&logoColor=white" alt="Download for Android" height="36"></a>
&nbsp;
<a href="https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest/download/DayRhythm-Setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-0B6E58?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTIgMmg5LjV2OS41MDBIMnpNMTIuNTAwIDJIMjJ2OS41MDBoLTkuNTAwek0yIDEyLjUwMGg5LjUwMFYyMkgyek0xMi41MDAgMTIuNTAwSDIyVjIyaC05LjUwMHoiLz48L3N2Zz4%3D" alt="Download for Windows" height="36"></a>

<sub>Android 8 or newer, or Windows with WebView2. The interface is Arabic, right to left.</sub>

[![Latest release](https://img.shields.io/github/v/release/TarekAboElftuoh/-DayRhythm?style=flat-square&label=release&labelColor=051414&color=0B6E58)](https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0B6E58?style=flat-square&labelColor=051414)](LICENSE)

</div>

<p align="center">
<img src="./docs/assets/preview-desktop.webp" alt="Desktop layout: prayer strip, current activity, habits and schedule" width="76%">
<img src="./docs/assets/preview-mobile.webp" alt="Mobile layout: current activity, prayer strip and schedule" width="21.6%">
<br>
<sub>The same day in the <b>desktop layout</b> and the <b>mobile layout</b>, in true-black AMOLED.</sub>
</p>

## What makes it different

Most planners start with an empty grid. DayRhythm starts with the sun: Fajr, sunrise, Maghrib and
your bedtime are in place before you add a single task.

<table>
<tr>
<td width="50%" valign="top">

### The sun sets the schedule

- Prayer times are **calculated on the device** from your location and the sun's position.
- A **sleep solver** plans the night around Fajr, then looks for a nap when the night runs short.
- **Active Sanctuary** quiets other alerts during prayer, sleep and meetings.

<br>

</td>
<td width="50%" valign="top">

### One timeline for the whole day

- Fall behind, and **Cascade Replan** moves what's left past prayers, sleep and fixed events. Preview first, undo in one tap.
- **Habits** can be postponed, or paused for travel, illness, fasting or rest.
- **Water** targets rise on hot days. **Medication** warns when stock runs low.

<br>

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">

### A real Android app underneath

- **Exact alarms** come back after a reboot, even before the phone is unlocked.
- Silence rules follow the **Alert Slider**, with separate vibration per alert type.
- A **live notification** counts down to what's next, beside five widgets and three quick tiles.

<br>

</td>
<td width="50%" valign="top">

### A real Windows app too

- The **desktop capsule** floats above your work and remembers its monitor.
- Alerts can fill the **second screen** and leave the main one alone.
- **Screen Shield** warms and dims the display in stages before bedtime.

<br>

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">

### Glass, minus the GPU bill

- Drawn with gradients and hairlines: **no `backdrop-filter`, no WebGL**.
- The **Living Horizon** light shifts through dawn, day, dusk and night.
- Two themes: true-black **AMOLED**, and **Sun** for daylight.

<br>

</td>
<td width="50%" valign="top">

### Your day stays yours

- Changes **save on the device first**, so planning works offline.
- Back up to **a file or your own Google Drive**.
- Sign in to sync settings and alarms. **The newest edit wins**, and deleted items stay deleted.

<br>

</td>
</tr>
</table>

An optional **Gemini** assistant can plan with you, and asks before riskier changes.

## How it works

The engines decide what happens and when. The shells do what a web page can't, like ringing on a
locked phone or floating a capsule over the desktop.

```mermaid
flowchart TB
    AND["<b>Android shell</b><br/>Java, WebView"]
    WIN["<b>Windows shell</b><br/>C#, WebView2"]
    CORE["<b>Shared core</b><br/>React 19 interface<br/>prayer, sleep and timeline engines"]
    LOCAL[("<b>On the device</b><br/>saved here first")]
    BACKUP["<b>Backup</b><br/>file or Google Drive"]
    SYNC["<b>Account sync</b><br/>Firestore"]

    AND <-->|"JS bridge"| CORE
    WIN <-->|"JS bridge"| CORE
    CORE <--> LOCAL
    LOCAL <-.->|"optional"| BACKUP
    LOCAL <-.->|"optional"| SYNC

    classDef core fill:#0B6E58,stroke:#7FFFD4,color:#FFFFFF
    classDef shell fill:#051414,stroke:#7FFFD4,color:#FFFFFF
    classDef data fill:#F7FAFB,stroke:#0B6E58,color:#181A1F
    class CORE core
    class AND,WIN shell
    class LOCAL,BACKUP,SYNC data
```

## Under the hood

<details>
<summary><b>Repository structure and tech stack</b></summary>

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
<summary><b>Quick start and development</b></summary>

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
