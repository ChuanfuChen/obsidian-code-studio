# Code Studio

![code-studio-cover](code-studio-cover.png)

**English** · [简体中文](README.zh-CN.md) · [☕ Sponsor](#sponsor)

[![Release](https://img.shields.io/github/v/release/ChuanfuChen/obsidian-code-studio?display_name=tag)](https://github.com/ChuanfuChen/obsidian-code-studio/releases)
[![License](https://img.shields.io/github/license/ChuanfuChen/obsidian-code-studio)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5.0%2B-7C3AED)](https://obsidian.md)

Open a `.py`, `.js`, `.ts`, `.go`, `.rs` or any of the 30+ supported types inside your vault, edit it in a real CodeMirror editor with syntax highlighting, autosave and folding — then read HTML, SVG, JSON and CSV side by side with the source, and run the file without leaving Obsidian. Saved pages work too: `.webarchive`, `.mhtml`, `.mht` and `.enex` open in a reader view with all their images and stylesheets intact.

Obsidian treats unknown extensions as attachments: clicking a `.py` file opens an empty tab, and you end up jumping to VS Code just to read ten lines. Code Studio registers those extensions as first-class file views and keeps the whole loop — read, edit, preview, run — inside the app.

## Features

| | |
| --- | --- |
| **Real editor, not a `<pre>`** | CodeMirror 6 with syntax highlighting, line numbers, code folding, bracket matching and auto-closing, indent guides, search & replace (`Cmd/Ctrl+F`), multiple cursors, rectangular selection and per-language indentation. |
| **Autosave like a Markdown note** | Two seconds after you stop typing the file is written back to the vault. `Cmd/Ctrl+S` saves immediately. The toolbar shows *Saved* / *Saving…* / *Unsaved*. |
| **30+ languages** | Python, JavaScript, TypeScript, JSX/TSX, JSON, HTML, CSS/SCSS, C/C++, C#, Java, Kotlin, Scala, Dart, Objective-C, Go, Rust, PHP, SQL, YAML, TOML, XML/SVG, shell, PowerShell, Ruby, Lua, Perl, R, Julia, MATLAB/Octave, Haskell, OCaml, Clojure, Swift, LaTeX, Dockerfile, Nginx, Diff, CMake, Visual Basic, Verilog, Fortran — plus filename detection for `Dockerfile`, `Makefile`, `CMakeLists.txt`, `.env`, `.gitignore`. |
| **Live preview** | HTML and SVG render in a sandboxed iframe; JSON becomes a collapsible tree; CSV/TSV become a table. Every other file gets a symbol outline you can click to jump to the declaration. |
| **Run and see the output** | Desktop only. Streams stdout/stderr into a panel with the exit code and duration, a Stop button, and a timeout (30 s by default). Nothing is executed until you confirm — and the dialog shows the exact command. |
| **Saved pages open as pages** | `.webarchive` (Safari), `.mhtml` / `.mht` (Chrome, Edge, Internet Explorer) and `.enex` (Evernote) open in a reader view: the stored images, stylesheets and fonts are inlined into one self-contained document, so a page you saved in 2019 still looks like itself offline. |
| **Code inside notes** | `![[script.py]]` renders as a highlighted, read-only block with line numbers, a copy button and a button that opens the file in the editor. Every suffix the plugin owns, with `#L12-L30` to show just that range. |
| **Theme-native colours** | Highlighting uses Obsidian's own `--code-*` variables, so it follows every light and dark theme instead of shipping its own palette. |
| **Bilingual UI** | Command names, settings and messages follow the interface language (English / 简体中文). |
| **Offline by design** | No network requests, no telemetry, no bundled binaries. The plugin only reads and writes files in your vault. |

## Installation

### From the community plugin browser

Once the plugin is listed: **Settings → Community plugins → Browse**, search **Code Studio**, then **Install → Enable**.

### BRAT (works before the official listing)

1. Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat).
2. **BRAT → Add Beta plugin** → `ChuanfuChen/obsidian-code-studio`.
3. Enable **Code Studio** in **Settings → Community plugins**.

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/ChuanfuChen/obsidian-code-studio/releases/latest).
2. Put the three files in `<your-vault>/.obsidian/plugins/code-studio/`.
3. Restart Obsidian (or run **Reload app without saving**), then enable **Code Studio**.

The folder name must match the `id` in `manifest.json` (`code-studio`).

## Usage

Click any registered file in the file explorer and it opens in Code Studio. You can also:

- run **Code Studio: Open a code file…** from the command palette to fuzzy-search the vault;
- right-click a code file → **Open with Code Studio**;
- click the ribbon icon.

| Action | How |
| --- | --- |
| Save now | `Cmd/Ctrl+S` |
| Run the file | `Cmd/Ctrl+Enter`, or the ▶ button |
| Stop the process | The ■ button (kills the whole process group) |
| Toggle the preview pane | The panel button, or **Toggle the preview pane** |
| Toggle the output panel | The terminal button, or **Toggle the output panel** |
| Jump to a symbol | Click it in the outline |
| Format nothing, just look | Preview stays read-only; the editor is the source of truth |

### Running scripts

The Run button appears only on desktop. Each extension maps to a command template, `{file}` is replaced by the absolute path, `{name}` by the file name and `{dir}` by its folder:

| Extension | Default command |
| --- | --- |
| `py`, `pyw` | `python3 {file}` (`python {file}` on Windows) |
| `js`, `mjs`, `cjs` | `node {file}` |
| `ts` | `node --experimental-strip-types {file}` |
| `sh`, `bash`, `zsh` | `bash {file}` |
| `go` | `go run {file}` |
| `java` | `java {file}` |
| `rb`, `php`, `lua`, `pl`, `r`, `jl`, `kt`, `swift`, `ps1` | the matching interpreter |

Add or override any of them in **Settings → Code Studio → Interpreter overrides**, for example:

```json
{
  "py": "/opt/homebrew/bin/python3.12 -u {file}",
  "js": "node --enable-source-maps {file}"
}
```

The file is saved first, then executed with your user account and the file's folder as the working directory. There is no shell in between, so pipes, redirection and `&&` do not work — put those in a `.sh` file instead. A virtualenv is not detected automatically; point the override at `.venv/bin/python` if you need one.

## Code inside notes

`![[script.py]]` behaves like `![[image.png]]`: the file is painted where you wrote it, in reading view and in live preview.

```
![[experiment.py]]
![[experiment.py#L12-L30]]
```

What you get is a read-only block — the note keeps the cursor, and the editor is still where the file is edited. It carries a language badge, line numbers, a copy button and a pencil that opens the file in Code Studio. Long files scroll inside the embed instead of pushing the note apart, and past a line cap (400 by default) the rest is cut off with a counter underneath — the copy button still copies the whole file.

Two settings shape it: **Embed height (code)** and **Lines painted per embed**. Turning **Embed code files in notes** off restores the plain attachment card; the file still opens in Code Studio from the file explorer.

This is static highlighted HTML, not a second editor nested inside the note. A nested CodeMirror instance is where focus, selection and clipboard start to fight with the note's own editor, and a preview does not need a cursor. Highlighting comes from the same `@codemirror/lang-*` parsers the editor uses, so the colours are exactly what you see after clicking the pencil.

The plain `.json`, `.yaml` and `.xml` cases are worth knowing: they are highlighted like everything else, and `.html` is too — a live rendering of an HTML file is the preview pane's job, which keeps an embed a preview of editable source rather than a third document type.

## Saved pages

Saving a page is easy; reading it years later usually is not. Every browser invents its own container, and Obsidian shows all of them as unknown attachments. Code Studio reads the three that matter:

| Format | Where it comes from | What you get |
| --- | --- | --- |
| `.webarchive` | Safari → *File → Save As → Web Archive* | The page rendered with its original images, CSS and fonts |
| `.mhtml`, `.mht` | Chrome/Edge → *Save page as → Single file*; older Internet Explorer "web archive" | Same idea, MIME `multipart/related` |
| `.enex` | Evernote → *Export notes* | Each note as a readable article, attachments included, with a picker when the file holds several notes |

How it works: the archive is unpacked in memory, and every reference in the markup and the CSS (`src`, `href`, `srcset`, `url(…)`, `cid:`) is rewritten to point at bytes the file already holds. Stylesheets are inlined as `<style>` text resolved against **their own** URL and `@import` is followed through: a stylesheet handed over as a `data:` link would resolve `url(../fonts/icon.woff2)` against the note and lose every icon on the page. Scripts are forbidden by a Content-Security-Policy, and nothing is fetched from the network — a page saved in 2019 renders what it captured, not what the site serves today.

The toolbar tells you what was found (source URL, save date, how many resources were inlined) and offers two extras: **Open original** jumps to the live page, **HTML source** shows the reconstructed document when a layout looks wrong.

### Inside a note

`![[page.webarchive]]` renders the page in place, the way `![[image.png]]` does — in reading view and in live preview. The header carries the file name and an **Open** button for when you want the page on its own tab. Clicking into the line still puts the cursor in the note, so the page can be edited or removed like any other embed; source mode always shows the raw `![[…]]`.

```
![[SVG 编辑器推荐.webarchive]]
```

The height is a setting, and the whole thing can be switched off if you prefer your notes to stay literal; the file still opens as a tab either way.

### What the reader repairs

A saved page arrives carrying the damage of the moment it was captured, so the reader fixes the four things that actually show up:

- **A captured modal.** Cookie bars, "verify your phone" prompts and login dialogs are frozen open: a fixed layer over the article, with `<body>` scroll-locked. Any full-viewport fixed layer is hidden and the lock released. This is the overlap people see in other viewers.
- **Stylesheet-relative assets.** Fonts, icon fonts and `background: url(...)` are resolved against the stylesheet, not the document, so text keeps the metrics it was designed with.
- **Double scrollbars.** In a tab the frame grows to the height of the page, so the view scrolls once.
- **Silent gaps.** References that were never stored in the file are counted in the toolbar, so a missing image is explained rather than mysterious.

Three honest limits:

- **Scripts stay off.** The reader injects a Content-Security-Policy that forbids JavaScript, so archived single-page apps and lazy-loaded images will not run. That is deliberate: an archive is untrusted input.
- **Links and forms do not navigate.** The iframe is sandboxed without `allow-top-navigation`.
- **Big archives take a moment.** A page with 60 images is 20 MB of base64; the first render is the slow part, after which scrolling is normal.

### Living next to embeds-plus

`embeds-plus` registers the same suffixes (`html`, `webarchive`, `mhtml`, `mht`, `enex`) and
the same `![[page.webarchive]]` embed. Obsidian gives each extension to **one** view, so the
two plugins would only get in each other's way.

Code Studio therefore checks on load whether `embeds-plus` is enabled. If it is, Code Studio
steps aside completely: it registers none of those suffixes, adds no embed, leaves the
saved-page settings out of the settings tab, and even hides its "Open with Code Studio" entry
for those files. `embeds-plus` keeps working exactly as before — nothing to configure.

Disable `embeds-plus` and reload, and Code Studio picks the suffixes up by itself. The two
never need to be toggled in a particular order, and neither one silently half-wins.

What Code Studio does beyond the basic idea:

- Stylesheets keep their own base URL, so icon fonts and background images survive instead of collapsing to zero size.
- The overlay a captured modal left behind is removed, and the scroll lock released.
- Frames fit their content in a tab; inside a note the height is yours to set.
- `.enex` exports are read too, with a picker when a file holds several notes.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| File extensions | 23 common extensions | Which files open in Code Studio. Changes apply immediately; suffixes another plugin already owns are skipped and listed under the field. |
| Autosave | On | Write back ~2 s after typing stops. |
| Font size | 14 px | Editor text size. |
| Tab size | 4 | Spaces per indent level. |
| Wrap long lines | Off | Soft wrap. |
| Line numbers | On | Gutter. |
| Highlight the active line | On | Current line background. |
| Open the preview pane by default | Off | Show it as soon as a file opens. |
| Enable running scripts | On | Adds the Run button and output panel. |
| Ask before running | On | Confirmation dialog with the exact command. |
| Timeout | 30 s | Kill the process after this. `0` disables it. |
| Interpreter overrides | empty | JSON map from extension to command template. |
| Embed saved pages in notes | On | Render `![[page.webarchive]]` in place. |
| Still embed inside notes when embeds-plus is on | Off | With embeds-plus enabled, fill in whatever it has not rendered. |
| Render in live preview | On | Do the same while editing, not only in reading view. Takes effect after a reload. |
| Embed height | 600 px | Height of an embedded page; the page scrolls inside it. |

## How it works

```
registered extension
  → CodeStudioView (TextFileView)
      → CodeMirror 6 EditorState, one language extension per file
      → autosave: requestSave() → vault.modify()
      → preview: iframe / JSON tree / table / outline (debounced 400 ms)
      → run: window.require("child_process").spawn(template, { cwd })
```

A few decisions worth knowing:

- **`TextFileView`, not a custom pane.** Obsidian owns the file lifecycle (read, save, dirty state, session restore), so tab restore and *Reload app* behave exactly like a Markdown note.
- **One CodeMirror state per view, language in a `Compartment`.** Switching files reconfigures the language instead of rebuilding the editor, so undo history and scroll position survive a tab switch inside the same leaf.
- **`child_process` is required lazily.** It is only touched when you press Run, so the same `main.js` loads on mobile, where the button is hidden.
- **Extensions are registered one by one.** Obsidian lets a single view own a given suffix and rejects the whole batch when one is already taken, so a conflict (say, another plugin owning `.html`) would otherwise cost you every suffix. Code Studio registers each one separately, skips the taken ones, and lists them in the settings tab.
- **No shell.** Commands are split into argv and spawned directly, which means a path with spaces or `$` cannot break the command line — and also that shell syntax is intentionally unsupported.
- **Process groups.** On macOS and Linux the child is spawned detached so Stop can kill `go run` together with the binary it compiled, not just the wrapper.

## Compatibility and limitations

- **No language server.** Highlighting, folding and bracket matching are local; there is no completion from type information, no lint, no go-to-definition. For that, keep using VS Code.
- **Desktop only for running.** Editing, preview and the outline work on mobile; the Run button is hidden there.
- **One owner per extension.** Obsidian lets a single view own a given suffix. Code Studio registers one suffix at a time and skips the ones another plugin already took — the settings tab lists them. The usual case is `embeds-plus` owning `html`, `webarchive`, `mhtml`, `mht` and `enex`; disable one of the two plugins if you want the other to win.
- **HTML preview has no relative assets.** The iframe is sandboxed and rendered from `srcdoc`, so `./style.css` and local images will not resolve. Inline them or use absolute URLs.
- **Running is real execution.** The plugin does not sandbox anything; a script can do whatever your user account can. Keep **Ask before running** on if you open files from elsewhere.
- **Very large files** are fine to open but slow to highlight past a few megabytes; JSON preview stops at the first parse error.

## Development

```bash
npm install
npm run dev        # esbuild watch → main.js
npm run build      # tsc --noEmit + minified production bundle
npm test           # smoke tests (API stub) + archive reader tests + view tests in jsdom
```

Layout:

```
src/main.ts          plugin entry: view, extensions, commands, ribbon, file menu
src/view.ts          CodeStudioView: toolbar, CodeMirror, preview, output panel
src/languages.ts     extension → language registry (CM6 + legacy stream parsers)
src/preview.ts       HTML/SVG iframe, JSON tree, CSV table, outline
src/outline.ts       best-effort symbol extraction per language family
src/runner.ts        lazy child_process runner, argv builder, timeout, kill
src/settings.ts      settings tab
src/settings-data.ts defaults, interpreter templates
src/archive-view.ts  reader view for webarchive / mhtml / enex
src/bplist.ts        binary + XML property list decoder (webarchive container)
src/webarchive.ts    Safari web archive → html + resources
src/mhtml.ts         MHTML/MHT MIME parser
src/enex.ts          Evernote export → notes + attachments
src/html-doc.ts      inlines resources, adds the CSP, builds one document
src/md5.ts           MD5 for Evernote's en-media hashes
src/archive-render.ts  parser dispatch, caches, mount a rendered page in a frame
src/embed.ts         `![[page.webarchive]]` in reading view (markdown post-processor)
src/embed-cm.ts      the same embed in live preview (block decoration)
```

Two rules the build enforces. First, `@codemirror/state`, `@codemirror/view` and the
other CodeMirror packages Obsidian itself ships are marked **external** in
`esbuild.config.mjs`, so they resolve through the `require` Obsidian hands to plugins
and the plugin and the editor share one copy. Bundle a second copy and Obsidian
rejects the editor extension set, which leaves every note blank — the failure that
took 1.2.0 down. `tests/livepreview.mjs` builds the extension the same way and would
fail with that exact error if the duplication came back. Second, the embed never replaces
the line it sits on. Obsidian already turns `![[page.webarchive]]` into a native
`.internal-embed` element, and the plugin fills that element in. A decoration over the same
range is a *block* decoration, which CodeMirror refuses from plugins
(`Block decorations may not be specified via plugins`) and which loses to Obsidian's own
widget for that line anyway — both dead ends that cost a whole day between them.

Tests bundle the plugin against a small Obsidian API stub, load it in jsdom, then mount the real view — including CodeMirror — and assert that a `.py` file highlights, the outline appears, a JSON file becomes a tree, an HTML file mounts a sandboxed frame and saving writes the buffer back through the vault adapter.

<a id="sponsor"></a>

## Sponsor

Code Studio is free, MIT-licensed and free of telemetry. Sponsorship is optional and unlocks nothing — it just buys me coffee.

**Alipay / WeChat Pay (China)**

| Alipay 支付宝 | WeChat Pay 微信支付 |
| :---: | :---: |
| <img src="assets/sponsor/alipay.png" width="220" alt="Alipay QR code"> | <img src="assets/sponsor/wechat.png" width="220" alt="WeChat Pay QR code"> |

Scan with the matching app. On a desktop, just point your phone at the screen. Alipay and WeChat Pay only — cards and bank transfers are not supported.

Every amount is appreciated, none is expected. Thanks for using the plugin.

## License

[MIT](LICENSE) © 2026 ChuanfuChen.

Bundled third-party code (CodeMirror 6, Lezer, legacy modes, language packages) is MIT; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Acknowledgements

Thanks to the Obsidian team for the plugin API and to Marijn Haverbeke and the CodeMirror contributors for the editor this plugin is built on.