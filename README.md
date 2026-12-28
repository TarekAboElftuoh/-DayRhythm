<div align="center">

<a href="https://github.com/TarekAboElftuoh/DayRhythm/releases/latest"><img src="./docs/assets/hero-banner.svg" alt="DayRhythm, إيقاع اليوم: the sun on the horizon under an arc marked with the five daily prayers" width="100%"></a>

<h3>Your day already has a rhythm. This app plans around it.</h3>

DayRhythm builds each day from prayer times, daylight and sleep, then fits your tasks around them.<br>
One React 19 and TypeScript core, two native shells: Java on Android, C# on Windows. No Electron.

<a href="https://github.com/TarekAboElftuoh/DayRhythm/releases/latest/download/DayRhythm-OnePlus12R.apk"><img src="https://img.shields.io/badge/Download_for_Android-0B6E58?style=for-the-badge&logo=android&logoColor=white" alt="Download for Android" height="36"></a>
&nbsp;
<a href="https://github.com/TarekAboElftuoh/DayRhythm/releases/latest/download/DayRhythm-Setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-0B6E58?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTIgMmg5LjV2OS41MDBIMnpNMTIuNTAwIDJIMjJ2OS41MDBoLTkuNTAwek0yIDEyLjUwMGg5LjUwMFYyMkgyek0xMi41MDAgMTIuNTAwSDIyVjIyaC05LjUwMHoiLz48L3N2Zz4%3D" alt="Download for Windows" height="36"></a>

<sub>Android 8 or newer, or Windows with WebView2. The interface is Arabic, right to left.</sub>

