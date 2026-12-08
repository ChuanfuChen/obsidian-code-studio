/**
 * Shared archive plumbing: parse a saved page, cache the result, and mount it
 * into an iframe that cleans itself up.
 *
 * The frame is sandboxed without `allow-scripts`, so nothing inside can run.
 * It does keep `allow-same-origin`, which lets us do two things a plain
 * `srcdoc` iframe cannot: hide the modal / "bind your phone" overlay that was
 * on screen when the page was saved, and measure the page so the frame can be
 * as tall as its content instead of showing a second scrollbar.
 */

import type { App, TFile } from "obsidian";

import { parseEnex } from "./enex";
import type { EnexNote } from "./enex";
import { buildArchiveDocument } from "./html-doc";
import { t } from "./i18n";
import { parseMhtml } from "./mhtml";
import { parseWebArchive } from "./webarchive";

export interface RenderedArchive {
	doc: string;
	title: string;
	url: string;
	resources: number;
	inlined: number;
	missing: number;
	savedAt?: Date;
	updated?: Date;
	notes?: EnexNote[];
}

/** Build the self-contained document for one saved page. */
export function renderArchive(extension: string, bytes: Uint8Array): RenderedArchive {
	const ext = extension.toLowerCase();

	if (ext === "webarchive") {
		const archive = parseWebArchive(bytes);
		const built = buildArchiveDocument(archive.html, archive.url, archive.resources);
		return {
			doc: built.doc,
			title: built.title || t("Saved page", "网页存档"),
			url: archive.url,
			resources: built.total,
			inlined: built.inlined,
			missing: built.missing,
			savedAt: archive.savedAt,
		};
	}

	if (ext === "mhtml" || ext === "mht") {
		const page = parseMhtml(bytes);
		const built = buildArchiveDocument(page.html, page.url, page.resources);
		return {
			doc: built.doc,
			title: built.title || t("Saved page", "网页存档"),
			url: page.url,
			resources: built.total,
			inlined: built.inlined,
			missing: built.missing,
		};
	}

	if (ext === "enex") {
		const notes = parseEnex(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
		if (notes.length === 0) throw new Error(t("No notes in this file", "该文件中没有笔记"));
		return {
			doc: wrapNoteDocument(notes[0]),
			title: notes[0].title || t("Note", "笔记"),
			url: "",
			resources: notes[0].resources.length,
			inlined: notes[0].resources.length,
			missing: 0,
			updated: notes[0].updated,
			notes,
		};
	}

	throw new Error(t("Unsupported archive type", "不支持的存档类型"));
}

interface CacheEntry {
	key: string;
	page: RenderedArchive;
}

/**
 * A saved page can be twenty megabytes of base64. Parsing it again every time a
 * note is re-rendered would be wasteful, so the last few results are kept. The
 * cap is deliberately small: these are big strings.
 */
const cache: CacheEntry[] = [];
const CACHE_LIMIT = 3;

export async function renderArchiveFile(app: App, file: TFile): Promise<RenderedArchive> {
	const key = `${file.path}:${file.stat.mtime}:${file.stat.size}`;
	const hit = cache.find((entry) => entry.key === key);
	if (hit) {
		// Refresh recency.
		cache.splice(cache.indexOf(hit), 1);
		cache.unshift(hit);
		return hit.page;
	}

	const bytes = new Uint8Array(await app.vault.readBinary(file));
	const page = renderArchive(file.extension, bytes);
	cache.unshift({ key, page });
	while (cache.length > CACHE_LIMIT) cache.pop();
	return page;
}

export function forgetArchive(path: string): void {
	for (let i = cache.length - 1; i >= 0; i--) {
		if (cache[i].key.startsWith(`${path}:`)) cache.splice(i, 1);
	}
}

export interface FrameOptions {
	/** Grow the frame to the height of the page, so the reader scrolls once. */
	fitHeight?: boolean;
	/** Fixed height in CSS pixels (used by embeds). */
	height?: number;
	/** Called once the page has been laid out. */
	onReady?: (info: { height: number }) => void;
}

export interface MountedFrame {
	frame: HTMLIFrameElement;
	destroy(): void;
}

export function mountArchiveFrame(parent: HTMLElement, doc: string, options: FrameOptions = {}): MountedFrame {
	const frame = parent.createEl("iframe", { cls: "cs-archive-frame" });
	// No `allow-scripts`: the archived page cannot execute anything. `allow-same-origin`
	// is what lets us tidy the layout; scripts stay blocked by the CSP as well.
	frame.setAttribute("sandbox", "allow-same-origin");
	frame.setAttribute("referrerpolicy", "no-referrer");
	if (options.height) frame.setCssStyles({ height: `${options.height}px` });

	let objectUrl: string | null = URL.createObjectURL(new Blob([doc], { type: "text/html" }));
	frame.setAttribute("src", objectUrl);

	const fit = () => {
		if (!options.fitHeight) return;
		try {
			const inner = frame.contentDocument;
			if (!inner?.documentElement) return;
			const height = Math.min(inner.documentElement.scrollHeight, 200000);
			if (height > 0) frame.setCssStyles({ height: `${height}px` });
			options.onReady?.({ height });
		} catch {
			/* opaque origin: nothing to tidy, the frame keeps its CSS height */
		}
	};

	const onLoad = () => {
		try {
			const inner = frame.contentDocument;
			if (inner) tidyArchivedDocument(inner);
		} catch {
			/* see above */
		}
		fit();
		// Late fonts and images change the measured height.
		window.setTimeout(fit, 250);
		window.setTimeout(fit, 1200);
	};

	frame.addEventListener("load", onLoad);

	return {
		frame,
		destroy() {
			frame.removeEventListener("load", onLoad);
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
				objectUrl = null;
			}
			frame.remove();
		},
	};
}

