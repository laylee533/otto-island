<p align="center"><img src="assets/icon.png" alt="" width="74"></p>
<h1 align="center">Otto Island</h1>
<p align="center">Follow live CodexHost sessions at the top of your screen. Use a custom shortcut to start a session, reply to a task or answer a question from the island.</p>
<p align="center"><a href="README.md">简体中文</a> · <b>English</b> · <a href="https://github.com/laylee533/otto-island/releases/latest/download/ch-progress-island.zip">Download ZIP</a> · <a href="https://github.com/laylee533/otto-island/releases">Releases</a></p>

<p align="center"><img src="assets/overview-en.png" width="928" alt="Live progress across three agents alongside the agent, model and thinking controls"></p>

One agent is timing a database query. Another needs to know who should receive the weekly report. Hover at the top of the screen to see both. Click **Answer** to pick the recipients, **↩** to add a request to the search task or the card itself to open the full thread in CH.

Search for **Otto Island** under **CodexHost Desktop → Plugins**. Top-edge docking works on macOS and Windows. Press **Ctrl + Shift + Space** inside CH or **Option + Space** anywhere with macOS docking enabled. Open **Shortcuts** in the top right of New session to change either binding.

## Start a session or reply from the island

<p align="center"><img src="assets/conversation-en.png" width="928" alt="Adding a two-line follow-up to order search and selecting recipients for a weekly report"></p>

- **Start a session.** Click **＋ New session** below the cards or press your shortcut to open a blank composer. Sending the first message starts a task in its own folder and opens the new session in CH. You can go back before sending. Editing shortcuts also preserves the draft.
- **Choose an agent, model and thinking level.** Click the agent beside **New session**, then choose a model and thinking level along the bottom of the message box. The menus show supported levels and available Fast variants. Click the up arrow to send.
- **Pick up where you left off.** Your first draft starts with CH preferences. Once you select an agent, you can close the panel before sending. The next draft opens with that agent. Each agent remembers its own model and thinking level, and switching agents keeps your current text.
- **Reply to a task.** Click ↩ on a running or completed card. Press Enter for a new line. Send with ⌘ + Enter or Ctrl + Enter. The editor keeps the same recipient even if another session raises an alert. Click Back or press Escape to return to the previous list at the same scroll position. The editor asks before discarding a draft.
- **Choose when to deliver a reply.** Click “Queue if busy” below the message to change delivery. Escape dismisses the menu. The default sends immediately when free. Otherwise CH holds the message until the current task and queued follow-ups finish. “Steer now” adjusts the running task. Some agents stop the current task and restart with the new message. If delivery is uncertain, check CH before resending.
- **Answer questions.** Input requests open the island. Click “Answer” to choose an option, select several or type a response. Submit a group of questions together. Multiple selection depends on the flag supplied by CH. If an agent offers several choices but the island only allows one, use “Open in CH”. The extension checks that the request is still pending before submission.
- **Review approvals.** Click the approval button to open the original thread in CH, review the action and decide there. Fields marked as secret also stay in CH.

## Customize new session shortcuts

Choose **＋ New session** below the session list, then click **Shortcuts** at the top right. Click a binding, press the new combination and choose Save. Escape cancels recording. Disable either shortcut independently or choose Restore defaults and save.

| Open New session | Record a shortcut |
| --- | --- |
| <img src="assets/new-session-en.png" width="408" alt="Choose a model and thinking level or open Shortcuts at the top right"> | <img src="assets/shortcuts-en.png" width="408" alt="Record separate shortcuts for macOS and the CH window"> |

- **macOS global** works with top-edge docking and defaults to Option Space. The recorder checks availability before saving. If macOS reports a conflict, the previous shortcut stays active.
- **Inside CH** defaults to Ctrl Shift Space and works on Windows too. Choose a different combination for each shortcut.
- **Manual entry** is available in the CH plugin settings. Enter a combination such as `Cmd+Shift+K` or `Ctrl+Alt+I`, or enter `off` to disable it. Combine at least one of Ctrl, Alt (Option) or Cmd (Win) with a letter, digit, Space, arrow key or F1–F20. Shift is optional. Letters use physical key positions.

## From the first message to the final reply

<p align="center"><img src="assets/native-en-popup.png" width="432" alt="One session card showing the current step, 3/5 progress and the last edited file"></p>

