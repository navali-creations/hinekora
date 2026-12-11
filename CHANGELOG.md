## 1.1.0

### Minor Changes

- [`576514c`](https://github.com/navali-creations/hinekora/commit/576514c49a32d5ece8217c66408f978cf187d478) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Choose Stable or Beta updates in Settings → App.
  
  Use the Beta channel to try preview releases before they reach Stable. Restart Hinekora after changing channels. Beta users also receive newer stable releases, and returning to Stable waits for a newer stable version without downgrading the app.
  
  - **Windows:** Beta updates download automatically and install when you restart to update.
  - **Other platforms:** Open the release page to download an available build manually.

- [`42345ad`](https://github.com/navali-creations/hinekora/commit/42345ad1d5523dde1679acdd57fb612fff1f2fb0) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Automatically switch aura profiles with Profile Rules.
  
  Open **Profile Rules** from the sidebar or Aura Manager's profile actions to choose which aura profile to use for the selected game, capture screen or window, and screen resolution. Combine conditions with AND or OR, read a plain-language preview, then save your rules to apply them.
  
  - **Visual editing:** Connect cards on a canvas with pan and zoom. Enable individual rules and drag profile cards to change their priority; the first matching rule wins.
  - **Existing profiles:** Saved game associations become rules automatically, preserving your aura layouts. New setups include PoE 1 and PoE 2 profiles with matching game rules. Any aura profile can now be used with either game.
  - **AI-assisted setup:** Copy a prompt for your AI assistant, import its suggested rules as JSON, and review them before saving. Rules can also be exported as JSON.
  - **Profile management:** The **Profiles** tab has been removed from Settings. Profile backup import and export move to Aura Manager's profile actions, and capture profiles are available under **Settings → Data & Storage**.

### Patch Changes

- [`c39cc33`](https://github.com/navali-creations/hinekora/commit/c39cc33b66985ae97477e0a54c6aea302d3fd54e) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Clearer setup and settings for experimental Linux builds.
  
  Linux setup now explains screen sharing and desktop requirements, including the separate sharing permission used for aura mirroring.
  
  - **Game logs:** Find the correct client log in Steam/Proton, Steam Flatpak, or Wine installations, with matching guidance in Game settings.
  - **App settings:** Explain desktop-managed startup, system tray requirements, and the desktop restrictions that can affect global shortcuts. Overlay settings explain how to keep overlays out of recordings by sharing the game window.
  - **Editor clipboard:** **Copy video path** makes it clear that Linux copies the saved video's location. The tour explains how to attach the video file when sharing it.
  - **Readable hints:** Onboarding hints stay inside the window when the layout changes. Long instructions scroll while the title and dismissal buttons remain visible.

## 1.0.0

### Major Changes

- [`9cf4d60`](https://github.com/navali-creations/hinekora/commit/9cf4d60c25ddaeb3ea59074f344366a5fb1dfb5e) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Changed:** Hinekora 1.0 is a boring release.
  
  Hinekora was already ready for 1.0. The goal was to release Hinekora 1.0 before Path of Exile 2 reaches its own 1.0 release, so this maintenance update makes that milestone official.
  
  This release refreshes the app's components and build tools behind the scenes while preserving the existing crash-reporting privacy settings.

### Minor Changes

- [`004b125`](https://github.com/navali-creations/hinekora/commit/004b125c650d8294d218af6b79672b17c5812b6b) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Experimental Linux support for recording, Rewind, video editing, and aura mirroring.
  
  Linux builds target 64-bit Intel/AMD PCs running Wayland, with Ubuntu 24.04 LTS as the initial build baseline. PipeWire, a working system screen-sharing picker, and XWayland are required. Desktop and graphics hardware compatibility testing is ongoing.
  
  - **Recording preview:** Choose a window or screen through the system dialog. **Show Preview** opens a separate preview window, and **Change recording source** lets you choose again. Capture selections are remembered per capture profile when supported by the desktop.
  - **Aura mirroring:** Choose a separate source for auras and keep them updating while auras are locked and the main window is hidden. Unlock auras and use **Change aura source** to switch sources.
  - **Local Linux builds:** Follow the Linux setup instructions to create `.deb`, `.rpm`, or portable `.tar.gz` packages from source.

### Patch Changes

- [`8000396`](https://github.com/navali-creations/hinekora/commit/800039699970d9ba76d81adee0fea2f6d589faf8) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Clearer clip audio status and tooltips that stay inside the window.
  
  Manual replay and death clip previews now disable the mute button when no audio output is selected or the saved device is unavailable. The tooltip explains how to select an output in Dashboard → Audio after stopping Rewind or Recording.
  
  - **Consistent audio:** Saved clips and videos copied to the clipboard follow the preview's mute state.
  - **Device changes:** Audio controls update automatically when a device disconnects or reconnects, preserving your manual mute choice.
  - **Readable tooltips:** Storage warnings and settings help stay within the window and follow their controls when the layout moves.

- [`35fbc78`](https://github.com/navali-creations/hinekora/commit/35fbc784eb39cf492981368b464cc79fdd5a7856) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Show the newest release first in What's New.
  
  Release tabs now run from newest to oldest, making the latest release notes easier to find.

## 0.16.2

### Patch Changes

- [`1a447b9`](https://github.com/navali-creations/hinekora/commit/1a447b9fd796fe25f90e6a017481fdb80d5e4276) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Cleaner clip endings and immediate replay save feedback.

  Manual replay and death clip previews open immediately with shimmer and preparation progress, while staying out of the saved clip's final frames. Death previews remain enabled when manual replay previews are turned off.

  With **Show manual replay preview** turned off, the notification shows **Saving clip…** as soon as you save a replay, followed by **Processing replay…** and **Replay saved**. The saving notification stays out of the clip.

## 0.16.1

### Patch Changes

- [`5e56e0e`](https://github.com/navali-creations/hinekora/commit/5e56e0e1af0418b2a1ca2b1d4aa73d26374e702c) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep the video-saving animation inside its sidebar status card.

  The animated background shown while a video is being saved or after it finishes no longer spreads across the entire sidebar.

- [`3eef403`](https://github.com/navali-creations/hinekora/commit/3eef403be9c60e87246a59ffe20ae109deb6aba5) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Inspect every Hinekora overlay in its own Developer Tools window.

  Turn on **Overlay Developer Tools** in Troubleshooting settings to inspect existing overlays immediately and automatically inspect overlays opened afterward. The preference remains enabled after restarting Hinekora.

  This is mainly an enabling feature for maintainers of Hinekora to help them debug users' Windows-Electron related issues.

## 0.16.0

### Minor Changes

- [`56dcbef`](https://github.com/navali-creations/hinekora/commit/56dcbef458aec9d54e0aa4add4bb6d35bbe39cc6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Expanded Aura Manager editing with group selection and per-aura appearance controls.

  - **Group editing:** Drag across the aura overlay to select intersecting auras, then move the selected group together without losing its arrangement.
  - **Aura controls:** Hide resize handles and configure outlines, shadows, rounded corners, icon shapes, icon offsets, icon zoom up to 200%, or reset an aura to its defaults from organized property tabs.
  - **Precise positioning:** Position default, arched, and pointer auras with center-relative X and Y offsets. Zero centers an aura, while negative values move it left or down.
  - **Pointer workflow:** Complete a pointer aura with Escape after choosing any supported number of points.
  - **Capture visibility:** The Settings toggle now controls whether every Hinekora overlay appears in Windows screenshots, Hinekora recordings and rewinds, and other capture tools.
  - **Replay feedback:** Replay status notifications use shorter processing and saved messages while preserving actionable failure details.

## 0.15.0

### Minor Changes

- [`f97768e`](https://github.com/navali-creations/hinekora/commit/f97768e11461b7467fbbc9dd95da9f8a4268b6bd) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Arrange aura overlays faster with visual guides, snapping, focused controls, and consistent icon sizing.

  - **Independent display options:** Toggle the editing frame, resolution-aware grid, screen-center lines, item snapping, aura labels, and focused aura options separately. The filters button shows how many options are active.
  - **Smart alignment:** Snap auras to grid cells, screen center, or matching center and border axes on other auras, with teal guides showing the active alignment.
  - **Consistent sizing:** Choose any aura or element as the size anchor, then match the selected aura types to its width and height in one undoable action.
  - **Cleaner editing:** Collapse individual aura controls when they are not needed, while aura names stay readable on one line.
  - **Smoother creation:** Newly added auras are selected immediately without briefly showing controls for the previous aura.

- [`d780908`](https://github.com/navali-creations/hinekora/commit/d780908f53c4a8dc3238c8973b27f8e506fd6b9e) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Save manual replays without interrupting gameplay.

  Turn off **Show manual replay preview** in Rewind settings to replace the editing window with a compact status notification while Hinekora processes and saves the replay.

  - **Clear progress:** See when the replay is processing and when it has been saved, then keep playing as the notification dismisses automatically.
  - **Edit later:** Saved replays remain available from the Clips page whenever you are ready to edit them.

- [`80ffa6d`](https://github.com/navali-creations/hinekora/commit/80ffa6dd18d893bbe80cde9482fa21b800e481ae) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Adding auras now keeps the editor visible and clearly shows when the selection overlay is being prepared.

  - **Consistent selection grid:** Aura selection uses the same teal, resolution-aware grid as aura editing.
  - **Capture control:** Choose whether the aura overlay and selection grid remain visible in Windows screenshots, Hinekora rewinds and recordings, and other capture tools.
  - **Clear feedback:** A preparation notice appears without changing to a system wait cursor, and selection errors are shown directly in the overlay.

- [`f77f46a`](https://github.com/navali-creations/hinekora/commit/f77f46af6f69dccb41f82cef914ab97340b2e9a0) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Step through captured video one frame at a time with `,` and `.` while the Editor timeline, a replay trimming overlay, or a recording timeline is focused.

  Frame stepping is available for clips and recordings captured with this release or later. Older media remains fully playable and editable, but does not include the frame-rate metadata needed for frame-accurate stepping.

### Patch Changes

- [`a768fb7`](https://github.com/navali-creations/hinekora/commit/a768fb7c700820cc6c77d2c18bc56c577a55a3f7) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Rotated auras now stay aligned with their selection and editing controls.

  Aura Manager now uses each rotated aura's visible bounds while editing, so positioning and sizing remain predictable at every supported rotation.

  - **Accurate selection:** Selection frames, resize handles, labels, and controls stay attached to the visible aura.
  - **Stable editing:** Dragging, corner resizing, numeric size changes, snapping, and matching icon sizes preserve the aura's visible position.
  - **Arc and point controls:** Handles continue to follow rotated and mirrored aura content correctly.

- [`860cf60`](https://github.com/navali-creations/hinekora/commit/860cf60c18e10cf89b0b57e9f3d997e18b876d51) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Recordings no longer remain stuck in **Processing** after capture stops.

  Hinekora now keeps replay-buffer activity separate from full recordings and reliably clears recording progress when finalization encounters a problem.

  - **Recordings page:** Active sessions are labeled **Recording**, while **Processing** is reserved for the brief saving stage.
  - **Immediate library updates:** A finished recording now changes from **Processing** to **Saved** without requiring a page reload.
  - **Rewind reliability:** Stopping a rewind buffer no longer creates a phantom recording or an incorrect hours-long duration.
  - **Rewind recovery:** Rewind sessions left open by an earlier crash or shutdown are closed automatically the next time Hinekora starts.
  - **Automatic recovery:** If a recording cannot finish saving to the library, Hinekora keeps retrying and resumes recovery the next time the app opens.
  - **Performance-aware recovery:** Background recovery waits until gameplay and recording activity has ended before doing storage work.

## 0.14.0

### Minor Changes

- [`e03964b`](https://github.com/navali-creations/hinekora/commit/e03964b08b740ec974d32d19562dd8665b7af526) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Changed:** Drafts and finished edits now have clearer names, libraries, and storage controls.

  Reopenable editor timelines are now called **Draft Edits**, while completed videos have their own **Saved Edits** library in the sidebar.

  - **Separate folders:** Recordings and exports have independent locations and storage limits in Data & Storage settings.
  - **Safer storage limits:** Lowering either storage limit below current usage now asks for confirmation and clearly explains automatic cleanup before it runs.
  - **Clear storage totals:** The sidebar and disk usage view show recording and export usage separately, including videos in earlier Hinekora export folders.
  - **Automatic export cleanup:** Hinekora removes the oldest Saved Edits when export storage reaches its limit, without deleting recordings or clips.

- [`04a0afd`](https://github.com/navali-creations/hinekora/commit/04a0afdf91b9215f8982df3cab23efaa34e7ab58) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Return to the source Draft Edit from Saved Edits.

  Newly saved videos remember the Draft Edit they came from, adding an action on the Saved Edits page that reopens the original editable timeline when it is still available.

- [`04a0afd`](https://github.com/navali-creations/hinekora/commit/04a0afdf91b9215f8982df3cab23efaa34e7ab58) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Faster bookmark discovery and clearer long-session timing.

  Bookmarks are easier to search and understand across the Bookmarks page, recording and rewind details, and the editor.

  - **Bookmark counts:** All and category chips show how many matching bookmarks they contain.
  - **Zone search:** Search bookmark lists by zone name without leaving the current recording, rewind, or editor workflow.
  - **Long recordings:** Bookmark durations, playback timers, and timeline rails use hours once a recording passes 60 minutes.
  - **Reliable details:** Switching recordings no longer lets an older bookmark request replace the new recording, and active rewind locations keep accurate durations in long sessions.

- [`04a0afd`](https://github.com/navali-creations/hinekora/commit/04a0afdf91b9215f8982df3cab23efaa34e7ab58) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** More control over rewinds and clip previews.

  Rewind capture settings and the manual replay/death clip overlay now offer separate controls for how clips are created, previewed, and saved.

  - **Separate durations:** Choose independent lengths for automatic death clips and manual replays. Existing profiles keep their previous rewind length for both settings after updating.
  - **Optional death clips:** Disable automatic death clips while keeping manual replays available; death clips remain enabled by default.
  - **Recording overlay:** Choose whether the recording controls overlay starts minimized.
  - **Playback speed:** Preview clips from 0.25x to 2x and optionally preserve the selected speed when saving or copying.
  - **Fullscreen playback:** Use true fullscreen without stretching the video, exit back to the previous overlay size from either fullscreen control, and click the video to play or pause.

### Patch Changes

- [`d19d59c`](https://github.com/navali-creations/hinekora/commit/d19d59c0e0a664f2104cf73bae70fd977381012a) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Data & Storage no longer appears stuck during gameplay or capture.

  Storage analysis now clearly pauses while Path of Exile or recording is active and resumes automatically afterward, avoiding competing disk work during capture.

  - **Clear status:** Data & Storage explains when analysis is intentionally paused instead of showing an endless loading state.
  - **Reliable refreshes:** Storage path changes and league data cleanup receive a fresh analysis even when another refresh is already running.

## 0.13.0

### Minor Changes

- [`823ef84`](https://github.com/navali-creations/hinekora/commit/823ef8463baf46a8c84163241b46fa5f874434f8) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Keep using Hinekora while edited videos save.

  Video saves now continue in the background with clear progress and controls, so you can move around the app and return without interrupting the result.

  - **Save progress:** Follow the percentage and estimated time remaining alongside a muted preview, with a compact status available in the sidebar.
  - **Safe navigation:** Keep editing or refresh Hinekora while a video saves, then return through **View** without losing the active save or editor project.
  - **Cancellation:** Cancel from the save view or sidebar after confirmation; unfinished files are removed without adding a Saved Edits entry.
  - **Clear guidance:** Dismissible notices explain background saving, cancellation, and how new edits affect only the next video.
  - **Long edits:** Save edited timelines up to 24 hours long.

- [`1d184b1`](https://github.com/navali-creations/hinekora/commit/1d184b116ae243c073f0eb0a7267695f772ae71e) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Adjustable playback speed for editor clips.

  Set individual timeline clips anywhere from 0.25x slow motion to 16x speed, with timing kept consistent throughout the editing workflow.

  - **Editor controls:** Choose a clip speed from the compact timeline toolbar menu and preview the result immediately.
  - **Timeline editing:** Trimming, splitting, clip placement, and recording bookmarks stay aligned with the selected speed.
  - **Saving and sharing:** Saved edits, clipboard copies, and exported videos preserve the chosen speed, duration, and audio timing.

## 0.12.0

### Minor Changes

- [`bed2713`](https://github.com/navali-creations/hinekora/commit/bed271324ea9e804d16807450de0775fd7d72333) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** More accurate and complete aura editing.

  Aura Manager now matches the in-game aura overlay more closely and keeps rapid profile edits reliable.

  - **Layout preview:** Source areas and aura positions use the correct game aspect ratio, so preview placement matches the actual overlay more accurately.
  - **Aura controls:** Rename auras and adjust scale, thickness, opacity, mirroring, straightening, and rotation from organized controls.
  - **Profile workflow:** Create, rename, copy, save, scope, or delete aura profiles directly from Aura Manager, with per-game availability, shortcuts for common actions, and a protected empty default when the final profile is deleted.
  - **Profile reliability:** Rapid edits across multiple profiles are saved without one profile overwriting another.

- [`bbf01e1`](https://github.com/navali-creations/hinekora/commit/bbf01e1ef2545f31f4c388ebf7ece652ec4a6bbe) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Removed:** Aura profile management from Settings.

  The Aura Profiles card has been removed from Settings now that profile management is available directly in Aura Manager.

### Patch Changes

- [`bbf5c90`](https://github.com/navali-creations/hinekora/commit/bbf5c90b5bfa9d564e9f9ba4a879737b546b04f6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Stable Saved Edits page actions while changing leagues.

  The Saved Edits page now keeps its league selector and delete-all action steady while saved edit results refresh after a league change.

## 0.11.0

### Minor Changes

- [`f94494e`](https://github.com/navali-creations/hinekora/commit/f94494ef139c6c26cbe54db8db573acfd1b29447) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** A practical Capture Guide with ready-to-use recording templates.

  Hinekora now helps you choose capture settings without needing to understand video formats or calculate storage requirements yourself.

  - **Capture templates:** Choose a preset for long sessions, everyday recording, sharp gameplay, or maximum detail. The selected template is saved as a capture profile while preserving your current capture source and other personalized settings.
  - **Storage planning:** Compare approximate file sizes from 10-minute clips through 24-hour sessions (seek help if you do that btw) across supported resolutions, motion settings, picture detail, and recording formats.
  - **Format comparison:** See plain-language guidance for H.264, H.265, AV1, and the processor fallback, including compatibility, file-size, and gaming-performance tradeoffs.
  - **Easy access:** Open the guide from the dismissible Templates banner under Capture Settings or from the Help menu. Dismissed banner visibility can be restored from Help settings.
  - **Capture quality:** Recording resolution choices now start at 720p, preventing lower-quality output while retaining options through 4K and ultrawide 1440p.

- [`46050f1`](https://github.com/navali-creations/hinekora/commit/46050f1f5e8d3ce3207bdf93cc720e978de05ea4) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Kakao Games support for Path of Exile and Path of Exile 2.

  Hinekora can now detect the Kakao Games editions and use their client logs, allowing Korean players to complete setup and use capture features normally.

  Kakao Games compatibility builds on solutions shared by [@Heath-knell](https://github.com/Heath-knell).

  - **Game detection:** Recognizes the Kakao Games executable for both Path of Exile games.
  - **Client logs:** Accepts KakaoClient.txt alongside Client.txt for game activity and death detection.
  - **Setup and settings:** Uses clearer client-log wording and shows the expected file location for standard and Kakao Games installations.

- [`5d37a0e`](https://github.com/navali-creations/hinekora/commit/5d37a0ea132befd15fcd1c3e3d077a58f18f1871) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Per-overlay visibility controls for multi-monitor play.

  Hinekora can now keep selected overlays visible whenever Path of Exile or Path of Exile 2 is running, even when the game window is not focused, while still respecting overlays you hide manually.

  Capture stream recovery and the suggestion to keep aura overlays available across focus changes were contributed by [@Heath-knell](https://github.com/Heath-knell).

  - **Overlay settings:** Choose independent focus behavior for recording controls, aura overlays, clip previews, and the grid lines overlay.
  - **Overlay coordination:** Opening the grid lines overlay temporarily hides other overlays, and requested overlays return when editing finishes or game focus changes.
  - **Aura reliability:** The requested aura profile follows the running game and restores correctly after closing or restarting the game.
  - **Capture recovery:** Live Preview and aura capture recover from replaced or temporarily unavailable game windows without continuous background polling.
  - **Capture performance:** Dashboard Live Preview stops while recording or rewind is active, leaving more capture capacity available for gameplay.

- [`4d7b9a3`](https://github.com/navali-creations/hinekora/commit/4d7b9a391acce22ceedb357c2f9b3e839283efbc) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Recording storage limits and usage in the app bar.

  Hinekora now shows how much space recordings and clips use, enforces the configured storage limit, and makes the storage settings directly accessible from the app bar.

  - **App bar:** View combined recording and clip usage with a compact progress bar, then click it to open Data & Storage settings. A warning appears when usage reaches 90% of the limit.
  - **Storage limit:** Choose the maximum storage in gigabytes, or set it to 0 for unlimited storage.
  - **Automatic cleanup:** When the limit is exceeded, Hinekora removes the oldest recordings and clips to make room for new captures while protecting active recording and rewind files.
  - **Cleanup reliability:** Storage maintenance is deferred during performance-sensitive capture work when possible and safely resumes after an interrupted cleanup.

### Patch Changes

- [`557cb9f`](https://github.com/navali-creations/hinekora/commit/557cb9fc64a4041366ff198e84e08d45226048d6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Smoother recording and playback during demanding gameplay.

  Hinekora now prioritizes capture and playback over nonessential previews and storage calculations, reducing contention that could cause dropped frames or slideshow-like video.

  - **NVIDIA recording:** Real-time capture now favors consistent frame delivery under heavy GPU load.
  - **Recording playback:** Timeline thumbnails pause while a recording is playing so they do not compete with video playback.
  - **Background work:** Aura editing previews use a lighter frame rate, while storage usage checks stay out of the capture path when a game or recording is active.
  - **App bar:** Storage usage loads in the background and handles refresh failures without delaying startup or capture.

## 0.10.0

### Minor Changes

- [`e90f003`](https://github.com/navali-creations/hinekora/commit/e90f003abb5013273675b8edf02139419af22642) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** League-aware media libraries and capture controls.

  Hinekora now keeps Path of Exile league choices aligned with refreshed league data, remembers more of your library preferences, and polishes several dashboard, editor, and settings controls.

  - **League defaults:** Fresh installs start on Standard. Successful league refreshes follow the provider's current league, including Standard between challenge leagues, while preserving saved choices.
  - **Media libraries:** Clips, recordings, rewinds, bookmarks, saved edits, and the editor remember the selected league and show a fetching state while league data refreshes.
  - **Clips and editor:** The Clips page remembers whether you were viewing death clips or manual replays, and the editor remembers the selected My Media filter.
  - **Saved edits:** The delete-all action is hidden when there are no saved edits, and auto-pruning keeps the last five edits by default.
  - **Dashboard and settings:** Capture mode tabs, locked settings, live preview, source controls, editor debug access, and overlay controls have been tightened up visually.
  - **Privacy:** Usage analytics have been removed. Crash reporting is enabled by default and can be disabled in settings; the change takes effect after restarting Hinekora.

### Patch Changes

- [`f11fbd7`](https://github.com/navali-creations/hinekora/commit/f11fbd70b2fe88f391f882d4ce0add64c093747f) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Consistent navigation controls.

  Tabs now use the same compact, rounded appearance across Hinekora.

  - **Tab navigation:** Dashboard capture controls, Settings, Clips, My Media, and editor panels now share consistent selected, disabled, and hover states. Longer tab rails remain on one row and scroll horizontally when space is limited.
  - **App bar:** Offline game status is easier to read, and game and league controls no longer show the heavy outlines that competed with the active selection.

## 0.9.0

### Minor Changes

- [`43b5686`](https://github.com/navali-creations/hinekora/commit/43b5686e17d149603b35f11d2674888b4ce2311a) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Quick edit and mute workflow for manual replays and death clips.

  You can now trim and refine clips directly from the replay clip overlay without switching to a separate editor flow, including quick playback trimming and one-click handoff back to the editor.

  - **Overlay controls:** Added inline trim controls in the manual replay and death clip overlay to jump, drag, and adjust clip boundaries, then save or continue into the editor with current trim settings.
  - **Audio control:** Added a dedicated mute toggle on the overlay so you can review clips silently and quickly while trimming.
  - **Mute export behavior:** When muted, overlay copy/save operations export a silent clip. The output file will be rendered without an audio track (including when only mute is enabled with no trim changes).
  - **Post-save navigation:** Added an inline “Open in Clips view” action in the save confirmation message after a successful save and suppressed during copy/save processing, to open that clip in the Clips view.
  - **Preview playback:** Video frames now stay on the browser's native playback path while the elapsed timer and timeline marker refresh smoothly at the clip frame rate.
  - **Playback resource handling:** Aura capture is suspended while a clip preview is open and restored when it closes, leaving more GPU capacity for video decoding without interrupting the replay buffer.
  - **Clip playback compatibility:** New manual replays and death clips prefer hardware H.264, with software H.264 fallback, at 1920x1080 capped at 60 fps for smoother preview playback. Full run recordings keep their configured encoder, resolution, and frame rate.
  - **Constrained-system previews:** When 720p preview quality is selected and the media renderer is available, replay overlays use a temporary proxy while the original 1080p60 clip remains untouched for saving, clipboard, detail playback, and editing. Busy renderers fall back to the original replay instead of delaying the overlay.
  - **Configurable preview quality:** Rewind settings can use the original 1080p clip immediately or prepare a lighter 720p proxy for lower GPU usage. Tooltips explain the startup and playback tradeoff for each mode.
  - **Preview preparation feedback:** The overlay replaces its shimmer with a dotted glow loader and reports live FFmpeg proxy-encoding progress.

### Patch Changes

- [`b174914`](https://github.com/navali-creations/hinekora/commit/b1749140e487116bf64b3e6eb8ec73d967c63591) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Smoother playback on recording and rewind detail timelines.

  Recording and rewind detail pages now keep video playback, elapsed time, and the timeline marker aligned while doing less work during playback.

  - **Playback timelines:** Elapsed time and the timeline marker now follow presented video frames smoothly without refreshing the full interface for every frame.
  - **Seeking:** Timeline jumps and five-second skip controls stay responsive and recover cleanly when video frames are delayed.
  - **Rewind sessions:** Moving between linked clips keeps the session timeline synchronized with the currently playing moment.

## 0.8.0

### Minor Changes

- [`a548924`](https://github.com/navali-creations/hinekora/commit/a5489244bbcbf85727e4780758339d0ce4f29429) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Recording bookmarks in the editor.

  The editor can now load bookmarks for the selected recording clip, show matching markers on the timeline, and keep the bookmark list aligned while clips are selected or trimmed.

  - **Editor bookmarks:** Open the bookmarks panel with Ctrl+B, filter by category, hover bookmarks to preview their timeline span, and press Escape to clear the selected bookmark.
  - **Timeline editing:** Bookmark markers and highlighted ranges follow the selected recording clip and update as trim handles reveal or hide bookmarked moments.
  - **Multi-recording edits:** Selecting another recording clip switches the bookmark list and timeline markers to that recording without showing bookmarks from other clips.

- [`dd5ff39`](https://github.com/navali-creations/hinekora/commit/dd5ff39c90b0013a8a26400218c24a1f279068d6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Global keybindings for capture moments.

  Hinekora can now handle capture shortcuts even when Hinekora or Path of Exile is not the focused window, so recording bookmarks and rewind clips can be saved without switching apps.

  - **Recording bookmarks:** Press Alt+B by default to add a manual bookmark while session recording is active.
  - **Manual replays:** Press Alt+C by default to save a manual replay while rewind is active.
  - **Settings:** Change, clear, or reset these shortcuts from the Keybinds tab, with internal shortcut conflicts shown before they interfere with focused app controls.

- [`5810de0`](https://github.com/navali-creations/hinekora/commit/5810de0bccb54bee070b10518f938fe426210baa) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Overlay settings for startup visibility.

  The Settings page now has an Overlay tab for choosing how overlays behave when Hinekora starts and when aura positions are being edited.

  - **Recording overlay:** Hide the recording overlay by default on startup, then show or hide it later from the app bar overlay button.
  - **Aura overlay:** Turn off the border and glow shown while the aura overlay is unlocked for editing.
  - **Help settings:** Dismissible alerts now use visible/dismissed toggles that match beacon controls.

### Patch Changes

- [`29b40f5`](https://github.com/navali-creations/hinekora/commit/29b40f5865f0614c26c5d9a31a7c8257d9afc358) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep the editor timeline aligned after trimming longer clips.

  The editor timeline now keeps the visible ruler, clip rail, zoom controls, and media drops in sync when a clip is trimmed shorter than its original source video.

  - **Timeline trimming:** Trimming the end of a longer clip no longer makes the timeline rail collapse to the shortened edit length.
  - **Media drops:** Dropping new media onto the timeline now lands at the expected point on the visible rail.
  - **Zoom controls:** Timeline zoom boundaries use the same visible duration as the editor timeline.

- [`5fa6f17`](https://github.com/navali-creations/hinekora/commit/5fa6f1781852f0c6991803349a5ff5a332f7e7df) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Hide unavailable replay clips from the editor media picker.

  Missing or corrupted clip files no longer appear as usable media in the editor, and the Clips page now makes unavailable clips clearly non-playable while still letting you delete the stale entry.

  - **Editor My Media:** Death clips and manual replays with missing video files are filtered out before pagination.
  - **Clips page:** Missing clips show an unavailable media indicator, cannot be opened or revealed, and keep delete available for cleanup.

- [`b0c84d3`](https://github.com/navali-creations/hinekora/commit/b0c84d3c8c49f309ece9a589eec5861d8cb79f59) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Rebuilt Path of Exile detection around a dedicated Windows watcher so brief game-status blips no longer stop recording or rewind unexpectedly.

## 0.7.0

### Minor Changes

- [`8e62f8f`](https://github.com/navali-creations/hinekora/commit/8e62f8fc09e55aa33151601cd6594b5acfd6f836) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Bookmarks for recordings and rewind activity.

  Hinekora can now track gameplay moments while recording or running rewind, then show those moments in dedicated bookmark views, recording timelines, and rewind activity sessions.

  - **Bookmarks:** Adds a Bookmarks page with category filters, game and league context, manual bookmark rename/delete actions, and direct links back to the related recording or rewind moment.
  - **Automatic tracking:** Detects location changes, deaths, towns, hideouts, maps, bosses, and manual replays from the active Path of Exile client log while capture is active.
  - **Recording details:** Adds an editor-style bookmark timeline with colored location spans, category markers, playback controls, latest markers, and click-to-jump bookmark navigation.
  - **Rewind activity:** Adds a Rewinds page and rewind detail view for tracked rewind sessions, with linked death clips and manual replays playable directly inside the session timeline.
  - **Recorder overlay:** Adds a bookmark action so memorable moments can be marked during capture without opening the main app.

### Patch Changes

- [`e1f6693`](https://github.com/navali-creations/hinekora/commit/e1f66934a3bdebc72eeb6aa26dd67359f3bfe723) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep capture controls locked during active recording or rewind.

  The dashboard and app bar now update their locked state as soon as session recording or rewind starts, so the active capture session cannot be changed mid-recording.

  - **Capture profiles:** Disables profile switching, profile edits, and live preview source changes while recording or rewind is active.
  - **App bar:** Keeps the recording game selected and prevents switching to the other Path of Exile game until capture stops.
  - **Saved recordings:** Keeps the game tied to the active recording session even if dashboard settings change later.

## 0.6.1

### Patch Changes

- [`378afa7`](https://github.com/navali-creations/hinekora/commit/378afa749f5c9bea9adc3bc08246b4b1756aa746) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Make profile switching and overlays more reliable after relaunch.

  Capture profiles, aura profiles, and overlay windows now stay in sync more consistently when Hinekora starts while Path of Exile is already running, when switching games, or when changing profiles from the dashboard and recorder overlay.

  - **Capture profiles:** Remembers profile selection more reliably across relaunches and game switches.
  - **Aura overlays:** Keeps aura profile selection aligned with the active game so overlays continue to render after startup and profile changes.
  - **Recorder overlay:** Keeps profile selection and locked settings behavior consistent between the expanded and compact overlay controls.
  - **Dashboard settings:** Prevents stale profile, settings, or game-process updates from overwriting newer choices.

## 0.6.0

### Minor Changes

- [`1ce1576`](https://github.com/navali-creations/hinekora/commit/1ce1576fd45a221cbfdba67a1e327a7e4caf358d) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Capture profiles and automatic recording startup.

  Hinekora can now remember separate capture setups and automatically continue recording or rewind once the selected Path of Exile game is available, making it easier to relaunch the app without rebuilding the same recording setup every time.

  - **Capture profiles:** Save and switch between recording, rewind, capture, audio, game, and live preview source choices without mixing them with aura profiles.
  - **Profile locking:** Lock a capture profile to protect its saved setup, then unlock it when you intentionally want dashboard setting changes to update that profile.
  - **Automatic capture:** Let session recording or rewind start automatically when the selected game is already running, or wait and continue once the game launches.
  - **Profile management:** Manage capture profiles and aura profiles in separate Settings columns, with game-specific profile switching from the dashboard.
  - **Onboarding:** Updates the capture setup guidance to explain capture profiles, source selection, recording modes, and automatic capture behavior.

- [`3bc4b6d`](https://github.com/navali-creations/hinekora/commit/3bc4b6deb6c5c79bea636924ea19d2d7a42646f7) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Saved edits, refreshed aura visuals, recorder overlay controls, and editor workflow improvements.

  Hinekora now has a dedicated Saved Edits library, refreshed aura icons, clearer recorder overlay controls, and a more predictable editor timeline, making it easier to reopen edits, manage source media, discover editor controls, and keep timeline navigation readable while working with many clips.

  - **Saved Edits:** Adds a saved edit page with sorting, paging, league filters, delete and reveal actions, while keeping source recordings and clips intact.
  - **Editor media rail:** Shows saved edits alongside source media, keeps filtering and pagination responsive, and includes edits that use clips from multiple games or leagues in each matching filter.
  - **Editor save flow:** Renames editor Export labels to Save so the editor language matches the saved-edit workflow.
  - **Timeline editing:** Adds a fit timeline control, keeps a short visual tail after the edit, and switches trim handles consistently when clips become too narrow.
  - **Editor toolbar:** Moves undo and redo into the timeline toolbar, adds editor shortcuts, and adds an editor help modal for reviewing available controls.
  - **History:** Keeps the latest 50 meaningful edit steps, labels trim start and trim end actions more clearly, and shows clip names where useful.
  - **Aura icons:** Refreshes aura icons across the app for a clearer and more consistent visual language.
  - **Recording overlay:** Refreshes the expanded and minimized overlay layouts, adds clearer aura controls for edit, default, arc, and pointer auras, and keeps the timer and window controls compact.
  - **Replay wording:** Renames Manual Clips to Manual Replays across the app.
  - **Dashboard and app bar:** Makes the existing recording and rewind dashboard guidance dismissible, lets recording/rewind and group play banners be re-enabled from the Settings help panel, and changes the app bar More Options button into a Help menu.

- [`3dbc156`](https://github.com/navali-creations/hinekora/commit/3dbc156ad042e0427e10b3fe0bf61757f68f2545) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Custom rewind duration and clearer recording settings.

  Hinekora now keeps a longer rewind buffer and lets death clips and manual replays save a custom amount of recent gameplay, while the dashboard settings are split into focused Recording, Rewind, Capture, and Audio tabs.

  - **Rewind settings:** Choose a preset or custom duration up to 60 seconds for death clips and manual replays.
  - **Recording settings:** Control overlay hiding separately for full-session recordings and rewind clips.
  - **Audio settings:** Loads audio devices with a visible loading and refresh state so opening the Audio tab feels smoother.
  - **Local settings:** Adds a dismissible reminder that recorder settings are saved locally, with a Help settings control to show it again.
  - **Manual Replays:** Moves existing Manual Clips storage into Manual Replays and keeps saved replay paths aligned when possible.

### Patch Changes

- [`868c7b1`](https://github.com/navali-creations/hinekora/commit/868c7b1795e48559e2e42155c7e9c20bcdb86706) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Make editor loading, trimming, and project saves steadier.

  The editor now avoids repeated media loads while opening edits, keeps the timeline ruler stable during trim adjustments, and saves timeline changes after the edit is committed instead of during every drag movement.

  - **Editor loading:** Opening the editor or a saved edit waits for the route and local settings before refreshing My Media, reducing duplicate media loads.
  - **Timeline trimming:** The time ruler no longer shrinks under the cursor while trimming the end of the last clip.
  - **Project saves:** Timeline edits, undo/redo, and project renames are saved in a safer order so local edits are not overwritten by stale save responses.

- [`031708b`](https://github.com/navali-creations/hinekora/commit/031708bd2337e800ab407ea5943a8d1a968226e0) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make aura overlays feel smoother.

  Thanks to the recent aura calculation improvements, custom aura overlays can now move to 60 FPS capture and redraw pacing, so arched and pointer auras should feel less choppy during gameplay.

  - **Aura overlay:** Uses 60 FPS capture for smoother live overlay updates.
  - **Custom aura shapes:** Arched and pointer aura sampling now redraws at the intended pace without unnecessary fallback work.

## 0.5.0

### Minor Changes

- [`8396ca9`](https://github.com/navali-creations/hinekora/commit/8396ca9f83a0dc2665e7e06372ee1717308d3ecc) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Group play death clip filtering.

  Hinekora can now use an optional character name to keep death clips focused on your own deaths when playing in a party.

  - **Dashboard:** Shows a dismissible group play reminder with a shortcut to Game Settings when character names are missing.
  - **Game Settings:** Adds separate Path of Exile 1 and Path of Exile 2 character fields, with help text explaining they are mainly for group play.
  - **Death clips:** When a character name is set, teammate death lines in Client.txt are ignored, and character-name-only updates are not tracked by usage analytics.

- [`bbc3833`](https://github.com/navali-creations/hinekora/commit/bbc383392b48b9ab2a5806b9f1a7dd819f91d46f) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Pointer aura selection.

  Hinekora can now create aura overlays from connected points, making it possible to track narrow or angled UI elements that do not fit a rectangular or arched selection.

  - **Aura Manager and recording overlay:** Added an “Add pointer aura” flow for selecting up to six connected points on the screen.
  - **Aura editing:** Pointer auras can be resized, mirrored, rotated, thickened, and spaced from the properties panel.
  - **Selection polish:** Pointer and arched selections now show clearer guides and boundaries while choosing or editing aura regions.

### Patch Changes

- [`6402304`](https://github.com/navali-creations/hinekora/commit/64023044df6fb754d3752c5e65e4925b83ebec62) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Clarify aura editing controls.

  Aura editing and grid selection now keep the main exit shortcut visible while moving detailed guidance into the overlay controls panel, so it is clearer how to leave editing mode and what each aura selection type does.

  - **Aura overlay:** Shows a persistent Esc hint while aura editing is unlocked and keeps disabled actions visually consistent while selecting a new aura.
  - **Grid selector:** Shows the same Esc hint while choosing a region and keeps the helper panel focused on selection controls.
  - **Controls help:** Adds clearer in-overlay reference panels for aura editing and grid selection without covering selected aura controls.

- [`6402304`](https://github.com/navali-creations/hinekora/commit/64023044df6fb754d3752c5e65e4925b83ebec62) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Update Attributions page links.

  Attribution credits now stay aligned with the README.

  - **Attributions:** Shows the README credit list in the app.

- [`6402304`](https://github.com/navali-creations/hinekora/commit/64023044df6fb754d3752c5e65e4925b83ebec62) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Make editor exports and clipboard copies more reliable.

  Editor exports and copied clips now use the installed app's bundled media tools correctly, and recordings use the actual MP4 length when building the editor timeline.

  - **Editor:** Save and Copy to clipboard should no longer fail because the bundled media tool could not be launched from the installed app.
  - **Recording library:** Recordings with fractional-second lengths now keep their precise duration instead of being rounded to the nearest second.

- [`bbc3833`](https://github.com/navali-creations/hinekora/commit/bbc383392b48b9ab2a5806b9f1a7dd819f91d46f) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make custom aura shapes smoother and safer.

  Pointer and arched auras now handle narrow selections and saved crop data more reliably, especially when editing or dragging overlays.

  - **Aura performance:** Pointer auras and straightened arched auras use bounded video sampling so small shapes stay responsive.

## 0.4.1

### Patch Changes

- [`c756923`](https://github.com/navali-creations/hinekora/commit/c75692398d4bdff7057225a66affd50993b7b472) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Show images in What’s New release notes.

  GitHub release images now render inside the What’s New modal instead of appearing as raw image markup.

## 0.4.0

### Minor Changes

- [`edbc945`](https://github.com/navali-creations/hinekora/commit/edbc9457ba598ee65d56774c5e6f2e9f8877e739) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Experimental support for arched aura selections.

  Aura overlays can now be created from curved regions, making it possible to track arc-shaped UI elements like energy shield, spirit or rage bands instead of only rectangular areas.

  - **Aura Manager:** Added an arched aura flow with point-based curve selection.
  - **Aura editing:** Arched auras can be focused from the overlay, resized, mirrored, rotated, thickened, and optionally straightened.
  - **Recording overlay:** Added a quick action for creating arched auras while using the overlay controls.

  Note: Arched Aura is running at 24 fps, as it's pretty dense on performance. We may try to optimize it in the near future.

  The next Minor release will contain Pointer Selection. Idea is to connect `n` amount of pointers to create a straight line.
  This will be helpful to track Ward resource.

  Pointer Selection is the last planned aura selection type.

## 0.3.0

### Minor Changes

- [`61335ed`](https://github.com/navali-creations/hinekora/commit/61335edaa4ac9237997fb0a66e85f51eaa042bf6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make game detection, Live Preview, and window controls more reliable.

  Hinekora now tracks Path of Exile windows more accurately, keeps capture sources in sync when the game appears, and remembers app window placement between launches.

  - **Game status:** Path of Exile 1 and Path of Exile 2 detection now handles shared Steam and standalone process names more carefully.
  - **Live Preview:** Capture sources refresh again when a running game window appears shortly after process detection.
  - **Windows and tray:** The main app and recording controls remember their positions, and the tray menu now includes Help, GitHub, Discord, and Quit actions.
  - **Overlays:** Aura and recording overlays behave more predictably when games close, focus changes, or overlay setup windows are dismissed.

### Patch Changes

- [`948cdf9`](https://github.com/navali-creations/hinekora/commit/948cdf9894a1085b79ac5d75467bc2bd2d19b2d6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep overlays steady while editing auras and crop regions.

  Hinekora now handles overlay setup focus more carefully, so recording controls and aura overlays stay visible when setup tools briefly take focus from the game.

  - **Aura editing:** Unlocking aura editing no longer makes recording controls flash off before crop selection opens.
  - **Crop selection:** Closing the grid selector keeps overlays steady while focus returns to the game.
  - **Game focus:** Overlay visibility now follows the latest Path of Exile focus events instead of assuming focus from the app window or running process.

- [`f859683`](https://github.com/navali-creations/hinekora/commit/f85968399ba687cfb91829c1dac3f4e34f612cea) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make the aura lock prompt easier to notice.

  The “Auras locked” hint now appears near the top of the aura overlay with a clearer lock icon, matching status color, and a brief beige shimmer before it fades away.

  - **Aura editing:** The lock handoff message is larger and easier to read when control returns to the game.
  - **Visual polish:** The hint now matches Hinekora’s beige overlay styling while using the same running-status accent for the lock label.

- [`6ff5ca0`](https://github.com/navali-creations/hinekora/commit/6ff5ca007c4a89f05623df59f8d7a4735250d1c0) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep aura positions steady after dragging or resizing.

  Aura overlays now stay where you release them while Hinekora saves the edit, instead of briefly jumping back or continuing to follow the cursor after the mouse button is released.

  - **Aura editing:** Dragged auras hold their released position while the save finishes.
  - **Aura resizing:** Resized auras keep their released size and ignore extra pointer movement after release.

- [`69cf19f`](https://github.com/navali-creations/hinekora/commit/69cf19f9be78c7b23b24ce0695b05dfac6a16496) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Hide setup overlays when focus moves away from the game and Hinekora overlays.

  Aura editing and crop selection overlays now step out of the way if you focus another app while the game is unfocused, then return when Path of Exile is focused again.

  - **Aura editing:** Unlocked aura overlays no longer keep the monitor blocked after focus moves elsewhere.
  - **Crop selection:** The grid selector pauses without canceling the pending selection, then restores when you return to the game.

## 0.2.1

### Patch Changes

- [`d9b6d7d`](https://github.com/navali-creations/hinekora/commit/d9b6d7deae511f15cbb5217d02daff427fb59d7b) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Show the correct Path of Exile game as running.

  Hinekora now handles Steam's generic Path of Exile process more carefully, so playing Path of Exile 2 should no longer make Path of Exile 1 appear as the running game.

  - **Game status:** Generic Steam process detection now uses the game window title when available instead of guessing from the selected game.
  - **Game switching:** Re-selecting the current game no longer restarts the Client.txt watcher or refreshes game status unnecessarily.

## 0.2.0

### Minor Changes

- [`9917219`](https://github.com/navali-creations/hinekora/commit/991721998632ab80f43d8463e9df0c0378a26087) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make clip preview actions clearer and faster to use.

  The preview overlay for death clips and manual replays now uses clearer action labels and can send the current clip straight to the editor.

  - **Clip preview:** Open is now Fullscreen, and Folder is now Show in Explorer.
  - **Editor shortcut:** Use Edit from the preview overlay to open the generated death clip or manual replay in the editor.

  There is a planned feature to make trimming in the overlay itself, but for now this feature will suffice.

### Patch Changes

- [`00c652c`](https://github.com/navali-creations/hinekora/commit/00c652cf1fd017b52c1e2590d094f2fd13edc59f) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep overlays from appearing over the desktop after waking Windows.

  Hinekora now rechecks the latest game focus state when the system resumes or unlocks, so requested overlays only return when Path of Exile is actually focused.

  - **Aura overlay:** Persistent aura overlays no longer pop back over other apps just because the game process is still running.
  - **System resume:** Overlay restore stays lightweight and uses the existing game focus history instead of launching extra system probes.

- [`d3a7596`](https://github.com/navali-creations/hinekora/commit/d3a759640f8f863020815c8b5035e6e8cad3c558) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Clean up saved editor edits from More Options.

  The editor More Options menu now includes clearer controls for removing saved edits and keeping the saved edit list short.

  - **Editor cleanup:** Delete all saved edits from the editor menu when you want to reset the saved edit list.
  - **Confirmation:** Delete edit and Delete all edits ask for confirmation before removing saved edits.
  - **Auto-prune:** Enable Auto-prune all but last 5 to automatically remove older saved edits while keeping the latest ones available.

- [`c23583b`](https://github.com/navali-creations/hinekora/commit/c23583bf4589897c1fb56c3521ffe49f39763f40) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Prevent `/deaths` from creating death clips.

  Hinekora now ignores the in-game death counter summary and only triggers death clips from actual slain log lines.

- [`0b5e7c5`](https://github.com/navali-creations/hinekora/commit/0b5e7c52b0ebf1a1d325a09a06c90b0ac3c23caa) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make the editor timeline playhead feel smoother during playback.

  The editor timeline now updates the playhead more fluidly while keeping the timeline view steady as playback follows zoomed-in clips.

- [`7df17d5`](https://github.com/navali-creations/hinekora/commit/7df17d547b05877565fe6afa20679e13633059a0) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make capture preview, editor playback, and clip libraries more reliable.

  Hinekora now does less work during startup and keeps preview data lighter, while fixing a few cases where overlays or edited clips could behave unexpectedly.

  - **Live Preview:** Capture sources load faster, thumbnails are loaded only when needed, and cached preview images are kept bounded.
  - **Editor:** Clips with corrected media durations no longer stop playback early or jump back to the start before the real clip end.
  - **Clip libraries:** Replay updates are applied incrementally, and media library sorting has been tuned for smoother browsing.
  - **Aura editing:** The crop selector closes when it loses focus, so grid lines do not linger after leaving the game flow.

- [`b2f9cb7`](https://github.com/navali-creations/hinekora/commit/b2f9cb7153dfad45369cb7dc5cab82a40e90d685) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep editor timelines from saving broken clip layouts.

  The editor now normalizes timeline clips before opening, refreshing, and saving projects, and rejects overlapping clip state before it can corrupt playback or exports.

  - **Timeline editing:** Clips stay ordered without partial overlaps when gaps are removed, media is refreshed, or older project state is reopened.
  - **Editor tests:** Added Playwright coverage for timeline interactions, playback controls, keyboard shortcuts, export actions, and saved edit cleanup flows.

## 0.1.2

### Patch Changes

- [`b56e04b`](https://github.com/navali-creations/hinekora/commit/b56e04bb0fd5ac1b5ebfb582db2b9ac245633401) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Align aura overlays correctly on ultrawide displays.

  Aura overlays now keep their expected position when the game is shown on wider screens, instead of being placed too far to the left.

  - **Aura overlay:** Existing 16:9 aura positions are centered correctly on ultrawide captures.
  - **Aura editing:** Moving, resizing, or adding auras keeps the overlay position consistent with the capture size used for setup.

## 0.1.1

### Patch Changes

- [`ffc4851`](https://github.com/navali-creations/hinekora/commit/ffc4851d481a1b616822db214444c20eb1672d5b) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Changed:** Update selectable Path of Exile leagues.

  The game selector now shows the current league choices for each supported Path of Exile game and falls back safely from older saved league selections.

  - **Path of Exile 1:** League choices are now Standard and Mirage.
  - **Path of Exile 2:** League choices are now Standard and Runes of Aldur.

  For now these leagues are hardcoded and act as a temporary solution. Future patch will add support for more leagues with auto-discovery when leagues either start or finish.

## 0.1.0

### Minor Changes

- [`05261f2`](https://github.com/navali-creations/hinekora/commit/05261f2bf9e3da0cca4daf94c9f7d8bd6c627f38) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Choose audio input and output devices for recordings.

  Recording settings now include a separate Audio Settings card for selecting microphone input and desktop output audio.

### Patch Changes

- [`ad620ec`](https://github.com/navali-creations/hinekora/commit/ad620ec6639a95e4f42ea52c85a16610789ae497) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Keep exported editor videos inside the preview area when the window is maximized.

  Saved video previews now stay bounded by the available viewer space so the video controls remain reachable in larger window layouts.

- [`ad620ec`](https://github.com/navali-creations/hinekora/commit/ad620ec6639a95e4f42ea52c85a16610789ae497) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Avoid overlapping end labels on the editor timeline ruler.

  Longer recordings now skip cramped final ruler labels when they would collide with the previous time marker.

- [`ad620ec`](https://github.com/navali-creations/hinekora/commit/ad620ec6639a95e4f42ea52c85a16610789ae497) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Open recording edits with the redirected clip already selected.

  Using Edit from a recording detail page now loads the recording onto the editor timeline and shows it in the preview immediately.

- [`ad620ec`](https://github.com/navali-creations/hinekora/commit/ad620ec6639a95e4f42ea52c85a16610789ae497) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Stop recording links from reloading clips after local editor changes.

  After opening a recording in the editor, New edit and deleting the only timeline clip now stay under your control instead of pulling the original recording back onto the timeline.

## 0.0.11

### Patch Changes

- [`59403eb`](https://github.com/navali-creations/hinekora/commit/59403eb12922f2475e735868558b67227bb1fc89) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Editor timeline feedback and recording duration recovery.

  The editor is easier to use while trimming, copying, and opening recordings that previously had missing or stale duration details.

  - **Editor timeline:** Recordings now open with extra timeline room, trims keep the source-length rail stable so clips visibly shrink, playback follows the timeline marker while scrolled, Ctrl plus mouse wheel zooming has clearer ruler detail, rail handles have a small internal edge inset, and the playhead thumb is cleaner without overlapping hover labels.
  - **Copy to clipboard:** The editor now shows Processing, Copied, or Copy failed feedback and pauses editor actions while copying is running.
  - **Recording library:** Full recordings can recover duration from MP4 metadata, and changed files no longer keep stale durations when metadata cannot be read.
  - **Diagnostics:** Editor export and media probing logs now include clearer checkpoints for troubleshooting packaged builds.

## 0.0.10

### Patch Changes

- [`0d6d8d7`](https://github.com/navali-creations/hinekora/commit/0d6d8d78564a91b0aba387f812b81ab64dcb6f4c) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Recorder overlay controls and aura setup.

  The in-game overlay workflow is smoother for recording, rewind clips, aura editing, and capture visibility.

  - **Recorder overlay:** Adds Recording and Rewind tabs, a minimized view, one shared start/stop control, a profile picker, and quick aura actions from inside the game.
  - **Aura editing:** Adds one-click aura source selection from the recorder overlay, clearer locked/unlocked states, selected-aura highlighting, Esc to lock or cancel, Del to remove, and Ctrl+Z/Ctrl+Y undo and redo.
  - **Capture settings:** Adds a Hide overlays from recordings and rewind toggle so Hinekora overlays can stay out of recordings, clips, screenshots, and external capture tools.
  - **Overlay behavior:** Keeps aura editing visible while selecting crop regions, avoids hiding aura overlays when closing replay clips, and starts overlays more reliably when the game is already running.
  - **Guidance and diagnostics:** Updates onboarding beacons for the new controls and makes overlay, focus, and diagnostic logs easier to follow.

## 0.0.9

### Patch Changes

- [`b7ae6a1`](https://github.com/navali-creations/hinekora/commit/b7ae6a1829407289aa47aaae7738a7e7a01d3d5a) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** App icon polish.

  - **App identity:** Refreshed app icons are included across packaged app assets.

## 0.0.8

### Patch Changes

- [`08190dd`](https://github.com/navali-creations/hinekora/commit/08190dd9d450753593c6f8caa5455ca90520a08f) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Aura Manager preview and aura creation flow.

  Hinekora now makes it easier to focus on the aura you are editing while still allowing you to compare all aura placements when needed.

  - **Aura Manager:** The preview focuses on the selected aura by default, with a Show all auras option when you want to see the full overlay layout.
  - **Adding auras:** Add new aura now unlocks the aura overlay automatically when needed, so creating and positioning a new aura takes one fewer step.

## 0.0.7

### Patch Changes

- [`01bb7f4`](https://github.com/navali-creations/hinekora/commit/01bb7f49a94a902573469fa752513632b3edd078) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Recording source detection and editor save reliability.

  Hinekora is more reliable when switching between Path of Exile games, recording native game sources, and saving edited clips.

  - **Recording:** Path of Exile 1 and Path of Exile 2 running states now follow the selected game more reliably, and capture sources refresh after switching games.
  - **Native source:** Game window sources keep the expected native display resolution instead of falling back to the wrong output size.
  - **Overlays:** Recording and clip preview overlays stay available while interacting with their own windows.
  - **Editor:** Saving from More Options now opens the export dialog normally without freezing the app.

## 0.0.6

### Patch Changes

- [`bdbb9d1`](https://github.com/navali-creations/hinekora/commit/bdbb9d122516a51e39bc252bf813f5f20e3776a6) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Interactive onboarding guidance for recording, editor, and aura setup.

  Hinekora now shows contextual beacons that explain the main recording, editor, and aura controls directly inside the app.

  - **Guided recording:** Beacons explain game selection, the recorder overlay, capture mode, Start, capture source, and capture settings.
  - **Editor:** Beacons explain My media, preview source, editor profiles, more options, and timeline shortcuts.
  - **Aura Manager:** Beacons explain profile selection, lock and unlock behavior, adding new auras, and source versus aura position previews.
  - **Help settings:** A new Help area lets you reset or manage onboarding beacons after dismissing them.
  - **Polish:** Page transitions, pulsing beacon rings, and consistent info alerts make the guidance easier to follow.

## 0.0.5

### Patch Changes

- [`83c53c6`](https://github.com/navali-creations/hinekora/commit/83c53c6c9ff9bd64ed381428b507d1d1ddc26368) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Troubleshooting access to Developer Tools.

  Hinekora now makes troubleshooting, release discovery, and navigation a little easier to use.

  - **Troubleshooting:** Adds an Open DevTools action for checking renderer logs and UI state in installed builds.
  - **What's New:** Makes release version chips and contributor badges easier to read in the Hinekora theme.
  - **Navigation:** Refreshes the Dashboard, Recordings, and Editor icons, and moves Editor to the bottom of the sidebar.
  - **Releases:** Points users to the latest Windows installer directly from the README.

## 0.0.4

### Patch Changes

- [`9171579`](https://github.com/navali-creations/hinekora/commit/91715798d485ff46c69540b7a6073f05f4f42cc4) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Fixed:** Rewind recording startup in installed builds.

  Hinekora now starts the packaged recorder from the correct installed runtime files, avoiding a crash when pressing Start in the released app.

## 0.0.3

### Patch Changes

- [`5a4c795`](https://github.com/navali-creations/hinekora/commit/5a4c795c82ff3e3aaf2d06e1edea81eca9d75324) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Added:** Easier troubleshooting for recording and startup problems.

  Hinekora now keeps local diagnostics available independently from crash reporting telemetry and adds a Settings section for opening the diagnostic log when something goes wrong.

  - **Settings:** Adds a Troubleshooting tab with an Open log file action.
  - **Recording:** Start and overlay controls now explain why recording actions are unavailable.
  - **Setup:** Makes the setup sidebar fill the full setup card height for a cleaner first-run flow.

## 0.0.2

### Patch Changes

- [`a68b4ca`](https://github.com/navali-creations/hinekora/commit/a68b4caff316210575471d107eb34229268cbbe4) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  **Improved:** Make recording startup easier to diagnose.

  Hinekora now leaves clearer local diagnostics when rewind recording starts, especially around the native recording steps that can fail before the app has time to show an error.

  - **Recording:** Adds more detailed checkpoints while preparing capture sources, encoders, and replay buffering.
  - **Installed app:** Keeps packaged app data separate from development data so release builds start from the right local state.

## 0.0.1

### Patch Changes

- [`2573a8b`](https://github.com/navali-creations/hinekora/commit/2573a8bfe3ee510e43933db231625c4f10241066) Thanks [@sbsrnt](https://github.com/sbsrnt)!

  Trigger initial release automation.

## 0.0.0

### Patch Changes

- Initial Hinekora prototype with capture preview, replay clips, full-run recordings, crop/mirror overlay tools, and portable state transfer.
