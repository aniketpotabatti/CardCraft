# CardCraft changelog

## 0.10.0 — Editor controls and navigation · 2027-01-01

### Browser verification

- Updated browser tests for the Saved locally status. All 105 tests passed in Google Chrome 159. The 19 targeted Edge 160 tests passed on rerun after one initial editor startup timeout.

### Editor and workspace

- Resize the Pages and Layers sections and scroll them independently.
- Pin uploaded media and reuse recent asset searches on this browser.
- Filter layers by type or state, show or hide selections together, and assign optional layer color labels. Existing projects need no migration.
- Isolate a selection temporarily, navigate nested arrangement actions and see shortcuts in context menus.
- Pin or hide toolbar tools, revisit recent tools, and access overflow actions on narrow canvases.
- Search commands and inspector properties with fuzzy matching and revisit recent commands.
- Save colors in three local palettes, reuse recent colors and compare black or white against a solid page color.
- Detect conflicting shortcut assignments and configure guide sensitivity and position and size units. Stored geometry remains in pixels.
- Remember zoom and canvas positions per project and retain inspector scroll when changing tabs.
- Separate workspace navigation, panel resizing, viewport state, text diagnostics and export previews from the main editor components.

## 0.9.0 — Performance & Scalability (Git tag)

- Defer offscreen previews and limit the number of layer rows mounted in large documents.
- Pan the board without rerendering every page on each pointer movement.
- Cache image adjustments and process editing previews in a worker while preserving full-resolution exports.
- Defer loading the export canvas and release temporary image URLs after failed imports.
- Add browser benchmarks for large projects and dense layer lists.

## 0.8.0 — Independent Export Engine (Git tag)

Exports now run on a separate canvas so you can keep editing without losing your selection or undo history.

### Added

- Choose JPEG alongside PNG and WebP in batch export profiles. CardCraft remembers the last format and scale for each project.
- Select **Continue in background** to keep editing while a ZIP is prepared. Track progress by page, cancel the job, or retry it. Keep the tab open until the download starts.

### Changed

- Page, carousel, and selection exports wait for fonts and decoded images instead of relying on a fixed delay.
- ZIP creation streams image data into archive entries instead of buffering every input file at once.

## 0.7.0 — Autosave & Recovery (Git tag)

### Added

- Temporary local drafts protect edits while an autosave is pending. The editor also requests a save when the tab becomes hidden or the page closes.
- The save status menu shows storage usage, low-space warnings, and recovery options. Restore a draft or checkpoint as a separate project without replacing the original.
- CardCraft keeps up to three automatic checkpoints per project and remembers the selected page within a browser session.
- The editor distinguishes local saves, offline editing, peer synchronization, and failed saves.

### Changed

- Failed saves retry in the background and when connectivity returns. Use **Retry save** to try immediately.
- CardCraft validates project data before saving and can recover from a damaged current project using a valid checkpoint.
- Fixed fresh-clone setup for the review server and browser tests. Added contributor guidance and automated pull request checks.

### Storage and compatibility

Projects and recovery copies stay in the current browser profile. Checkpoints reference local media. Export a .cardcraft project file before clearing site data or switching devices.

## [0.6.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.6.0) — Creator workflows and startup · 2026-12-13

- Added a landing page, startup routes, and light and dark appearance preferences.
- Expanded Gemini beyond captions to draft slides, rewrite and translate text, suggest design changes, and review accessibility. Added previews, selective application, cancellation, and retry handling.
- Added smart resizing with a review step, responsive layout controls, component variants and instance overrides, and non-destructive image adjustments.
- Added a carousel editor with multi-page spreads, automatic numbering, text continuation, mobile preview, and PDF export.
- Extended bulk generation with Excel import and column mapping. Added brand kits with logos, typography, templates, and consistency checks.
- Updated the favicon, application metadata, and documentation.

## [0.5.3](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.5.3) — Workspace and editing precision · 2026-12-12

- Added a project dashboard for managing designs, templates, custom dimensions, and backups.
- Added canvas rulers, a board minimap, viewport controls, and improved snapping.
- Added arithmetic entry in inspector fields, variable Inter support, advanced text layout, and text outlines.
- Refined paint rendering, inspector sections, and collaboration state handling.

## [0.5.2](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.5.2) — Startup and editor reliability · 2026-12-11

- Clarified warnings when local projects load slowly and added regression coverage for late restoration.
- Improved editor accessibility, canvas asset handling, backup previews, and error reporting in the inspector and production tools.
- Updated Vite and Playwright configuration for isolated browser tests and review publishing.

## [0.5.1](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.5.1) — Same source as 0.5.0 · 2026-12-09

Both tags point to [commit 4db0d5f](https://github.com/aniketpotabatti/CardCraft/commit/4db0d5f). There were no additional source changes between these releases.

## [0.5.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.5.0) — Canvas selection and previews · 2026-11-30

- Added drag selection, selection of overlapping layers, zoom to selection, and in-place image replacement.
- Added deleted-page recovery and preserved deleted pages in shared project data.
- Added preview zoom, viewport navigation, and platform crop simulation. Expanded keyboard shortcuts and page actions.

## [0.4.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.4.0) — Review sharing and production tools · 2026-11-29

- Added review publishing and sharing controls, with changes to the review panel and project history.
- Added design variables, linked components, Boolean shape operations, project fonts, and project-wide text tools.
- Added CSV-based page generation, format resizing, and batch export controls.

## [0.3.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.3.0) — Stock images and layer groups · 2026-11-29

- Added Unsplash search and download through server middleware, with API integration tests.
- Added grouping and ungrouping through shortcuts, context menus, and inspector controls.
- Added watermark customization and improved media library and asset handling.

## [0.2.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.2.0) — Editor and Gemini tools · 2026-11-27

- Added Gemini API key management, automatic caption retries, and clearer request errors.
- Integrated the command palette into the toolbar and added precise numeric entry to scrub controls.
- Improved ink tools, canvas effects, workspace panels, and collaboration link copying.

## [0.1.0](https://github.com/aniketpotabatti/CardCraft/releases/tag/v0.1.0) — Initial release · 2026-11-25

Introduced CardCraft and its browser-based design goals. The initial tag contained the README, MIT license, and Git ignore rules.
