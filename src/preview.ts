import { t } from "./i18n";
import { extractSymbols } from "./outline";

export type PreviewKind = "html" | "svg" | "json" | "csv" | "outline";

const HTML_EXTENSIONS = new Set(["html", "htm", "xhtml"]);
const CSV_EXTENSIONS = new Set(["csv", "tsv"]);

export function previewKindFor(extension: string): PreviewKind {
	const ext = extension.toLowerCase();
	if (HTML_EXTENSIONS.has(ext)) return "html";
	if (ext === "svg") return "svg";
	if (ext === "json" || ext === "jsonc" || ext === "webmanifest") return "json";
	if (CSV_EXTENSIONS.has(ext)) return "csv";
	return "outline";
}

export function previewLabel(kind: PreviewKind): string {
	switch (kind) {
		case "html":
			return t("Live HTML", "HTML 预览");
		case "svg":
			return t("SVG preview", "SVG 预览");
		case "json":
			return t("JSON tree", "JSON 结构");
		case "csv":
			return t("Table", "表格");
		default:
			return t("Outline", "大纲");
	}
}

export interface PreviewOptions {
	container: HTMLElement;
	kind: PreviewKind;
	extension: string;
	content: string;
	onJump: (line: number) => void;
}

export function renderPreview(options: PreviewOptions): void {
	const { container, kind, extension, content, onJump } = options;
	container.empty();

	switch (kind) {
		case "html":
			renderFrame(container, content);
			return;
		case "svg":
			renderFrame(
				container,
				`<!doctype html><html><head><meta charset="utf-8"><style>
					html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;
					background:transparent;color-scheme:light dark}
					svg{max-width:100%;max-height:100%}
				</style></head><body>${content}</body></html>`,
			);
			return;
		case "json":
			renderJson(container, content);
			return;
		case "csv":
			renderCsv(container, content, extension.toLowerCase() === "tsv");
			return;
		default:
			renderOutline(container, extension, content, onJump);
	}
}

function renderFrame(container: HTMLElement, doc: string): void {
	const frame = container.createEl("iframe", { cls: "cs-preview-frame" });
	frame.setAttribute(
		"sandbox",
		"allow-scripts allow-forms allow-modals allow-popups allow-presentation",
	);
	frame.setAttribute("srcdoc", doc);
}

function renderJson(container: HTMLElement, content: string): void {
	let parsed: unknown;
	try {
		parsed = JSON.parse(content);
	} catch (error) {
		container.createEl("div", {
			cls: "cs-preview-empty",
			text: t("Invalid JSON: ", "JSON 解析失败：") + (error instanceof Error ? error.message : String(error)),
		});
		return;
	}
	const root = container.createEl("div", { cls: "cs-json" });
	buildJsonNode(root, parsed, null, 0);
}

function buildJsonNode(parent: HTMLElement, value: unknown, key: string | null, depth: number): void {
	if (value !== null && typeof value === "object") {
		const isArray = Array.isArray(value);
		const entries = isArray ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value);
		const details = parent.createEl("details", { cls: "cs-json-node" });
		if (depth < 3) details.setAttribute("open", "");
		const summary = details.createEl("summary", { cls: "cs-json-summary" });
		if (key !== null) summary.createEl("span", { cls: "cs-json-key", text: key });
		summary.createEl("span", {
			cls: "cs-json-count",
			text: isArray ? `[${entries.length}]` : `{${entries.length}}`,
		});
		const children = details.createEl("div", { cls: "cs-json-children" });
		if (entries.length === 0) {
			children.createEl("span", { cls: "cs-json-count", text: isArray ? "[]" : "{}" });
		}
		for (const [childKey, childValue] of entries) {
			buildJsonNode(children, childValue, childKey, depth + 1);
		}
		return;
	}

	const row = parent.createEl("div", { cls: "cs-json-row" });
	if (key !== null) row.createEl("span", { cls: "cs-json-key", text: key });
	const kind =
		value === null ? "null" : typeof value === "string" ? "string" : typeof value === "number" ? "number" : "boolean";
	const text = typeof value === "string" ? `"${value}"` : String(value);
	row.createEl("span", { cls: `cs-json-value is-${kind}`, text });
}

function parseDelimited(content: string, delimiter: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let inQuotes = false;

	for (let i = 0; i < content.length; i++) {
		const char = content[i];
		if (inQuotes) {
			if (char === '"') {
				if (content[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				field += char;
			}
			continue;
		}
		if (char === '"') {
			inQuotes = true;
		} else if (char === delimiter) {
			row.push(field);
			field = "";
		} else if (char === "\n") {
			row.push(field);
			rows.push(row);
			row = [];
			field = "";
		} else if (char !== "\r") {
			field += char;
		}
	}
	if (field.length > 0 || row.length > 0) {
		row.push(field);
		rows.push(row);
	}
	return rows;
}

function renderCsv(container: HTMLElement, content: string, tsv: boolean): void {
	const rows = parseDelimited(content, tsv ? "\t" : ",").filter((r) => r.some((cell) => cell.trim() !== ""));
	if (rows.length === 0) {
		container.createEl("div", { cls: "cs-preview-empty", text: t("Nothing to show.", "没有可显示的内容。") });
		return;
	}

	const maxRows = 500;
	const maxCols = 24;
	const visible = rows.slice(0, maxRows);
	const table = container.createEl("table", { cls: "cs-table" });
	const head = table.createEl("thead").createEl("tr");
	const columnCount = Math.min(Math.max(...visible.map((r) => r.length)), maxCols);
	for (let c = 0; c < columnCount; c++) head.createEl("th", { text: visible[0][c] ?? "" });
	const body = table.createEl("tbody");
	for (let r = 1; r < visible.length; r++) {
		const tr = body.createEl("tr");
		for (let c = 0; c < columnCount; c++) tr.createEl("td", { text: visible[r][c] ?? "" });
	}
	if (rows.length > maxRows) {
		container.createEl("div", {
			cls: "cs-preview-note",
			text: t(`Showing the first ${maxRows} of ${rows.length} rows.`, `仅显示前 ${maxRows} 行，共 ${rows.length} 行。`),
		});
	}
}

function renderOutline(container: HTMLElement, extension: string, content: string, onJump: (line: number) => void): void {
	const symbols = extractSymbols(extension, content);
	const lines = content.length === 0 ? 0 : content.split("\n").length;
	container.createEl("div", {
		cls: "cs-preview-note",
		text: t(
			`${lines} lines · ${content.length.toLocaleString()} characters · ${symbols.length} symbols`,
			`${lines} 行 · ${content.length.toLocaleString()} 字符 · ${symbols.length} 个符号`,
		),
	});

	if (symbols.length === 0) {
		container.createEl("div", {
			cls: "cs-preview-empty",
			text: t(
				"No class or function declarations found. This file has no rendered preview.",
				"未识别到类或函数声明；该类型文件没有可渲染的预览。",
			),
		});
		return;
	}

	const list = container.createEl("div", { cls: "cs-outline" });
	for (const symbol of symbols) {
		const item = list.createEl("button", { cls: "cs-outline-item" });
		item.createEl("span", { cls: "cs-outline-kind", text: symbol.kind });
		item.createEl("span", { cls: "cs-outline-name", text: symbol.name });
		item.createEl("span", { cls: "cs-outline-line", text: String(symbol.line) });
		item.addEventListener("click", () => onJump(symbol.line));
	}
}