- **Start a turn.** Send the first message in a new thread or follow up on a finished one. The island opens for about 2.5 seconds. While the first update is pending, the card reads “Working on your request…” with the project and harness names when available. The first action or progress message replaces that line in place.
- **Follow a plan.** When structured steps are available, the bar shows the fraction of completed steps. Expand to see the current step and count, such as 3/5. For tasks with text updates alone, the card shows the latest message.
- **See what just happened.** The lower left shows the latest recognized action in this turn, such as a file edit or a test run. File actions show the filename and commands show their category. The label stays after the tool returns and resets on the next turn. Pending approvals and questions take priority.
- **Identify agents.** Expanded cards show the CH agent icon beside the title. The extension caches icons locally by harness ID and uses the Codex icon bundled with CH. If the icon is unavailable, the card uses the initial of the agent name when available. Threads with the same agent share an icon.
- **Find a failed session.** The header, popup and click target follow the same thread. When several events arrive together, the latest failure takes priority. Hover to open the full list with that thread first.
- **Read a result.** The island opens for about 4 seconds on completion or failure. The result card usually stays available for about 12 seconds. Hover to pause expiry and rotation, then move away to resume. If a turn finishes between activity checks, you may see just the result. Click anywhere on the card marked ↗ to open its thread.

<p align="center"><img src="assets/native-en-mini.png" width="84" alt="Mini mode with two running sessions"></p>

The collapsed island cycles through running sessions about every 5 seconds. Recent activity gets priority, with pending decisions and failures first. With mini mode enabled, the island shrinks to the icon and count after 15 seconds without updates when all sessions are running. Hover or wait for an update to restore it.

## macOS top-edge panel

<p align="center"><img src="assets/native-en.png" width="316" alt="Collapsed panel in the menu bar"></p>
<p align="center"><img src="assets/native-en-expanded.png" width="432" alt="Expanded panel showing three sample sessions"></p>

Starting with v1.3.0, the ZIP includes a native macOS panel, enabled by default. It sits against the top edge of your primary display, showing status and the title where space permits. On a notched display the center is reserved for the camera. Hover to see progress, tool activity and elapsed time. Click a card to return to the thread. These images show the running AppKit panel with sample data.

**Catch replies even when a task finishes in a second.** Some sessions return an answer before the first progress update. With previews enabled, the panel keeps the last progress text and tries to retrieve the final answer. Hover to read the excerpt, which stays for about 12 seconds after it arrives. Fast replies were verified with DeepSeek Harness. Live progress during a turn comes from local Codex records.

## Windows docking and session switching

On Windows, the transparent CH window docks at the screen’s top edge. The compact view measures 286 × 30 logical pixels. Hover for details. A taskbar placed at the top can overlap the island. Turn off **Dock to the top edge on macOS and Windows** for the draggable standard window. Linux and macOS installations where the native panel fails to launch also use the standard window.

Open a completed local session in CH or click its card to dismiss it. Session IDs keep identically named tasks separate. If you stay in the same thread as a reply arrives, you still get a brief preview. Running tasks and pending decisions remain visible.

Expansion takes about 290 ms and collapse about 210–250 ms. A moving highlight crosses running labels and stops when the task ends. System reduced motion disables both effects.

## Standard window

| While you work | When a task finishes |
| --- | --- |
| ![Collapsed progress preview](assets/compact-en.png) | ![Completion with elapsed time](assets/done-en.png) |
| Title, latest progress and active count | A brief result with elapsed time when available |

- **Hover over the title** to see progress, tool activity and elapsed time for each session. Scroll longer lists. Move away or press Escape to collapse.
- **Click a card** to open its thread by ID in the CodexHost desktop shell. Use ↩ to reply from the island.
- **Spot changes** through amber for waiting, mint for running, blue for completed and red for failed. Results stay visible for about 12 seconds. Detected interruptions stay for about 5 seconds.
- **Drag the three bars** to move the window with docking off. CodexHost remembers where you leave it.

Screenshots show the actual panel with sample sessions on a presentation background. The window is transparent around the pill on your desktop.

## Install

