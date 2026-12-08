/**
 * Minimal Obsidian API shim used by the smoke test. It only implements what the
 * plugin touches during `onload`, which is enough to prove the bundle is
 * loadable and that views, extensions and commands get registered.
 */

export class TFile {
	constructor(path) {
		this.path = path;
		this.name = path.split("/").pop() ?? path;
		this.basename = this.name.replace(/\.[^.]+$/, "");
		this.extension = (this.name.split(".").pop() ?? "").toLowerCase();
		this.parent = { path: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" };
		this.stat = { mtime: 0, ctime: 0, size: 0 };
	}
}

export class TAbstractFile {}

export class Platform {
	static isDesktopApp = true;
	static isMobile = false;
	static isMacOS = true;
	static isWin = false;
	static isLinux = false;
}

export class FileSystemAdapter {
	getBasePath() {
		return "/tmp/vault";
	}
	getFullPath(path) {
		return `/tmp/vault/${path}`;
	}
}

export class Events {
	on() {
		return {};
	}
}

export class Component {}

export class MarkdownRenderChild {
	constructor(containerEl) {
		this.containerEl = containerEl;
	}
	load() {}
	unload() {}
	onload() {}
	onunload() {}
}

export class Notice {
	constructor(message) {
		this.message = message;
	}
}

export class Modal {
	constructor(app) {
		this.app = app;
		this.contentEl = { empty() {}, createEl() { return {}; }, createDiv() { return { createEl() { return {}; } }; } };
		this.titleEl = { setText() {} };
	}
	open() {}
	close() {}
}

export class FuzzySuggestModal {
	constructor(app) {
		this.app = app;
	}
	setPlaceholder() {}
	open() {}
}

export class PluginSettingTab {
	constructor(app, plugin) {
		this.app = app;
		this.plugin = plugin;
		this.containerEl = { empty() {}, createEl() { return {}; } };
	}
}

export class ItemView {
	constructor(leaf) {
		this.leaf = leaf;
		this.containerEl = document.createElement("div");
		this.contentEl = document.createElement("div");
		this.containerEl.appendChild(this.contentEl);
	}
}

export class FileView extends ItemView {}

export class TextFileView extends FileView {
	constructor(leaf) {
		super(leaf);
		this.data = "";
		this.requestSave = () => {};
	}
	getViewData() {
		return this.data;
	}
	setViewData(data) {
		this.data = data;
	}
	clear() {}
	async save() {}
}

export class ViewRegistry {
	constructor() {
		this.typeByExtension = {};
	}
	registerExtensions(extensions, viewType) {
		// Mirrors Obsidian: validate everything first, then assign. A single duplicate
		// aborts the whole call before anything is registered.
		for (const ext of extensions) {
			if (Object.hasOwn(this.typeByExtension, ext)) {
				throw new Error(`Attempting to register an existing file extension "${ext}"`);
			}
		}
		for (const ext of extensions) this.typeByExtension[ext] = viewType;
	}
	unregisterExtensions(extensions) {
		for (const ext of extensions) delete this.typeByExtension[ext];
	}
	isExtensionRegistered(ext) {
		return Object.hasOwn(this.typeByExtension, ext);
	}
	getTypeByExtension(ext) {
		return this.typeByExtension[ext];
	}
}

export class Plugin {
	constructor(app, manifest) {
		this.app = app ?? { workspace: { on: () => ({}), getLeavesOfType: () => [], getActiveFile: () => null }, vault: { on: () => ({}) } };
		if (!this.app.viewRegistry) this.app.viewRegistry = new ViewRegistry();
		this.manifest = manifest ?? { id: "code-studio", version: "1.0.0" };
		this.registeredViews = {};
		this.registeredExtensions = {};
		this.commands = [];
		this.ribbonIcons = [];
	}
	registerView(type, factory) {
		this.registeredViews[type] = factory;
	}
	registerExtensions(extensions, viewType) {
		this.app.viewRegistry.registerExtensions(extensions, viewType);
		for (const ext of extensions) this.registeredExtensions[ext] = viewType;
	}
	addCommand(command) {
		this.commands.push(command);
		return command;
	}
	addRibbonIcon(icon, title, callback) {
		this.ribbonIcons.push({ icon, title, callback });
		return {};
	}
	addSettingTab() {}
	registerEvent() {}
	registerMarkdownPostProcessor(processor) {
		(this.markdownPostProcessors ??= []).push(processor);
		return processor;
	}
	registerEditorExtension(extension) {
		(this.editorExtensions ??= []).push(extension);
		return extension;
	}
	/** Lifecycle cleanup, run by Obsidian on unload. */
	register(fn) {
		(this.cleanups ??= []).push(fn);
	}
	registerDomEvent() {}
	registerInterval() {}
	async loadData() {
		return null;
	}
	async saveData() {}
}

export class Setting {
	constructor(containerEl) {
		this.containerEl = containerEl;
	}
	setName() {
		return this;
	}
	setDesc() {
		return this;
	}
	setHeading() {
		return this;
	}
	addText() {
		return this;
	}
	addTextArea() {
		return this;
	}
	addToggle() {
		return this;
	}
	addSlider() {
		return this;
	}
	addDropdown() {
		return this;
	}
	addButton() {
		return this;
	}
}

export const MarkdownRenderer = { render: async () => undefined };

export function setIcon() {}
/** Every guarded API counts as available here; the guard itself is what we assert. */
export function requireApiVersion() {
	return true;
}
export function normalizePath(path) {
	return path;
}
/** Stands in for the real StateField; nothing constructs an editor in these tests. */
export const editorLivePreviewField = { isStateField: true, field: () => false };
