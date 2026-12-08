import { App, FuzzySuggestModal, Menu, Notice, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { forgetArchive } from "./archive-render";
import { ArchiveView, ARCHIVE_EXTENSIONS } from "./archive-view";
import { archiveEmbedExtension } from "./embed-cm";
import { handleArchiveEmbed } from "./embed";
import { codeEmbedCreator, handleCodeEmbed } from "./code-embed";
import { VIEW_TYPE_ARCHIVE, VIEW_TYPE_CODE } from "./constants";
import { t } from "./i18n";
import { CodeStudioSettingTab } from "./settings";
import { DEFAULT_SETTINGS, parseExtensionList } from "./settings-data";
import type { CodeStudioSettings } from "./settings-data";
import { CodeStudioView } from "./view";

class CodeFilePicker extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private plugin: CodeStudioPlugin,
	) {
		super(app);
		this.setPlaceholder(t("Open a code file…", "打开代码文件…"));
	}

	getItems(): TFile[] {
		return this.plugin
			.getCodeFiles()
			.sort((a, b) => b.stat.mtime - a.stat.mtime);
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		void this.plugin.openFile(file);
	}
}

export default class CodeStudioPlugin extends Plugin {
	settings: CodeStudioSettings = { ...DEFAULT_SETTINGS };

	/** Extensions this plugin currently owns in Obsidian's view registry. */
	ownedExtensions: string[] = [];

	/** Extensions we wanted but that another plugin (or Obsidian itself) already owns. */
	extensionConflicts: string[] = [];

	/** Archive suffixes currently owned by the reader view. */
	ownedArchiveExtensions: string[] = [];

	/** Archive suffixes claimed by someone else, typically embeds-plus. */
	archiveConflicts: string[] = [];

	/** Code suffixes whose `![[…]]` embed this plugin currently provides. */
	ownedEmbedExtensions: string[] = [];

