/**
 * `![[page.webarchive]]` and `![[script.py]]` in live preview.
 *
 * The trick is to stay out of CodeMirror's way. Obsidian already renders every
 * `![[...]]` as a native `.internal-embed` element in the editor, so this module
 * watches the editor DOM and fills those elements in — no decorations, no ranges,
 * no block widgets. That matters for two reasons:
 *
 * - A decoration that replaces a whole line is a *block* decoration, and CodeMirror
 *   refuses those from plugins ("Block decorations may not be specified via plugins"),
 *   which takes every note down with it.
 * - Obsidian also renders its own widget for the same line, so a second replacement
 *   over the same range competes with it and often simply never shows.
 *
 * Reading view goes through the post-processor in `embed.ts`; both share
 * `renderArchiveEmbed`, so the two paths cannot drift apart.
 */

import { ViewPlugin } from "@codemirror/view";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import type { App } from "obsidian";
import type { Extension } from "@codemirror/state";

import { ARCHIVE_EXTENSIONS } from "./constants";
import { renderCodeEmbed } from "./code-embed";
import { renderArchiveEmbed } from "./embed";
import type CodeStudioPlugin from "./main";

/** Every embedded file inside the editor is one of these. */
const EMBED_SELECTOR = ".internal-embed";

export function isArchiveLink(link: string): boolean {
	const extension = link.split(".").pop()?.toLowerCase() ?? "";
	return ARCHIVE_EXTENSIONS.includes(extension);
}

/** The link an Obsidian embed points at, however that build of Obsidian stored it. */
function embedLink(element: HTMLElement): string {
	const direct =
		element.getAttribute("src") ??
		element.getAttribute("data-src") ??
		element.getAttribute("alt") ??
		"";
	if (direct) return direct;
	const inner = element.querySelector("a.internal-link");
	return inner?.getAttribute("data-href") ?? inner?.getAttribute("href") ?? "";
}

export type EmbedDisposers = Map<HTMLElement, () => void>;

/**
 * Fill in every saved-page embed under `root`, and drop the ones whose element is gone.
 *
 * Exported so it can be tested against a plain DOM: no editor involved.
 */
export function attachEmbeds(
	root: HTMLElement,
	app: App,
	plugin: CodeStudioPlugin,
	disposers: EmbedDisposers,
): void {
	for (const [element, dispose] of disposers) {
		if (!element.isConnected || !root.contains(element)) {
			dispose();
			disposers.delete(element);
		}
	}

	for (const element of Array.from(root.querySelectorAll<HTMLElement>(EMBED_SELECTOR))) {
		if (disposers.has(element)) continue;
		// Someone already rendered this embed — another plugin, or Obsidian itself.
		// Taking it over would mean two iframes fighting for one element.
		if (element.querySelector(".cs-embed-bar, iframe, .html-embed-iframe-container")) continue;
		const link = embedLink(element);
		if (!link) continue;
		const file = app.metadataCache.getFirstLinkpathDest(
			link.split("#")[0],
			plugin.currentSourcePath(),
		);
		if (!file) continue;
		const extension = (file.extension ?? "").toLowerCase();
		const subpath = link.includes("#") ? `#${link.split("#").slice(1).join("#")}` : "";
		try {
			if (ARCHIVE_EXTENSIONS.includes(extension)) {
				element.addClass("cs-embed-host");
				disposers.set(element, renderArchiveEmbed(element, app, plugin, file));
			} else if (plugin.settings.embedCode && plugin.isCodeFile(file)) {
				element.addClass("cs-embed-host");
				disposers.set(element, renderCodeEmbed(element, app, plugin, file, subpath));
			}
		} catch (error) {
			console.error("Code Studio: could not mount embed", error);
		}
	}
}

class ArchiveEmbeds {
	private readonly disposers: EmbedDisposers = new Map();
	private scheduled = false;

	constructor(
		private readonly view: EditorView,
		private readonly app: App,
		private readonly plugin: CodeStudioPlugin,
	) {
		this.refresh();
	}

	update(update: ViewUpdate): void {
		if (update.docChanged || update.viewportChanged || this.modeChanged(update)) {
			this.refresh();
		}
	}

	destroy(): void {
		for (const dispose of this.disposers.values()) dispose();
		this.disposers.clear();
	}

	private modeChanged(update: ViewUpdate): boolean {
		return (
			livePreview(update.state) !== livePreview(update.startState)
		);
	}

	private refresh(): void {
		if (!livePreview(this.view.state)) return;
		// Obsidian builds the embed element after the editor updates, so look again on
		// the next frame. Cheap, idempotent, and it keeps the first paint from racing us.
		this.scan();
		if (this.scheduled) return;
		this.scheduled = true;
		window.requestAnimationFrame(() => {
			this.scheduled = false;
			this.scan();
		});
	}

	private scan(): void {
		try {
			attachEmbeds(this.view.dom, this.app, this.plugin, this.disposers);
		} catch (error) {
			console.error("Code Studio: saved-page embed scan failed", error);
		}
	}
}

/** Live preview only; source mode shows the raw `![[...]]`, which is what it is for. */
function livePreview(state: EditorView["state"]): boolean {
	try {
		const value = state.field(editorLivePreviewField, false);
		// A missing field means this editor has no live-preview marker at all — treat it
		// as live, because refusing to render there is the safer-looking failure that
		// actually annoys people.
		return value === undefined ? true : value;
	} catch {
		return true;
	}
}

export function archiveEmbedExtension(app: App, plugin: CodeStudioPlugin): Extension {
	return ViewPlugin.define((view) => new ArchiveEmbeds(view, app, plugin), {
		// No decorations: this plugin only fills in DOM Obsidian already produced.
	});
}