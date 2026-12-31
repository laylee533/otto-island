<p align="center"><img src="assets/icon.png" alt="" width="74"></p>
<h1 align="center">Session Island · 会话岛</h1>
<p align="center">See what your CodexHost sessions are doing and jump straight to the one that needs you.</p>
<p align="center"><a href="README.md">简体中文</a> · <b>English</b> · <a href="https://github.com/laylee533/ch-progress-island/releases/latest/download/ch-progress-island.zip">Download ZIP</a> · <a href="https://github.com/laylee533/ch-progress-island/releases">Releases</a></p>

<p align="center"><img src="assets/overview-en.png" width="432" alt="A report awaiting a decision above two running sessions for search and mobile layout"></p>

You can keep reading a pull request while Codex runs a search benchmark in one thread and checks a mobile layout in another. When a third session needs a decision, Session Island brings it to the top. Hover to read the latest progress, then click the card to open the right conversation.

## Standard window

| While you work | When a task finishes |
| --- | --- |
| ![Collapsed progress preview](assets/compact-en.png) | ![Completion with elapsed time](assets/done-en.png) |
| Title, latest progress and active count | A brief result with elapsed time when available |

- **Hover over the title** to see progress, tool activity and elapsed time for each session. Scroll longer lists. Move away or press Escape to collapse.
- **Click a card** to open its thread by ID in the CodexHost desktop shell. Handle approvals and questions in the original conversation.
- **Spot changes** through amber for waiting, mint for running, blue for completed and red for failed. Results stay visible for about 12 seconds. Detected interruptions stay for about 5 seconds.
- **Drag the three bars** to move the panel. On first use it tries to sit near the top center of the main display. CodexHost remembers where you leave it.

Screenshots show the actual panel with sample sessions on a presentation background. The window is transparent around the pill on your desktop.

## Install

