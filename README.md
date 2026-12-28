# DayRhythm · إيقاع اليوم

**A daily planner that runs on prayer times and daylight, not just the clock.**

[![Version](https://img.shields.io/badge/version-v3.0.0-0B6E58)](https://github.com/TarekAboElftuoh/-DayRhythm/releases)
[![License](https://img.shields.io/badge/license-MIT-0B6E58)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Android%20%2F%20Windows-0B6E58)
![Stack](https://img.shields.io/badge/stack-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20Java%20%C2%B7%20C%23-0B6E58)

Tasks, habits, water, medication, sleep and focus share one timeline, built around the five prayers.
The interface is Arabic, right to left.

[Download the Android APK or Windows installer](https://github.com/TarekAboElftuoh/-DayRhythm/releases/latest)

## What makes it different

- 🕌 **The sun sets the schedule.** Prayer times are calculated on the device from your location and
  the sun's position. The Living Horizon light on the interface shifts with the solar phase.
- 📱 **Native shells, no Electron.** Android gets a Java shell with SQLite, exact alarms, silence
  rules and Predictive Back. Windows gets a C# WebView2 shell with a floating desktop capsule and
  alerts on a second monitor. Both run the same React core.
- ⚡ **Glass without live blur.** The glass look uses no `backdrop-filter` and no WebGL, and the
  Android app can ask for a 120 Hz display mode. Western digits sit in `<bdi>` so they read correctly
  inside Arabic text.
- 🔄 **Offline first.** Changes save locally, then sync between devices as deltas. If two devices
  edit the same thing, the newest change wins. You can also back up to a file or Google Drive.

## How it works

```mermaid
flowchart TB
    subgraph core["Shared core"]
        UI["React 19 / TypeScript UI"]
        ENG["Rhythm, prayer and sleep engines"]
        UI <--> ENG
    end

    subgraph shells["Native bridges"]
        AND["Android shell<br/>Java + WebView"]
        WIN["Windows shell<br/>C# + WebView2"]
    end

    subgraph data["Data"]
        LOCAL[("On-device storage<br/>web storage, SQLite on Android")]
        CLOUD[("Cloud delta sync<br/>newest change wins")]
        LOCAL <--> CLOUD
    end

    core <-->|"alarms, alerts, overlays"| shells
    core <-->|"works offline"| data
```

The engines decide what happens and when. The shells handle what a web page can't do well, such as
ringing an alarm on a locked phone or floating a capsule over the desktop.

## Quick start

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

AI and Google features need your own keys. Copy `.env.example` to `.env.local` and fill it in.

## Repo layout

```text
src/                    React UI, app state and sync
src/engines/            Prayer, rhythm, schedule and sunlight logic
native/android-webkit/  Android shell (Java)
native/windows-dotnet/  Windows shell (C#, WebView2)
broker/                 Sync broker (Cloudflare Worker)
```

## License

[MIT](LICENSE)