1. Download [ch-progress-island.zip](https://github.com/laylee533/otto-island/releases/latest/download/ch-progress-island.zip) and keep it zipped.
2. In **CodexHost Desktop → Plugins → Import plugin**, select the ZIP and enable **Otto Island**.
3. Start a local session. The panel stays hidden while idle and normally appears on the next activity check.

Requires the CodexHost desktop shell with managed extension windows and the activity API. Tested on macOS 27.3 with CodexHost 0.70.0. Windows and Linux still need on-device verification. CodexHost supplies the runtime. You can install the ZIP directly without Kitty Tools, Swift tooling, Python, a separate Node.js installation, hooks or API keys.

**Upgrading from v1.2.0**　If you installed the Swift panel manually, run `bash macOS/install.sh --uninstall` once in the extracted [v1.2.0 source](https://github.com/laylee533/otto-island/archive/refs/tags/v1.2.0.zip) to remove the old panel and login item. ZIP-only users can update directly.

### Settings

| Option | Default | Behavior |
| --- | --- | --- |
| Pop up on start, input request, completion or failure | On | Hover still works when off. Open the editor when ready |
| New session shortcut (macOS top edge) | Option Space | Record or disable in New session → Shortcuts |
| New session shortcut in CH | Ctrl Shift Space | Works inside CH. Record or disable independently |
| Mini mode after 15 seconds without updates | Off | Shrinks when all sessions are running. Hover or an update restores the panel |
| Dock to the top edge on macOS and Windows | On | Uses a native panel on macOS and a compact CH window on Windows |
| Play short alerts | On | Plays a macOS sound or a Web Audio chime for new host notifications |
| Show local progress and reply previews | On | Shows progress, activity, elapsed time and replies. Turn off to use the host activity summary alone |
| Panel language | System | Choose English or Simplified Chinese. Session text stays in its original language |

## Performance · v1.6.0

Apple M4, 24 GiB RAM, macOS 27.3, CodexHost 0.70.0. One local session was running, the top-edge panel was collapsed, the global shortcut was enabled and the editor had yet to open. We took 31 samples over 34.64 seconds. CPU is relative to one logical core and RSS includes shared pages. The CH main window, GPU, WebKit helpers and temporary CLI calls are outside this two-process sample.

| Process | Mean CPU | Mean RSS |
| --- | ---: | ---: |
| Backend | 0.115% | 58.3 MiB |
| macOS panel | 0.029% | 65.6 MiB |

In v1.6.0, the macOS panel created a WebKit view on open and removed it on close. In a separate idle test, simulated hotkey events opened the session picker ten times. Panel RSS went from 62.7 MiB before the first open to 87.2 MiB after the last close. Turning off the global shortcut stopped the idle panel process.

In two 30-second runs, eight simulated sessions each wrote two updates per second. The first card in the expanded standard window in headless Chrome registered **60 of 60** changes in each run. Median latency from a write to an already watched file to the DOM update was **156–157 ms**, with **158–159 ms at P95** and zero main-thread tasks over 50 ms. Session discovery and completed-reply retrieval take additional time. A Chromium simulation on macOS exercised the Windows code path at 150% scaling, including docking, hover, navigation and undocking. Windows taskbar stacking, mixed-DPI monitors and a built-in notched primary display still need device testing.

Starting with v1.6.2, the macOS panel creates one WebKit view on first use, clears the page on close and reuses the view to avoid crashes during repeated teardown. The measurements above apply to v1.6.0.

## Standard window performance baseline · v1.1.0

Apple M4, 24 GiB RAM, macOS 27.3. CPU percentages use one logical core as 100%. RSS includes shared pages, so adding process values can double-count memory. These are separate measurements. They exclude the main CodexHost window, model inference and the shared GPU process.

| Scenario | CPU | Memory | Method |
| --- | ---: | ---: | --- |
| Idle, simulated empty activity feed | 0.16% | 57.7 MiB mean backend RSS | Extension backend running alone under the bundled Node runtime for 30 s, zero windows |
| One real session, collapsed | 0.033% backend + 0.033% renderer | 59.1 + 96.8 MiB mean RSS | CodexHost 0.69.0, process CPU time and RSS sampled once a second for 30.55 s |
| Eight simulated sessions, expanded | 1.31% test process, about 1.01% busiest renderer | 85.2 MiB test process RSS at end | Node backend, fixture writer and browser driver in the same test process, headless Chrome for rendering, 30 s |

The load test appended two progress updates per second to each of eight temporary session logs, 480 writes total. A MutationObserver on the first card recorded **60 of 60** text changes. Median write-to-DOM latency was **156 ms**, with **158 ms at P95**. The page recorded zero main-thread long tasks over 50 ms during the sample. This measures updates to files already being watched. Initial session discovery, model generation and upstream disk writes add their own latency. Results depend on workload and hardware.

- Activity checks run every 3 s while idle and every 1.2 s while active. The backend releases file watchers when work ends and hides the island once results expire.
- File reads and concurrent updates are batched. The elapsed timer stops while collapsed. Expanded cards are reused across updates to preserve scroll position.
- The macOS panel uses Core Animation for resizing and highlights. The standard window uses CSS animations.

## Local data and compatibility

The CH web shell reports active session changes. The Desktop renderer observes the active marker on local sidebar rows. On foreground navigation, only the thread ID is sent to the local extension backend to dismiss the matching completion card. Dismissal affects the island alone.

CodexHost provides session titles, state and notification records in an activity snapshot of up to 32 sessions. With previews enabled, the extension uses the local Codex index in read-only mode to resolve active IDs to JSONL files under the sessions directory. It starts with the most recent 2 MiB per file and follows appends. The extension supports resumed threads with dual-ID filenames. When the turn starts before the initial read window, the plugin also looks up the start time and latest progress in the local thread_history index. The window receives assistant progress excerpts of up to 320 characters, tool categories and available timing data. Previews can include project information. You can turn them off before screen sharing. Titles remain visible.

Plan progress comes from structured steps in local records. When CH shows a single conversation and the active local session is running, the extension can also read the completed count, total and current step from the task list near the composer. Background sessions rely on local records. A plan last updated before the initial read window may only appear on its next update. Turning off previews disables these reads.

When a session completes, the extension uses the reply in the local turn record first. If the reply is missing and previews are enabled, it reads the latest turn with `codexhost thread read <thread ID> --format json`. It checks the thread ID and any known turn ID, then takes up to 320 characters. At most two lookups run concurrently, with a 2.5-second timeout per attempt and up to three attempts per result. If the host has no result, the card keeps the available progress or status.

On macOS, the system `/usr/bin/osascript` runs the bundled `macOS/panel.js`. Display data and click events travel over standard input and output. With the global shortcut enabled, the panel stays hidden while idle. With it off, the panel exits once there are no sessions, results or editors to display. The standard window receives updates over 127.0.0.1 using an ephemeral port and a random per-activation path. Previews are processed locally. CH stores the settings and standard window position.

Otto Island stores the last agent ID and the model and thinking IDs for each agent in `session-preferences.json` in its plugin data directory. CH preferences supply initial choices and replacements for retired models. Each draft checks the current model catalog. Fixed models display their name. New sessions use the projectless workspace root from CH. On send, the extension creates a separate folder under that root, by default at `~/Documents/Codex/YYYY-MM-DD/new-chat-…`. It submits the first message through `codexhost delegate start` as the local client with a unique request ID per draft. Opening the agent menu runs `codexhost harness list`. The extension queries the selected agent with `codexhost harness inspect`, reuses the catalog for the current draft and passes the selected IDs to CH on send. If an agent is missing or unavailable, switch agents or retry. The island opens the returned session ID in CH. If navigation fails, the session is still available in CH.

Replies and answers use the local CodexHost CLI. The extension checks for pending questions every five seconds while the answer form is open. Messages go through standard input. The CH CLI requires a file for structured answers, so the plugin writes a private file in a dedicated temporary directory and removes it when the command ends. Submissions are bound to thread IDs and answers also require a matching interaction ID. Tests used the CH CLI with an isolated runtime. macOS shortcut registration and synthetic events were verified. Physical keystrokes and OS-level keyboard focus remain unverified because the test machine was locked.

- **Only the title and state appear.** Other harnesses, unavailable local files, a changed Codex format or a turn without commentary can all produce this view. A long turn can still lack an elapsed time if the index is unavailable.
- **The panel stays hidden.** Check that the plugin is enabled, the desktop shell is installed and a local session is running. A web-only client cannot host the desktop panel.
- **No chime.** Check the plugin toggle, audio output and autoplay policy. Only new host alerts trigger sounds. Old notifications are skipped at startup.

## Feedback and credits

Include your OS, CodexHost and extension versions and steps to reproduce. Redact private conversation details from screenshots. [Report an issue](https://github.com/laylee533/otto-island/issues)

Open Island inspired the interaction. Pet Companion demonstrated CodexHost managed windows and thread navigation. Thanks to both projects and the CodexHost extension maintainers. [Open Island](https://github.com/Octane0411/open-vibe-island) · [Pet Companion](https://github.com/dooublemai-boop/codexhost-pet-companion) · [CodexHost extension API](https://github.com/BytePioneer-AI/codex-host/blob/main/docs/architecture/desktop-ui-extensions.md)
