<p align="center">
  <img src="public/logo.png" width="88" alt="osu!analyzer logo">
</p>

# osu!analyzer

**Find where you lost accuracy and decide what to practice next.** osu!analyzer is a Windows desktop app for reviewing local osu! stable and lazer replays across **standard, mania, taiko, and catch**.

Select a miss to watch the lead-up, compare difficult sections, or check which patterns caused the most trouble. For example, if most of your mania misses happen during jacks in one column, you can jump straight to those moments and review your inputs.

[Quick start](#quick-start) | [Automatic review](#automatic-review-with-tosu) | [Analysis limits](#analysis-limits)

![Replay library showing a selected score and its hit distribution](docs/library.png)

## Features

- **Local replay library** — Scan stable and lazer folders or import multiple `.osr` files. Search by map, player, or mods and filter by game mode.
- **Mistake review** — Sort by severity or time, filter by judgement, and jump up to three seconds before an error. Playback continues to the end of the replay.
- **Score breakdown** — Compare accuracy, misses, max combo, score, and hit distribution with the recorded inputs.
- **Difficult sections** — Find short stretches with frequent or costly mistakes. Select a section to replay it.
- **Pattern analysis** — See which types of objects or movements account for the most errors in a play.
- **Custom playback** — Adjust playback speed, set mania scroll speed independently, and use game sprites or import an `.osk` or `.zip` skin per mode.
- **Optional overlay** — Use a standalone window by default or show the analyzer over osu! for the current session. Customize shortcuts and animations in settings.

| Mode | What the analyzer looks for |
| --- | --- |
| standard | Object types, spacing, and timing between objects |
| mania | Columns, repeated notes, chords, and holds |
| taiko | Hit colors, large hits, and rhythm changes |
| catch | Travel distance, movement speed, and direction changes |

## Quick start

Build from source on Windows. You can review saved replays without running osu! or tosu. English is the default language. Choose **Settings → General → Язык / Language → RU** to switch to Russian. Your selection is saved automatically.

### 1. Install the prerequisites
- Node.js 22.23+ with npm
- Python 3.10+ with `python.exe` on your `PATH` (no third-party packages required)
- Rust stable with the MSVC toolchain
- Visual Studio Build Tools with **Desktop development with C++** and a Windows SDK
- Microsoft Edge WebView2 Runtime

### 2. Build and launch

Clone the repository or extract its source archive. Open PowerShell in the folder containing `package.json` and run the following commands.

```powershell
npm.cmd ci
npm.cmd run build
cargo build --manifest-path src-tauri/Cargo.toml --features custom-protocol
.\start.cmd
```

For subsequent launches, double-click `start.cmd`. Keep the project folder in place. The desktop build uses the source directory at runtime, so rebuild after moving it.

### 3. Review your first replay

1. Open **Replays** (Реплеи) and wait for the local scan. If the library is empty, choose **Import .osr** (Импорт .osr) or set your osu! folders under **Settings → General** (Настройки → Общие).
2. Select a score and click **Open analysis** (Открыть разбор), or double-click the row.
3. Pick a mistake to watch the lead-up. Open **Sections** (Участки) or **Patterns** (Паттерны) to explore recurring problems.

Press **F8** to hide or restore the window. During playback, press **R** to replay from the selected point.

## Automatic review with tosu

[tosu](https://github.com/tosuapp/tosu) lets osu!analyzer detect the results screen and look for the replay you just finished. It connects locally at `ws://127.0.0.1:24050/websocket/v2`.

1. If you already run tosu, use your existing installation. To start it automatically with `start.cmd`, place [tosu.exe](https://github.com/tosuapp/tosu/releases/tag/v4.27.0) in `.tools/tosu/`.
2. In `tosu.env`, add `tauri.localhost` to the comma-separated `ALLOWED_IPS` list and restart tosu. Set `OPEN_DASHBOARD_ON_STARTUP=false` if you want to skip the dashboard.
3. In the analyzer settings, choose what should open after a play. For overlay mode, run osu! in windowed or borderless mode.

If osu! does not save a new replay, the analyzer will not substitute an older score. Closing the analyzer leaves tosu running.

## Analysis limits

Score totals come from the replay header or lazer metadata. **Mistake timestamps are estimates.** The analyzer compares recorded inputs with beatmap objects and does not fully reproduce osu! judgement rules for every mod, slider, hold, or converted map.

Section and pattern analysis require a matching local beatmap. Without one, you can still inspect the score and recorded inputs.

The analyzer ranks up to eight non-overlapping sections of up to ten seconds each. Misses carry more weight than lower hit judgements. The displayed error rate counts the share of affected objects, with each object counted once.

## Local data

The analyzer reads your osu! files without changing them. Imported replay copies, custom skins, and the SQLite cache live under `.local/` in the project folder. Clearing the cache preserves imported files. Refresh the library to rebuild the index.

## Development


Run `npm.cmd run desktop` for the Tauri development window. To run the test suites from the repository root, use PowerShell.

```powershell
npm.cmd test
python -B -m unittest discover -s tests -p '*_test.py'
cargo test --manifest-path src-tauri/Cargo.toml --features custom-protocol
```

## TO DO:
- ❌ Add a linux-base system support
- ❌ Auto-Render replays to mp4
- ❌ Add already compiled utility into releases

## Contacts
- Discord: [kotdemontoK](https://discord.com/users/451296162146811905)
- Discord Server: https://discord.com/invite/2uKuBrYyrU