[![Latest release](https://img.shields.io/github/v/release/TarekAboElftuoh/DayRhythm?style=flat-square&label=release&labelColor=10231F&color=0B6E58)](https://github.com/TarekAboElftuoh/DayRhythm/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0B6E58?style=flat-square&labelColor=10231F)](LICENSE)

</div>

<br>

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

Prayer times are **calculated on the device** from your location and the sun's position.

A **sleep solver** plans the night around Fajr, then looks for a nap when the night runs short.

**Active Sanctuary** quiets other alerts during prayer, sleep and meetings.

<p></p>

</td>
<td width="50%" valign="top">

### One timeline for the whole day

Fall behind, and **Cascade Replan** moves what's left past prayers, sleep and fixed events. Preview first, undo in one tap.

**Habits** can be postponed, or paused for travel, illness, fasting or rest.

**Water** targets rise on hot days. **Medication** warns when stock runs low.

<p></p>

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">

### A real Android app underneath

**Exact alarms** come back after a reboot, even before the phone is unlocked.

Silence rules follow the **Alert Slider**, with separate vibration per alert type.

A **live notification** counts down to what's next, beside five widgets and three quick tiles.

<p></p>

</td>
<td width="50%" valign="top">

### A real Windows app too

The **desktop capsule** floats above your work and remembers its monitor.

Alerts can fill the **second screen** and leave the main one alone.

**Screen Shield** warms and dims the display in stages before bedtime.

<p></p>

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">

### Glass, minus the GPU bill

Drawn with gradients and hairlines, with **no WebGL** and no `backdrop-filter`.

The **Living Horizon** light shifts through dawn, day, dusk and night.

Two themes: true-black **AMOLED**, and **Sun** for daylight.

<p></p>

</td>
<td width="50%" valign="top">

### Your day stays yours

Changes **save on the device first**, so planning works offline.

Back up to **a file or your own Google Drive**.

Sign in to sync settings and alarms. **The newest edit wins**, and deleted items stay deleted.

<p></p>

</td>
</tr>
</table>

## Everything it does

### Look and feel
- **Living Horizon** light that follows dawn, day, dusk and night, plus a soft ambient light on glass surfaces.
- **AMOLED** and **Sun** themes, with an option to switch between them by daylight.
- Arabic-first, right-to-left layout with a 12-hour clock, 5-minute time steps and Western digits.
- Sheet light sweeps, smooth reveals and reduced-motion support.
- A choice of app logos.

### Prayer, sleep and sun
- Prayer times calculated from your location, with adjustable adhan and prayer durations.
- **Active Sanctuary** and a timed **meeting mode** (vibrate or silent) hold back interruptions.
- A sleep solver for short and long nights, naps and waking before Fajr.
- **Fasting** support: weekly fast days, Ramadan and white days, suhoor timing, and a prompt before Arafah and Ashura.
- Sunlight sessions with reminders, adjusted for skin tone and exposure.
- **Travel mode** and a low-energy "quiet day" for when the usual plan doesn't fit.

### Timeline and scheduling
- Today and tomorrow on one time grid, with prayers, sleep, events, tasks, habits and doses.
- Move items by drag or keyboard, and edit any block in its own sheet.
- Tap a free gap to add a task, event or habit.
- **Cascade Replan** previews the new plan and can push overflow to tomorrow.
- Shift flexible items by a set number of minutes, or show and hide system times from the filter bar.
- A tray for items that don't have a slot yet.
- **Google Calendar** events: read them, and add, edit or delete them from the app.

### Tasks and lists
- Custom lists alongside a permanent general list.
- Notes, subtasks, priority, deadlines and durations, or a time tied to a prayer.
- Weekly, monthly or interval repeats, counted by date or from completion.
- Scrub controls for time and length; one-tap defer to tomorrow or another day.
- Sort and filter by due date, priority or newest.
- A morning card for triaging what carried over from yesterday.
- A bar comparing today's planned task time with the free time left before bed.
- When the same task changes on two devices, the newest edit wins.

### Habits, water and medication
- Habits repeat daily, weekly, every other week or every few days.
- A radial dial sets the time; a habit can also stick to a prayer or wake-up time.
- Skip one habit for today, or pause all habits with a reason and an end date.
- A separate card for hobbies and creative activities.
- Water goals from height and weight, spread around prayers and fasting, with extra on hot days.
- Medication doses, a 14-day adherence strip, refill forecasts and low-stock alerts.

### Focus, alerts and undo
- A **focus timer** with breaks, which can attach to a task or habit from today's plan.
- It warns before a session runs into another commitment, and asks what to count if you step away.
- A sound per alert type, with repeat, snooze and preview settings.
- Undo for recent changes, including shake to undo on the phone.

### AI assistant (optional)
- **Gemini** chat by text or voice, about your day or anything else.
- It proposes changes to tasks, habits, medication, calendar and settings. You confirm before they apply.
- Web search and nearby-place lookup.
- Saved memories that you can review, edit and delete.

### Sync and backup
- Works offline and saves on the device first.
- Optional sign-in syncs through Firestore.
- Automatic backup to your Google Drive app folder, or export and import a JSON file.
- Restore by **merge** or **replace**; a local safety copy is made first.

### On Android
- Full-screen alarms over the lock screen, with flip-to-snooze and dimming in a dark room.
- Optional voice replies to a ringing alarm: done, snooze or dismiss. Medication stays button-only.
- Five home-screen widgets, three Quick Settings tiles, app shortcuts and a floating quick panel.
- Share or select text in another app to capture it as a task.
- A **charge-limit alert** (90% by default) that also works with the app closed.
- **Screen Shield** for bedtime; some effects need a one-time ADB permission.
- Predictive Back, and a permissions checklist for reliable alarms.

### On Windows
- A tray app with optional start with Windows.
- A capsule in horizontal or vertical layout, three sizes, with water and dose actions in its menu.
- The capsule shows your phone's battery, and hides during presentation mode.
- Alerts as a corner card or full screen on a second monitor.
- Screen Shield with warmth, dimming and grayscale stages.

### Settings and updates
- Shared sections for the day, prayer, sleep, body, alerts, location, Gemini and account.
- Separate device pages: phone hardware and permissions on Android, capsule and system options on Windows.
- In-app updates from GitHub Releases, checked against a signed manifest.

## How it works

The engines decide what happens and when. The shells do what a web page can't, like ringing on a
locked phone or floating a capsule over the desktop.

```mermaid
flowchart TB
    AND["<b>Android</b><br/>Java, WebView"]
    WIN["<b>Windows</b><br/>C#, WebView2"]
    CORE["<b>Shared core</b><br/>React 19 UI<br/>prayer, sleep,<br/>timeline engines"]
    LOCAL[("<b>On the device</b><br/>saved here first")]
    COPIES["<b>Optional copies</b><br/>backup file<br/>Google Drive<br/>Firestore sync"]

    AND <-->|"JS bridge"| CORE
    WIN <-->|"JS bridge"| CORE
    CORE <--> LOCAL
    LOCAL <-.-> COPIES

    classDef core fill:#0B6E58,stroke:#7FFFD4,color:#FFFFFF
    classDef shell fill:#051414,stroke:#7FFFD4,color:#FFFFFF
    classDef data fill:#F7FAFB,stroke:#0B6E58,color:#181A1F
    class CORE core
    class AND,WIN shell
    class LOCAL,COPIES data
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
git clone https://github.com/TarekAboElftuoh/DayRhythm.git DayRhythm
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
