/**
 * Reader view for saved pages: `.webarchive`, `.mhtml` / `.mht`, `.enex`.
 *
 * These files are containers, not text, so they get their own view instead of the
 * CodeMirror editor. Everything is parsed locally and rendered into a sandboxed
 * iframe; the metadata bar says what was found inside and where it came from.
 */

import { FileView, Notice, TFile, WorkspaceLeaf } from "obsidian";

import { mountArchiveFrame, renderArchiveFile, wrapNoteDocument } from "./archive-render";
import type { MountedFrame, RenderedArchive } from "./archive-render";
import { VIEW_TYPE_ARCHIVE } from "./constants";
import type { EnexNote } from "./enex";
import { t } from "./i18n";

export { ARCHIVE_EXTENSIONS } from "./constants";

export class ArchiveView extends FileView {
	private metaEl!: HTMLElement;
	private bodyEl!: HTMLElement;
	private footEl!: HTMLElement;
	private notes: EnexNote[] = [];
	private rawHtml = "";
	private page: RenderedArchive | null = null;
	private mounted: MountedFrame | null = null;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_ARCHIVE;
	}

	getIcon(): string {
		return "archive";
	}

	getDisplayText(): string {
		return this.file?.basename ?? t("Saved page", "网页存档");
	}

	async onLoadFile(file: TFile): Promise<void> {
		this.buildShell();
		try {
			const page = await renderArchiveFile(this.app, file);
			this.paint(file, page);
		} catch (error) {
			this.showError(error);
		}
	}

	async onUnloadFile(): Promise<void> {
		this.unmount();
		this.contentEl.empty();
	}

	/** Exposed so the tests can feed bytes without a vault. */
	renderPage(file: TFile, page: RenderedArchive): void {
		this.buildShell();
		this.paint(file, page);
	}

	private buildShell(): void {
		this.unmount();
		const root = this.contentEl;
		root.empty();
		root.addClass("cs-archive");

		const shell = root.createDiv({ cls: "cs-archive-shell" });
		const bar = shell.createDiv({ cls: "cs-archive-bar" });
		this.metaEl = bar.createDiv({ cls: "cs-archive-meta" });
		this.bodyEl = shell.createDiv({ cls: "cs-archive-body" });
		this.footEl = shell.createDiv({ cls: "cs-archive-foot" });
	}

	private paint(file: TFile, page: RenderedArchive): void {
		this.page = page;
		this.rawHtml = page.doc;
		this.notes = page.notes ?? [];
		this.renderMeta(file, page);
		this.renderBody(page);
		this.renderFoot(page);
	}

	private unmount(): void {
		this.mounted?.destroy();
		this.mounted = null;
	}

	private renderMeta(file: TFile, page: RenderedArchive): void {
		this.metaEl.empty();
		this.metaEl.createDiv({ cls: "cs-archive-title", text: page.title });

		const facts: string[] = [];
		facts.push(file.extension.toUpperCase());
		if (page.url) facts.push(page.url);
		const stamp = page.savedAt ?? page.updated;
		if (stamp) facts.push(t(`saved ${stamp.toLocaleString()}`, `保存于 ${stamp.toLocaleString()}`));
		if (page.resources > 0) {
			const ratio = `${page.inlined}/${page.resources}`;
			facts.push(t(`${ratio} resources inlined`, `已内联 ${ratio} 个资源`));
			if (page.missing > 0) {
				facts.push(t(`${page.missing} not in the file`, `${page.missing} 个未随文件保存`));
			}
		}
		this.metaEl.createDiv({ cls: "cs-archive-facts", text: facts.join(" · ") });

		const actions = this.metaEl.createDiv({ cls: "cs-archive-actions" });

		if (page.url && /^https?:/i.test(page.url)) {
			const open = actions.createEl("button", { cls: "cs-archive-button", text: t("Open original", "打开原网页") });
			open.addEventListener("click", () => window.open(page.url, "_blank"));
		}

		const source = actions.createEl("button", { cls: "cs-archive-button", text: t("HTML source", "查看 HTML") });
		source.addEventListener("click", () => this.toggleSource(source));

		if (this.notes.length > 1) {
			const select = actions.createEl("select", { cls: "cs-archive-select" });
			this.notes.forEach((note, index) => {
				const option = select.createEl("option", { text: `${index + 1}. ${note.title || t("Untitled", "无标题")}` });
				option.value = String(index);
			});
			select.addEventListener("change", () => {
				const note = this.notes?.[Number(select.value)];
				if (!note || !this.page) return;
				this.rawHtml = wrapNoteDocument(note);
				this.renderBody({ ...this.page, doc: this.rawHtml });
				this.renderFoot({ ...this.page, inlined: note.resources.length, resources: note.resources.length });
			});
		}
	}

	private renderBody(page: RenderedArchive): void {
		this.unmount();
		this.bodyEl.removeClass("is-source");
		this.bodyEl.empty();
		// The frame is as tall as the page, so the whole view scrolls as one document
		// instead of trapping a second scrollbar inside the iframe.
		this.mounted = mountArchiveFrame(this.bodyEl, page.doc, { fitHeight: true });
	}

	private renderFoot(page: RenderedArchive): void {
		this.footEl.empty();
		if (page.resources === 0) return;
		this.footEl.createSpan({
			text: t(
				`Rendered from ${page.resources} stored resource(s). Nothing is downloaded; scripts are switched off.`,
				`由 ${page.resources} 个存档资源渲染。不会联网，脚本一律不执行。`,
			),
		});
	}

	private toggleSource(button: HTMLButtonElement): void {
		const showingSource = this.bodyEl.hasClass("is-source");
		this.bodyEl.toggleClass("is-source", !showingSource);
		button.setText(showingSource ? t("HTML source", "查看 HTML") : t("Rendered view", "返回渲染"));

		if (!showingSource) {
			this.unmount();
			this.bodyEl.empty();
			const pre = this.bodyEl.createEl("pre", { cls: "cs-archive-source" });
			pre.setText(prettyHtml(this.rawHtml));
			return;
		}

		if (this.page) this.renderBody({ ...this.page, doc: this.rawHtml });
	}

	private showError(error: unknown): void {
		const message = error instanceof Error ? error.message : String(error);
		this.bodyEl.empty();
		this.bodyEl.createDiv({
			cls: "cs-archive-error",
			text: t(`Could not open this file: ${message}`, `无法打开该文件：${message}`),
		});
		new Notice(t("Code Studio could not read this archive", "Code Studio 无法读取该存档"));
		console.error("Code Studio: archive failed", error);
	}
}

function prettyHtml(html: string): string {
	return html.replace(/></g, ">\n<").replace(/\n{2,}/g, "\n").slice(0, 400000);
}