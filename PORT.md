# Port and attribution record

**2026-12-31, v0.1.12.** Xiayuxuann updated the shared renderer, Windows and macOS usage scheduling, regression tests, version metadata and bilingual guides. Pointer updates are coalesced per frame, small edge drags reuse effect buffers, slider previews avoid unrelated layout work and the Dock releases closed controls. Idle conversations check local counters less frequently while keeping fast follow-ups after generation. No upstream files, artwork or license terms changed.

**2026-12-31, v0.1.11.** Xiayuxuann updated the shared renderer, controls, tests, bilingual guides and release metadata. The adapted `upstream/dual-mascot-rig.js` now reuses the active lineup and looks up the task lead without filtering the whole team per pose. The Dock lets users choose a task lead and disable typing snow independently of winter outfits. Typing skips caret measurements when no effect needs them. The release includes the December 30 changes below. No artwork or license terms changed.

**2026-12-30, v0.1.11 composer and Home updates.** Xiayuxuann updated the shared embedded renderer, controls, tests and bilingual guides. The meter tracks native control sizes, accepts a labeled context percentage when local counts are unavailable and remembers field and cache preferences. The heatmap gains responsive month labels and keyboard navigation. Design reference: [Codex Prism v0.4.8](https://github.com/XiGuaOhh/codex-prism/tree/b52cbc50c6ca8b9dab40f225ea86d7899ae4c0e2). Implemented independently; no upstream files, third-party code or license terms changed in that change.

**2026-12-30, v0.1.10.** Xiayuxuann updated the embedded renderer, layout, controls, tests, bilingual guides and version metadata. Home measures native content above the composer to keep the dashboard and companions clear of the greeting. A compact layout prioritizes the heatmap. An optional cursor-following marquee uses the current accent on the composer border. This release also includes both December 22 changes below. No upstream files or license terms changed.

**2026-12-22, v0.1.10 background suspension and startup.** Xiayuxuann updated the shared renderer, Windows and macOS adapters, and regression tests. Hidden windows suspend layout observation and restore the current composer before repainting. Inactive views stop vial animation and dashboard polling. The embedded Dock stylesheet, vial engine and effort slider initialize on first use. Both hosts discard stale reads on focus changes and resume interrupted Home scans from complete records in unchanged files. No upstream files or license terms changed.

**2026-12-22, v0.1.10 incremental dashboard and idle rendering.** Xiayuxuann updated the shared renderer, Windows and macOS usage readers and regression tests. Both readers reuse unchanged history snapshots. Home preserves daily cells, model shares and focused controls, and rolls the calendar over independently of the account refresh cooldown. The composer and its detail view update individual fields and resize the vial without waiting for another sample. Explicit Stop clicks suppress completion effects. Unlit habitats no longer need a sampling timer in embedded mode. Fully transparent video wallpapers pause. No upstream assets or license terms changed.

**2026-12-22, v0.1.9 embedded input.** Xiayuxuann updated the shared renderer and tests to reuse scroll and typing recovery timers and dispatch a single pointer exit when leaving the conversation. No upstream files changed.

**2026-12-22, v0.1.9 adaptive renderer.** Xiayuxuann updated the shared renderer, settings, meter, Windows usage reader, tests and guides. The port now paces effects around scroll and composition, skips redundant history searches, stops stale Home log reads and estimates output rate from existing counters. The previously adapted `upstream/dual-mascot-rig.js` now accepts per-kind winter selections and the adapter drives its existing work pose. No new upstream graphics or third-party code were added.

**2026-12-22, launcher name.** Xiayuxuann renamed the managed Windows and macOS shortcuts to `ChatGPT(Prism)` and updated setup, launch prompts, guides and migration tests. The project remains an independent port for Codex Desktop.

**2026-12-22, v0.1.9 Windows release.** Xiayuxuann removed the Windows overlay renderer, fallback, sign-in startup and WebView2 build dependency. Setup creates or repairs the embedded Start menu shortcut, migrates owned legacy files and preserves preferences. The Windows renderer now backs the native caption buttons only when the Prism and host color schemes disagree, and keeps the Dock trigger outside the reserved area. Updated the shared UI, deployment tools, tests and guides. No changes to upstream assets or licensing.

**2026-12-22, v0.1.9 macOS source preview.** Xiayuxuann added a user-local Mac launcher, a private child pipe, scoped app-server and usage adapters, and Mac-specific controls in the shared renderer. The launcher follows the app identity check in [OpenAI's Mac launcher](https://github.com/openai/codex/blob/main/codex-rs/cli/src/desktop_app/mac.rs). It can use the verified local app's icon; no OpenAI artwork is distributed. The CLI, package metadata, guides and tests were updated. No upstream files changed. Native validation is pending.

**2026-12-15, unreleased installer changes.** Xiayuxuann made the embedded Start menu launcher the default for fresh Windows and source installs. Existing installations retain their mode. Setup neither starts Codex nor grants local debugging consent.

**2026-12-15, unreleased Windows changes.** Xiayuxuann added a shortcut-only startup preference, installer recovery, reduced idle window scans and a fresh helper when switching from WebView2 to embedded mode. Upstream files and launch consent are unchanged.

**2026-12-18, v0.1.8 setup.** Xiayuxuann added local dependency checks, optional Start menu shortcut creation during installation, recovery for incomplete installations and a manual release link after failed updates. The shortcut is preselected for fresh interactive installs only. Embedded mode still requires a separate launch and consent.

**Modified distribution, 2026-12-15.** Obsidian Prism for Codex is an independent community port maintained by Xiayuxuann. It is neither an official Obsidian Prism release nor an OpenAI product. No endorsement is implied.

**2026-12-18, v0.1.8.** Xiayuxuann added an experimental opt-in Start menu launcher and isolated Codex renderer, a persistent usage settings entry, local thread ID matching and Canvas2D vials. The Codex adapter synchronizes the desktop palette, uses the original `conv-aura.js` optics and adapts interaction profiles from RMvdesi's `home-ripple-host.js` to the composer and conversation. Design references: [Codex Prism](https://github.com/XiGuaOhh/codex-prism), [Prism Facets](https://github.com/SgAlice/codexhost-prism-facets) and [Miku-Long](https://github.com/Just-Miku094/Miku-Long). The added upstream file is unmodified.

**2026-12-18, Windows integration.** Xiayuxuann converted RMvdesi's unmodified `assets/logo.svg` to `assets/logo.ico` for the default Windows build. The optional Start shortcut prefers the installed app's ChatGPT icon, cached locally during setup. No ChatGPT artwork is included in the repository or default distribution. The port also distinguishes Prism and host settings searches, refreshes three fixed sidebar labels when the host language changes and reduces glow buffer and messaging allocations.

**2026-12-18, v0.1.7.** Xiayuxuann added adaptive input polling, earlier effect and wallpaper resource release, incremental composer readings, in-place theme changes, cancellable downloads, repair checks and rollback on startup failure. Changes are confined to the community port.

**2026-12-18, v0.1.6.** Xiayuxuann added a compact maintenance row, a GitHub project link and an on-demand updater for stable Windows releases. The port verifies installer size, SHA-256 and file version before launching setup. Upstream files are unchanged.

**2026-12-18, v0.1.5.** Xiayuxuann added a high-DPI ripple budget, sampled habitat lighting, idle surface release, filtered usage scans and desktop language verification in the Windows port. No changes to upstream files in this release.

**2026-12-17, v0.1.4.** Xiayuxuann modified `upstream/dual-mascot-rig.js` and `upstream/src/runtime/mascot-winter-decor.js` to extend winter outfits beyond Clawd. New companion layers follow poses and the winter switch invalidates cached frames. The port also includes a bounded restart on WPF render thread failure, new tests and updated demonstration media.

**2026-12-17, v0.1.3.** Xiayuxuann updated window resize handling. The renderer tracks chat edges and composer controls from the last measured insets during a gesture, then checks native control positions and redraws the effect buffers at the final size.

**2026-12-17, v0.1.1.** Xiayuxuann updated the Windows installer, added a Codex language action with visible-label checks, and localized Prism controls and reasoning effort labels. These changes are confined to the community port.

**2026-12-17, v0.1.2.** Xiayuxuann added incremental daily and model totals, a composer meter, background theme saves, preset controls, resize tracking and installer rollback. The port isolates the snow scheduler to preserve companion gravity and loads the unmodified upstream effort slider on demand. Interaction references include [Prism Facets](https://github.com/SgAlice/codexhost-prism-facets), [Miku-Long](https://github.com/Just-Miku094/Miku-Long) and [Codex Prism](https://github.com/XiGuaOhh/codex-prism). No code or artwork from these three projects is bundled.

Original work [Obsidian Prism by RMvdesi and contributors](https://github.com/RMvdesi/obsidian-prism/tree/7d228e995aafcb8d2ff79f3cb28cead7ad9aee10), Copyright (C) 2026 RMvdesi. See the upstream [contributors](https://github.com/RMvdesi/obsidian-prism/blob/7d228e995aafcb8d2ff79f3cb28cead7ad9aee10/docs/CONTRIBUTORS.md).

Except for the two files identified in the v0.1.4 entry, files under `upstream/` retain their original relative paths and bytes at the revision above. `assets/logo.svg`, `LICENSE`, `NOTICE`, and `THIRD_PARTY_NOTICES.md` are also preserved. The project as a whole is GPL-3.0-only. Modified adaptations are marked with the date of change.

[Full corresponding source](https://github.com/Xiayuxuann/obsidian-prism-codex) · [GPLv3](LICENSE) · [Attribution conditions](NOTICE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
