/**
 * `![[page.webarchive]]` inside a note.
 *
 * Rendered with a markdown post-processor, which is how reading view builds a
 * note. Deliberately *not* a CodeMirror extension: an extension built from the
 * plugin's own bundled copy of `@codemirror/view` is a different object graph
 * from the one Obsidian's editor runs on, and handing it over breaks the editor
 * for every note in the vault. Reading view is the safe, supported surface.
 */

import { MarkdownRenderChild, setIcon, TFile } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";

import { mountArchiveFrame, renderArchiveFile } from "./archive-render";
import type { MountedFrame, RenderedArchive } from "./archive-render";
import { ARCHIVE_EXTENSIONS } from "./constants";
import { t } from "./i18n";
import type CodeStudioPlugin from "./main";

function isArchivePath(path: string): boolean {
	const extension = path.split(".").pop()?.toLowerCase() ?? "";
	return ARCHIVE_EXTENSIONS.includes(extension);
}

export function renderArchiveEmbed(
	container: HTMLElement,
	app: App,
	plugin: CodeStudioPlugin,
	file: TFile,
): () => void {
	container.empty();
	container.addClass("cs-embed");

	const bar = container.createDiv({ cls: "cs-embed-bar" });
	const icon = bar.createSpan({ cls: "cs-embed-icon" });
	setIcon(icon, "archive");
	bar.createSpan({ cls: "cs-embed-name", text: file.basename });

	const open = bar.createEl("button", { cls: "cs-embed-button", text: t("Open", "打开") });
	open.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		void app.workspace.getLeaf("tab").openFile(file);
	});

	const body = container.createDiv({ cls: "cs-embed-body" });
	let mounted: MountedFrame | null = null;
	let cancelled = false;

	void (async () => {
		try {
			const page: RenderedArchive = await renderArchiveFile(app, file);
			if (cancelled) return;
			const height = Math.max(240, Math.min(plugin.settings.embedHeight, 4000));
			mounted = mountArchiveFrame(body, page.doc, { height });
		} catch (error) {
			if (cancelled) return;
			const message = error instanceof Error ? error.message : String(error);
			body.createDiv({
				cls: "cs-embed-error",
				text: t(`Could not read this file: ${message}`, `无法读取该文件：${message}`),
			});
			console.error("Code Studio: embed failed", error);
		}
	})();

	return () => {
		cancelled = true;
		mounted?.destroy();
		mounted = null;
	};
}

/** Reading view: replace the default embed of a saved page with the reader. */
export function handleArchiveEmbed(
	element: HTMLElement,
	context: MarkdownPostProcessorContext,
	app: App,
	plugin: CodeStudioPlugin,
): void {
	try {
		const hosts = element.querySelectorAll<HTMLElement>(".internal-embed");
		for (const host of Array.from(hosts)) {
			const source = host.getAttribute("data-src") ?? host.getAttribute("src") ?? "";
			if (!isArchivePath(source)) continue;
			const file = app.metadataCache.getFirstLinkpathDest(source, context.sourcePath);
			if (!(file instanceof TFile)) continue;
			context.addChild(new ArchiveEmbedChild(host, app, plugin, file));
		}
	} catch (error) {
		// Never let one broken embed take the note down with it.
		console.error("Code Studio: could not handle saved-page embed", error);
	}
}

class ArchiveEmbedChild extends MarkdownRenderChild {
	private dispose: (() => void) | null = null;

	constructor(
		containerEl: HTMLElement,
		private readonly app: App,
		private readonly plugin: CodeStudioPlugin,
		private readonly file: TFile,
	) {
		super(containerEl);
	}

	onload(): void {
		// Another plugin may have rendered this embed already; do not fight it for the
		// element, or the note ends up with two readers stacked on top of each other.
		if (this.containerEl.querySelector(".cs-embed-bar, iframe, .html-embed-iframe-container")) {
			return;
		}
		this.dispose = renderArchiveEmbed(this.containerEl, this.app, this.plugin, this.file);
	}

	onunload(): void {
		this.dispose?.();
		this.dispose = null;
	}
}