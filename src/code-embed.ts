/**
 * `![[script.py]]` inside a note — and every other code suffix the plugin owns.
 *
 * Two entry points, one renderer:
 *
 * - `registerCodeEmbedCreators()` in `main.ts` hands a creator to Obsidian's embed
 *   registry, which is the supported way: Obsidian then builds the embed container
 *   itself and calls us, in reading view *and* in live preview.
 * - `handleCodeEmbed()` is the post-processor fallback, for builds where the registry
 *   path is unavailable. It only fills in `.internal-embed` elements that are still
 *   empty, which is how the saved-page embed works too.
 *
 * The body is static highlighted HTML, not a nested CodeMirror instance. A second
 * editor inside an editor is where focus, selection and clipboard start to misbehave,
 * and a preview does not need a cursor. Highlighting comes from the same
 * `@codemirror/lang-*` parsers the editor uses, so the colours match the theme.
 */

import { MarkdownRenderChild, Notice, setIcon, TFile } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import { Language, LanguageSupport } from "@codemirror/language";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

import { languageFor } from "./languages";
import { t } from "./i18n";
import type CodeStudioPlugin from "./main";

/** Set on the host element before the first `await`, so two render paths cannot both win. */
export const CODE_EMBED_MARK = "data-cs-embed";

export interface CodeToken {
	text: string;
	cls: string;
}

export interface LineRange {
	start: number;
	end: number | null;
}

/**
 * `![[script.py#L12-L30]]` — Obsidian hands the `#L12-L30` part over as the subpath.
 * Anything else (a heading, an arbitrary block id) is ignored rather than mangled.
 */
export function parseLineRange(subpath: string): LineRange | null {
	const match = /^#?L(\d+)(?:-L?(\d+))?$/i.exec((subpath ?? "").trim());
	if (!match) return null;
	const start = Number(match[1]);
	if (!Number.isFinite(start) || start < 1) return null;
	const end = match[2] ? Number(match[2]) : null;
	if (end !== null && end < start) return null;
	return { start, end };
}

/** A `Language` we can parse with, out of whatever `languageFor` handed back. */
function languageOf(extension: Extension | null): Language | null {
	if (!extension) return null;
	if (extension instanceof LanguageSupport) return extension.language;
	if (extension instanceof Language) return extension;
	return null;
}

/**
 * Split text into lines of styled tokens. A token that crosses a line break is split
 * at the break, so every line can be laid out on its own.
 */
export function tokenizeCode(text: string, extension: Extension | null): CodeToken[][] {
	const lines: CodeToken[][] = [[]];
	const append = (chunk: string, cls: string): void => {
		for (let i = 0; i < chunk.length; i++) {
			const ch = chunk[i];
			if (ch === "\n") {
				lines.push([]);
				continue;
			}
			const line = lines[lines.length - 1];
			const last = line[line.length - 1];
			if (last && last.cls === cls) last.text += ch;
			else line.push({ text: ch, cls });
		}
	};

	const language = languageOf(extension);
	if (language) {
		try {
			const tree = language.parser.parse(text);
			let cursor = 0;
			highlightTree(tree, classHighlighter, (from, to, classes) => {
				if (from > cursor) append(text.slice(cursor, from), "");
				append(text.slice(from, to), classes);
				cursor = to;
			});
			if (cursor < text.length) append(text.slice(cursor), "");
		} catch {
			// A parser that cannot handle this file is not a reason to show nothing.
			lines.length = 0;
			lines.push([]);
			append(text, "");
		}
	} else {
		append(text, "");
	}

	// A trailing newline is a line terminator, not an extra empty line.
	if (text.endsWith("\n") && lines.length > 1) lines.pop();
	return lines;
}

function languageLabel(file: TFile): string {
	const resolved = languageFor(file.extension ?? "", file.name);
	return resolved.label;
}

