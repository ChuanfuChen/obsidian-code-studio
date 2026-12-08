# Changelog

All notable changes to Code Studio are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.4.1] — 2026-12-08

Fix: a note containing a code embed would not open at all.

### Fixed

- Obsidian's embed contract requires the component returned by an embed creator to
  expose `loadFile()`; it calls it right after `addChild()` without any guard. The
  code-embed component only rendered in `onload()`, so the call threw inside the
  editor widget and took the whole note down — clicking the note showed
  `Failed to open ""` and nothing rendered. It now renders from `loadFile()`, with
  `onload()` kept for the reading-view post-processor and a one-shot guard so the two
  entry points cannot stack two embeds in the same container.
- Added a regression test that walks the exact registry path (creator →
  `loadFile()`), which the previous suite skipped because it only exercised the
  post-processor.

## [1.4.0] — 2026-12-08

`![[script.py]]` now works in notes.

### Added

- Embed code files: `![[script.py]]`, and every other suffix the plugin owns, renders a
  read-only highlighted block with line numbers, a language badge, a copy button and a
  button that opens the file in the editor. Reading view and live preview both.
- `![[script.py#L12-L30]]` shows just that range.
- Three settings: embed code files (on by default), embed height and the number of
  lines painted per embed.

### Changed

- The embed is registered through Obsidian's embed registry, so Obsidian builds the
  container and calls the plugin — no decoration, no DOM guessing. The saved-page
  post-processor stays as a fallback and now routes code links to the new renderer.
- Highlighting is static HTML built from the same `@codemirror/lang-*` parsers the
  editor uses, deliberately not a nested editor instance.

## [1.3.4] — 2026-12-08

Hotfix for the community review's only remaining error. No behaviour change for users
on Obsidian 1.13 and later.

### Fixed

- The reset button called `ButtonComponent.setDestructive()`, an API that only exists
  from Obsidian 1.13, while the manifest still declares `minAppVersion` 1.5.0. The
  review flagged it as `obsidianmd/no-unsupported-api`. The call is now guarded by
  `requireApiVersion("1.13.0")`; older builds fall back to the `mod-warning` class,
  which paints the same red button.

## [1.3.3] — 2026-12-08

Lint-only release. No behaviour change; the code now passes the community review's
Obsidian rule set without warnings except one documented deferral.

### Changed

- Element creation uses `createDiv` / `createSpan` instead of the generic
  `createEl("div" | "span", …)`, as the review's `prefer-create-el` rule asks
  (25 sites).
- `requestAnimationFrame` goes through `window`, `globalThis` became `window`, and the
  output pane appends through `activeDocument`, so the view behaves in popout windows.
- `setDynamicTooltip()` (deprecated, the value is inline now) and `setWarning()`
  (superseded by `setDestructive()`) are gone from the settings pane.
- Two `console.info` startup lines removed; the extension summary is only surfaced when
  something actually conflicts.
- Regexes in `outline.ts` no longer carry redundant escapes, and two needless `as never`
  assertions are gone.

### Known

- The settings tab still renders imperatively, so the review's
  `prefer-setting-definitions` note stays: on Obsidian 1.13+ these options will not be
  searchable from the global settings search. Adopting the declarative API is planned
  separately, because the interpreter path editor and the embeds-plus switch depend on
  runtime state.

## [1.3.2] — 2026-12-08

First release to pass the community review bot. Behaviour is unchanged; the fixes are
about how the plugin touches the DOM and stores state.

### Fixed

- **Review error: "Sets styles directly instead of using CSS classes, setCssProps, or
  setCssStyles."** The reader used to write `!important` rules onto the archived page's
  `<html>` and `<body>` element by element. It now appends one small stylesheet to the
  captured document, and leftover overlays are hidden through a
  `data-code-studio-hidden` attribute instead of a per-element inline style. Frame
  heights and the editor font-size variable go through `setCssStyles` / `setCssProps`.
- **Review error: heading created as a raw HTML element in settings.** The settings pane
  now uses `new Setting(containerEl).setName(...).setHeading()`, and the language count
  moved into a `setDesc` item.