const HIDDEN_ATTRIBUTE = "data-code-studio-hidden";
const TIDY_STYLE_ATTRIBUTE = "data-code-studio-tidy";

/**
 * Release the scroll lock a captured page may still be carrying.
 *
 * A page saved while a dialog was open usually has `overflow: hidden` on both
 * <html> and <body>, so the frame would show a single screenful and nothing else.
 * Obsidian's UI code is expected to style elements through classes rather than
 * inline styles, and the same discipline keeps the archived page's own CSS intact:
 * one appended stylesheet does the work, and the rules that hide leftover overlays
 * are declared here instead of being written onto each element.
 */
function unlockScroll(doc: Document): void {
	if (doc.querySelector(`style[${TIDY_STYLE_ATTRIBUTE}]`)) return;
	const style = doc.createElement("style");
	style.setAttribute(TIDY_STYLE_ATTRIBUTE, "");
	style.textContent = [
		"html{overflow-y:auto!important;height:auto!important}",
		"body{overflow:auto!important;padding-right:0!important}",
		`[${HIDDEN_ATTRIBUTE}]{display:none!important}`,
	].join("\n");
	(doc.head ?? doc.documentElement).appendChild(style);
}

/**
 * Undo what a captured modal did to the page it was covering.
 *
 * Saved pages often freeze the moment a dialog, cookie bar or "verify your phone"
 * prompt was open: the body is scroll-locked and a fixed layer sits on top of the
 * article, which is why text appears to overlap. We drop the big fixed layers and
 * release the scroll lock. Anything that is not covering a large part of the
 * viewport — a sticky header, a floating toolbar — is left alone.
 */
export function tidyArchivedDocument(doc: Document): void {
	const view = doc.defaultView;
	const root = doc.documentElement;
	const body = doc.body;
	if (!view || !root || !body) return;

	const width = root.clientWidth || view.innerWidth || 800;
	const height = root.clientHeight || view.innerHeight || 600;

	unlockScroll(doc);

	const textLength = (body.textContent ?? "").length;
	const candidates = Array.from(body.querySelectorAll<HTMLElement>("div, section, aside, dialog, form"));

	for (const element of candidates) {
		const style = view.getComputedStyle(element);
		if (style.position !== "fixed" && style.position !== "sticky") continue;
		if (style.display === "none" || style.visibility === "hidden") continue;

		const rect = element.getBoundingClientRect();
		if (rect.width < width * 0.5 || rect.height < height * 0.3) continue;

		const zIndex = Number.parseInt(style.zIndex, 10);
		if (!Number.isFinite(zIndex) || zIndex < 5) continue;

		// A whole-page wrapper is not a modal: overlays carry a small slice of the text.
		const ownText = (element.textContent ?? "").length;
		if (textLength > 0 && ownText > textLength * 0.4) continue;

		// Attribute rather than an inline style; the rule lives in `unlockScroll`.
		element.setAttribute(HIDDEN_ATTRIBUTE, "");
	}
}

export function wrapNoteDocument(note: EnexNote): string {
	const meta: string[] = [];
	if (note.created) meta.push(t(`Created ${note.created.toLocaleDateString()}`, `创建于 ${note.created.toLocaleDateString()}`));
	if (note.tags.length > 0) meta.push(note.tags.map((tag) => `#${tag}`).join(" "));

	return `<!DOCTYPE html><html><head><meta charset="utf-8">
	<style>
		body{font-family:-apple-system, "Segoe UI", "PingFang SC", sans-serif;margin:24px auto;max-width:760px;
			padding:0 20px;line-height:1.65;color:#222;background:#fff;word-wrap:break-word}
		h1,h2,h3{line-height:1.3}
		img{max-width:100%;height:auto;border-radius:4px}
		pre{background:#f4f4f4;padding:12px;overflow:auto;border-radius:6px}
		table{border-collapse:collapse;max-width:100%}
		td,th{border:1px solid #ddd;padding:4px 8px}
		.cs-enex-meta{color:#666;font-size:12px;margin-bottom:18px}
	</style></head><body>
	${meta.length > 0 ? `<div class="cs-enex-meta">${meta.join(" · ")}</div>` : ""}
	${note.html}
	</body></html>`;
}