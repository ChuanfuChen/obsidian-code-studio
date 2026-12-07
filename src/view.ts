import {
	FileSystemAdapter,
	Modal,
	Notice,
	setIcon,
	TextFileView,
	TFile,
	WorkspaceLeaf,
} from "obsidian";
import { Compartment, EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import {
	EditorView,
	crosshairCursor,
	drawSelection,
	dropCursor,
	highlightActiveLine,
	highlightActiveLineGutter,
	highlightSpecialChars,
	keymap,
	lineNumbers,
	rectangularSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
	bracketMatching,
	foldGutter,
	foldKeymap,
	indentOnInput,
	syntaxHighlighting,
} from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
} from "@codemirror/autocomplete";

import { t } from "./i18n";
import { languageFor } from "./languages";
import { extractSymbols } from "./outline";
import { previewKindFor, previewLabel, renderPreview } from "./preview";
import type { PreviewKind } from "./preview";
import { canExecute, runScript } from "./runner";
import type { RunHandle } from "./runner";
import { mergeInterpreters } from "./settings-data";
import { codeHighlightStyle } from "./theme";
import { VIEW_TYPE_CODE } from "./constants";
import type CodeStudioPlugin from "./main";

class ConfirmRunModal extends Modal {
	private resolved = false;

	constructor(
		plugin: CodeStudioPlugin,
		private fileName: string,
		private command: string,
		private onAnswer: (ok: boolean) => void,
	) {
		super(plugin.app);
	}

	onOpen(): void {
		this.titleEl.setText(t("Run this script?", "运行这个脚本？"));
		this.contentEl.createEl("p", {
			text: t(
				`${this.fileName} is saved, then executed on this computer with your user account. Output appears in the panel at the bottom of the view.`,
				`${this.fileName} 会先保存，然后用当前用户账户在本机执行，输出显示在视图底部的面板中。`,
			),
		});
		this.contentEl.createEl("code", { cls: "cs-command", text: this.command });
		const row = this.contentEl.createDiv({ cls: "modal-button-container" });
		const run = row.createEl("button", { cls: "mod-cta", text: t("Run", "运行") });
		run.addEventListener("click", () => this.answer(true));
		const cancel = row.createEl("button", { text: t("Cancel", "取消") });
		cancel.addEventListener("click", () => this.answer(false));
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) this.onAnswer(false);
	}

	private answer(ok: boolean): void {
		this.resolved = true;
		this.onAnswer(ok);
		this.close();
	}
}

export class CodeStudioView extends TextFileView {
	private editor: EditorView | null = null;
	private rootEl!: HTMLElement;
	private editorHost!: HTMLElement;
	private previewHost!: HTMLElement;
	private previewWrap!: HTMLElement;
	private previewHead!: HTMLElement;
	private outputWrap!: HTMLElement;
	private outputLog!: HTMLElement;
	private outputStatus!: HTMLElement;
	private langBadge!: HTMLElement;
	private saveState!: HTMLElement;
	private cursorState!: HTMLElement;
	private runButton!: HTMLButtonElement;
	private stopButton!: HTMLButtonElement;
	private previewButton!: HTMLButtonElement;

	private langCompartment = new Compartment();
	private settingsCompartment = new Compartment();

