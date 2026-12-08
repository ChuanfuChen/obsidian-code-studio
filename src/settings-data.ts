import { Platform } from "obsidian";

export interface CodeStudioSettings {
	/** Comma/space separated list of extensions the plugin takes over. */
	extensions: string;
	/** Save shortly after typing, the way Markdown notes behave. */
	autosave: boolean;
	fontSize: number;
	tabSize: number;
	lineWrap: boolean;
	lineNumbers: boolean;
	activeLine: boolean;
	/** Open the preview pane when a file is opened. */
	previewOnOpen: boolean;
	/** Show the output panel. */
	runEnabled: boolean;
	/** Ask for confirmation before executing a script. */
	runConfirm: boolean;
	/** Kill the process after this many seconds. */
	runTimeout: number;
	/** JSON object: extension -> command template, `{file}` and `{dir}` supported. */
	interpreters: string;
	/** Render `![[page.webarchive]]` as the archived page inside a note. */
	embedArchives: boolean;
	/** Also render saved pages inside notes while embeds-plus is enabled. */
	embedWithEmbedsPlus: boolean;
	/** Render the same embed inside the editor while in live preview. */
	embedLivePreview: boolean;
	/** Height in pixels of an embedded saved page. */
	embedHeight: number;
	/** Render `![[script.py]]` as a highlighted, read-only code block. */
	embedCode: boolean;
	/** Height in pixels of an embedded code file before it scrolls. */
	codeEmbedHeight: number;
	/** Never paint more than this many lines of an embedded file. */
	codeEmbedMaxLines: number;
}

export const DEFAULT_EXTENSIONS = [
	"py",
	"pyw",
	"js",
	"mjs",
	"ts",
	"tsx",
	"json",
	"html",
	"css",
	"sh",
	"c",
	"cpp",
	"h",
	"java",
	"go",
	"rs",
	"rb",
	"php",
	"lua",
	"sql",
	"yaml",
	"toml",
	"xml",
];

export const DEFAULT_SETTINGS: CodeStudioSettings = {
	extensions: DEFAULT_EXTENSIONS.join(" "),
	autosave: true,
	fontSize: 14,
	tabSize: 4,
	lineWrap: false,
	lineNumbers: true,
	activeLine: true,
	previewOnOpen: false,
	runEnabled: true,
	runConfirm: true,
	runTimeout: 30,
	interpreters: "",
	embedArchives: true,
	embedLivePreview: true,
	embedWithEmbedsPlus: false,
	embedHeight: 600,
	embedCode: true,
	codeEmbedHeight: 420,
	codeEmbedMaxLines: 400,
};

/** Interpreter templates used when the user has not overridden them. */
export function defaultInterpreters(): Record<string, string> {
	const python = Platform.isWin ? "python {file}" : "python3 {file}";
	return {
		py: python,
		pyw: python,
		js: "node {file}",
		mjs: "node {file}",
		cjs: "node {file}",
		ts: "node --experimental-strip-types {file}",
		sh: "bash {file}",
		bash: "bash {file}",
		zsh: "bash {file}",
		rb: "ruby {file}",
		php: "php {file}",
		lua: "lua {file}",
		pl: "perl {file}",
		r: "Rscript {file}",
		jl: "julia {file}",
		go: "go run {file}",
		java: "java {file}",
		kt: "kotlin {file}",
		swift: "swift {file}",
		ps1: Platform.isWin ? "powershell -File {file}" : "pwsh -File {file}",
	};
}

export function parseExtensionList(raw: string): string[] {
	return Array.from(
		new Set(
			raw
				.split(/[\s,;]+/)
				.map((s) => s.trim().replace(/^\./, "").toLowerCase())
				.filter((s) => s.length > 0 && /^[a-z0-9_+-]+$/.test(s)),
		),
	);
}

export function mergeInterpreters(settings: CodeStudioSettings): Record<string, string> {
	const merged = defaultInterpreters();
	const raw = settings.interpreters.trim();
	if (!raw) return merged;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
				if (typeof value === "string" && value.trim()) {
					merged[key.replace(/^\./, "").toLowerCase()] = value.trim();
				}
			}
		}
	} catch {
		/* invalid JSON is reported in the settings tab */
	}
	return merged;
}