1. Download [ch-progress-island.zip](https://github.com/laylee533/ch-progress-island/releases/latest/download/ch-progress-island.zip) and keep it zipped.
2. In **CodexHost Desktop → Plugins → Import plugin**, select the ZIP and enable **Session Island**.
3. Start a local session. The panel stays hidden while idle and normally appears on the next activity check.

Requires the CodexHost desktop shell with managed extension windows and the activity API. Tested on macOS 27.3 with CodexHost 0.69.0. Windows and Linux still need on-device verification. CodexHost supplies the runtime. You can install the ZIP directly without Kitty Tools, Python, a separate Node.js installation, hooks or API keys.

### Settings

| Option | Default | Behavior |
| --- | --- | --- |
| Play short alerts | On | Uses Web Audio for new host notifications, subject to system volume and shell autoplay policy |
| Read local Codex progress previews | On | Shows progress, activity and elapsed time when available. Turn it off to use the host activity summary alone |
| Panel language | System | Choose English or Simplified Chinese. Session text stays in its original language |

## Native macOS top edge · v1.2.0

<p align="center"><img src="assets/native-en.png" width="316" alt="Compact native panel"></p>
<p align="center"><img src="assets/native-en-expanded.png" width="432" alt="Native panel with two sample sessions"></p>

The standard ZIP uses a CH window below the menu bar. The optional native panel sits over the center of the menu bar so the collapsed view leaves your browser tabs clear. It anchors to the top of the primary display, accounts for the notch, and shows the title and status where space permits. Hover to read progress and elapsed time. Click to return to the thread. The images above render the SwiftUI view with sample sessions.

1. Install or update the CH extension to v1.2.0. Use macOS 14 or later with Xcode Command Line Tools including Swift 6.
2. Download and extract the [v1.2.0 source](https://github.com/laylee533/ch-progress-island/archive/refs/tags/v1.2.0.zip). In the extracted repository root, run the following command.

```sh
bash macOS/install.sh
```

The installer builds the panel locally in your user Application Support/SessionIsland directory and sets up a login LaunchAgent. The extension connects over a Unix socket in that directory and closes its standard window. While idle, the panel process stays available with the window hidden and the view released. To switch back, run `bash macOS/install.sh --uninstall` from the same repository.

**Native panel measurements**　Apple M4, macOS 27.3, CH 0.69.0, two active local sessions, collapsed for 30.4 seconds. The backend and native panel averaged 0.099% and 0.033% of one logical core, with mean RSS of 59.4 and 42.0 MiB respectively. On the primary external display the top edge was at Y = 0 and height was 30 points. A built-in notched screen as the primary display still needs device testing.

## Standard window performance baseline · v1.1.0

Apple M4, 24 GiB RAM, macOS 27.3. CPU percentages use one logical core as 100%. RSS includes shared pages, so adding process values can double-count memory. These are separate measurements. They exclude the main CodexHost window, model inference and the shared GPU process.

| Scenario | CPU | Memory | Method |
| --- | ---: | ---: | --- |
| Idle, simulated empty activity feed | 0.16% | 57.7 MiB mean backend RSS | Extension backend running alone under the bundled Node runtime for 30 s, zero windows |
| One real session, collapsed | 0.033% backend + 0.033% renderer | 59.1 + 96.8 MiB mean RSS | CodexHost 0.69.0, process CPU time and RSS sampled once a second for 30.55 s |
| Eight simulated sessions, expanded | 1.31% test process, about 1.01% busiest renderer | 85.2 MiB test process RSS at end | Node backend, fixture writer and browser driver in the same test process, headless Chrome for rendering, 30 s |

The load test appended two progress updates per second to each of eight temporary session logs, 480 writes total. A MutationObserver on the first card recorded **60 of 60** text changes. Median write-to-DOM latency was **156 ms**, with **158 ms at P95**. The page recorded zero main-thread long tasks over 50 ms during the sample. This measures updates to files already being watched. Initial session discovery, model generation and upstream disk writes add their own latency. Results depend on workload and hardware.

- Activity checks run every 3 s while idle and every 1.2 s while active. The backend releases file watchers when work ends and closes the window once results expire.
- File reads and concurrent updates are batched. The elapsed timer stops while collapsed. Expanded cards are reused across updates to preserve scroll position.
- Brief animations run on expansion and alerts. The panel honors reduced motion.

## Local data and compatibility

CodexHost provides session titles, state and notification records in an activity snapshot of up to 32 sessions. With previews enabled, the extension uses the local Codex index in read-only mode to resolve active IDs to JSONL files under the sessions directory. It starts with the most recent 2 MiB per file and follows appends. Version 1.2.0 supports resumed threads with dual-ID filenames. When the turn starts before the initial read window, the plugin also looks up the start time and latest progress in the local thread_history index. The window receives assistant progress excerpts of up to 320 characters, tool categories and available timing data. Previews can include project information. You can turn them off before screen sharing. Titles remain visible.

In standard mode, the backend sends updates over 127.0.0.1 using an ephemeral port and a random per-activation path. The plugin has no analytics, sends no session data to external services and launches no external commands. CodexHost stores settings and window position.

- **Only the title and state appear.** Other harnesses, unavailable local files, a changed Codex format or a turn without commentary can all produce this view. A long turn can still lack an elapsed time if the index is unavailable.
- **The panel stays hidden.** Check that the plugin is enabled, the desktop shell is installed and a local session is running. A web-only client cannot host the desktop panel.
- **No chime.** Check the plugin toggle, audio output and autoplay policy. Only new host alerts trigger sounds. Old notifications are skipped at startup.

## Feedback and credits

Include your OS, CodexHost and extension versions and steps to reproduce. Redact private conversation details from screenshots. [Report an issue](https://github.com/laylee533/ch-progress-island/issues)

Open Island inspired the interaction. Pet Companion demonstrated CodexHost managed windows and thread navigation. Thanks to both projects and the CodexHost extension maintainers. [Open Island](https://github.com/Octane0411/open-vibe-island) · [Pet Companion](https://github.com/dooublemai-boop/codexhost-pet-companion) · [CodexHost extension API](https://github.com/BytePioneer-AI/codex-host/blob/main/docs/architecture/desktop-ui-extensions.md)