/** Everything that happens after the file has been read; exported for the tests. */
export function paintCode(
	container: HTMLElement,
	text: string,
	extension: Extension | null,
	options: { maxLines: number; maxHeight: number; range: LineRange | null },
): { total: number; shown: number; first: number; last: number } {
	container.empty();
	container.addClass("cs-code-body");
	container.setCssStyles({ maxHeight: `${Math.max(120, Math.min(options.maxHeight, 2000))}px` });

	const all = tokenizeCode(text, extension);
	const total = all.length;
	const range = options.range;
	const firstIndex = range ? Math.min(range.start - 1, Math.max(0, total - 1)) : 0;
	const lastIndex = range && range.end !== null ? Math.min(range.end - 1, total - 1) : total - 1;
	const cap = Math.max(20, Math.min(options.maxLines, 20000));
	const end = Math.min(firstIndex + cap - 1, lastIndex);

	const pre = container.createDiv({ cls: "cs-code-pre" });
	pre.setAttribute("role", "presentation");
	for (let index = firstIndex; index <= end; index++) {
		const row = pre.createDiv({ cls: "cs-code-line" });
		const number = row.createSpan({ cls: "cs-code-ln", text: String(index + 1) });
		number.setAttribute("aria-hidden", "true");
		const body = row.createSpan({ cls: "cs-code-text" });
		const tokens = all[index] ?? [];
		if (tokens.length === 0) {
			body.textContent = "";
		} else {
			for (const token of tokens) {
				// ownerDocument, not `document`: an embed can live in a popped-out window.
				if (!token.cls) body.appendChild(body.ownerDocument.createTextNode(token.text));
				else body.createSpan({ cls: token.cls, text: token.text });
			}
		}
	}

	return { total, shown: end - firstIndex + 1, first: firstIndex + 1, last: end + 1 };
}

/**
 * Build the embed. The bar is painted synchronously so the note never jumps when the
 * file read finishes; the body fills in afterwards.
 */
export function renderCodeEmbed(
	container: HTMLElement,
	app: App,
	plugin: CodeStudioPlugin,
	file: TFile,
	subpath = "",
): () => void {
	container.empty();
	container.addClass("cs-embed", "cs-code-embed");
	container.setAttribute(CODE_EMBED_MARK, "code");

	const bar = container.createDiv({ cls: "cs-embed-bar" });
	const icon = bar.createSpan({ cls: "cs-embed-icon" });
	setIcon(icon, "file-code");
	bar.createSpan({ cls: "cs-embed-name", text: file.name });
	bar.createSpan({ cls: "cs-embed-badge", text: languageLabel(file) });

	const actions = bar.createDiv({ cls: "cs-embed-actions" });
	const copy = actions.createEl("button", {
		cls: "cs-embed-button",
		attr: { "aria-label": t("Copy", "复制") },
	});
	setIcon(copy, "copy");
	const open = actions.createEl("button", {
		cls: "cs-embed-button",
		attr: { "aria-label": t("Open", "打开") },
	});
	setIcon(open, "pencil");
	open.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		void app.workspace.getLeaf("tab").openFile(file);
	});

	const body = container.createDiv({ cls: "cs-embed-body" });
	const footer = container.createDiv({ cls: "cs-embed-foot cs-is-hidden" });
	let text = "";
	let cancelled = false;

	copy.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		const write = navigator.clipboard?.writeText(text);
		void Promise.resolve(write)
			.then(() => new Notice(t("Copied to the clipboard.", "已复制到剪贴板。")))
			.catch(() => new Notice(t("Could not copy this file.", "复制失败。")));
	});

	void (async () => {
		try {
			const raw = await app.vault.read(file);
			if (cancelled) return;
			text = raw;
			const language = languageFor(file.extension ?? "", file.name).extension;
			const stats = paintCode(body, raw, language, {
				maxLines: plugin.settings.codeEmbedMaxLines,
				maxHeight: plugin.settings.codeEmbedHeight,
				range: parseLineRange(subpath),
			});
			const parts: string[] = [];
			if (stats.first !== 1 || stats.last !== stats.total) {
				parts.push(t(`Lines ${stats.first}–${stats.last}`, `第 ${stats.first}–${stats.last} 行`));
			}
			if (stats.last < stats.total) {
				parts.push(
					t(
						`${stats.shown} of ${stats.total} lines shown`,
						`已显示 ${stats.shown} / ${stats.total} 行`,
					),
				);
			}
			if (parts.length > 0) {
				footer.removeClass("cs-is-hidden");
				footer.setText(parts.join(" · "));
			}
		} catch (error) {
			if (cancelled) return;
			const message = error instanceof Error ? error.message : String(error);
			body.createDiv({
				cls: "cs-embed-error",
				text: t(`Could not read this file: ${message}`, `无法读取该文件：${message}`),
			});
			console.error("Code Studio: code embed failed", error);
		}
	})();

	return () => {
		cancelled = true;
		container.removeAttribute(CODE_EMBED_MARK);
		container.removeClass("cs-embed", "cs-code-embed");
	};
}