	private dirty = false;
	private savedData = "";
	private applyingExternal = false;
	private previewVisible = false;
	private previewKind: PreviewKind = "outline";
	private previewTimer: number | null = null;
	private running: RunHandle | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: CodeStudioPlugin,
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_CODE;
	}

	getDisplayText(): string {
		return this.file?.basename ?? t("Code studio", "代码编辑器");
	}

	getIcon(): string {
		return "file-code";
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("cs-view");
		this.buildUi();
		this.createEditor("");
		this.applyChrome();
	}

	async onClose(): Promise<void> {
		this.running?.stop();
		this.running = null;
		if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
		this.editor?.destroy();
		this.editor = null;
		this.contentEl.empty();
	}

	// ---------------------------------------------------------------- data flow

	setViewData(data: string, clear: boolean): void {
		if (!this.editor || clear) {
			this.createEditor(data);
		} else {
			const current = this.editor.state.doc.toString();
			if (current !== data) {
				this.applyingExternal = true;
				this.editor.dispatch({ changes: { from: 0, to: current.length, insert: data } });
				this.applyingExternal = false;
			}
		}
		this.savedData = data;
		this.dirty = false;
		this.updateChrome();
		if (this.previewVisible) this.refreshPreview();
	}

	getViewData(): string {
		return this.editor?.state.doc.toString() ?? this.data;
	}

	clear(): void {
		if (!this.editor) return;
		const length = this.editor.state.doc.length;
		if (length === 0) return;
		this.applyingExternal = true;
		this.editor.dispatch({ changes: { from: 0, to: length, insert: "" } });
		this.applyingExternal = false;
	}

	async save(clear?: boolean): Promise<void> {
		if (!this.file) return;
		const data = this.getViewData();
		if (!this.dirty && data === this.savedData) return;
		await this.app.vault.modify(this.file, data);
		this.data = data;
		this.savedData = data;
		this.dirty = false;
		this.updateChrome();
		if (clear) this.clear();
	}

	async onLoadFile(file: TFile): Promise<void> {
		await super.onLoadFile(file);
		this.savedData = this.getViewData();
		this.dirty = false;
		this.applyLanguage();
		this.applyChrome();
		if (this.plugin.settings.previewOnOpen && !this.previewVisible) {
			this.togglePreview(true);
		} else if (this.previewVisible) {
			this.refreshPreview();
		}
	}

	// ------------------------------------------------------------------ the UI

	private buildUi(): void {
		const root = this.contentEl.createDiv({ cls: "cs-root" });
		this.rootEl = root;

		const toolbar = root.createDiv({ cls: "cs-toolbar" });
		const left = toolbar.createDiv({ cls: "cs-toolbar-left" });
		this.langBadge = left.createEl("span", { cls: "cs-badge", text: "Plain text" });
		this.saveState = left.createEl("span", { cls: "cs-save-state", text: "" });

		const actions = toolbar.createDiv({ cls: "cs-toolbar-actions" });
		this.cursorState = actions.createEl("span", { cls: "cs-cursor", text: "" });

		this.runButton = this.iconButton(actions, "play", t("Run (Ctrl/Cmd+Enter)", "运行（Ctrl/Cmd+Enter）"), () => {
			void this.run();
		});
		this.runButton.addClass("cs-btn-run");
		this.stopButton = this.iconButton(actions, "square", t("Stop", "停止"), () => this.stopRun());
		this.stopButton.addClass("cs-btn-stop");
		this.stopButton.hide();
		this.previewButton = this.iconButton(actions, "panel-right", t("Toggle preview", "切换预览"), () => {
			this.togglePreview();
		});
		this.iconButton(actions, "terminal", t("Toggle output panel", "切换输出面板"), () => {
			this.toggleOutput();
		});

		const body = root.createDiv({ cls: "cs-body" });
		this.editorHost = body.createDiv({ cls: "cs-editor" });

		this.previewWrap = body.createDiv({ cls: "cs-preview-wrap" });
		this.previewHead = this.previewWrap.createDiv({ cls: "cs-pane-head" });
		this.previewHost = this.previewWrap.createDiv({ cls: "cs-preview" });

		this.outputWrap = root.createDiv({ cls: "cs-output-wrap" });
		const outputHead = this.outputWrap.createDiv({ cls: "cs-pane-head" });
		outputHead.createEl("span", { cls: "cs-pane-title", text: t("Output", "输出") });
		this.outputStatus = outputHead.createEl("span", { cls: "cs-output-status", text: t("idle", "空闲") });
		const outputActions = outputHead.createDiv({ cls: "cs-pane-actions" });
		this.iconButton(outputActions, "eraser", t("Clear output", "清空输出"), () => this.clearOutput());
		this.iconButton(outputActions, "x", t("Close output", "关闭输出"), () => this.toggleOutput(false));
		this.outputLog = this.outputWrap.createEl("pre", { cls: "cs-output" });
	}

	private iconButton(
		parent: HTMLElement,
		icon: string,
		label: string,
		onClick: () => void,
	): HTMLButtonElement {
		const button = parent.createEl("button", {
			cls: "cs-btn",
			attr: { "aria-label": label, title: label, type: "button" },
		});
		setIcon(button, icon);
		button.addEventListener("click", onClick);
		return button;
	}

	private createEditor(doc: string): void {
		this.editor?.destroy();
		this.editorHost.empty();
		const state = EditorState.create({ doc, extensions: this.buildExtensions() });
		this.editor = new EditorView({ state, parent: this.editorHost });
		this.applyLanguage();
		this.updateChrome();
		window.setTimeout(() => this.editor?.focus(), 0);
	}

	private buildExtensions(): Extension[] {
		const settings = this.plugin.settings;
		return [
			this.settingsCompartment.of([
				settings.lineNumbers ? lineNumbers() : [],
				settings.activeLine ? highlightActiveLine() : [],
				settings.lineWrap ? EditorView.lineWrapping : [],
				EditorState.tabSize.of(settings.tabSize),
			]),
			highlightActiveLineGutter(),
			highlightSpecialChars(),
			history(),
			drawSelection(),
			dropCursor(),
			EditorState.allowMultipleSelections.of(true),
			indentOnInput(),
			bracketMatching(),
			closeBrackets(),
			autocompletion(),
			rectangularSelection(),
			crosshairCursor(),
			highlightSelectionMatches(),
			foldGutter(),
			syntaxHighlighting(codeHighlightStyle),
			this.langCompartment.of([]),
			keymap.of([
				{
					key: "Mod-s",
					preventDefault: true,
					run: () => {
						void this.save();
						return true;
					},
				},
				{
					key: "Mod-Enter",
					preventDefault: true,
					run: () => {
						void this.run();
						return true;
					},
				},
				...closeBracketsKeymap,
				...defaultKeymap,
				...searchKeymap,
				...historyKeymap,
				...foldKeymap,
				...completionKeymap,
				indentWithTab,
			]),
			EditorView.updateListener.of((update) => {
				if (update.docChanged) {
					if (!this.applyingExternal) {
						this.dirty = true;
						if (this.plugin.settings.autosave) this.requestSave();
						this.schedulePreview();
					}
					this.updateChrome();
				}
				if (update.docChanged || update.selectionSet) this.updateCursor();
			}),
		];
	}

	private applyLanguage(): void {
		const extension = this.file?.extension ?? "";
		const resolved = languageFor(extension, this.file?.name);
		this.langBadge.setText(resolved.label);
		this.editor?.dispatch({ effects: this.langCompartment.reconfigure(resolved.extension ?? []) });
	}

	/** Re-apply every user-facing option; called from the settings tab. */
	applySettings(): void {
		if (!this.editor) return;
		const doc = this.editor.state.doc.toString();
		const head = Math.min(this.editor.state.selection.main.head, doc.length);
		this.createEditor(doc);
		this.editor?.dispatch({ selection: { anchor: head } });
	}

	private applyChrome(): void {
		const settings = this.plugin.settings;
		this.rootEl.style.setProperty("--cs-font-size", `${settings.fontSize}px`);
		this.runButton.toggle(settings.runEnabled && canExecute());
		this.updateChrome();
	}

	private updateChrome(): void {
		if (!this.saveState) return;
		const saved = !this.dirty;
		this.saveState.setText(
			saved ? t("Saved", "已保存") : this.plugin.settings.autosave ? t("Saving…", "保存中…") : t("Unsaved", "未保存"),
		);
		this.saveState.toggleClass("is-dirty", !saved);
	}

	private updateCursor(): void {
		if (!this.editor) return;
		const head = this.editor.state.selection.main.head;
		const line = this.editor.state.doc.lineAt(head);
		const column = head - line.from + 1;
		this.cursorState.setText(
			t(
				`Ln ${line.number}, Col ${column} · ${this.editor.state.doc.length.toLocaleString()} chars`,
				`第 ${line.number} 行，第 ${column} 列 · ${this.editor.state.doc.length.toLocaleString()} 字符`,
			),
		);
	}

	// ----------------------------------------------------------- preview panel

	togglePreview(force?: boolean): void {
		const next = force ?? !this.previewVisible;
		this.previewVisible = next;
		this.previewWrap.toggleClass("is-visible", next);
		this.previewButton.toggleClass("is-active", next);
		if (next) this.refreshPreview();
	}

	private schedulePreview(): void {
		if (!this.previewVisible) return;
		if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
		this.previewTimer = window.setTimeout(() => {
			this.previewTimer = null;
			this.refreshPreview();
		}, 400);
	}

	refreshPreview(): void {
		if (!this.editor) return;
		const extension = this.file?.extension ?? "";
		const kind = previewKindFor(extension);
		this.previewKind = kind;
		this.previewHead.empty();
		this.previewHead.createEl("span", { cls: "cs-pane-title", text: previewLabel(kind) });
		const actions = this.previewHead.createDiv({ cls: "cs-pane-actions" });
		this.iconButton(actions, "refresh-cw", t("Refresh preview", "刷新预览"), () => this.refreshPreview());
		renderPreview({
			container: this.previewHost,
			kind,
			extension,
			content: this.getViewData(),
			onJump: (line) => this.jumpToLine(line),
		});
	}

	private jumpToLine(line: number): void {
		if (!this.editor) return;
		const doc = this.editor.state.doc;
		const target = doc.line(Math.max(1, Math.min(line, doc.lines)));
		this.editor.dispatch({
			selection: { anchor: target.from },
			effects: EditorView.scrollIntoView(target.from, { y: "center" }),
		});
		this.editor.focus();
	}

	// ------------------------------------------------------------ run & output

	toggleOutput(force?: boolean): void {
		const next = force ?? !this.outputWrap.hasClass("is-visible");
		this.outputWrap.toggleClass("is-visible", next);
	}

	clearOutput(): void {
		this.outputLog.empty();
		this.outputStatus.setText(t("idle", "空闲"));
	}

	private appendOutput(stream: "out" | "err" | "meta", text: string): void {
		if (this.outputLog.textContent && this.outputLog.textContent.length > 400_000) {
			this.outputLog.setText(this.outputLog.textContent.slice(-200_000));
		}
		const span = this.outputLog.createEl("span", { cls: `cs-out-${stream}`, text });
		this.outputLog.appendChild(document.createTextNode(""));
		span.scrollIntoView({ block: "end" });
		this.outputLog.scrollTop = this.outputLog.scrollHeight;
	}

	async run(): Promise<void> {
		if (this.running) {
			new Notice(t("A script is already running.", "已有脚本在运行。"));
			return;
		}
		if (!this.plugin.settings.runEnabled) {
			new Notice(t("Running is disabled in Code Studio settings.", "已在 Code Studio 设置中关闭运行功能。"));
			return;
		}
		if (!canExecute()) {
			new Notice(t("Running scripts needs the desktop app.", "运行脚本需要桌面版 Obsidian。"));
			return;
		}
		const file = this.file;
		if (!file) return;

		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) {
			new Notice(t("This vault is not on a local filesystem.", "当前仓库不在本地文件系统上。"));
			return;
		}

		const extension = file.extension.toLowerCase();
		const interpreters = mergeInterpreters(this.plugin.settings);
		const template = interpreters[extension];
		if (!template) {
			new Notice(
				t(
					`No interpreter is configured for .${extension}. Add one under Settings → Code Studio.`,
					`未为 .${extension} 配置解释器，请在 设置 → Code Studio 中添加。`,
				),
			);
			return;
		}

		const absolutePath = adapter.getFullPath(file.path);
		const parentPath = file.parent?.path ?? "";
		const cwd = parentPath ? adapter.getFullPath(parentPath) : adapter.getBasePath();

		await this.save();

		if (this.plugin.settings.runConfirm) {
			const templateForDisplay = template.split("{file}").join(file.name);
			const confirmed = await new Promise<boolean>((resolve) => {
				new ConfirmRunModal(this.plugin, file.name, templateForDisplay, resolve).open();
			});
			if (!confirmed) return;
		}

		this.toggleOutput(true);
		this.clearOutput();
		this.appendOutput("meta", `$ ${template.split("{file}").join(file.name)}\n`);
		this.setRunning(true);

		const handle = runScript({
			template,
			filePath: absolutePath,
			fileName: file.name,
			cwd,
			timeoutSeconds: this.plugin.settings.runTimeout,
			onChunk: (stream, text) => this.appendOutput(stream, text),
		});
		this.running = handle;
		const outcome = await handle.done;
		this.running = null;
		this.setRunning(false);

		if (outcome.started) {
			const seconds = (outcome.durationMs / 1000).toFixed(2);
			const status = outcome.timedOut
				? t(`timed out after ${seconds}s`, `超时（${seconds}s）`)
				: outcome.code === 0
					? t(`exited 0 in ${seconds}s`, `正常结束，用时 ${seconds}s`)
					: t(`exit ${outcome.code ?? outcome.signal} in ${seconds}s`, `退出码 ${outcome.code ?? outcome.signal}，用时 ${seconds}s`);
			this.outputStatus.setText(status);
			this.appendOutput("meta", `\n[${status}]\n`);
			this.outputStatus.toggleClass("is-error", outcome.code !== 0 || outcome.timedOut);
		} else {
			this.outputStatus.setText(t("failed to start", "启动失败"));
			this.outputStatus.addClass("is-error");
		}
	}

	stopRun(): void {
		this.running?.stop();
	}

	private setRunning(running: boolean): void {
		this.runButton.toggle(!running);
		this.stopButton.toggle(running);
		if (running) this.outputStatus.setText(t("running…", "运行中…"));
	}

	get previewIsVisible(): boolean {
		return this.previewVisible;
	}

	get previewKindName(): PreviewKind {
		return this.previewKind;
	}

	symbolCount(): number {
		return extractSymbols(this.file?.extension ?? "", this.getViewData()).length;
	}

}