	/**
	 * True when embeds-plus is enabled. It owns the same suffixes and the same
	 * `![[page.webarchive]]` embed, so Code Studio stays out of the way entirely
	 * instead of fighting it for the registry.
	 */
	deferToEmbedsPlus = false;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_CODE, (leaf: WorkspaceLeaf) => new CodeStudioView(leaf, this));
		this.registerView(VIEW_TYPE_ARCHIVE, (leaf: WorkspaceLeaf) => new ArchiveView(leaf));
		this.applyExtensions();
		this.applyCodeEmbedExtensions();
		this.register(() => {
			try {
				this.getEmbedRegistry()?.unregisterExtensions(this.ownedEmbedExtensions);
			} catch {
				/* the registry may already be gone during shutdown */
			}
			this.ownedEmbedExtensions = [];
		});

		// Two plugins cannot both own `.webarchive`. If embeds-plus is running, it keeps
		// the saved-page side; Code Studio only does code.
		this.deferToEmbedsPlus = this.detectEmbedsPlus();
		if (this.deferToEmbedsPlus) {
			// embeds-plus owns the saved-page formats; nothing to register here.
		} else {
			this.applyArchiveExtensions();
		}

		this.addRibbonIcon("file-code", t("Open a code file", "打开代码文件"), () => {
			new CodeFilePicker(this.app, this).open();
		});

		this.addCommand({
			id: "open-code-file",
			name: t("Open a code file…", "打开代码文件…"),
			callback: () => new CodeFilePicker(this.app, this).open(),
		});

		this.addCommand({
			id: "run-current-file",
			name: t("Run the current file", "运行当前文件"),
			checkCallback: (checking) => this.withView((view) => {
				if (!checking) void view.run();
			}),
		});

		this.addCommand({
			id: "toggle-preview",
			name: t("Toggle the preview pane", "切换预览面板"),
			checkCallback: (checking) => this.withView((view) => {
				if (!checking) view.togglePreview();
			}),
		});

		this.addCommand({
			id: "toggle-output",
			name: t("Toggle the output panel", "切换输出面板"),
			checkCallback: (checking) => this.withView((view) => {
				if (!checking) view.toggleOutput();
			}),
		});

		this.addCommand({
			id: "save-current-file",
			name: t("Save the current file", "保存当前文件"),
			checkCallback: (checking) => this.withView((view) => {
				if (!checking) void view.save();
			}),
		});

		const embedAllowed =
			!this.deferToEmbedsPlus || this.settings.embedWithEmbedsPlus;
		const archiveEmbeds = this.settings.embedArchives && embedAllowed;
		const codeEmbeds = this.settings.embedCode;

		if (archiveEmbeds) {
			this.registerMarkdownPostProcessor((element, context) => {
				handleArchiveEmbed(element, context, this.app, this);
			});
		}
		if (codeEmbeds) {
			this.registerMarkdownPostProcessor((element, context) => {
				handleCodeEmbed(element, context, this.app, this);
			});
		}
		if ((archiveEmbeds || codeEmbeds) && this.settings.embedLivePreview) {
			this.registerEditorExtension(archiveEmbedExtension(this.app, this));
		}

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file instanceof TFile) forgetArchive(file.path);
			}),
		);

		this.addSettingTab(new CodeStudioSettingTab(this.app, this));

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu: Menu, file: unknown) => {
				if (!(file instanceof TFile)) return;
				if (!this.isSupportedFile(file)) return;
				menu.addItem((item) =>
					item
						.setTitle(t("Open with Code Studio", "用 Code Studio 打开"))
						.setIcon("file-code")
						.onClick(() => void this.openFile(file)),
				);
			}),
		);
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<CodeStudioSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/**
	 * Register the extensions the plugin should own.
	 *
	 * Obsidian's `Plugin.registerExtensions` is all-or-nothing: it validates the whole
	 * array first and throws if a single extension is already taken, which would leave
	 * the plugin owning nothing at all. So we register one extension at a time and keep
	 * going when another plugin has already claimed one.
	 */
	applyExtensions(): void {
		const wanted = parseExtensionList(this.settings.extensions);
		const registry = this.getRegistry();

		// Drop extensions we no longer want (settings changed since the last apply).
		const stale = this.ownedExtensions.filter((ext) => !wanted.includes(ext));
		if (stale.length > 0) {
			registry.unregisterExtensions(stale);
			this.ownedExtensions = this.ownedExtensions.filter((ext) => wanted.includes(ext));
		}

		const conflicts: string[] = [];
		for (const ext of wanted) {
			if (this.ownedExtensions.includes(ext)) continue;
			if (registry.isExtensionRegistered(ext)) {
				if (registry.getTypeByExtension(ext) === VIEW_TYPE_CODE) {
					this.ownedExtensions.push(ext);
				} else {
					conflicts.push(ext);
				}
				continue;
			}
			try {
				this.registerExtensions([ext], VIEW_TYPE_CODE);
				this.ownedExtensions.push(ext);
			} catch (error) {
				conflicts.push(ext);
				console.warn(`Code Studio: could not register ".${ext}"`, error);
			}
		}

		this.extensionConflicts = conflicts;
		const summary = `${this.ownedExtensions.length}/${wanted.length} extension(s) registered`;
		if (conflicts.length > 0) {
			console.warn(
				`Code Studio: ${summary}; already owned by another plugin: ${conflicts
					.map((ext) => `.${ext}`)
					.join(", ")}`,
			);
		}
	}

	/** The reader view's suffixes: fixed, and registered with the same one-by-one rule. */
	applyArchiveExtensions(): void {
		const registry = this.getRegistry();
		const conflicts: string[] = [];
		for (const ext of ARCHIVE_EXTENSIONS) {
			if (this.ownedArchiveExtensions.includes(ext)) continue;
			if (registry.isExtensionRegistered(ext)) {
				if (registry.getTypeByExtension(ext) === VIEW_TYPE_ARCHIVE) {
					this.ownedArchiveExtensions.push(ext);
				} else {
					conflicts.push(ext);
				}
				continue;
			}
			try {
				this.registerExtensions([ext], VIEW_TYPE_ARCHIVE);
				this.ownedArchiveExtensions.push(ext);
			} catch (error) {
				conflicts.push(ext);
				console.warn(`Code Studio: could not register ".${ext}"`, error);
			}
		}
		this.archiveConflicts = conflicts;
		if (conflicts.length > 0) {
			console.warn(
				`Code Studio: saved pages; another plugin already owns: ${conflicts
					.map((ext) => `.${ext}`)
					.join(", ")}`,
			);
		}
	}

	/**
	 * Hand Obsidian one embed creator per code suffix.
	 *
	 * `Plugin.registerExtensions` only covers opening a file; an embed needs the embed
	 * registry as well, which is what makes `![[script.py]]` render in reading view and
	 * in live preview without any DOM scraping. One suffix at a time again, because a
	 * single already-owned suffix makes the whole batch throw.
	 */
	applyCodeEmbedExtensions(): void {
		const registry = this.getEmbedRegistry();
		if (!registry) return;
		const wanted = this.settings.embedCode ? this.getExtensions() : [];

		const stale = this.ownedEmbedExtensions.filter((ext) => !wanted.includes(ext));
		if (stale.length > 0) {
			try {
				registry.unregisterExtensions(stale);
			} catch (error) {
				console.warn("Code Studio: could not unregister embeds", error);
			}
			this.ownedEmbedExtensions = this.ownedEmbedExtensions.filter((ext) =>
				wanted.includes(ext),
			);
		}

		const creator = codeEmbedCreator(this.app, this);
		for (const ext of wanted) {
			if (this.ownedEmbedExtensions.includes(ext)) continue;
			try {
				registry.registerExtensions([ext], creator);
				this.ownedEmbedExtensions.push(ext);
			} catch (error) {
				// Another plugin already embeds this suffix. Opening the file still works,
				// so this is not a conflict worth surfacing.
				console.warn(`Code Studio: ".${ext}" already has an embed handler`, error);
			}
		}
	}

	/** The embed registry lives on `app` but is not in the typed API surface. */
	private getEmbedRegistry(): {
		registerExtensions(extensions: string[], creator: unknown): void;
		unregisterExtensions(extensions: string[]): void;
	} | null {
		const registry = (
			this.app as unknown as {
				embedRegistry?: {
					registerExtensions(extensions: string[], creator: unknown): void;
					unregisterExtensions(extensions: string[]): void;
				};
			}
		).embedRegistry;
		return registry && typeof registry.registerExtensions === "function" ? registry : null;
	}

	/** Is embeds-plus installed *and* enabled right now? */
	detectEmbedsPlus(): boolean {
		const manager = (
			this.app as unknown as {
				plugins?: {
					enabledPlugins?: Set<string> | string[];
					plugins?: Record<string, unknown>;
				};
			}
		).plugins;
		if (!manager) return false;
		if (manager.plugins && Object.prototype.hasOwnProperty.call(manager.plugins, "embeds-plus")) {
			return true;
		}
		const enabled = manager.enabledPlugins;
		if (!enabled) return false;
		return Array.isArray(enabled) ? enabled.includes("embeds-plus") : enabled.has("embeds-plus");
	}

	private getRegistry(): {
		isExtensionRegistered(extension: string): boolean;
		getTypeByExtension(extension: string): string | undefined;
		unregisterExtensions(extensions: string[]): void;
	} {
		// `app.viewRegistry` is public at runtime but not part of the typed API surface.
		return (
			this.app as unknown as {
				viewRegistry: {
					isExtensionRegistered(extension: string): boolean;
					getTypeByExtension(extension: string): string | undefined;
					unregisterExtensions(extensions: string[]): void;
				};
			}
		).viewRegistry;
	}

	getExtensions(): string[] {
		return parseExtensionList(this.settings.extensions);
	}

	isCodeFile(file: TFile): boolean {
		return this.getExtensions().includes(file.extension.toLowerCase());
	}

	isArchiveFile(file: TFile): boolean {
		if (this.deferToEmbedsPlus) return false;
		return ARCHIVE_EXTENSIONS.includes(file.extension.toLowerCase());
	}

	/** Anything the plugin can open in one of its two views. */
	isSupportedFile(file: TFile): boolean {
		return this.isCodeFile(file) || this.isArchiveFile(file);
	}

	getCodeFiles(): TFile[] {
		return this.app.vault.getFiles().filter((file) => this.isSupportedFile(file));
	}

	/** Path of the note currently in focus; used to resolve `![[…]]` targets. */
	currentSourcePath(): string {
		return this.app.workspace.getActiveFile()?.path ?? "";
	}

	/** Re-render every open note so embed setting changes take effect. */
	refreshEmbeds(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view as unknown as { previewMode?: { rerender?: (full?: boolean) => void } };
			view.previewMode?.rerender?.(true);
		}
	}

	async openFile(file: TFile): Promise<void> {
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file);
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CODE)) {
			const view = leaf.view;
			if (view instanceof CodeStudioView) view.applySettings();
		}
	}

	private withView(action: (view: CodeStudioView) => void): boolean {
		const view = this.app.workspace.getActiveViewOfType(CodeStudioView);
		if (!view) {
			if (this.getExtensions().length === 0) {
				new Notice(t("Code Studio has no registered extensions.", "Code Studio 没有注册任何扩展名。"));
			}
			return false;
		}
		action(view);
		return true;
	}
}