/** The creator Obsidian's embed registry expects. */
export function codeEmbedCreator(app: App, plugin: CodeStudioPlugin) {
	return (context: { containerEl: HTMLElement }, file: TFile, subpath: string) =>
		new CodeEmbedChild(context.containerEl, app, plugin, file, subpath ?? "");
}

export class CodeEmbedChild extends MarkdownRenderChild {
	private dispose: (() => void) | null = null;
	private started = false;

	constructor(
		containerEl: HTMLElement,
		private readonly app: App,
		private readonly plugin: CodeStudioPlugin,
		private readonly file: TFile,
		private readonly subpath = "",
	) {
		super(containerEl);
	}

	onload(): void {
		this.mount();
	}

	/**
	 * Obsidian's embed contract is stricter than `MarkdownRenderChild` suggests: after
	 * `addChild(child)` the renderer calls `child.loadFile()` and does not guard it. A
	 * component without that method throws inside the editor widget, and the whole note
	 * fails to open rather than just the embed. Rendering here keeps both call sites
	 * (`onload` from a post-processor, `loadFile` from the embed registry) working.
	 */
	loadFile(): void {
		this.mount();
	}

	private mount(): void {
		if (this.started) return;
		this.started = true;
		// Whoever got here first keeps the element.
		if (this.containerEl.querySelector(".cs-embed-bar, iframe, .html-embed-iframe-container")) {
			return;
		}
		this.dispose = renderCodeEmbed(
			this.containerEl,
			this.app,
			this.plugin,
			this.file,
			this.subpath,
		);
	}

	onunload(): void {
		this.dispose?.();
		this.dispose = null;
	}
}
/** Reading-view fallback: fill in a `.internal-embed` that is still empty. */
export function handleCodeEmbed(
	element: HTMLElement,
	context: MarkdownPostProcessorContext,
	app: App,
	plugin: CodeStudioPlugin,
): void {
	try {
		for (const host of Array.from(element.querySelectorAll<HTMLElement>(".internal-embed"))) {
			if (host.hasAttribute(CODE_EMBED_MARK) || host.querySelector(".cs-embed-bar")) continue;
			const source = host.getAttribute("data-src") ?? host.getAttribute("src") ?? "";
			if (!source) continue;
			const [link, ...rest] = source.split("#");
			const file = app.metadataCache.getFirstLinkpathDest(link, context.sourcePath);
			if (!(file instanceof TFile) || !plugin.isCodeFile(file)) continue;
			// A saved page is the archive reader's business, not this one's.
			if (plugin.isArchiveFile(file)) continue;
			context.addChild(
				new CodeEmbedChild(host, app, plugin, file, rest.length > 0 ? `#${rest.join("#")}` : ""),
			);
		}
	} catch (error) {
		// One broken embed must never take the note down with it.
		console.error("Code Studio: could not handle code embed", error);
	}
}
