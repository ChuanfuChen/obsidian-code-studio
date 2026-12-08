import { App, Notice, PluginSettingTab, Setting, requireApiVersion } from "obsidian";
import { t } from "./i18n";
import { DEFAULT_SETTINGS } from "./settings-data";
import { supportedLanguageLabels } from "./languages";
import type CodeStudioPlugin from "./main";

function isJsonObject(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed) return true;
	try {
		const value: unknown = JSON.parse(trimmed);
		return !!value && typeof value === "object" && !Array.isArray(value);
	} catch {
		return false;
	}
}

export class CodeStudioSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: CodeStudioPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName(t("Code Studio", "Code Studio")).setHeading();
		new Setting(containerEl).setDesc(
			t(
				`Highlighting is available for ${supportedLanguageLabels().length} languages. Scripts run only in the desktop app.`,
				`共支持 ${supportedLanguageLabels().length} 种语言的语法高亮。脚本仅在桌面版中运行。`,
			),
		);

		new Setting(containerEl)
			.setName(t("File extensions", "文件扩展名"))
			.setDesc(
				t(
					"Space or comma separated. These extensions open in Code Studio instead of the default app. Changes apply immediately.",
					"用空格或逗号分隔。这些扩展名将由 Code Studio 打开而不是交给外部程序。修改后立即生效。",
				),
			)
			.addTextArea((area) => {
				area.setValue(this.plugin.settings.extensions)
					.setPlaceholder("py js ts go rs")
					.onChange(async (value) => {
						this.plugin.settings.extensions = value;
						await this.plugin.saveSettings();
						this.plugin.applyExtensions();
						this.plugin.applyCodeEmbedExtensions();
						this.plugin.refreshEmbeds();
						renderStatus();
					});
				area.inputEl.rows = 3;
				area.inputEl.addClass("cs-settings-area");
			});

		const statusEl = containerEl.createDiv({ cls: "cs-settings-status" });
		const renderStatus = (): void => {
			const registered = this.plugin.ownedExtensions;
			const conflicts = this.plugin.extensionConflicts;
			const archives = this.plugin.ownedArchiveExtensions;
			const archiveConflicts = this.plugin.archiveConflicts;
			statusEl.empty();
			statusEl.createDiv({
				text: t(
					`${registered.length} extension(s) opened by Code Studio; saved pages: ${archives.join(", ") || "none"}.`,
					`已由 Code Studio 接管 ${registered.length} 个扩展名；网页存档：${archives.join("、") || "无"}。`,
				),
			});
			if (conflicts.length > 0) {
				statusEl.createDiv({
					cls: "cs-settings-warning",
					text: t(
						`Already owned by another plugin, so skipped: ${conflicts.map((ext) => "." + ext).join(", ")}. Use “Open with Code Studio” for those files.`,
						`以下扩展名已被其他插件占用，已跳过：${conflicts.map((ext) => "." + ext).join(", ")}。这些文件可用“用 Code Studio 打开”。`,
					),
				});
			}
			if (this.plugin.deferToEmbedsPlus) {
				statusEl.createDiv({
					text: t(
						"Saved pages: handled by embeds-plus.",
						"网页存档：由 embeds-plus 负责。",
					),
				});
			}
			if (archiveConflicts.length > 0) {
				statusEl.createDiv({
					cls: "cs-settings-warning",
					text: t(
						`Saved-page formats taken by another plugin: ${archiveConflicts.map((ext) => "." + ext).join(", ")}. embeds-plus claims the same files, so only one of the two plugins can open them — disable embeds-plus to let Code Studio handle them.`,
						`存档格式被其他插件占用：${archiveConflicts.map((ext) => "." + ext).join("、")}。embeds-plus 接管了同样的文件，两个插件不能同时生效——停用 embeds-plus 后由 Code Studio 接管。`,
					),
				});
			}
		};
		renderStatus();

		new Setting(containerEl).setName(t("Code embeds", "代码内嵌")).setHeading();

		new Setting(containerEl)
			.setName(t("Embed code files in notes", "在笔记里内嵌代码文件"))
			.setDesc(
				t(
					"`![[script.py]]` shows the file as a highlighted, read-only block with line numbers, a copy button and a button to open it in the editor. Works for every suffix listed above, in reading view and live preview.",
					"`![[脚本.py]]` 会在笔记里显示成带行号的高亮只读代码块，附复制按钮和「用编辑器打开」按钮。上面列出的每个后缀都支持，阅读视图与实时预览均可。",
				),
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.embedCode).onChange(async (value) => {
					this.plugin.settings.embedCode = value;
					await this.plugin.saveSettings();
					this.plugin.applyCodeEmbedExtensions();
					this.plugin.refreshEmbeds();
				}),
			);

		new Setting(containerEl)
			.setName(t("Embed height (code)", "代码内嵌高度"))
			.setDesc(
				t(
					"Taller files scroll inside the embed instead of pushing the note apart.",
					"文件再长也在框内滚动，不会把整篇笔记撑开。",
				),
			)
			.addSlider((slider) =>
				slider
					.setLimits(160, 1200, 20)
					.setValue(this.plugin.settings.codeEmbedHeight)
					.onChange(async (value) => {
						this.plugin.settings.codeEmbedHeight = value;
						await this.plugin.saveSettings();
						this.plugin.refreshEmbeds();
					}),
			);

		new Setting(containerEl)
			.setName(t("Lines painted per embed", "每个内嵌渲染的行数"))
			.setDesc(
				t(
					"Long files are cut off after this many lines with a counter underneath; the whole file is still copied and still opens in the editor.",
					"过长的文件只渲染前这么多行，下方会显示计数；复制和「打开」仍然针对整个文件。",
				),
			)
			.addSlider((slider) =>
				slider
					.setLimits(50, 2000, 50)
					.setValue(this.plugin.settings.codeEmbedMaxLines)
					.onChange(async (value) => {
						this.plugin.settings.codeEmbedMaxLines = value;
						await this.plugin.saveSettings();
						this.plugin.refreshEmbeds();
					}),
			);

		new Setting(containerEl).setName(t("Saved pages", "网页存档")).setHeading();

		const archiveControls = (): void => {
			new Setting(containerEl)
				.setName(t("webarchive · mhtml · mht · enex", "webarchive · mhtml · mht · enex"))
				.setDesc(
					t(
						"These always open in the reader view, with every captured image and stylesheet inlined. embeds-plus registers the same formats, so the two plugins cannot both handle them: keep only one enabled.",
						"这些格式始终由阅读视图打开，存档里的图片和样式会被内联。embeds-plus 注册了相同的格式，两个插件无法同时接管：请只保留一个。",
					),
				);

			new Setting(containerEl)
				.setName(t("Embed saved pages in notes", "在笔记里内嵌网页存档"))
				.setDesc(
					t(
						"`![[page.webarchive]]` renders the page inside the note, the way `![[image.png]]` does. Works in reading view and live preview.",
						"`![[page.webarchive]]` 会在笔记里直接渲染成页面，和 `![[图片.png]]` 一样。阅读视图与实时预览都支持。",
					),
				)
				.addToggle((toggle) =>
					toggle.setValue(this.plugin.settings.embedArchives).onChange(async (value) => {
						this.plugin.settings.embedArchives = value;
						await this.plugin.saveSettings();
						this.plugin.refreshEmbeds();
					}),
				);

			new Setting(containerEl)
				.setName(t("Render in live preview", "实时预览里也渲染"))
				.setDesc(
					t(
						"Replace the embed with the page while editing, not only in reading view. Takes effect after reloading Obsidian. Turn it off if a note ever renders blank.",
						"编辑时也把内嵌替换成页面，而不只在阅读视图里。需要重载 Obsidian 才生效。若某篇笔记出现空白，把它关掉。",
					),
				)
				.addToggle((toggle) =>
					toggle.setValue(this.plugin.settings.embedLivePreview).onChange(async (value) => {
						this.plugin.settings.embedLivePreview = value;
						await this.plugin.saveSettings();
						new Notice(t("Reload Obsidian to apply.", "重载 Obsidian 后生效。"));
					}),
				);

			new Setting(containerEl)
				.setName(t("Embed height", "内嵌高度"))
				.setDesc(
					t(
						"Height of an embedded page in pixels. The page scrolls inside the frame; opened on its own tab it fills the window.",
						"内嵌页面的高度（像素）。页面在框内滚动；单独打开标签页时则铺满整个窗口。",
					),
				)
				.addSlider((slider) =>
					slider
						.setLimits(240, 1200, 20)
						.setValue(this.plugin.settings.embedHeight)
						.onChange(async (value) => {
							this.plugin.settings.embedHeight = value;
							await this.plugin.saveSettings();
							this.plugin.refreshEmbeds();
						}),
				);

		};

		if (this.plugin.deferToEmbedsPlus) {
			containerEl.createDiv({
				cls: "cs-settings-note",
				text: t(
					"embeds-plus is enabled, so it keeps saved pages: Code Studio registers none of these formats and adds no `![[page.webarchive]]` embed. Disable embeds-plus and reload to let Code Studio take over.",
					"embeds-plus 已启用，网页存档归它负责：Code Studio 不注册这些格式，也不添加 `![[xx.webarchive]]` 内嵌，两个插件不会互相干扰。停用 embeds-plus 并重载后，由 Code Studio 自动接管。",
				),
			});

			new Setting(containerEl)
				.setName(
					t(
						"Still embed saved pages inside notes",
						"仍然内嵌网页存档",
					),
				)
				.setDesc(
					t(
						"Code Studio fills in any `![[page.webarchive]]` that embeds-plus has not already rendered, and leaves the rest to it. Reload to apply.",
						"对 embeds-plus 还没有渲染的 `![[xx.webarchive]]`，由 Code Studio 补上；它已经渲染的则原样不动。重载后生效。",
					),
				)
				.addToggle((toggle) =>
					toggle.setValue(this.plugin.settings.embedWithEmbedsPlus).onChange(async (value) => {
						this.plugin.settings.embedWithEmbedsPlus = value;
						await this.plugin.saveSettings();
						new Notice(t("Reload Obsidian to apply.", "重载 Obsidian 后生效。"));
					}),
				);
		} else {
			archiveControls();
		}

		new Setting(containerEl).setName(t("Editor", "编辑器")).setHeading();

		new Setting(containerEl)
			.setName(t("Autosave", "自动保存"))
			.setDesc(t("Save about two seconds after you stop typing, like a Markdown note.", "停止输入约两秒后自动保存，与 Markdown 笔记一致。"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autosave).onChange(async (value) => {
					this.plugin.settings.autosave = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(t("Font size", "字号"))
			.setDesc(t("Editor font size in pixels.", "编辑器字号（像素）。"))
			.addSlider((slider) =>
				slider
					.setLimits(10, 28, 1)
					.setValue(this.plugin.settings.fontSize)
					.onChange(async (value) => {
						this.plugin.settings.fontSize = value;
						await this.plugin.saveSettings();
						this.plugin.refreshViews();
					}),
			);

		new Setting(containerEl)
			.setName(t("Tab size", "缩进宽度"))
			.setDesc(t("Number of spaces per indentation level.", "每级缩进的空格数。"))
			.addDropdown((dropdown) =>
				dropdown
					.addOption("2", "2")
					.addOption("4", "4")
					.addOption("8", "8")
					.setValue(String(this.plugin.settings.tabSize))
					.onChange(async (value) => {
						this.plugin.settings.tabSize = Number(value);
						await this.plugin.saveSettings();
						this.plugin.refreshViews();
					}),
			);

		new Setting(containerEl)
			.setName(t("Wrap long lines", "自动换行"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.lineWrap).onChange(async (value) => {
					this.plugin.settings.lineWrap = value;
					await this.plugin.saveSettings();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl)
			.setName(t("Line numbers", "行号"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.lineNumbers).onChange(async (value) => {
					this.plugin.settings.lineNumbers = value;
					await this.plugin.saveSettings();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl)
			.setName(t("Highlight the active line", "高亮当前行"))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.activeLine).onChange(async (value) => {
					this.plugin.settings.activeLine = value;
					await this.plugin.saveSettings();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl).setName(t("Preview and run", "预览与运行")).setHeading();

		new Setting(containerEl)
			.setName(t("Open the preview pane by default", "默认打开预览面板"))
			.setDesc(
				t(
					"HTML, SVG, JSON and CSV get a live preview; other files get a symbol outline.",
					"HTML、SVG、JSON、CSV 显示实时预览；其他文件显示符号大纲。",
				),
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.previewOnOpen).onChange(async (value) => {
					this.plugin.settings.previewOnOpen = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(t("Enable running scripts", "启用运行脚本"))
			.setDesc(
				t(
					"Adds a Run button and the output panel. Desktop only — nothing is ever sent over the network.",
					"显示运行按钮与输出面板。仅桌面版可用，不会发起任何网络请求。",
				),
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.runEnabled).onChange(async (value) => {
					this.plugin.settings.runEnabled = value;
					await this.plugin.saveSettings();
					this.plugin.refreshViews();
				}),
			);

		new Setting(containerEl)
			.setName(t("Ask before running", "运行前确认"))
			.setDesc(
				t(
					"Show the exact command in a dialog before it executes.",
					"执行前用对话框显示将要运行的确切命令。",
				),
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.runConfirm).onChange(async (value) => {
					this.plugin.settings.runConfirm = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName(t("Timeout", "超时时间"))
			.setDesc(t("Seconds before the process is killed. 0 disables the timeout.", "进程被终止前的秒数，0 表示不限制。"))
			.addText((text) =>
				text
					.setValue(String(this.plugin.settings.runTimeout))
					.setPlaceholder("30")
					.onChange(async (value) => {
						const parsed = Number(value);
						if (!Number.isFinite(parsed) || parsed < 0) return;
						this.plugin.settings.runTimeout = Math.floor(parsed);
						await this.plugin.saveSettings();
					}),
			);

		const interpreterSetting = new Setting(containerEl)
			.setName(t("Interpreter overrides", "解释器覆盖"))
			.setDesc(
				t(
					'JSON map from extension to command. Use {file} for the file path, {name} for the file name and {dir} for its folder, e.g. {"py": "python3 -u {file}"}. Leave empty to use the defaults.',
					'扩展名到命令的 JSON 映射。{file} 为文件路径，{name} 为文件名，{dir} 为所在目录，例如 {"py": "python3 -u {file}"}。留空使用默认值。',
				),
			)
			.addTextArea((area) => {
				area.setValue(this.plugin.settings.interpreters)
					.setPlaceholder('{\n  "py": "python3 -u {file}"\n}')
					.onChange(async (value) => {
						const valid = isJsonObject(value);
						area.inputEl.toggleClass("cs-invalid", !valid);
						if (!valid) return;
						this.plugin.settings.interpreters = value;
						await this.plugin.saveSettings();
					});
				area.inputEl.rows = 4;
				area.inputEl.addClass("cs-settings-area");
			});

		const defaults = interpreterSetting.descEl.createDiv({ cls: "cs-defaults" });
		defaults.createSpan({
			text: t("Defaults: ", "默认值："),
		});
		defaults.createEl("code", {
			text: "py → python3, js → node, ts → node --experimental-strip-types, sh → bash, go → go run, java → java",
		});

		new Setting(containerEl).setName(t("About", "关于")).setHeading();
		new Setting(containerEl)
			.setName(t("Reset settings", "恢复默认设置"))
			.setDesc(
				t(
					"Restore every option on this page to its default value.",
					"把本页所有选项恢复为默认值。",
				),
			)
			.addButton((button) => {
				button.setButtonText(t("Reset", "恢复默认")).onClick(async () => {
					this.plugin.settings = { ...DEFAULT_SETTINGS };
					await this.plugin.saveSettings();
					this.plugin.applyExtensions();
					this.plugin.applyCodeEmbedExtensions();
					this.plugin.refreshViews();
					this.plugin.refreshEmbeds();
					new Notice(t("Code Studio settings restored.", "Code Studio 设置已恢复默认。"));
					this.display();
				});
				// `setDestructive` arrived in 1.13; older builds get the same red from
				// the class, so the declared minAppVersion stays honest.
				if (requireApiVersion("1.13.0")) button.setDestructive();
				else button.buttonEl.addClass("mod-warning");
			});
	}
}