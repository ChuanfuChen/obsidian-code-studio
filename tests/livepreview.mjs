/**
 * Saved-page embeds.
 *
 * The safe mechanism is to fill in the `.internal-embed` element Obsidian already
 * produced, never to replace the line with a decoration — a block decoration from a
 * plugin makes CodeMirror throw and takes every note down. This file checks both the
 * DOM fill itself and that a real editor can carry the extension.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
	url: "https://example.invalid/",
	pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", {
	value: dom.window.navigator,
	configurable: true,
});
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.DOMRect = dom.window.DOMRect;
globalThis.Window = dom.window.Window;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

// Obsidian adds its own DOM helpers to every element; jsdom has none of them.
globalThis.activeDocument = dom.window.document;
globalThis.activeWindow = dom.window;

const proto = dom.window.HTMLElement.prototype;
proto.empty = function () {
	while (this.firstChild) this.removeChild(this.firstChild);
};
proto.addClass = function (...names) {
	for (const name of names) this.classList.add(name);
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
proto.createEl = function (tag, options = {}) {
	const el = document.createElement(tag);
	if (options.cls) el.className = options.cls;
	if (options.text !== undefined) el.textContent = options.text;
	this.appendChild(el);
	return el;
};
proto.createDiv = function (options) {
	return this.createEl("div", options);
};
proto.createSpan = function (options) {
	return this.createEl("span", options);
};

const outfile = path.join(root, "tests", ".build", "livepreview.cjs");
await build({
	entryPoints: [path.join(here, "livepreview-entry.ts")],
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node18",
	outfile,
	logLevel: "silent",
	plugins: [
		{
			name: "obsidian-stub",
			setup(pluginBuild) {
				pluginBuild.onResolve({ filter: /^obsidian$/ }, () => ({
					path: path.join(here, "obsidian-cm-stub.mjs"),
				}));
			},
		},
	],
	external: ["@codemirror/state", "@codemirror/view"],
});

// Both sides through Node's CJS loader: the ESM build of the same package would be a
// second copy, which is the other way this feature has broken before.
const { archiveEmbedExtension, attachEmbeds, editorLivePreviewField } = require(outfile);
const { EditorState } = require("@codemirror/state");
const { EditorView } = require("@codemirror/view");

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

const file = {
	path: "notes/page.webarchive",
	basename: "page",
	extension: "webarchive",
	stat: { mtime: 1, size: 2 },
};
const app = {
	metadataCache: {
		getFirstLinkpathDest: (link) => (link.includes("webarchive") ? file : null),
	},
	workspace: { getLeaf: () => ({ openFile: async () => undefined }) },
	vault: {
		readBinary: async () => {
			throw new Error("not a real archive");
		},
		adapter: {
			readBinary: async () => {
				throw new Error("not a real archive");
			},
		},
	},
};
const plugin = { settings: { embedHeight: 600 }, currentSourcePath: () => "notes/note.md" };

const root_el = () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	return host;
};

console.log("saved-page embeds");

await test("an EditorState accepts the extension", () => {
	assert.doesNotThrow(() =>
		EditorState.create({
			doc: "hello",
			extensions: [editorLivePreviewField.init(() => true), archiveEmbedExtension(app, plugin)],
		}),
	);
});

await test("a real EditorView mounts with the extension and logs nothing", () => {
	const parent = root_el();
	const errors = [];
	const capture = console.error;
	console.error = (...args) => errors.push(String(args[0]));
	let view = null;
	try {
		view = new EditorView({
			state: EditorState.create({
				doc: "text",
				extensions: [editorLivePreviewField.init(() => true), archiveEmbedExtension(app, plugin)],
			}),
			parent,
		});
	} finally {
		console.error = capture;
	}
	assert.equal(errors.length, 0, errors.join(" | "));
	view.destroy();
	parent.remove();
});

await test("a saved-page embed gets filled in", () => {
	const host = root_el();
	const embed = host.createDiv({ cls: "internal-embed" });
	embed.setAttribute("src", "page.webarchive");

	const disposers = new Map();
	const capture = console.error;
	console.error = () => undefined;
	try {
		attachEmbeds(host, app, plugin, disposers);
	} finally {
		console.error = capture;
	}

	assert.equal(disposers.size, 1, "the embed was not picked up");
	assert.ok(embed.classList.contains("cs-embed"), "the embed was not taken over");
	assert.ok(embed.querySelector(".cs-embed-bar"), "no title bar inside the embed");
	assert.match(embed.textContent, /page/, "the title bar lost the file name");
	assert.ok(embed.classList.contains("cs-embed-host"));
	host.remove();
});

await test("a second scan does not mount it twice", () => {
	const host = root_el();
	const embed = host.createDiv({ cls: "internal-embed" });
	embed.setAttribute("data-src", "page.webarchive");

	const disposers = new Map();
	const capture = console.error;
	console.error = () => undefined;
	try {
		attachEmbeds(host, app, plugin, disposers);
		attachEmbeds(host, app, plugin, disposers);
	} finally {
		console.error = capture;
	}
	assert.equal(disposers.size, 1);
	assert.equal(host.querySelectorAll(".cs-embed-bar").length, 1, "mounted twice");
	host.remove();
});

await test("other embeds are left alone", () => {
	const host = root_el();
	const image = host.createDiv({ cls: "internal-embed" });
	image.setAttribute("src", "diagram.png");
	const disposers = new Map();
	attachEmbeds(host, app, plugin, disposers);
	assert.equal(disposers.size, 0);
	assert.equal(host.querySelectorAll(".cs-embed-bar").length, 0);
	host.remove();
});

await test("an embed that left the DOM is disposed", () => {
	const host = root_el();
	const embed = host.createDiv({ cls: "internal-embed" });
	embed.setAttribute("src", "page.webarchive");
	const disposers = new Map();
	let disposed = 0;
	const capture = console.error;
	console.error = () => undefined;
	try {
		attachEmbeds(host, app, plugin, disposers);
		const original = disposers.get(embed);
		disposers.set(embed, () => {
			disposed++;
			original();
		});
		embed.remove();
		attachEmbeds(host, app, plugin, disposers);
	} finally {
		console.error = capture;
	}
	assert.equal(disposed, 1, "a removed embed kept its frame alive");
	assert.equal(disposers.size, 0);
	host.remove();
});

if (failures > 0) {
	console.log(`\nsaved-page embed tests failed: ${failures}`);
	process.exit(1);
}
console.log("saved-page embed tests passed");
