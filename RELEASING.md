# Releasing Code Studio

Two separate things: a GitHub release (what users and BRAT install) and the community directory listing (what makes it searchable in Obsidian). Do them in this order.

## 1. Verify the build locally

```bash
npm ci
npm run build     # tsc --noEmit + minified main.js
npm test          # API stub smoke tests + jsdom view tests
```

`main.js` must exist next to `manifest.json` and `styles.css`. It is git-ignored on purpose — release assets are built by CI, not committed.

## 2. Push the repository

```bash
git init
git add .
git commit -m "Code Studio 1.3.1"
git branch -M main
git remote add origin https://github.com/ChuanfuChen/obsidian-code-studio.git
git push -u origin main
```

Before the first push, check:

- `manifest.json` `id` is `code-studio`, `name` is `Code Studio`, and the description is under 250 characters and ends with a period.
- `README.md`, `README.zh-CN.md`, `LICENSE`, `code-studio-cover.png` are present.
- No `node_modules/`, no `data.json`, no vault folders.

## 3. Tag a release

The tag **must equal** `manifest.json`'s `version`, with no `v` prefix:

```bash
git tag 1.3.1
git push origin 1.3.1
```

The workflow in `.github/workflows/release.yml` then builds `main.js` and attaches `main.js`, `manifest.json` and `styles.css` to a draft release. Publish the draft, or do it by hand:

```bash
npm run build
gh release create 1.3.1 main.js manifest.json styles.css \
  --title "1.3.1" --notes-file CHANGELOG.md
```

`versions.json` stays in the repository — it is not a release asset.

**Checklist for every later version**

1. Bump `version` in `manifest.json` and `package.json`.
2. Add `"<version>": "<minAppVersion>"` to `versions.json`.
3. Add a section to `CHANGELOG.md`.
4. Commit, tag with the same string, push the tag.

## 4. Submit to the community directory

Obsidian has moved plugin intake into its own developer portal, so start there:

1. Sign in at <https://community.obsidian.md/> with the GitHub account that owns the repository.
2. Open the developer / submission area and choose **Submit a plugin**.
3. Fill in the repository URL `ChuanfuChen/obsidian-code-studio`. The portal reads `manifest.json` and the latest release; it will run automated checks and then a manual review.

If the portal points you back to the repository workflow instead, the historical route is a pull request against [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases) that appends this object to `community-plugins.json`:

```json
{
  "id": "code-studio",
  "name": "Code Studio",
  "author": "ChuanfuChen",
  "description": "Edit code files in a real CodeMirror editor — highlighting, live HTML/JSON/CSV preview, outline, run output — and read saved web pages (.webarchive/.mhtml/.mht/.enex), including inside notes.",
  "repo": "ChuanfuChen/obsidian-code-studio"
}
```

The `id`, `name`, `author` and `description` values must match `manifest.json` exactly.

## 5. While waiting for review

- Announce it with BRAT instructions, since BRAT works before the listing exists.
- Keep the repository issues enabled; reviewers check that there is a way to report bugs.
- If a reviewer asks for changes, bump the patch version, ship a new release, and reply on the same thread — do not open a second submission.

## Common review rejections

| Reason | Fix |
| --- | --- |
| `name` contains "Obsidian" or "plugin" | `Code Studio` already complies. |
| Description starts with "This is a plugin…" | Already phrased as a feature list. |
| Release tag does not match `manifest.json` | Re-tag; `1.0.0` vs `v1.0.0` fails. |
| Missing `main.js` asset | Let the workflow build it; never attach a source map only. |
| `minAppVersion` too low for the APIs used | This plugin needs 1.5.0 (`TextFileView`, `registerExtensions`). |
| Network calls without disclosure | None; the plugin makes no requests. |