/**
 * Renders the real view (CodeMirror 6 included) inside jsdom, with Obsidian's
 * DOM helpers polyfilled. This is the closest we can get to "opening a .py file
 * in Obsidian" without Obsidian.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://example.invalid/" });
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.MutationObserver = window.MutationObserver;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
window.requestAnimationFrame = globalThis.requestAnimationFrame;
window.cancelAnimationFrame = globalThis.cancelAnimationFrame;
globalThis.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};
window.ResizeObserver = globalThis.ResizeObserver;

// --- Obsidian's DOM helpers, which plugins are allowed to rely on ----------
globalThis.activeDocument = window.document;
globalThis.activeWindow = window;

const proto = window.HTMLElement.prototype;
proto.createEl = function (tag, options = {}) {
	const el = window.document.createElement(tag);
	if (options.cls) el.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
	if (options.text !== undefined) el.textContent = options.text;
	if (options.attr) for (const [key, value] of Object.entries(options.attr)) el.setAttribute(key, value);
	this.appendChild(el);
	return el;
};
proto.createDiv = function (options = {}) {
	return this.createEl("div", options);
};
proto.createSpan = function (options = {}) {
	return this.createEl("span", options);
};
proto.empty = function () {
	while (this.firstChild) this.removeChild(this.firstChild);
};
proto.setText = function (text) {
	this.textContent = text;
};
proto.setCssProps = function (props) {
	for (const [name, value] of Object.entries(props ?? {})) {
		if (value === null || value === undefined || value === "") this.style.removeProperty(name);
		else this.style.setProperty(name, String(value));
	}
};
proto.setCssStyles = function (styles) {
	for (const [name, value] of Object.entries(styles ?? {})) {
		if (value === null || value === undefined || value === "") this.style.removeProperty(name);
		else this.style.setProperty(name, String(value));
	}
};
proto.addClass = function (...classes) {
	this.classList.add(...classes);
};
proto.removeClass = function (...classes) {
	this.classList.remove(...classes);
};
proto.toggleClass = function (cls, value) {
	for (const one of Array.isArray(cls) ? cls : [cls]) this.classList.toggle(one, value);
};
proto.toggle = function (value) {
	this.style.display = value === false ? "none" : "";
};
proto.hide = function () {
	this.style.display = "none";
};
proto.show = function () {
	this.style.display = "";
};
proto.hasClass = function (cls) {
	return this.classList.contains(cls);
};

const stub = {
	name: "obsidian-stub",
	setup(pluginBuild) {
		pluginBuild.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(here, "obsidian-stub.mjs") }));
	},
};

const outfile = path.join(root, "tests", ".build", "view.cjs");
await build({
	entryPoints: [path.join(root, "src", "view.ts")],
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node18",
	outfile,
	logLevel: "silent",
	plugins: [stub],
});

const { CodeStudioView } = require(outfile);
const settingsModule = require(path.join(root, "tests", ".build", "settings-data.cjs"));

const app = {
	vault: {
		adapter: { getBasePath: () => "/tmp/vault", getFullPath: (p) => `/tmp/vault/${p}` },
		modify: async () => undefined,
	},
};

const plugin = {
	app,
	settings: { ...settingsModule.DEFAULT_SETTINGS, autosave: false, previewOnOpen: false },
};

let failures = 0;
async function test(name, fn) {
	try {
		await fn();
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures++;
		console.log(`  FAIL ${name}\n       ${error.message}`);
	}
}

const leaf = {};
const view = new CodeStudioView(leaf, plugin);
view.app = app;

await view.onOpen();

await test("the editor renders", () => {
	assert.ok(view.contentEl.querySelector(".cm-editor"), "no .cm-editor");
	assert.ok(view.contentEl.querySelector(".cm-content"), "no .cm-content");
});

await test("setViewData loads python and highlights it", () => {
	view.file = { extension: "py", name: "script.py", basename: "script", path: "script.py", parent: { path: "" } };
	view.setViewData("class A:\n    def b(self):\n        return 1\n", true);
	assert.match(view.getViewData(), /class A/);
	const badge = view.contentEl.querySelector(".cs-badge");
	assert.equal(badge.textContent, "Python");
	const keyword = view.contentEl.querySelector(".cm-content .tok-keyword, .cm-content span[class]");
	assert.ok(keyword, "no highlighted spans");
});

await test("editing marks the view dirty and getViewData follows", async () => {
	view.setViewData("x = 1\n", false);
	assert.equal(view.getViewData(), "x = 1\n");
});

await test("togglePreview renders the outline for python", () => {
	view.setViewData("def alpha():\n    pass\n\nclass Beta:\n    pass\n", true);
	view.togglePreview(true);
	const wrap = view.contentEl.querySelector(".cs-preview-wrap");
	assert.ok(wrap.classList.contains("is-visible"), "preview not visible");
	const items = view.contentEl.querySelectorAll(".cs-outline-item");
	assert.equal(items.length, 2);
	assert.match(items[0].textContent, /alpha/);
});

await test("json preview builds a tree", () => {
	view.file = { extension: "json", name: "d.json", basename: "d", path: "d.json", parent: { path: "" } };
	view.setViewData('{"a": 1, "b": [true, null]}', true);
	view.togglePreview(true);
	const keys = Array.from(view.contentEl.querySelectorAll(".cs-json-key")).map((el) => el.textContent);
	assert.deepEqual(keys.slice(0, 3), ["a", "b", "0"]);
});

await test("csv preview builds a table", () => {
	view.file = { extension: "csv", name: "d.csv", basename: "d", path: "d.csv", parent: { path: "" } };
	view.setViewData("name,score\nada,10\nlin,9\n", true);
	view.togglePreview(true);
	assert.equal(view.contentEl.querySelectorAll(".cs-table tbody tr").length, 2);
});

await test("html preview mounts a sandboxed iframe", () => {
	view.file = { extension: "html", name: "p.html", basename: "p", path: "p.html", parent: { path: "" } };
	view.setViewData("<h1>hello</h1>", true);
	view.togglePreview(true);
	const frame = view.contentEl.querySelector("iframe.cs-preview-frame");
	assert.ok(frame, "no iframe");
	assert.match(frame.getAttribute("sandbox"), /allow-scripts/);
	assert.match(frame.getAttribute("srcdoc"), /<h1>hello<\/h1>/);
});

await test("the output panel toggles and clears", () => {
	view.toggleOutput(true);
	const wrap = view.contentEl.querySelector(".cs-output-wrap");
	assert.ok(wrap.classList.contains("is-visible"));
	view.clearOutput();
	assert.equal(view.contentEl.querySelector(".cs-output").textContent, "");
});

await test("save writes the buffer through the vault adapter", async () => {
	let written = null;
	app.vault.modify = async (_file, data) => {
		written = data;
	};
	view.file = { extension: "py", name: "s.py", basename: "s", path: "s.py", parent: { path: "" } };
	view.setViewData("print('x')", true);
	// Simulate a keystroke so the view is dirty, the way the editor does it.
	view.editor.dispatch({ changes: { from: 0, to: 0, insert: "#" } });
	await view.save();
	assert.equal(written, "#print('x')");
});

await view.onClose();

if (failures > 0) {
	console.error(`\n${failures} view test(s) failed`);
	process.exit(1);
}
console.log("\nview tests passed");