- **Review warning: unnecessary type assertion** on the resolved link target in
  `embed-cm.ts`.
- **Review recommendation: `localStorage`.** The interface language is read from the
  moment locale (which Obsidian keeps in sync with the language setting) instead of
  browser storage.
- Release assets are now covered by a GitHub build provenance attestation, so
  `main.js` can be verified against the commit that produced it.

## [1.3.1] — 2026-12-08

### Fixed

- `![[page.webarchive]]` renders in the editor again — by filling in the
  `.internal-embed` element Obsidian already produced, instead of replacing the line
  with a block decoration. That is how the embed has always worked in other plugins;
  the decoration route both tripped CodeMirror's "Block decorations may not be
  specified via plugins" rule and lost the tug of war against Obsidian's own widget
  for the same line.
- An embed that another plugin already rendered is left alone, in reading view and in
  live preview alike, so two readers never stack on one element.

### Added

- Setting **Still embed saved pages inside notes** for the embeds-plus case: off by
  default (Code Studio stays out of the way), on if you want it to fill in whatever
  embeds-plus has not rendered.

## [1.3.0] — 2026-12-08

### Changed

- **embeds-plus compatibility.** When embeds-plus is enabled, Code Studio now steps aside
  instead of competing: it registers none of the saved-page suffixes, adds no
  `![[page.webarchive]]` embed, hides those settings, and keeps its "Open with Code Studio"
  entry off those files. Disable embeds-plus and reload to hand saved pages back.
- `tests/run.mjs` loads the plugin a second time with embeds-plus present and asserts that
  nothing archive-related is registered.

## [1.2.3] — 2026-12-08

### Fixed

- Notes open again with live-preview rendering on. 1.2.2 built the embed as a
  `ViewPlugin` decoration; replacing a whole line is a *block* decoration, and
  CodeMirror refuses those from plugins — `Block decorations may not be specified via
  plugins` — while the editor is rendering. Every note went blank. The decoration now
  comes from a `StateField`.
- `tests/livepreview.mjs` mounts a real `EditorView` in jsdom. Swapping the
  `StateField` back for a `ViewPlugin` makes it fail with that exact message, so this
  cannot ship again.

## [1.2.2] — 2026-12-08

### Fixed

- `![[page.webarchive]]` renders inside the note again — in live preview as well as reading view.
- Root cause of the 1.2.0 blank-note bug, properly this time: CodeMirror is now taken from
  the `require` Obsidian hands to plugins, so the plugin and the editor share one copy of
  `@codemirror/state` and `@codemirror/view`. Bundling a second copy made the editor reject
  the extension set ("Unrecognized extension value in extension set"), which emptied every
  note. The bundle is ~420 KB smaller for it.
- `tests/livepreview.mjs` rebuilds the extension the way the real bundle does and would fail
  with that exact error if the duplication ever came back.

### Added

- Setting **Render in live preview** (on by default). Turn it off if a note ever renders blank.

## [1.2.1] — 2026-12-08

### Fixed

- Markdown notes no longer fail to render while the plugin is enabled. The embed
  registered a CodeMirror extension built from the plugin's own bundled copy of
  `@codemirror/view`; Obsidian's editor runs a different copy, so the extension was
  rejected and every note came up blank. The extension is gone — reading view is
  handled by a markdown post-processor, which is the supported surface.
- A failing embed can no longer take the whole note's rendering down with it.

### Changed

- In live preview, a saved page shows Obsidian's own attachment card; click it to open
  the page as a tab. In-place rendering is a reading-view feature.

## [1.2.0] — 2026-12-08

### Added

- `![[page.webarchive]]` and friends now render inside a note, in reading view and in
  live preview, with a small header (name + **Open**) and a configurable height.
- Linked stylesheets are inlined as `<style>` blocks resolved against the stylesheet's own
  URL instead of being handed over as `data:` links. Relative `@font-face` sources, icon
  fonts and `background: url(...)` paths now resolve; `@import` is followed up to six levels.
- The reader repairs what a saved page cannot repair itself: the modal, cookie bar or
  "verify your phone" layer that was on screen at capture time is hidden, and the scroll
  lock it left on `<body>` is released. Text no longer sits underneath a frozen overlay.
- Frames in the reader grow to the height of the page, so the tab has one scrollbar rather
  than a scrollbar inside a scrollbar.
- The metadata bar reports how many references the file never stored, which explains a
  missing image far better than a silent gap.

### Changed

- Parsed pages are cached (the three most recent) and dropped when the file changes, so
  re-opening a note with several embeds does not decode them again.
- `preload` / `prefetch` / `preconnect` hints are dropped along with the scripts they
  were warming up.

### Fixed

- Anchors are no longer rewritten to `data:` URLs.
- Protocol-relative references (`//host/path`) now match the resources stored in the file.

## [1.1.0] — 2026-12-08

### Added

- Reader view for saved pages: `.webarchive`, `.mhtml`, `.mht` and `.enex` now open inside Obsidian instead of handing the file to the system.
- Binary and XML property list decoder, so Safari archives are read without a Node dependency (works on mobile too).
- MHTML/MHT parsing: MIME parts are decoded, and `cid:` as well as absolute references resolve to the bytes stored in the file.
- Resource inlining: images, stylesheets and fonts captured in an archive become `data:` URLs, so the page renders offline exactly as it was saved.
- Evernote `.enex` reading with per-note picker, attachment inlining (via MD5 of the stored bytes) and ENML cleanup.
- Metadata bar in the reader: source URL, save date, inlined resource count, plus **Open original** and **HTML source**.
- Settings tab shows which stored-page formats Code Studio owns and which belong to another plugin.

### Changed

- The reader renders through a blob URL rather than `srcdoc`, so a 20 MB archive with sixty images does not sit in the DOM as one huge attribute.

### Notes

- `embeds-plus` registers the same formats (`html`, `webarchive`, `mhtml`, `mht`, `enex`). Obsidian assigns each extension to a single view, so the two plugins cannot both handle saved pages: disable one of them. The README explains the trade-off.

## [1.0.1] — 2026-12-08

### Fixed

- Extensions were never registered when another plugin already owned one of them. Obsidian's `registerExtensions` validates the whole list first and throws on the first duplicate, so a single conflict (for example `embeds-plus` owning `html`) left the plugin owning nothing and every code file still opened outside Obsidian. Extensions are now registered one at a time; conflicts are skipped and reported instead of aborting the whole batch.
- Changing the extension list in the settings tab now takes effect immediately, and extensions removed from the list are released.

### Added

- The settings tab shows how many extensions Code Studio currently owns and which ones another plugin has claimed.

## [1.0.0] — 2026-12-08

First public release.

### Added

- `CodeStudioView`, a `TextFileView` that opens registered code files in a CodeMirror 6 editor.
- Syntax highlighting for 30+ languages, plus filename detection for `Dockerfile`, `Makefile`, `CMakeLists.txt`, `.env` and `.gitignore`.
- Autosave two seconds after typing stops, `Cmd/Ctrl+S`, and a Saved / Unsaved indicator in the toolbar.
- Live preview pane: sandboxed iframe for HTML and SVG, collapsible tree for JSON, table for CSV/TSV, symbol outline for everything else.
- Click-to-jump outline entries.
- Desktop code runner: per-extension command templates, streaming output panel, exit code and duration, Stop button, configurable timeout, and a confirmation dialog that shows the exact command.
- Interpreter overrides as a JSON map, with `{file}`, `{name}` and `{dir}` placeholders.
- Commands: open a code file, run, toggle preview, toggle output, save. A ribbon icon, a file context-menu entry and `Cmd/Ctrl+Enter` for running.
- Settings tab with editor, preview and runner options, plus a reset button.
- Bilingual interface (English / 简体中文).
- Smoke tests against an Obsidian API stub and jsdom view tests that mount the real editor.

### Known limitations

- No language server: no type-aware completion, linting or go-to-definition.
- Running requires the desktop app; the button is hidden on mobile.
- HTML preview does not resolve relative assets.
- Only one plugin can own an extension at a time.